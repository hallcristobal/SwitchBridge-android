# TODO

## Next
- [ ] **Implement `sendPayload`** (`BridgeModule.kt`; the UI and validation are done):
  - [ ] Connect with an 8 s timeout, write, `shutdownOutput()` (half-close, like `PicoBridgeClient::shutdownWrite`), read until EOF with a 120 s timeout for the first byte and 5 s after. Log each step and the response under `relay`.
  - [ ] Run it off the JS thread (a `Coroutine` with `Dispatchers.IO`), and stream progress/response lines as `relay` log events.
  - [ ] Keep the screen awake during a send (`expo-keep-awake`).
  - [ ] Default the port to **9026** (CivSwitch's Remote JS Loader, per the Pico bridge README).
  - [ ] Test without a Switch: `nc -l 9000 > out.bin` on a laptop joined to the AP, then compare checksums.

## Later
- [ ] Licensing: add `LICENSE` / `THIRD_PARTY_NOTICES.md`. The conntest table comes from 90DNS (GPL-2.0-or-later) via switch2-homebrew (MIT), and the relay ports CivSwitch-SerialBridge. The `.ino` header references both files, but neither exists in the repo.
- [ ] Decide whether `pico/` gets committed (it's untracked).
- [ ] Release build and signing (currently debug builds only, loaded from Metro).
- [ ] Optional foreground service if sends need to survive screen-off (the AP is meant to die with the app).

## Done
- [x] Fold layout: 2 columns unfolded and 1 folded, stable across fold/unfold (checked with simulated device states).
- [x] Logs tab: SAVE writes the visible log to `Download/SwitchBridge/`.
- [x] Client list popup (MAC/IP/hostname via the DUMP grant), with the Switch identified.
- [x] hekate (Nyx) theme: exact colors from hekate's source, Inter and Ubuntu Mono fonts, FontAwesome icons.
- [x] Folded (cover screen) and unfolded layouts: safe-area insets, all three tabs checked on the cover screen.
- [x] Remember the last target IP/port (`target.json`, verified across force-stop).
- [x] AP tab shows when the Switch was last seen and its last request (the old "Conn. test" waited for an HTTP check this Switch never makes).
- [x] Tabs: AP / Payloads / Logs; payload picker that copies files into the app (checksum verified), recent payloads, send stub with target validation.

## Known / accepted
- The Switch sends its HTTPS conntest (`CONNECT api.hac.lp1.ctest.srv.nintendo.net:443`) through the proxy, and we refuse it (404). The Switch still reports connected. Faking it would need Nintendo's TLS certificate, so it's not possible.
- The DNS log shows dnsmasq lifecycle and upstream state only. Individual DNS queries aren't logged (that would need root).
- Start is refused for ~1.5–2.5 min after airplane mode or leaving Wi-Fi, while suspended networks wind down. This is intentional.
