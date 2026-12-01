package expo.modules.bridge

// Payload relay to the Switch (port of relayPayload() in pico/pico2w-bridge.ino).
object Relay {
  /** (error code, English message) for a bad target, or null if ok. Only AP clients are reachable (air gap). */
  fun validateTarget(ip: String, port: Int): Pair<String, String>? {
    val host = Regex("""^192\.168\.49\.(\d{1,3})$""").matchEntire(ip.trim())?.groupValues?.get(1)?.toInt()
      ?: return "TARGET_NOT_AP" to "Switch IP must be on the AP network (192.168.49.x)"
    if (host !in 2..254) return "TARGET_NOT_CLIENT" to "192.168.49.$host is not a client address"
    if (port !in 1..65535) return "BAD_PORT" to "Port must be 1–65535"
    return null
  }
}
