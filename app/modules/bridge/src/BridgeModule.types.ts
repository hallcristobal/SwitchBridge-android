export type ApInfo = { ssid: string; passphrase: string; gateway: string };

export type BridgeModuleEvents = {
  /** Every request the Switch made to the proxy port, with what we answered. */
  onRequest: (e: { host: string; status: number; line: string }) => void;
  /** AP torn down by the air-gap watchdog. */
  onStopped: (e: { reason: string }) => void;
};
