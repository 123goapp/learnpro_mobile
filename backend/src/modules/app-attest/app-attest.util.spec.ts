/**
 * 2026-06-23 — App Attest (mục 3): test các phần KHÔNG cần real-device (CBOR decoder, crypto helper,
 * config). Verify attestation/assertion end-to-end cần real-device test vectors (FE + máy thật) TRƯỚC
 * khi enforce — monitor mode không chặn nên an toàn deploy trước.
 */
import { createSign, generateKeyPairSync } from 'crypto';
import { decodeCbor } from './utils/cbor.util';
import {
  parseAuthenticatorData,
  sha256,
  verifyEs256,
} from './utils/app-attest-crypto.util';
import {
  appAttestAppId,
  isAppAttestConfigured,
  loadAppAttestConfig,
  resolveRootCaPem,
} from './app-attest.config';

describe('App Attest — CBOR decoder tối giản', () => {
  it('uint / text / byte-string / array / map', () => {
    expect(decodeCbor(Buffer.from([0x01]))).toBe(1);
    expect(decodeCbor(Buffer.from([0x63, 0x61, 0x62, 0x63]))).toBe('abc'); // "abc"
    expect(decodeCbor(Buffer.from([0x42, 0xaa, 0xbb]))).toEqual(Buffer.from([0xaa, 0xbb]));
    expect(decodeCbor(Buffer.from([0x82, 0x01, 0x02]))).toEqual([1, 2]); // [1,2]
    expect(decodeCbor(Buffer.from([0xa1, 0x61, 0x61, 0x01]))).toEqual({ a: 1 }); // {a:1}
  });

  it('shape giống assertion {signature, authenticatorData} (map 2 byte-string)', () => {
    // a2 (map 2) | "signature"(69 ...) -> bytes(2) | "authenticatorData"(...) -> bytes(1)
    const buf = Buffer.from([
      0xa2,
      0x69, 0x73, 0x69, 0x67, 0x6e, 0x61, 0x74, 0x75, 0x72, 0x65, // "signature"
      0x42, 0x01, 0x02, // bytes [01 02]
      0x71, 0x61, 0x75, 0x74, 0x68, 0x65, 0x6e, 0x74, 0x69, 0x63, 0x61, 0x74, 0x6f, 0x72, 0x44, 0x61, 0x74, 0x61, // "authenticatorData"
      0x41, 0xff, // bytes [ff]
    ]);
    const out = decodeCbor(buf) as Record<string, Buffer>;
    expect(out.signature).toEqual(Buffer.from([0x01, 0x02]));
    expect(out.authenticatorData).toEqual(Buffer.from([0xff]));
  });
});

describe('App Attest — crypto helper', () => {
  it('parseAuthenticatorData: rpIdHash(32) + flags + signCount', () => {
    const authData = Buffer.concat([
      Buffer.alloc(32, 1),
      Buffer.from([0x40]), // flags
      Buffer.from([0x00, 0x00, 0x00, 0x05]), // signCount = 5
    ]);
    const a = parseAuthenticatorData(authData);
    expect(a.rpIdHash.equals(Buffer.alloc(32, 1))).toBe(true);
    expect(a.signCount).toBe(5);
  });

  it('verifyEs256: chữ ký P-256/SHA256 hợp lệ → true, data sai → false', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const data = sha256(Buffer.from('nonce-data'));
    const sig = createSign('SHA256').update(data).sign(privateKey);
    expect(verifyEs256(pem, data, sig)).toBe(true);
    expect(verifyEs256(pem, sha256(Buffer.from('tampered')), sig)).toBe(false);
  });
});

describe('App Attest — config', () => {
  const orig = { ...process.env };
  afterEach(() => {
    process.env = { ...orig };
  });

  it('enforce mặc định false (monitor) khi env không set', () => {
    delete process.env.APP_ATTEST_ENFORCE;
    expect(loadAppAttestConfig().enforce).toBe(false);
  });

  it('isAppAttestConfigured=false khi thiếu Team/Bundle → guard no-op (fail-open)', () => {
    delete process.env.APP_ATTEST_TEAM_ID;
    delete process.env.APP_ATTEST_BUNDLE_ID;
    expect(isAppAttestConfigured(loadAppAttestConfig())).toBe(false);
  });

  it('có Team+Bundle → configured; appId = `Team.Bundle`', () => {
    process.env.APP_ATTEST_TEAM_ID = 'ABCDE12345';
    process.env.APP_ATTEST_BUNDLE_ID = 'com.linaoi.app';
    const c = loadAppAttestConfig();
    expect(isAppAttestConfigured(c)).toBe(true);
    expect(appAttestAppId(c)).toBe('ABCDE12345.com.linaoi.app');
  });

  it('resolveRootCaPem: raw PEM giữ nguyên / base64 1-dòng decode / rỗng → ""', () => {
    const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';
    expect(resolveRootCaPem(pem)).toBe(pem); // raw PEM passthrough
    expect(resolveRootCaPem(Buffer.from(pem).toString('base64'))).toBe(pem); // base64 → PEM
    expect(resolveRootCaPem('')).toBe('');
    expect(resolveRootCaPem(undefined)).toBe('');
  });
});
