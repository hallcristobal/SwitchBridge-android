package expo.modules.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class RelayTest {
  @Test fun acceptsApClient() = assertEquals(null, Relay.validateTarget(" 192.168.49.89 ", 5000))

  @Test fun rejectsOutsideAp() {
    assertNotNull(Relay.validateTarget("1.1.1.1", 80))
    assertNotNull(Relay.validateTarget("192.168.4.1", 80)) // the Pico's subnet
    assertNotNull(Relay.validateTarget("192.168.49.1.evil", 80))
    assertNotNull(Relay.validateTarget("switch.local", 80))
  }

  @Test fun rejectsGatewayBroadcastAndBadPorts() {
    assertNotNull(Relay.validateTarget("192.168.49.1", 80))
    assertNotNull(Relay.validateTarget("192.168.49.255", 80))
    assertNotNull(Relay.validateTarget("192.168.49.999", 80))
    assertNotNull(Relay.validateTarget("192.168.49.89", 0))
    assertNotNull(Relay.validateTarget("192.168.49.89", 65536))
  }
}
