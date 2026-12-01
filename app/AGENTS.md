# SwitchBridge (Android)

Android port of `../pico/pico2w-bridge.ino`: the phone hosts an **air-gapped** Wi-Fi AP that a Nintendo Switch joins. The app fakes the Switch's connectivity check and (planned) relays payloads to it. Android only; iOS has no API for hosting an AP.

## The one rule: the air gap

The AP must never have a path to the internet, in or out. Without root an app can't control routing/NAT, and some OEMs NAT Wi-Fi Direct clients to the phone's upstream. So the guarantee is **the phone has no upstream at all**:

- `startAp` refuses unless airplane mode is on and `ConnectivityManager.allNetworks` holds nothing except local-only Wi-Fi Direct (`p2p-*`, no `INTERNET`) groups. Suspended networks still count.
- While running, a network callback, an airplane-mode receiver, and the dnsmasq log (`using nameserver`) each stop the AP immediately.
- The proxy responder binds the group gateway only and never connects out.

Never weaken these, never bind `0.0.0.0`, never add outbound connections, never treat a network as harmless just because it's suspended or voice-only. If a check gets in the way, make its message clearer, not the check looser.

## Layout

- `App.tsx`: the shell. Polls `getStatus()` every 1 s, collects `onLog` events (seeded from native `getLogs()`), shows the air-gap banner on every tab, and draws a state-driven bottom tab bar (AP / Payloads / Logs). No router. All tabs stay mounted (`display: none`) so input survives switching.
- `src/ApScreen.tsx`: status tiles, Start/Stop, AP details. Columns come from `useWindowDimensions().width >= 600` (2 unfolded, 1 folded), and tile widths are computed from the grid's measured `onLayout` width. **Don't use percentage `flexBasis` for the grid:** it was resolved once and went stale across fold/unfold (4 columns, or 1).
- `src/ClientsModal.tsx`: tap "Bridge AP" or "Clients" to open it. Lists each client's MAC, IP and hostname, refreshed every 2 s.
- `src/PayloadsScreen.tsx`: target IP (defaults to the Switch IP seen by the proxy) and port, file picker, recent payloads, Send, and the `relay` log.
- `src/LogsScreen.tsx`: the full log with app/http/dns/relay filters.
- `src/payloads.ts`: picked files are **copied** into `Paths.document/payloads/` (picker URIs can lose permission after a restart), with recents in `recent-payloads.json` (max 10).
- `src/ui.tsx`: the **hekate (Nyx) theme** and shared components (`Button`, `Chip`, `Input`, `Row`, `Section`, `Icon`, log rendering). `errMsg()` strips Expo's "Call to function … rejected" wrapper.
  - The colors are copied from hekate's `lv_theme_hekate.{c,h}` and `gui.c`, with each source cited in the comments. Use `color.*` and `font.*` only; never write a hex value or font family directly in a screen.
  - Fonts: Inter (hekate's Inter UI) for the interface and Ubuntu Mono for data and logs, both loaded with `useFonts` in `App.tsx`. Icons are FontAwesome 4 (`@expo/vector-icons`), which matches hekate's symbol font.
  - Look: background `#2D2D2D`; light-grey rules under the header and above the tabs; values in turquoise/yellow/red by state; cyan `Section:` headers; buttons are `#3D3D3D` slabs that get a teal border and turquoise text when pressed.
- `modules/bridge/`: a local Expo module; all the native code lives here.
  - `android/.../BridgeModule.kt`: Wi-Fi Direct group, air-gap check, watchdogs, status, port 8080 responder, dnsmasq log reader.
  - `android/.../Conntest.kt`: a pure function holding the Nintendo conntest host table (ported from `handleHttp()`). Unit-tested in `android/src/test/`.
  - `android/.../Clients.kt`: parses `dumpsys tethering` (current IP↔MAC) and `dumpsys network_stack` (DHCP leases → hostname). Unit-tested on real lines. Needs the adb-granted **`DUMP`** permission; without it, only MACs (from `WifiP2pGroup`) and the Switch's proxy IP are shown. The Switch sends no DHCP hostname.
  - `saveLog` writes to `Download/SwitchBridge/` through MediaStore (no permission needed).
  - `android/.../Relay.kt`: payload relay. `validateTarget` only allows `192.168.49.2–254` (air gap) and is unit-tested. `sendPayload` in the module is currently a **stub**: it validates, logs `relay would send …`, then throws "not implemented".
  - `src/BridgeModule.types.ts`: the JS-facing types (`Status`, `LogEntry`).

## How it works (non-obvious facts, verified on a Pixel 9 Pro Fold, Android 16)

- **AP:** `WifiP2pManager.createGroup` with a fixed SSID `DIRECT-SB-SwitchBridge` (the `DIRECT-xy` prefix is mandatory), WPA2-PSK, and a per-install passphrase in SharedPreferences. Gateway `192.168.49.1`.
- **No DNS/HTTP on 53/80** (unprivileged). The Switch is set to proxy `192.168.49.1:8080`. Android's own dnsmasq serves DNS and logs `no upstream servers configured`.
- **Group-formation quirk:** `requestConnectionInfo` briefly reports `groupFormed=true, isGroupOwner=true` with a **null address**. Wait for the address.
- **The group is a `LOCAL_NETWORK` network:** it shows up in `allNetworks` (filtered out by `p2p-` iface + no `INTERNET`). A group left over from a failed start blocks the next one, so failures must *await* `removeGroup`.
- **Lingering networks:** after airplane mode or leaving Wi-Fi, mobile data / Wi-Fi Calling (IMS, `TRANSPORT_CELLULAR`) linger **SUSPENDED for ~1.5–2.5 min**. Start is refused meanwhile, by design.
- **Restricted networks (IMS) don't reach app network callbacks**, but do show in `allNetworks`. That's why the UI polls status.
- **The Switch's checks:** with the proxy set, it mostly sends `CONNECT api.hac.lp1.ctest.srv.nintendo.net:443` (refused with 404), yet still reports connected.

## Build, run, debug

Env: JDK 17 (`JAVA_HOME=/usr/lib/jvm/java-17-openjdk`), `ANDROID_HOME=$HOME/Android/Sdk` (platform `android-37.0`, build-tools 37.0.0, NDK 27.1.12297006).

```bash
npx tsc --noEmit                         # typecheck (no lint configured)
npx expo run:android                     # build + install + Metro
# Native-only rebuild without the CLI:
cd android && ./gradlew app:assembleDebug -x lint -x test -PreactNativeArchitectures=arm64-v8a
./gradlew :bridge:testDebugUnitTest      # Conntest tests
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb logcat -s SwitchBridge               # app log (same lines as the in-app log)
adb shell pm grant dev.switchbridge.app android.permission.READ_LOGS   # enables the DNS log; survives reinstalls
adb shell pm grant dev.switchbridge.app android.permission.DUMP        # enables client IPs/hostnames
adb shell cmd device_state state 2|0|reset   # simulate unfold/fold on the Fold for layout testing
```

- `npx expo prebuild` regenerates `android/`. Never edit `android/` by hand.
- After adding a library with C++ codegen, the first build can fail with missing `react/renderer/components/<lib>/*.h`. Build once **without** `--configure-on-demand` (which `expo run:android` passes).
- The Fold has two displays, so `adb exec-out screencap -p` needs `-d <id>`. Get the ids from `adb shell dumpsys SurfaceFlinger --display-id`.
- Use `useSafeAreaInsets()` for padding. Insets differ between the folded and unfolded screens, so never hard-code status/nav bar heights.

## Expo has changed: don't trust your training data

Expo ships breaking changes every SDK release. Before touching an Expo/RN API, check the `expo` major version in `package.json` and read `https://docs.expo.dev/versions/v<major>.0.0/` (index with corrections: https://docs.expo.dev/llms.txt). Add packages with `npx expo install <pkg>`. Prefer Expo modules over third-party libraries.
