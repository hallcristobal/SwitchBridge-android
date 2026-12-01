import { NativeModule, requireNativeModule } from 'expo';

import { ApInfo, BridgeModuleEvents, LogEntry, Status } from './BridgeModule.types';

declare class BridgeModule extends NativeModule<BridgeModuleEvents> {
  startAp(): Promise<ApInfo>;
  stopAp(): Promise<void>;
  getStatus(): Promise<Status>;
  /** Last 500 log lines, oldest first. */
  getLogs(): LogEntry[];
}

export default requireNativeModule<BridgeModule>('BridgeModule');
