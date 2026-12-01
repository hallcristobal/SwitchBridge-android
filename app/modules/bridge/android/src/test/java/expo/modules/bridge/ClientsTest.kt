package expo.modules.bridge

import org.junit.Assert.assertEquals
import org.junit.Test

// Sample lines copied from a Pixel 9 Pro Fold (Android 16).
class ClientsTest {
  @Test fun tetheringClients() {
    val dump = """
      Client Information:
        {android.net.connectivity.android.net.ip.IpServer@865c869={/192.168.49.89=downstream: 962 (96:e6:e6:ed:ab:81), client: /192.168.49.89 (7c:bb:8a:d6:a9:19)}}
    """
    // The downstream (our own interface) MAC must not be mistaken for a client.
    assertEquals(mapOf("7c:bb:8a:d6:a9:19" to "192.168.49.89"), Clients.ipsFromTethering(dump))
  }

  @Test fun leaseHostnamesKeepLatestNonNull() {
    val dump = """
      [p2p-wlan0-0.DHCP.Repository] Offering new generated lease clientId: null, hwAddr: 7c:bb:8a:d6:a9:19, netAddr: 192.168.49.89/24, expTime: 476110728,hostname: null
      [p2p-wlan0-1.DHCP.Repository] DHCPREQUEST assignedLease null, reqAddr=192.168.49.231, sidSet=false: created/renewed lease clientId: 01326AD67AD823, hwAddr: 32:6a:d6:7a:d8:23, netAddr: 192.168.49.231/24, expTime: 476913062,hostname: OldName
      [p2p-wlan0-2.DHCP] Transmitting DhcpAckPacket with lease clientId: 01326AD67AD823, hwAddr: 32:6A:D6:7A:D8:23, netAddr: 192.168.49.231/24, expTime: 477503731,hostname: MacBookPro
    """
    assertEquals(mapOf("32:6a:d6:7a:d8:23" to "MacBookPro"), Clients.hostnamesFromLeases(dump))
  }
}
