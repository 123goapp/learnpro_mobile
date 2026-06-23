/**
 * 2026-06-23 — CBOR decoder TỐI GIẢN đủ cho Apple App Attest (attestation/assertion).
 *
 * App Attest dùng: map (text key), array, byte string (type 2), text string (type 3),
 * unsigned int (0), negative int (1). KHÔNG dùng float/tag phức tạp → không cần lib `cbor`.
 *
 * Attestation = { fmt: "apple-appattest", attStmt: { x5c: [bytes,...], receipt: bytes }, authData: bytes }
 * Assertion   = { signature: bytes, authenticatorData: bytes }
 */
export function decodeCbor(buf: Buffer): unknown {
  let offset = 0;

  function readLength(info: number): number {
    if (info < 24) return info;
    if (info === 24) return buf[offset++];
    if (info === 25) {
      const v = buf.readUInt16BE(offset);
      offset += 2;
      return v;
    }
    if (info === 26) {
      const v = buf.readUInt32BE(offset);
      offset += 4;
      return v;
    }
    if (info === 27) {
      const v = Number(buf.readBigUInt64BE(offset));
      offset += 8;
      return v;
    }
    throw new Error(`CBOR: unsupported length info ${info}`);
  }

  function read(): unknown {
    if (offset >= buf.length) throw new Error('CBOR: unexpected end of buffer');
    const first = buf[offset++];
    const major = first >> 5;
    const len = readLength(first & 0x1f);
    switch (major) {
      case 0: // unsigned int
        return len;
      case 1: // negative int
        return -1 - len;
      case 2: {
        // byte string
        const b = Buffer.from(buf.subarray(offset, offset + len));
        offset += len;
        return b;
      }
      case 3: {
        // text string
        const s = buf.toString('utf8', offset, offset + len);
        offset += len;
        return s;
      }
      case 4: {
        // array
        const arr: unknown[] = [];
        for (let i = 0; i < len; i++) arr.push(read());
        return arr;
      }
      case 5: {
        // map (App Attest: text keys)
        const obj: Record<string, unknown> = {};
        for (let i = 0; i < len; i++) {
          const k = read();
          obj[String(k)] = read();
        }
        return obj;
      }
      default:
        throw new Error(`CBOR: unsupported major type ${major}`);
    }
  }

  return read();
}
