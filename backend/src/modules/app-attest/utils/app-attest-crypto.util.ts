import { createHash, createVerify, X509Certificate } from 'crypto';

/**
 * 2026-06-23 — Helper crypto cho App Attest (node:crypto, node v20 có X509Certificate + ES256).
 *
 * ⚠️ Cần REAL-DEVICE test vectors để verify đúng TRƯỚC khi enforce. Monitor mode fail-open.
 */

export interface AuthenticatorData {
  rpIdHash: Buffer; // 32 byte — SHA256(appId)
  signCount: number; // counter monotonic (uint32)
  flags: number;
}

/** authenticatorData: rpIdHash(32) | flags(1) | signCount(4) | [attestedCredData...] */
export function parseAuthenticatorData(authData: Buffer): AuthenticatorData {
  if (authData.length < 37) throw new Error('authData too short');
  return {
    rpIdHash: Buffer.from(authData.subarray(0, 32)),
    flags: authData[32],
    signCount: authData.readUInt32BE(33),
  };
}

export function sha256(...parts: Buffer[]): Buffer {
  const h = createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest();
}

/** PEM SPKI của public key trong leaf cert (x5c[0]). */
export function leafPublicKeyPem(leafDer: Buffer): string {
  const cert = new X509Certificate(leafDer);
  return cert.publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

/**
 * Verify chuỗi cert x5c (leaf → intermediate → ... → Apple App Attest Root CA).
 * rootCaPem = bản Apple công bố (load qua env APP_ATTEST_ROOT_CA_PEM). Trả false nếu thiếu root
 * hoặc chuỗi sai. (Monitor: caller fail-open + log.)
 */
export function verifyCertChainToRoot(x5c: Buffer[], rootCaPem: string): boolean {
  if (!rootCaPem || x5c.length === 0) return false;
  try {
    const certs = x5c.map((d) => new X509Certificate(d));
    const root = new X509Certificate(rootCaPem);
    // leaf ký bởi intermediate, intermediate (cert cuối x5c) ký bởi Apple root.
    for (let i = 0; i < certs.length; i++) {
      const issuer = i + 1 < certs.length ? certs[i + 1].publicKey : root.publicKey;
      if (!certs[i].verify(issuer)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Trích nonce (32 byte) từ extension OID 1.2.840.113635.100.8.2 của leaf cert.
 * DER ext = SEQUENCE { OID(06 09 2A8648 86F763 64 08 02), OCTET STRING { SEQUENCE { [1] { OCTET STRING(32) nonce } } } }.
 * Scan byte-pattern OID rồi đi theo ASN.1 tối giản. null nếu không thấy/sai shape.
 */
export function extractNonceFromCert(leafDer: Buffer): Buffer | null {
  const oid = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x63, 0x64, 0x08, 0x02]);
  const idx = leafDer.indexOf(oid);
  if (idx < 0) return null;
  let p = idx + oid.length;
  // OCTET STRING (extnValue) — bỏ qua possible 'critical' BOOLEAN nếu có.
  if (leafDer[p] === 0x01) p += 3; // BOOLEAN critical (01 01 ff)
  if (leafDer[p] !== 0x04) return null; // OCTET STRING
  p += 1;
  p = skipLen(leafDer, p);
  if (leafDer[p] !== 0x30) return null; // SEQUENCE
  p += 1;
  p = skipLen(leafDer, p);
  if (leafDer[p] !== 0xa1) return null; // [1]
  p += 1;
  p = skipLen(leafDer, p);
  if (leafDer[p] !== 0x04) return null; // OCTET STRING (nonce)
  p += 1;
  const { len, next } = readLen(leafDer, p);
  if (len !== 32) return null;
  return Buffer.from(leafDer.subarray(next, next + 32));
}

function readLen(buf: Buffer, p: number): { len: number; next: number } {
  const b = buf[p];
  if (b < 0x80) return { len: b, next: p + 1 };
  const n = b & 0x7f;
  let len = 0;
  for (let i = 0; i < n; i++) len = (len << 8) | buf[p + 1 + i];
  return { len, next: p + 1 + n };
}
function skipLen(buf: Buffer, p: number): number {
  return readLen(buf, p).next;
}

/** Verify chữ ký ES256 (ECDSA P-256 + SHA256, DER signature) trên `data` bằng publicKey PEM. */
export function verifyEs256(publicKeyPem: string, data: Buffer, signature: Buffer): boolean {
  try {
    const v = createVerify('SHA256');
    v.update(data);
    v.end();
    return v.verify(publicKeyPem, signature);
  } catch {
    return false;
  }
}
