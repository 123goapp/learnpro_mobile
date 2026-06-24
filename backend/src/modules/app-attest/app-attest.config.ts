/**
 * 2026-06-23 — Cấu hình Apple App Attest (mục 3 security audit — chống client giả gọi API).
 * Tất cả qua ENV để anh điền Team ID/Bundle ID + bật enforce mà KHÔNG sửa code.
 */
export interface AppAttestConfig {
  /** Apple Developer Team ID (vd "ABCDE12345"). */
  teamId: string;
  /** Bundle ID app iOS (vd "com.linaoi.app"). */
  bundleId: string;
  /** Môi trường App Attest: 'development' (TestFlight/dev) | 'production' (App Store). */
  env: 'development' | 'production';
  /** false = MONITOR (chỉ log, không chặn); true = ENFORCE (401 nếu thiếu/sai assertion). */
  enforce: boolean;
  /** TTL nonce challenge (giây). */
  challengeTtlSec: number;
  /** Tiền tố path được guard bảo vệ (route AI tốn tiền). */
  protectedPathPrefixes: string[];
  /**
   * Secret HMAC ký `attest_session_token` cho translate/speech-service (phương án B —
   * verify assertion 1 lần → cấp token ngắn hạn, tránh assertion mỗi call vì latency).
   * RIÊNG với JWT_PRIVATE_KEY của auth → token này KHÔNG dùng được làm token đăng nhập.
   * Rỗng = chưa bật (issueSessionToken trả SESSION_NOT_CONFIGURED, 2 service fail-open).
   */
  sessionSecret: string;
  /** TTL của `attest_session_token` (giây). Mặc định 3600 = 60'. */
  sessionTtlSec: number;
}

export function loadAppAttestConfig(): AppAttestConfig {
  return {
    teamId: (process.env.APP_ATTEST_TEAM_ID ?? '').trim(),
    bundleId: (process.env.APP_ATTEST_BUNDLE_ID ?? '').trim(),
    env:
      (process.env.APP_ATTEST_ENV ?? '').trim() === 'production'
        ? 'production'
        : 'development',
    enforce: process.env.APP_ATTEST_ENFORCE === 'true',
    challengeTtlSec: Number(process.env.APP_ATTEST_CHALLENGE_TTL_SEC ?? 300),
    protectedPathPrefixes: (
      process.env.APP_ATTEST_PROTECTED_PREFIXES ??
      '/learn-pro/v1/token-livekit,/learn-pro/v1/evaluation,/learn-pro/v1/chat-roleplay-livekit'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    sessionSecret: (process.env.ATTEST_SESSION_SECRET ?? '').trim(),
    sessionTtlSec: Number(process.env.ATTEST_SESSION_TTL_SEC ?? 3600),
  };
}

/** appId Apple kiểm trong attestation = `<TeamID>.<BundleID>`. */
export function appAttestAppId(cfg: AppAttestConfig): string {
  return `${cfg.teamId}.${cfg.bundleId}`;
}

/** Có cấu hình đủ để verify thật không (thiếu Team/Bundle → coi như chưa bật, fail-open). */
export function isAppAttestConfigured(cfg: AppAttestConfig): boolean {
  return cfg.teamId.length > 0 && cfg.bundleId.length > 0;
}

/**
 * Apple App Attest Root CA từ env `APP_ATTEST_ROOT_CA_PEM`: chấp nhận raw PEM (có `-----BEGIN`,
 * tự thay `\n` literal) HOẶC base64 1-dòng (hợp env_file — mirror pattern JWT_PRIVATE_KEY của dự án).
 * Trả '' khi rỗng/decode lỗi → cert-chain check bị bỏ qua (monitor log ROOT_CA_MISSING).
 */
export function resolveRootCaPem(raw: string | undefined): string {
  const v = (raw ?? '').trim();
  if (!v) return '';
  if (v.includes('BEGIN CERTIFICATE')) return v.replace(/\\n/g, '\n');
  try {
    return Buffer.from(v, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}
