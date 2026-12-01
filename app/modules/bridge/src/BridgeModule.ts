import { NativeModule, requireNativeModule } from 'expo';

import { ApInfo, BridgeModuleEvents, LogEntry, Status } from './BridgeModule.types';

declare class BridgeModule extends NativeModule<BridgeModuleEvents> {
  startAp(): Promise<ApInfo>;
  stopAp(): Promise<void>;
  getStatus(): Promise<Status>;
  /** uri: file:// of a local copy. Validates the target (AP clients only); sending is still a stub. */
  sendPayload(uri: string, ip: string, port: number): Promise<void>;
  /** Last 500 log lines, oldest first. */
  getLogs(): LogEntry[];
}

export default requireNativeModule<BridgeModule>('BridgeModule');
