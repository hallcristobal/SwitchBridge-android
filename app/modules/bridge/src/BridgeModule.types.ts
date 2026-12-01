export type ApInfo = { ssid: string; passphrase: string; gateway: string };

export type LogCat = 'app' | 'http' | 'dns';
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
    stopReason: string | null;
  };
  /** upstream: "none", the nameserver dnsmasq reported, or null (unknown). */
  dns: { logAccess: boolean; upstream: string | null };
};

export type BridgeModuleEvents = {
  onLog: (e: LogEntry) => void;
};
