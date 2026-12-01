package expo.modules.bridge

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pGroup
import android.net.wifi.p2p.WifiP2pInfo
import android.net.wifi.p2p.WifiP2pManager
import android.os.Looper
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.security.SecureRandom
import kotlin.concurrent.thread
import kotlin.coroutines.resume

private const val SSID = "DIRECT-SB-SwitchBridge" // Wi-Fi Direct requires the DIRECT-xy prefix
private const val PROXY_PORT = 8080
private const val TAG = "SwitchBridge" // adb logcat -s SwitchBridge

/** Network kinds the air gap watches, as reported to JS, with their human labels. */
private val LABEL = mapOf(
  "ims" to "Wi-Fi Calling",
  "vpn" to "VPN",
  "cellular" to "mobile data",
  "wifi" to "Wi-Fi connection",
  "ethernet" to "Ethernet",
  "bluetooth" to "Bluetooth tethering",
  "other" to "a network",
)

/**
 * User-facing failure. `code` is what the app translates (see src/i18n.ts → errors);
 * `message` is the English fallback and what the log shows.
 */
class BridgeException(code: String, message: String) : CodedException(code, message, null)

class BridgeModule : Module() {
  private data class Net(val id: String, val kind: String, val suspended: Boolean, val iface: String?) {
    val label get() = LABEL.getValue(kind) + (if (suspended) " (suspended)" else "") + (iface?.let { " on $it" } ?: "")
  }

  private var p2p: WifiP2pManager? = null
  private var channel: WifiP2pManager.Channel? = null
  private var cm: ConnectivityManager? = null
  private var receiverCtx: Context? = null
  private var networkWatch: ConnectivityManager.NetworkCallback? = null
  private var airplaneWatch: BroadcastReceiver? = null
  private var server: ServerSocket? = null
  private var dnsReader: Process? = null
  @Volatile private var running = false
  @Volatile private var gateway: InetAddress? = null
  @Volatile private var stopReason: String? = null
  @Volatile private var conntestOk = false
  @Volatile private var dnsUpstream: String? = null
  @Volatile private var lastClientIp: String? = null // source of the Switch's proxy requests
  @Volatile private var lastRequest: String? = null   // e.g. "CONNECT api.hac.lp1.ctest.srv.nintendo.net:443 → 404"
  @Volatile private var lastRequestAt: Long = 0 // "none", the nameserver dnsmasq reported, or null = unknown

  // Last snapshot, so status polls can log what changed.
  private var lastAirplane: Boolean? = null
  private var lastNets: Map<String, String>? = null
  private var lastClients: List<String>? = null
  // Recent log lines, so the UI can show what was logged before it subscribed.
  private val history = ArrayDeque<Map<String, Any>>()

  override fun definition() = ModuleDefinition {
    Name("BridgeModule")
    Events("onLog")

    AsyncFunction("startAp") Coroutine { -> start() }
    AsyncFunction("stopAp") { stop(null) }
    AsyncFunction("getStatus") Coroutine { -> status() }
    AsyncFunction("sendPayload") { uri: String, ip: String, port: Int -> sendPayload(uri, ip, port) }
    AsyncFunction("getClients") Coroutine { -> clients() }
    AsyncFunction("saveLog") { text: String, lines: Int -> saveLog(text, lines) }
    Function("getLogs") { synchronized(history) { history.toList() } }

    OnCreate { startDnsLog() }
    // The AP lives exactly as long as the app.
    OnActivityDestroys { stop(null) }
    OnDestroy { stop(null); channel?.close(); dnsReader?.destroy() }
  }

  private fun log(cat: String, msg: String) {
    Log.i(TAG, "[$cat] $msg")
    val e = mapOf("cat" to cat, "msg" to msg, "t" to System.currentTimeMillis().toDouble())
    synchronized(history) {
      history.addLast(e)
      if (history.size > 500) history.removeFirst()
    }
    runCatching { sendEvent("onLog", e) }
  }

  // ── Start / stop ─────────────────────────────────────────────────────

  @SuppressLint("MissingPermission") // requested from JS before startAp()
  private suspend fun start(): Map<String, String> {
    log("app", "start requested")
    stop(null)
    stopReason = null
    conntestOk = false
    dnsUpstream = null
    lastClientIp = null
    lastRequest = null
    lastRequestAt = 0
    val ctx = requireNotNull(appContext.reactContext)
    val cm = ctx.getSystemService(ConnectivityManager::class.java).also { this.cm = it }
    val p2p = ctx.getSystemService(WifiP2pManager::class.java)
      ?: throw BridgeException("NO_WIFI_DIRECT", "This phone does not support Wi-Fi Direct")
    this.p2p = p2p
    requireAirGap(ctx, cm)

    val ch = channel ?: p2p.initialize(ctx, Looper.getMainLooper(), null).also { channel = it }
    val config = WifiP2pConfig.Builder()
      .setNetworkName(SSID)
      .setPassphrase(passphrase(ctx))
      .setGroupOperatingBand(WifiP2pConfig.GROUP_OWNER_BAND_2GHZ)
      .build()
    running = true
    try {
      // Clears a stale group; failure just means there was none.
      log("app", "removing any previous group: ${p2pCall { p2p.removeGroup(ch, it) }?.let { reasonName(it) } ?: "removed"}")
      p2pCall { p2p.createGroup(ch, config, it) }?.let {
        throw BridgeException("GROUP_CREATE_FAILED", "Could not create the Wi-Fi group (${reasonName(it)}). Is Wi-Fi turned on?")
      }
      log("app", "createGroup accepted, waiting for the group address")
      val gw = awaitGateway(p2p, ch) ?: throw BridgeException("GROUP_TIMEOUT", "The Wi-Fi group did not come up")
      gateway = gw
      startResponder(gw)
      // Registered last: it fires immediately for any network already present,
      // so a network that raced requireAirGap() above still tears everything down.
      startWatchdogs(ctx, cm)
      log("app", "AP up: $SSID at ${gw.hostAddress}, watchdogs armed")
      return mapOf("ssid" to SSID, "passphrase" to passphrase(ctx), "gateway" to gw.hostAddress!!)
    } catch (e: Exception) {
      log("app", "start failed: ${e.message}")
      Log.w(TAG, "start failed", e)
      stop(null)
      // stop() fires removeGroup without waiting; a group still forming can ignore
      // that and outlive the failure. Wait for the removal to actually land.
      runCatching { p2pCall { p2p.removeGroup(ch, it) } }
      throw if (e is SecurityException) BridgeException("PERMISSION_MISSING", "Nearby Wi-Fi devices / location permission is missing") else e
    }
  }

  @Synchronized
  /** reason: code shown (translated) in the UI, e.g. "network:vpn"; detail: English for the log. */
  private fun stop(reason: String?, detail: String? = null) {
    val wasRunning = running
    running = false
    if (wasRunning) {
      log("app", "AP stopped: ${detail ?: reason ?: "requested"}")
      if (reason != null) stopReason = reason
    }
    networkWatch?.let { runCatching { cm?.unregisterNetworkCallback(it) } }
    networkWatch = null
    airplaneWatch?.let { runCatching { receiverCtx?.unregisterReceiver(it) } }
    airplaneWatch = null
    runCatching { server?.close() }
    server = null
    gateway = null
    channel?.let { runCatching { p2p?.removeGroup(it, null) } }
  }

  // ── Air gap ──────────────────────────────────────────────────────────
  // Without root we can't control routing/NAT, and some OEMs NAT Wi-Fi Direct
  // clients to the phone's upstream. So the guarantee is: no upstream exists.
  // Airplane mode kills every cellular radio network (including restricted DUN
  // ones apps can't see); every remaining network must be absent too.

  private fun requireAirGap(ctx: Context, cm: ConnectivityManager) {
    val airplane = airplaneOn(ctx)
    val nets = networks(cm)
    log("app", "air-gap check: airplane ${if (airplane) "on" else "OFF"}, networks: ${nets.joinToString { "${it.id} ${it.label}" }.ifEmpty { "none" }}")
    if (!airplane) throw BridgeException("AIRPLANE_OFF", "Turn on Airplane Mode first (then turn Wi-Fi back on)")
    // A network that just lost its link (Wi-Fi Calling after leaving Wi-Fi,
    // mobile data after airplane mode) lingers SUSPENDED (no traffic) for
    // ~1.5–2.5 min before Android removes it. Still refused: it exists.
    if (nets.isNotEmpty() && nets.all { it.suspended }) {
      val what = nets.map { LABEL.getValue(it.kind) }.distinct().joinToString()
      throw BridgeException("NETWORK_SHUTTING_DOWN", "$what is still shutting down (Android takes ~1.5–2.5 minutes). Try again shortly.")
    }
    if (nets.isNotEmpty()) throw BridgeException("NETWORK_PRESENT", "Turn off: ${nets.map { LABEL.getValue(it.kind) }.distinct().joinToString()}")
  }

  /** Every network except Wi-Fi Direct groups (ours, or one being torn down: local-only). */
  @Suppress("DEPRECATION")
  private fun networks(cm: ConnectivityManager): List<Net> = cm.allNetworks.mapNotNull { n ->
    val caps = cm.getNetworkCapabilities(n)
    val iface = cm.getLinkProperties(n)?.interfaceName
    val internet = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    if (iface?.startsWith("p2p-") == true && !internet) return@mapNotNull null
    val suspended = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED) == false
    Net(n.toString(), kind(caps), suspended, iface)
  }

  private fun kind(caps: NetworkCapabilities?): String {
    caps ?: return "other"
    // Voice-only IMS network; in airplane mode it can only be running over Wi-Fi.
    if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_IMS)) return "ims"
    return listOf(
      NetworkCapabilities.TRANSPORT_VPN to "vpn",
      NetworkCapabilities.TRANSPORT_CELLULAR to "cellular",
      NetworkCapabilities.TRANSPORT_WIFI to "wifi",
      NetworkCapabilities.TRANSPORT_ETHERNET to "ethernet",
      NetworkCapabilities.TRANSPORT_BLUETOOTH to "bluetooth",
    ).firstOrNull { caps.hasTransport(it.first) }?.second ?: "other"
  }

  private fun startWatchdogs(ctx: Context, cm: ConnectivityManager) {
    // Default requests skip VPNs; drop that filter so VPNs count too.
    val request = NetworkRequest.Builder()
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_TRUSTED)
      .build()
    val cb = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        val what = LABEL.getValue(kind(cm.getNetworkCapabilities(network)))
        log("app", "watchdog: network $network ($what) appeared")
        stop("network:${kind(cm.getNetworkCapabilities(network))}", "$what came up")
      }
    }
    cm.registerNetworkCallback(request, cb)
    networkWatch = cb

    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, i: Intent) {
        if (!airplaneOn(c)) {
          log("app", "watchdog: airplane mode turned off")
          stop("airplane_off", "Airplane Mode was turned off")
        }
      }
    }
    ContextCompat.registerReceiver(
      ctx, r, IntentFilter(Intent.ACTION_AIRPLANE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED
    )
    receiverCtx = ctx
    airplaneWatch = r
  }

  private fun airplaneOn(ctx: Context) =
    Settings.Global.getInt(ctx.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) == 1

  // ── Status (polled by the UI; same sources the air-gap check uses) ────

  @SuppressLint("MissingPermission")
  private suspend fun status(): Map<String, Any?> {
    val ctx = appContext.reactContext ?: return emptyMap()
    val cm = ctx.getSystemService(ConnectivityManager::class.java)
    val airplane = airplaneOn(ctx)
    val nets = networks(cm)
    val clients = if (running) groupClients() else emptyList()
    logChanges(airplane, nets, clients)
    return mapOf(
      "airplane" to airplane,
      "wifiRadio" to ctx.getSystemService(WifiManager::class.java).isWifiEnabled,
      "networks" to nets.map { mapOf("id" to it.id, "kind" to it.kind, "suspended" to it.suspended, "iface" to it.iface) },
      "gapped" to (airplane && nets.isEmpty()),
      "ap" to mapOf(
        "running" to running,
        "ssid" to SSID,
        "passphrase" to passphrase(ctx),
        "gateway" to gateway?.hostAddress,
        "proxyPort" to PROXY_PORT,
        "proxyListening" to (server?.isClosed == false),
        "clients" to clients,
        "conntestOk" to conntestOk,
        "lastClientIp" to lastClientIp,
        "lastRequest" to lastRequest,
        "lastRequestAt" to lastRequestAt.toDouble(),
        "stopReason" to stopReason,
      ),
      "dns" to mapOf("logAccess" to hasReadLogs(ctx), "upstream" to dnsUpstream),
    )
  }

  private fun logChanges(airplane: Boolean, nets: List<Net>, clients: List<String>) {
    if (lastAirplane != null && airplane != lastAirplane) log("app", "airplane mode ${if (airplane) "on" else "off"}")
    lastAirplane = airplane
    val now = nets.associate { it.id to it.label }
    val prev = lastNets
    if (prev == null) {
      log("app", "networks: ${now.entries.joinToString { "${it.key} ${it.value}" }.ifEmpty { "none" }}")
    } else {
      now.forEach { (id, d) -> if (prev[id] != d) log("app", "network $id: ${prev[id]?.let { "$it → " } ?: "appeared: "}$d") }
      (prev.keys - now.keys).forEach { log("app", "network $it gone (was ${prev[it]})") }
    }
    lastNets = now
    if (clients != lastClients && (running || lastClients?.isNotEmpty() == true)) {
      log("app", "AP clients (${clients.size}): ${clients.joinToString().ifEmpty { "none" }}")
    }
    lastClients = clients
  }

  @SuppressLint("MissingPermission")
  private suspend fun groupClients(): List<String> {
    val p2p = p2p ?: return emptyList()
    val ch = channel ?: return emptyList()
    val group = suspendCancellableCoroutine<WifiP2pGroup?> { c -> p2p.requestGroupInfo(ch) { c.resume(it) } }
    return group?.clientList?.map { it.deviceAddress } ?: emptyList()
  }

  // ── DNS log: Android's own DNS/DHCP server for the AP (dnsmasq) ───────
  // We can't bind port 53, so Android serves DNS to the Switch. Its log says
  // whether it has an upstream nameserver: the direct air-gap signal for DNS.
  // Reading another process's log needs READ_LOGS (developer permission,
  // granted once over adb). dnsmasq does not log individual queries.

  private fun hasReadLogs(ctx: Context) =
    ctx.checkSelfPermission(Manifest.permission.READ_LOGS) == PackageManager.PERMISSION_GRANTED

  private fun startDnsLog() {
    val ctx = appContext.reactContext ?: return
    if (!hasReadLogs(ctx)) {
      log("dns", "No access to system logs. Grant once: adb shell pm grant ${ctx.packageName} android.permission.READ_LOGS, then restart the app.")
      return
    }
    thread(name = "dnslog", isDaemon = true) {
      try {
        val p = ProcessBuilder("logcat", "-v", "time", "-T", "2000", "dnsmasq:V", "NetworkStackService:V", "*:S")
          .redirectErrorStream(true).start()
        dnsReader = p
        p.inputStream.bufferedReader().forEachLine { line ->
          if ("NetworkStackService" in line && ".DHCP]" !in line) return@forEachLine
          when {
            "no upstream servers configured" in line -> dnsUpstream = "none"
            "using nameserver" in line -> {
              dnsUpstream = line.substringAfter("using nameserver").trim()
              if (running) stop("dns_upstream", "AP DNS got an upstream server: $dnsUpstream")
            }
          }
          log("dns", line)
        }
      } catch (e: IOException) {
        log("dns", "log reader stopped: ${e.message}")
      }
    }
  }

  // ── Clients (MAC from the group; IP + hostname need DUMP, adb-granted) ─

  @SuppressLint("MissingPermission")
  private suspend fun clients(): Map<String, Any?> {
    val ctx = requireNotNull(appContext.reactContext)
    val macs = if (running) groupClients() else emptyList()
    val dump = ctx.checkSelfPermission(Manifest.permission.DUMP) == PackageManager.PERMISSION_GRANTED
    val ipByMac = if (dump) Clients.ipsFromTethering(dumpsys("tethering")) else emptyMap()
    val nameByMac = if (dump) Clients.hostnamesFromLeases(dumpsys("network_stack")) else emptyMap()
    return mapOf(
      "dumpAccess" to dump,
      "clients" to macs.map { mac ->
        val ip = ipByMac[mac]
        mapOf("mac" to mac, "ip" to ip, "hostname" to nameByMac[mac], "isSwitch" to (ip != null && ip == lastClientIp))
      },
    )
  }

  private fun dumpsys(service: String): String = try {
    val p = ProcessBuilder("dumpsys", service).redirectErrorStream(true).start()
    p.inputStream.bufferedReader().use { it.readText() }.also { p.waitFor() }
  } catch (e: IOException) {
    log("app", "dumpsys $service failed: ${e.message}")
    ""
  }

  // ── Save log to Download/SwitchBridge (MediaStore: no permission needed) ─

  private fun saveLog(text: String, lines: Int): String {
    val ctx = requireNotNull(appContext.reactContext)
    val name = "SwitchBridge-log-" + java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.US).format(java.util.Date()) + ".txt"
    val values = android.content.ContentValues().apply {
      put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "text/plain")
      put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, "Download/SwitchBridge")
    }
    val uri = ctx.contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
      ?: throw BridgeException("LOG_SAVE_FAILED", "Could not create the log file")
    ctx.contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) }
      ?: throw BridgeException("LOG_SAVE_FAILED", "Could not write the log file")
    val where = "Download/SwitchBridge/$name"
    log("app", "saved $lines log lines to $where")
    return where
  }

  // ── Payload relay (stub) ─────────────────────────────────────────────

  private fun sendPayload(uri: String, ip: String, port: Int) {
    Relay.validateTarget(ip, port)?.let { throw BridgeException(it.first, it.second) }
    if (!running) throw BridgeException("AP_NOT_RUNNING", "Start the AP first")
    val file = java.io.File(android.net.Uri.parse(uri).path ?: throw BridgeException("PAYLOAD_MISSING", "Bad payload path"))
    if (!file.isFile || file.length() == 0L) throw BridgeException("PAYLOAD_MISSING", "Payload file is missing or empty")
    log("relay", "would send ${file.name} (${file.length()} bytes) to $ip:$port")
    // TODO(step 3): connect, write, shutdownOutput(), read the response until EOF.
    throw BridgeException("NOT_IMPLEMENTED", "Sending is not implemented yet")
  }

  // ── Connectivity-check responder (replaces the Pico's DNS + port 80) ──

  private fun startResponder(addr: InetAddress) {
    val ss = try {
      ServerSocket(PROXY_PORT, 8, addr) // gateway only, never 0.0.0.0
    } catch (e: IOException) {
      throw BridgeException("PROXY_PORT_BUSY", "Port $PROXY_PORT is busy: ${e.message}")
    }
    server = ss
    log("app", "proxy responder listening on ${addr.hostAddress}:$PROXY_PORT")
    thread(name = "conntest", isDaemon = true) {
      while (!ss.isClosed) {
        val s = try { ss.accept() } catch (e: IOException) { break }
        val peer = "${s.inetAddress.hostAddress}:${s.port}"
        val t0 = System.nanoTime()
        s.use {
          try {
            it.soTimeout = 5000
            val lines = readHead(it.getInputStream()).lines()
            val reply = Conntest.reply(lines.first(), lines.drop(1))
            it.getOutputStream().apply { write(reply.raw.toByteArray(Charsets.ISO_8859_1)); flush() }
            if (reply.status == 200) conntestOk = true
            lastClientIp = s.inetAddress.hostAddress
            val ms = (System.nanoTime() - t0) / 1_000_000
            val (method, target) = lines.first().split(' ').let { p -> p.getOrElse(0) { "?" } to p.getOrElse(1) { "" } }
            // Origin-form ("GET /") carries no host; prefix it so every line names one.
            val where = if (target.startsWith("/")) reply.host + target else target
            log("http", "${s.inetAddress.hostAddress} $method $where → ${reply.status} (${ms}ms)")
            lastRequest = "$method $where → ${reply.status}"
            lastRequestAt = System.currentTimeMillis()
            Log.d(TAG, "[http] $peer headers: ${lines.drop(1).joinToString(" | ")}")
          } catch (e: IOException) {
            log("http", "$peer connection error: ${e.message}")
          }
        }
      }
    }
  }

  /** Reads up to the blank line ending the headers, capped at 8 KiB. */
  private fun readHead(input: java.io.InputStream): String {
    val buf = ByteArray(8192)
    var n = 0
    while (n < buf.size) {
      val k = input.read(buf, n, buf.size - n)
      if (k < 0) break
      n += k
      val s = String(buf, 0, n, Charsets.ISO_8859_1)
      if ("\r\n\r\n" in s || "\n\n" in s) break
    }
    return String(buf, 0, n, Charsets.ISO_8859_1).substringBefore("\r\n\r\n").substringBefore("\n\n")
  }

  // ── Wi-Fi Direct helpers ─────────────────────────────────────────────

  /** null on success, failure reason otherwise. */
  private suspend fun p2pCall(call: (WifiP2pManager.ActionListener) -> Unit): Int? =
    suspendCancellableCoroutine { c ->
      call(object : WifiP2pManager.ActionListener {
        override fun onSuccess() = c.resume(null)
        override fun onFailure(reason: Int) = c.resume(reason)
      })
    }

  private suspend fun awaitGateway(p2p: WifiP2pManager, ch: WifiP2pManager.Channel): InetAddress? {
    repeat(40) { i ->
      val info = suspendCancellableCoroutine<WifiP2pInfo?> { c -> p2p.requestConnectionInfo(ch) { c.resume(it) } }
      log("app", "group poll #$i: formed=${info?.groupFormed} owner=${info?.isGroupOwner} address=${info?.groupOwnerAddress?.hostAddress}")
      // Android briefly reports formed+owner with no address yet; keep waiting for it.
      if (info?.groupFormed == true && info.isGroupOwner && info.groupOwnerAddress != null) return info.groupOwnerAddress
      delay(250)
    }
    return null
  }

  private fun reasonName(r: Int) = when (r) {
    WifiP2pManager.P2P_UNSUPPORTED -> "Wi-Fi Direct unsupported"
    WifiP2pManager.BUSY -> "busy"
    WifiP2pManager.ERROR -> "error (usually: no group to remove)"
    else -> "error $r"
  }

  /** Random once per install, then stable, so the Switch's saved network keeps working. */
  private fun passphrase(ctx: Context): String {
    val prefs = ctx.getSharedPreferences("bridge", Context.MODE_PRIVATE)
    prefs.getString("passphrase", null)?.let { return it }
    val alphabet = "abcdefghjkmnpqrstuvwxyz23456789" // no look-alikes; easy to type on the Switch
    val rnd = SecureRandom()
    val p = (1..12).map { alphabet[rnd.nextInt(alphabet.length)] }.joinToString("")
    prefs.edit().putString("passphrase", p).apply()
    return p
  }
}
