import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { Provider } from '../../../common/enums/provider.enum';

export interface DeviceSummary {
  id: string;
  deviceId: string;
  deviceCategory: DeviceCategory;
  provider: Provider;
  userId?: string | null;
}
