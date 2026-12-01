package expo.modules.bridge

// Nintendo connectivity-check responses, ported from handleHttp() in
// pico/pico2w-bridge.ino. Adapted from 90DNS (GPL-2.0-or-later) via
// fernando-granco/switch2-homebrew (MIT).
object Conntest {
  private const val LEGACY_HOST = "conntest.nintendowifi.net"
  private const val LEGACY_BODY =
    "<html><head><title>HTML Page</title></head><body>This is test.html page</body></html>"
  private val OK_HOSTS = setOf(
    "ctest.cdn.nintendo.net",
    "ctest.p01.ctest.srv.nintendo.net",
    "ctest-dl-lp1.cdn.nintendo.net",
    "ctest-ul-lp1.cdn.nintendo.net",
    "api.p01.lp1.ctest.srv.nintendo.net",
    "api-ipv6.p01.lp1.ctest.srv.nintendo.net",
  )

  data class Reply(val host: String, val status: Int, val raw: String)

  /** Request line + headers (no body) in, full HTTP response out. Never forwards anything. */
  fun reply(requestLine: String, headers: List<String>): Reply {
    val parts = requestLine.split(' ')
    val method = parts.getOrElse(0) { "" }
    val target = parts.getOrElse(1) { "" }
    // Proxy form carries the host in the URL; fall back to the Host header.
    var host = if (target.startsWith("http://", ignoreCase = true)) {
      target.substring(7).substringBefore('/')
    } else {
      headers.firstOrNull { it.startsWith("host:", ignoreCase = true) }?.substring(5)?.trim() ?: ""
    }
    host = host.substringBefore(':').lowercase()

    // CONNECT (HTTPS tunnel) is always refused: this is not a real proxy.
    val body = when {
      method != "GET" && method != "HEAD" -> null
      host == LEGACY_HOST -> LEGACY_BODY
      host in OK_HOSTS -> "ok"
      else -> null
    }
    if (body == null) {
      return Reply(host, 404, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
    }
    val type = if (host == LEGACY_HOST) "text/html" else "text/plain"
    val head = "HTTP/1.1 200 OK\r\nContent-Type: $type\r\nCache-Control: no-store\r\n" +
      "X-Organization: Nintendo\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n"
    return Reply(host, 200, if (method == "HEAD") head else head + body)
  }
}
