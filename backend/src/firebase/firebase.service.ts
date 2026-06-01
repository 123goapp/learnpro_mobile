import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import admin from 'firebase-admin';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';

@Injectable()
export class FirebaseService {
  private app: admin.app.App;
  private readonly logger = new WinstonLoggerService();

  constructor(private readonly configService: ConfigService) {
    const serviceAccountBase64 = this.configService.get<string>('FIREBASE_SERVICE_ACCOUNT_BASE64');
    if (!serviceAccountBase64) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 is missing');
    }

    const serviceAccount = JSON.parse(
      Buffer.from(serviceAccountBase64, 'base64').toString('utf-8'),
    ) as admin.ServiceAccount;

    if (!admin.apps.length) {
      this.app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    } else {
      this.app = admin.app();
    }
  }

  async verifyIdToken(idToken: string) {
    try {
      return await admin.auth().verifyIdToken(idToken, true);
    } catch (error) {
      throw new UnauthorizedException('INVALID_FIREBASE_TOKEN');
    }
  }

  async sendSilentLogout(pushToken: string, sessionId: string) {
    this.logger.debug(
      `[Firebase] sendSilentLogout called with pushToken=${pushToken} sessionId=${sessionId}`,
    );
    if (!pushToken) {
      return;
    }

    const disableFirebase =
      this.configService.get<string>('FIREBASE_DISABLE') === 'true' ||
      this.configService.get<string>('NODE_ENV') !== 'prod';
    if (disableFirebase) {
      return;
    }

    try {
      await admin.messaging().send({
        token: pushToken,
        data: {
          action: 'LOGOUT',
          sessionId,
          reason: 'NEW_LOGIN_ELSEWHERE',
        },
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`[Firebase] sendSilentLogout failed: ${message}`);
    }
  }
}
