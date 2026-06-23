import { IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterAttestDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  keyId: string;

  /** Attestation object (CBOR) base64 — Apple trả khá lớn. */
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  attestation: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  challenge: string;
}
