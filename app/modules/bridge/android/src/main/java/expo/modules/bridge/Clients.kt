package expo.modules.bridge

// Parsers for `dumpsys` output (read with the adb-granted DUMP permission).
// Android has no app API mapping AP clients to IPs/hostnames; these dumps do.
object Clients {
  private val TETHER_CLIENT = Regex("""client: /([0-9.]+) \(([0-9a-fA-F:]{17})\)""")
  private val LEASE = Regex("""hwAddr: ([0-9a-fA-F:]{17}), netAddr: [0-9.]+/\d+, expTime: -?\d+,hostname: ([^\s,]+)""")

  /** Currently connected clients from `dumpsys tethering`: MAC → IPv4. */
  fun ipsFromTethering(dump: String): Map<String, String> =
    TETHER_CLIENT.findAll(dump).associate { it.groupValues[2].lowercase() to it.groupValues[1] }

  /** DHCP lease history from `dumpsys network_stack`: MAC → latest non-null hostname. */
  fun hostnamesFromLeases(dump: String): Map<String, String> {
    val out = mutableMapOf<String, String>()
    for (m in LEASE.findAll(dump)) {
      val name = m.groupValues[2]
      if (name != "null") out[m.groupValues[1].lowercase()] = name
    }
    return out
  }
}
