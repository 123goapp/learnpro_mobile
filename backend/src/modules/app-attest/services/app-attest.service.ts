import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { RedisService } from 'src/redis/redis.service';
import { WinstonLoggerService } from '@modules/logger/services/logger.service';
import { AppAttestKey } from '../entities/app-attest-key.entity';
import { decodeCbor } from '../utils/cbor.util';
import {
  AppAttestConfig,
  appAttestAppId,
  isAppAttestConfigured,
  loadAppAttestConfig,
  resolveRootCaPem,
} from '../app-attest.config';
import {
  extractNonceFromCert,
  leafPublicKeyPem,
  parseAuthenticatorData,
  sha256,
  verifyCertChainToRoot,
  verifyEs256,
} from '../utils/app-attest-crypto.util';

const CHALLENGE_PREFIX = 'app_attest:challenge:';

export interface AssertionVerifyResult {
  valid: boolean;
  reason?: string;
}

@Injectable()
export class AppAttestService {
  private readonly cfg: AppAttestConfig = loadAppAttestConfig();
  private readonly rootCaPem = resolveRootCaPem(process.env.APP_ATTEST_ROOT_CA_PEM);
  private readonly logger = new WinstonLoggerService();

  constructor(
    @InjectRepository(AppAttestKey)
    private readonly keyRepo: Repository<AppAttestKey>,
    private readonly redis: RedisService,
  ) {}

  getConfig(): AppAttestConfig {
    return this.cfg;
  }

  /** Cấp nonce 1-lần (Redis TTL). FE dùng cho register hoặc mỗi assertion. */
  async createChallenge(userId: string): Promise<{ challenge: string }> {
    const challenge = randomBytes(32).toString('base64');
    await this.redis.setCache(`${CHALLENGE_PREFIX}${challenge}`, userId, this.cfg.challengeTtlSec);
    return { challenge };
  }

  private async consumeChallenge(challengeB64: string, userId: string): Promise<boolean> {
    const key = `${CHALLENGE_PREFIX}${challengeB64}`;
    const owner = await this.redis.getCache<string>(key);
    if (!owner || owner !== userId) return false;
    await this.redis.clearCache(key).catch(() => undefined); // single-use (chống replay)
    return true;
  }

  /**
   * Đăng ký khóa: verify attestation (best-effort theo config: thiếu Team/Bundle/Root CA → log +
   * KHÔNG verify đầy đủ ở monitor; enforce thì bắt buộc) + lưu publicKey (trích từ leaf cert).
   */
  async register(
    userId: string,
    keyId: string,
    attestationB64: string,
    challengeB64: string,
  ): Promise<{ registered: boolean; verified: boolean }> {
    if (!(await this.consumeChallenge(challengeB64, userId))) {
      throw new BadRequestException('INVALID_OR_EXPIRED_CHALLENGE');
    }

    let att: Record<string, unknown>;
    try {
      att = decodeCbor(Buffer.from(attestationB64, 'base64')) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('MALFORMED_ATTESTATION');
    }
    const fmt = att?.fmt;
    const authData = att?.authData as Buffer;
    const x5c = ((att?.attStmt as Record<string, unknown>)?.x5c as Buffer[]) ?? [];
    if (fmt !== 'apple-appattest' || !Buffer.isBuffer(authData) || x5c.length === 0) {
      throw new BadRequestException('MALFORMED_ATTESTATION');
    }

    let publicKey: string;
    try {
      publicKey = leafPublicKeyPem(x5c[0]);
    } catch {
      throw new BadRequestException('INVALID_LEAF_CERT');
    }

    const reasons: string[] = [];
    const challenge = Buffer.from(challengeB64, 'base64');
    const expectedNonce = sha256(authData, sha256(challenge));
    const auth = parseAuthenticatorData(authData);

    if (isAppAttestConfigured(this.cfg)) {
      if (!auth.rpIdHash.equals(sha256(Buffer.from(appAttestAppId(this.cfg))))) {
        reasons.push('APP_ID_MISMATCH');
      }
      if (auth.signCount !== 0) reasons.push('NONZERO_INITIAL_COUNTER');
    } else {
      reasons.push('CONFIG_MISSING');
    }
    if (this.rootCaPem) {
      if (!verifyCertChainToRoot(x5c, this.rootCaPem)) reasons.push('CERT_CHAIN_INVALID');
      const certNonce = extractNonceFromCert(x5c[0]);
      if (!certNonce || !certNonce.equals(expectedNonce)) reasons.push('NONCE_MISMATCH');
    } else {
      reasons.push('ROOT_CA_MISSING');
    }

    const verified = reasons.length === 0;
    // Always-log (cả pass lẫn fail) để soi cert-chain/nonce/appId trên data live (phase validate).
    this.logger.log(
      `[APP-ATTEST-SHADOW] register user=${userId} key=${keyId.slice(0, 12)}… verified=${verified} reasons=[${reasons.join(',')}]`,
    );
    if (!verified && this.cfg.enforce) {
      throw new BadRequestException(`ATTESTATION_VERIFY_FAILED: ${reasons.join(',')}`);
    }

    await this.keyRepo.save(
      this.keyRepo.create({ keyId, userId, publicKey, signCount: '0', env: this.cfg.env }),
    );
    return { registered: true, verified };
  }

  /** Verify assertion 1 request. Trả {valid, reason} — KHÔNG throw (guard quyết monitor/enforce). */
  async verifyAssertion(
    userId: string,
    keyId: string,
    assertionB64: string,
    challengeB64: string,
  ): Promise<AssertionVerifyResult> {
    const rec = await this.keyRepo.findOne({ where: { keyId, userId } });
    if (!rec) return { valid: false, reason: 'KEY_NOT_REGISTERED' };
    if (!(await this.consumeChallenge(challengeB64, userId))) {
      return { valid: false, reason: 'INVALID_OR_EXPIRED_CHALLENGE' };
    }

    let asr: Record<string, unknown>;
    try {
      asr = decodeCbor(Buffer.from(assertionB64, 'base64')) as Record<string, unknown>;
    } catch {
      return { valid: false, reason: 'MALFORMED_ASSERTION' };
    }
    const signature = asr?.signature as Buffer;
    const authData = asr?.authenticatorData as Buffer;
    if (!Buffer.isBuffer(signature) || !Buffer.isBuffer(authData)) {
      return { valid: false, reason: 'MALFORMED_ASSERTION' };
    }

    const nonce = sha256(authData, sha256(Buffer.from(challengeB64, 'base64')));
    if (!verifyEs256(rec.publicKey, nonce, signature)) {
      return { valid: false, reason: 'SIGNATURE_INVALID' };
    }
    const auth = parseAuthenticatorData(authData);
    if (
      isAppAttestConfigured(this.cfg) &&
      !auth.rpIdHash.equals(sha256(Buffer.from(appAttestAppId(this.cfg))))
    ) {
      return { valid: false, reason: 'APP_ID_MISMATCH' };
    }
    if (auth.signCount <= Number(rec.signCount)) {
      return { valid: false, reason: 'COUNTER_NOT_INCREASING' };
    }
    rec.signCount = String(auth.signCount);
    await this.keyRepo.save(rec);
    return { valid: true };
  }

  /**
   * Phương án B (translate/speech-service): verify assertion 1 lần → cấp `attest_session_token`
   * HMAC (scope='attest', TTL `cfg.sessionTtlSec`) để 2 service verify CỤC BỘ (không gọi backend
   * mỗi request → 0 latency thêm). Ký bằng `sessionSecret` RIÊNG (HS256) → KHÔNG nhầm token auth
   * (RS256). FE hết hạn → tự re-verify (1 assertion) lấy token mới.
   */
  async issueSessionToken(
    userId: string,
    keyId: string,
    assertionB64: string,
    challengeB64: string,
  ): Promise<{ valid: boolean; reason?: string; token?: string; expiresIn?: number }> {
    if (!this.cfg.sessionSecret) return { valid: false, reason: 'SESSION_NOT_CONFIGURED' };
    const result = await this.verifyAssertion(userId, keyId, assertionB64, challengeB64);
    if (!result.valid) return { valid: false, reason: result.reason };
    const expiresIn = this.cfg.sessionTtlSec > 0 ? this.cfg.sessionTtlSec : 3600;
    const token = jwt.sign({ sub: userId, scope: 'attest' }, this.cfg.sessionSecret, {
      algorithm: 'HS256',
      expiresIn,
    });
    return { valid: true, token, expiresIn };
  }
}
