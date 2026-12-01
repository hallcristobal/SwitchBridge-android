# SwitchBridge (Android)

An Android app that turns your phone into an **air-gapped Wi-Fi access point for a Nintendo Switch**, the job the [CivSwitch Pico 2 W Serial Bridge](https://github.com/favas0/CivSwitch-Pico2W-SerialBridge) does with a Raspberry Pi Pico 2 W, but with no extra hardware and no PC.

The Switch joins the phone's network, believes it's online, and can receive [CivSwitch](https://github.com/Gezine/CivSwitch) payloads from the phone. The network has no internet access in or out, and the app enforces that.

> **Status:** the AP, the air-gap enforcement, the connectivity-check responder, the client list and logging all work and have been tested with a Switch. **Sending payloads is still a stub.** The Payloads tab picks and stores files and validates the target, but `sendPayload` doesn't transmit yet. See [TODO.md](TODO.md).

## How it works

| Pico 2 W bridge | This app |
|---|---|
| Open AP `Switch2Bridge`, 192.168.4.1 | Wi-Fi Direct group `DIRECT-SB-SwitchBridge`, WPA2-PSK, 192.168.49.1 (fixed name, per-install password) |
| Catch-all DNS (53) + fake Nintendo connectivity check on port 80 | Apps can't bind 53/80 without root, so the Switch's **proxy** is set to `192.168.49.1:8080` and the app answers the connectivity check there |
| PC sends payloads over USB serial | Payloads are picked on the phone and sent over TCP to the CivSwitch loader (port 9026) *(planned)* |

### The air gap

Without root, an app can't control the phone's routing, and some Android builds route Wi-Fi Direct clients out through the phone's own connection. So the app guarantees the air gap the only way that holds on every device: **the phone itself has no connection at all**.

- **Start AP is locked** until Airplane Mode is on, Wi-Fi is on but not joined to any network, and no other network exists (mobile data, Wi-Fi Calling, VPN, Ethernet, Bluetooth tethering, including ones still shutting down). The app lists exactly what to fix.
- **While the AP runs,** it stops immediately if any network appears, Airplane Mode is turned off, or Android's DNS server for the AP reports an upstream nameserver.
- **The proxy responder** listens only on the AP's own address and never connects out. Requests for other hosts get `404`, and HTTPS tunnels (`CONNECT`) are refused.

The Switch still reports "connected", even though its HTTPS connectivity check is refused.

## Requirements

- **An Android 10+ phone** with Wi-Fi Direct. Developed and tested on a Pixel 9 Pro Fold running Android 16, in both folded and unfolded modes.
- **A Switch running CivSwitch's Remote JS Loader**, for payloads.
- **For building:** Node, JDK 17, and the Android SDK (platform `android-37.0`, build-tools 37.0.0, NDK 27.1.12297006).

## Build and run

```sh
cd app
npm install
npx expo run:android          # builds, installs and starts Metro (phone connected via USB debugging)
```

Optional developer permissions (granted once over adb, and they survive reinstalls):

```sh
# DNS log, and the "DNS Upstream" check
adb shell pm grant dev.switchbridge.app android.permission.READ_LOGS
# Client IPs and hostnames in the client list
adb shell pm grant dev.switchbridge.app android.permission.DUMP
```

## Using it

1. On the phone: turn on **Airplane Mode**, then turn **Wi-Fi** back on without joining a network.
2. Open SwitchBridge and tap **Start AP** once every status shows a green ✓.
3. On the Switch, once: **System Settings → Internet → Internet Settings → Manual Setup**.
   - Network name: `DIRECT-SB-SwitchBridge`
   - Security: **WPA2-PSK**
   - Password: the one shown in the app
   - Proxy: **On**, server `192.168.49.1`, port `8080`
4. The **AP** tab shows the Switch as a client. Tap the client count for each device's IP, MAC and hostname, which helps when a PC is also connected for FTP or SSH.
5. **Logs** shows app, proxy (HTTP), DNS and relay activity. **SAVE** writes it to `Download/SwitchBridge/`.

## Project layout

```
app/                      Expo (React Native) app, Android only
  App.tsx                 shell: header, air-gap banner, tabs, status polling
  src/                    screens (AP, Payloads, Logs), theme (ui.tsx), strings (i18n.ts)
  modules/bridge/         local Expo module (Kotlin): AP, air gap, responder, relay
pico/                     the original Pico 2 W firmware this app is based on (reference)
TODO.md                   what's next
```

Developer notes, including the Android quirks found along the way, are in [app/AGENTS.md](app/AGENTS.md).

## Credits

- **[CivSwitch Pico 2 W Serial Bridge](https://github.com/favas0/CivSwitch-Pico2W-SerialBridge)** by **favas0** (MIT). This app is an Android port of that bridge: its AP design, connectivity-check responses and payload relay. Its firmware is kept in `pico/` for reference.
- **[CivSwitch-SerialBridge](https://github.com/jackspence7/CivSwitch-SerialBridge)** by **Jack Spence (@jackspence7)** (MIT). The original bridge, which the Pico version ports.
- **[CivSwitch](https://github.com/Gezine/CivSwitch)** by **Gezine**. The Remote JS Loader that runs on the console and receives payloads.
- **Connectivity-check responses:** adapted from **90DNS** by Thesola10 (GPL-2.0-or-later) via **fernando-granco/switch2-homebrew** (MIT), as attributed by the Pico bridge. Per the Pico bridge's notices, both upstream repositories were unavailable when it last checked, so this provenance is as stated there.
- **UI style:** modeled on **[hekate](https://github.com/CTCaer/hekate)** by CTCaer. The color values were taken from its theme; no hekate code is included.
- **Fonts:** [Inter](https://rsms.me/inter/) (SIL Open Font License) and [Ubuntu Mono](https://design.ubuntu.com/font) (Ubuntu Font Licence), via `@expo-google-fonts`. Icons: Font Awesome via `@expo/vector-icons`.

## License

This project doesn't have a license file yet ([TODO.md](TODO.md)). Third-party code keeps its own terms.
- The connectivity-check host table (`Conntest.kt`) descends from GPL-2.0-or-later code.
- The relay design comes from the MIT-licensed bridges above.

Nintendo Switch is a trademark of Nintendo. This project isn't affiliated with or endorsed by Nintendo.
