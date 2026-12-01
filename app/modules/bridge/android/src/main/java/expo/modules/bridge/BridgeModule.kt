package expo.modules.bridge

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.p2p.WifiP2pConfig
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

class BridgeException(message: String) : CodedException(message)

class BridgeModule : Module() {
  private var p2p: WifiP2pManager? = null
  private var channel: WifiP2pManager.Channel? = null
  private var cm: ConnectivityManager? = null
  private var receiverCtx: Context? = null
  private var networkWatch: ConnectivityManager.NetworkCallback? = null
  private var airplaneWatch: BroadcastReceiver? = null
  private var server: ServerSocket? = null
  @Volatile private var running = false

  override fun definition() = ModuleDefinition {
    Name("BridgeModule")
    Events("onRequest", "onStopped")

    AsyncFunction("startAp") Coroutine { -> start() }
    AsyncFunction("stopAp") { stop(null) }

    // The AP lives exactly as long as the app.
    OnActivityDestroys { stop(null) }
    OnDestroy { stop(null); channel?.close() }
  }

  @SuppressLint("MissingPermission") // requested from JS before startAp()
  private suspend fun start(): Map<String, String> {
    stop(null)
    val ctx = requireNotNull(appContext.reactContext)
    val cm = ctx.getSystemService(ConnectivityManager::class.java).also { this.cm = it }
    val p2p = ctx.getSystemService(WifiP2pManager::class.java)
      ?: throw BridgeException("This phone does not support Wi-Fi Direct")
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
      p2pCall { p2p.removeGroup(ch, it) } // clears a stale group; failure just means there was none
      p2pCall { p2p.createGroup(ch, config, it) }?.let {
        throw BridgeException("Could not create the Wi-Fi group (${reasonName(it)}). Is Wi-Fi turned on?")
      }
      val gateway = awaitGateway(p2p, ch) ?: throw BridgeException("The Wi-Fi group did not come up")
      startResponder(gateway)
      // Registered last: it fires immediately for any network already present,
      // so a network that raced requireAirGap() above still tears everything down.
      startWatchdogs(ctx, cm)
      return mapOf("ssid" to SSID, "passphrase" to passphrase(ctx), "gateway" to gateway.hostAddress!!)
    } catch (e: Exception) {
      Log.w(TAG, "start failed", e)
      stop(null)
      // stop() fires removeGroup without waiting; a group still forming can ignore
      // that and outlive the failure. Wait for the removal to actually land.
      runCatching { p2pCall { p2p.removeGroup(ch, it) } }
      throw if (e is SecurityException) BridgeException("Nearby Wi-Fi devices / location permission is missing") else e
    }
  }

  @Synchronized
  private fun stop(reason: String?) {
    val wasRunning = running
    running = false
    if (wasRunning) Log.i(TAG, "stop: ${reason ?: "requested"}")
    networkWatch?.let { runCatching { cm?.unregisterNetworkCallback(it) } }
    networkWatch = null
    airplaneWatch?.let { runCatching { receiverCtx?.unregisterReceiver(it) } }
    airplaneWatch = null
    runCatching { server?.close() }
    server = null
    channel?.let { runCatching { p2p?.removeGroup(it, null) } }
    if (wasRunning && reason != null) runCatching { sendEvent("onStopped", mapOf("reason" to reason)) }
  }

  // ── Air gap ──────────────────────────────────────────────────────────
  // Without root we can't control routing/NAT, and some OEMs NAT Wi-Fi Direct
  // clients to the phone's upstream. So the guarantee is: no upstream exists.
  // Airplane mode kills every cellular network (including restricted DUN/IMS
  // ones apps can't see); every remaining network must be absent too.

  private fun requireAirGap(ctx: Context, cm: ConnectivityManager) {
    if (!airplaneOn(ctx)) throw BridgeException("Turn on airplane mode first (then turn Wi-Fi back on)")
    @Suppress("DEPRECATION")
    val networks = cm.allNetworks.filterNot { isLocalP2p(cm, it) }
    Log.i(TAG, "air-gap check: ${networks.map { "$it ${cm.getNetworkCapabilities(it)}" }}")
    // After airplane mode goes on, Android keeps mobile data around as SUSPENDED
    // (no traffic) for ~2 min before removing it. Still refused: it exists.
    if (networks.isNotEmpty() && networks.all { cm.getNetworkCapabilities(it)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_SUSPENDED) == false }) {
      val what = networks.map { describe(cm, it) }.distinct().joinToString()
      throw BridgeException("$what is still shutting down (Android takes ~1.5–2.5 minutes). Try again shortly.")
    }
    val present = networks.map { describe(cm, it) }.distinct()
    if (present.isNotEmpty()) throw BridgeException("Turn off: ${present.joinToString()}")
  }

  /** A Wi-Fi Direct group (ours, or one still being torn down): local-only, no internet. */
  private fun isLocalP2p(cm: ConnectivityManager, n: Network): Boolean {
    val iface = cm.getLinkProperties(n)?.interfaceName ?: return false
    val caps = cm.getNetworkCapabilities(n) ?: return false
    return iface.startsWith("p2p-") && !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
  }

  private fun startWatchdogs(ctx: Context, cm: ConnectivityManager) {
    // Default requests skip VPNs; drop that filter so VPNs count too.
    val request = NetworkRequest.Builder()
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_TRUSTED)
      .build()
    val cb = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) = stop("${describe(cm, network)} came up")
    }
    cm.registerNetworkCallback(request, cb)
    networkWatch = cb

    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, i: Intent) {
        if (!airplaneOn(c)) stop("Airplane mode was turned off")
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

  private fun describe(cm: ConnectivityManager, n: Network): String {
    val caps = cm.getNetworkCapabilities(n) ?: return "a network"
    // Voice-only IMS network; in airplane mode it can only be running over Wi-Fi.
    if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_IMS)) return "Wi-Fi Calling"
    return listOf(
      NetworkCapabilities.TRANSPORT_VPN to "VPN",
      NetworkCapabilities.TRANSPORT_CELLULAR to "mobile data",
      NetworkCapabilities.TRANSPORT_WIFI to "Wi-Fi connection",
      NetworkCapabilities.TRANSPORT_ETHERNET to "Ethernet",
      NetworkCapabilities.TRANSPORT_BLUETOOTH to "Bluetooth tethering",
    ).firstOrNull { caps.hasTransport(it.first) }?.second ?: "a network"
  }

  // ── Connectivity-check responder (replaces the Pico's DNS + port 80) ──

  private fun startResponder(addr: InetAddress) {
    val ss = try {
      ServerSocket(PROXY_PORT, 8, addr) // gateway only, never 0.0.0.0
    } catch (e: IOException) {
      throw BridgeException("Port $PROXY_PORT is busy: ${e.message}")
    }
    server = ss
    thread(name = "conntest", isDaemon = true) {
      while (!ss.isClosed) {
        val s = try { ss.accept() } catch (e: IOException) { break }
        s.use {
          try {
            it.soTimeout = 5000
            val head = readHead(it.getInputStream())
            val lines = head.lines()
            val reply = Conntest.reply(lines.first(), lines.drop(1))
            it.getOutputStream().apply { write(reply.raw.toByteArray(Charsets.ISO_8859_1)); flush() }
            sendEvent("onRequest", mapOf("host" to reply.host, "status" to reply.status, "line" to lines.first().take(200)))
          } catch (e: IOException) { // client went away; nothing to do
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
      Log.i(TAG, "awaitGateway #$i: $info")
      if (info?.groupFormed == true && info.isGroupOwner && info.groupOwnerAddress != null) return info.groupOwnerAddress
      delay(250)
    }
    return null
  }

  private fun reasonName(r: Int) = when (r) {
    WifiP2pManager.P2P_UNSUPPORTED -> "Wi-Fi Direct unsupported"
    WifiP2pManager.BUSY -> "busy"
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
