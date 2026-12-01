import { NetKind } from '../modules/bridge';

// All user-facing text lives here. Logs (adb logcat / Logs tab) stay English on purpose.
// Style: Title Case for titles, labels, buttons and section headers (hekate style);
// sentence case for notes, hints and messages; setting names always capitalized
// the same way (Airplane Mode, Mobile Data, Wi-Fi Calling).
// ponytail: one plain English object, no i18n library. To translate, add another object
// typed `Strings` and choose it with expo-localization.

const en = {
  app: {
    title: 'SwitchBridge',
    airGapped: 'Air-Gapped',
    notAirGapped: 'Not Air-Gapped',
  },
  tabs: { ap: 'AP', payloads: 'Payloads', logs: 'Logs' },

  /** Network names, as used in sentences ("Turn off …", "… came up"). */
  net: {
    ims: 'Wi-Fi Calling',
    vpn: 'VPN',
    cellular: 'Mobile Data',
    wifi: 'Wi-Fi connection',
    ethernet: 'Ethernet',
    bluetooth: 'Bluetooth tethering',
    other: 'Unknown network',
  } satisfies Record<NetKind, string>,

  /** Header banner reasons. */
  gap: {
    airplaneOff: 'Airplane Mode is off',
    shuttingDown: (name: string) => `${name} (shutting down)`,
  },

  /** What to do before Start AP unlocks. */
  fix: {
    airplane: 'Turn on Airplane Mode',
    wifiOn: 'Turn on Wi-Fi (stay disconnected from networks)',
    wait: (name: string) => `Wait for ${name} to shut down (~2 min)`,
    net: {
      ims: 'Turn off Wi-Fi Calling',
      vpn: 'Disconnect the VPN',
      cellular: 'Turn off Mobile Data',
      wifi: 'Disconnect from the Wi-Fi network (keep Wi-Fi on)',
      ethernet: 'Unplug Ethernet',
      bluetooth: 'Turn off Bluetooth tethering',
      other: 'Disconnect the unknown network',
    } satisfies Record<NetKind, string>,
  },

  tile: {
    airplane: 'Airplane Mode',
    wifi: 'Wi-Fi',
    mobile: 'Mobile Data',
    wifiCalling: 'Wi-Fi Calling',
    vpn: 'VPN',
    other: 'Other Networks',
    dns: 'DNS Upstream',
    ap: 'Bridge AP',
  },
  value: {
    on: 'ON',
    off: 'OFF',
    none: 'NONE',
    ending: 'ENDING',
    connected: 'CONNECTED',
    found: 'FOUND',
    up: 'UP',
    set: 'SET',
    unknown: '?',
    pending: '…',
    na: '—',
  },
  note: {
    shuttingDown: 'Shutting down (~2 min)',
    breaksGap: 'Breaks the air gap',
    wifiReady: 'Wi-Fi enabled, not connected',
    wifiOff: 'Wi-Fi disabled, the AP needs it on',
    apStopped: 'AP stopped',
    grantLogs: 'Grant READ_LOGS to check',
    clients: (n: number) => `${n} ${n === 1 ? 'client' : 'clients'} ›`,
  },

  ap: {
    start: 'Start AP',
    stop: 'Stop AP',
    busy: '…',
    lockedA11y: (steps: string) => `Start AP is locked. ${steps}`,
    clientsHint: 'Shows connected clients',
    stoppedBecause: (reason: string) => `AP stopped: ${reason}`,
    permissionDenied: 'Permission denied. SwitchBridge needs Nearby Wi-Fi Devices to start the AP.',

    accessPoint: 'Access Point',
    status: 'Status',
    running: 'Running',
    stopped: 'Stopped',
    network: 'Network',
    password: 'Password',
    security: 'Security',
    proxy: 'Proxy',
    proxyValue: (addr: string, listening: boolean) => `${addr} (${listening ? 'listening' : 'NOT listening'})`,

    setup: 'Switch Setup (One-Time)',
    setupHint:
      'On the Switch: System Settings → Internet → Internet Settings → Manual Setup. Enter the network and ' +
      'password above, set security to WPA2-PSK, and turn the proxy on with the address above.',

    switch: 'Switch',
    clients: 'Clients',
    clientsValue: (n: number) => `${n} connected (tap for details ›)`,
    address: 'Address',
    addressValue: (ip: string, ago: string) => `${ip}, seen ${ago} ago`,
    noRequests: 'No requests yet',
    lastRequest: 'Last Request',
    httpCheck: 'HTTP Check',
    httpOk: 'Answered 200',
    httpUnused: 'Not used (Switch checks over HTTPS)',
    waiting: 'Waiting…',
  },

  /** Why the AP stopped on its own (native stopReason codes). */
  stop: {
    airplane_off: 'Airplane Mode was turned off',
    dns_upstream: 'the AP’s DNS got an upstream server',
    network: (name: string) => `${name} came up`,
  } as { network: (name: string) => string } & Record<string, string | ((name: string) => string)>,

  ago: (sec: number) => (sec < 60 ? `${sec}s` : `${Math.round(sec / 60)}m`),

  payloads: {
    target: 'Target',
    ipPlaceholder: 'Switch IP (192.168.49.x)',
    ipDetected: (ip: string) => `${ip} (detected)`,
    portPlaceholder: 'Port',
    ipA11y: 'Switch IP address',
    portA11y: 'Switch port',
    payload: 'Payload',
    choose: 'Choose File…',
    empty: 'No payloads yet. Chosen files are copied into the app and listed here.',
    sent: (when: string) => `Sent ${when}`,
    neverSent: 'Never sent',
    remove: (name: string) => `Remove ${name}`,
    send: 'Send',
    sendNamed: (name: string) => `Send ${name}`,
    sending: 'Sending…',
    startFirst: 'Start the AP to send.',
    log: 'Payload Log',
    logEmpty: 'Nothing sent yet.',
  },

  logs: {
    cat: { app: 'APP', http: 'HTTP', dns: 'DNS', relay: 'RELAY' },
    save: 'SAVE',
    clear: 'CLEAR',
    saved: (where: string) => `Saved to ${where}`,
    saveFailed: (why: string) => `Save failed: ${why}`,
    fileHeader: (date: string, cats: string) => `SwitchBridge log, saved ${date} (categories: ${cats})`,
  },

  clients: {
    title: 'AP Clients',
    close: 'Close',
    none: 'No clients connected.',
    switch: 'Switch',
    client: (i: number) => `Client ${i}`,
    hostname: 'Hostname',
    ip: 'IP',
    mac: 'MAC',
    noHostname: 'Not sent by device',
    noLease: 'No lease yet',
    na: '—',
    grantDump: 'IPs and hostnames need a one-time grant:',
  },

  size: (n: number) =>
    n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`,

  /** Native BridgeException codes → user-facing text (the English message is the fallback). */
  errors: {
    NO_WIFI_DIRECT: 'This phone does not support Wi-Fi Direct.',
    GROUP_CREATE_FAILED: 'Could not create the Wi-Fi group. Is Wi-Fi turned on?',
    GROUP_TIMEOUT: 'The Wi-Fi group did not come up. Try again.',
    PERMISSION_MISSING: 'The Nearby Wi-Fi Devices permission is missing.',
    AIRPLANE_OFF: 'Turn on Airplane Mode first, then turn Wi-Fi back on.',
    NETWORK_SHUTTING_DOWN: 'A network is still shutting down (~2 min). Try again shortly.',
    NETWORK_PRESENT: 'Turn off the other networks first.',
    PROXY_PORT_BUSY: 'Port 8080 is already in use on this phone.',
    LOG_SAVE_FAILED: 'Could not save the log file.',
    TARGET_NOT_AP: 'The Switch IP must be on the AP network (192.168.49.x).',
    TARGET_NOT_CLIENT: 'That address is not a client on the AP.',
    BAD_PORT: 'The port must be between 1 and 65535.',
    AP_NOT_RUNNING: 'Start the AP first.',
    PAYLOAD_MISSING: 'The payload file is missing or empty.',
    NOT_IMPLEMENTED: 'Sending is not implemented yet.',
  } as Record<string, string>,
};

export type Strings = typeof en;
export const t: Strings = en;

/** Translated text for a native stopReason code ("airplane_off", "network:vpn", …). */
export function stopReasonText(code: string): string {
  if (code.startsWith('network:')) return t.stop.network(t.net[code.slice(8) as NetKind] ?? code.slice(8));
  const v = t.stop[code];
  return typeof v === 'string' ? v : code;
}
