package expo.modules.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ConntestTest {
  @Test fun proxyFormUrlAnswersOk() {
    val r = Conntest.reply("GET http://ctest.cdn.nintendo.net/ HTTP/1.1", listOf("Host: ctest.cdn.nintendo.net"))
    assertEquals(200, r.status)
    assertTrue(r.raw.contains("X-Organization: Nintendo") && r.raw.endsWith("\r\n\r\nok"))
  }

  @Test fun hostHeaderWithPortAndCase() {
    val r = Conntest.reply("GET / HTTP/1.1", listOf("HOST: Conntest.NintendoWifi.net:80"))
    assertEquals(200, r.status)
    assertTrue(r.raw.endsWith("This is test.html page</body></html>"))
  }

  @Test fun unknownHostAndConnectAre404() {
    assertEquals(404, Conntest.reply("GET http://example.com/ HTTP/1.1", emptyList()).status)
    assertEquals(404, Conntest.reply("CONNECT ctest.cdn.nintendo.net:443 HTTP/1.1", emptyList()).status)
  }

  @Test fun headHasNoBody() {
    assertTrue(Conntest.reply("HEAD http://ctest.cdn.nintendo.net/ HTTP/1.1", emptyList()).raw.endsWith("\r\n\r\n"))
  }
}
