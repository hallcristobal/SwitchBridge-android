import { NativeModule, requireNativeModule } from 'expo';

import { ApInfo, BridgeModuleEvents } from './BridgeModule.types';

declare class BridgeModule extends NativeModule<BridgeModuleEvents> {
  startAp(): Promise<ApInfo>;
  stopAp(): Promise<void>;
}

export default requireNativeModule<BridgeModule>('BridgeModule');
