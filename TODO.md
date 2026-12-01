# TODO

## Next
- [ ] **Folded mode:** check the UI on the Fold's cover screen (insets, tile grid, log height).
- [ ] **Send a payload** (plan step 3):
  - [ ] `sendPayload(uri, ip, port)` in `BridgeModule.kt`: read through the ContentResolver, connect with an 8 s timeout, write, `shutdownOutput()` (half-close, like `PicoBridgeClient::shutdownWrite`), read until EOF with a 120 s timeout for the first byte and 5 s after.
  - [ ] Only allow targets inside `192.168.49.0/24` (air gap).
  - [ ] UI: file picker (`expo-document-picker`), Switch IP and port, Send, and the response shown in the log (new `relay` category).
  - [ ] Prefill the Switch IP from the HTTP log's source IP (the Switch's requests reveal it, e.g. `192.168.49.89`).
  - [ ] Keep the screen awake during a send (`expo-keep-awake`).
  - [ ] Test without a Switch: `nc -l 9000 > out.bin` on a laptop joined to the AP.

## Later
- [ ] Remember the last IP/port/file between runs.
- [ ] Licensing: add `LICENSE` / `THIRD_PARTY_NOTICES.md`. The conntest table comes from 90DNS (GPL-2.0-or-later) via switch2-homebrew (MIT), and the relay ports CivSwitch-SerialBridge. The `.ino` header references both files, but neither exists in the repo.
- [ ] Decide whether `pico/` gets committed (it's untracked).
- [ ] Release build and signing (currently debug builds only, loaded from Metro).
- [ ] Optional foreground service if sends need to survive screen-off (the AP is meant to die with the app).

## Known / accepted
- The Switch sends its HTTPS conntest (`CONNECT api.hac.lp1.ctest.srv.nintendo.net:443`) through the proxy, and we refuse it (404). The Switch still reports connected. Faking it would need Nintendo's TLS certificate, so it's not possible.
- The DNS log shows dnsmasq lifecycle and upstream state only. Individual DNS queries aren't logged (that would need root).
- Start is refused for ~1.5–2.5 min after airplane mode or leaving Wi-Fi, while suspended networks wind down. This is intentional.
