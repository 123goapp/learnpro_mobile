import { DeviceCategory } from '../../../common/enums/device-category.enum';

export interface SessionCache {
  sessionId: string;
  deviceId: string;
  pushToken?: string;
}

export interface RefreshCache {
  familyId: string;
  version: number;
  userId: string;
  deviceCategory: DeviceCategory;
}

export interface TokenPayload {
  sub: string;
  sessionId: string;
  deviceCategory: DeviceCategory;
}

export interface RefreshTokenPayload extends TokenPayload {
  familyId: string;
  version: number;
}
