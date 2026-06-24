import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Phương án B: FE gửi assertion (như assertion per-request của token-livekit) để backend
 * verify 1 lần rồi cấp `attest_session_token` ngắn hạn dùng cho translate/speech-service.
 */
export class SessionAttestDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  keyId: string;

  /** Assertion object (CBOR) base64 — nhỏ hơn attestation nhiều. */
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  assertion: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  challenge: string;
}
