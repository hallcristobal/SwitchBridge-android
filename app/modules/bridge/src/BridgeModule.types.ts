export type ApInfo = { ssid: string; passphrase: string; gateway: string };

export type LogCat = 'app' | 'http' | 'dns' | 'relay';
export type LogEntry = { cat: LogCat; msg: string; t: number };

export type NetKind = 'ims' | 'vpn' | 'cellular' | 'wifi' | 'ethernet' | 'bluetooth' | 'other';

export type Status = {
  airplane: boolean;
  wifiRadio: boolean;
  /** Every network except local-only Wi-Fi Direct groups. Any entry breaks the air gap. */
  networks: { id: string; kind: NetKind; suspended: boolean; iface: string | null }[];
  gapped: boolean;
  ap: {
    running: boolean;
    ssid: string;
    passphrase: string;
    gateway: string | null;
    proxyPort: number;
    proxyListening: boolean;
    clients: string[];
    conntestOk: boolean;
    /** Source IP of the latest proxy request: in practice the Switch. */
    lastClientIp: string | null;
    /** Latest proxy request ("METHOD target → status") and when (ms epoch, 0 = none). */
    lastRequest: string | null;
    lastRequestAt: number;
    stopReason: string | null;
  };
  /** upstream: "none", the nameserver dnsmasq reported, or null (unknown). */
  dns: { logAccess: boolean; upstream: string | null };
};

export type Client = { mac: string; ip: string | null; hostname: string | null; isSwitch: boolean };
/** dumpAccess: DUMP granted (needed for IPs/hostnames). */
export type ClientList = { dumpAccess: boolean; clients: Client[] };

export type BridgeModuleEvents = {
  onLog: (e: LogEntry) => void;
};
