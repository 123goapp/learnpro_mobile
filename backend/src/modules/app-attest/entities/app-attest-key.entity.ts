import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * 2026-06-23 — Khóa App Attest đã đăng ký của 1 thiết bị. `keyId` do Apple sinh
 * (DCAppAttestService.generateKey), gắn với 1 user + publicKey (trích từ leaf cert
 * lúc attest). `signCount` = counter monotonic chống replay assertion.
 */
@Entity('app_attest_keys')
@Index('idx_app_attest_user', ['userId'])
export class AppAttestKey {
  @PrimaryColumn({ name: 'key_id', type: 'varchar', length: 255 })
  keyId: string;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  /** Public key của khóa (PEM SPKI), verify chữ ký assertion các request sau. */
  @Column({ name: 'public_key', type: 'text' })
  publicKey: string;

  /** Counter monotonic (bigint as string) — assertion phải có counter TĂNG. */
  @Column({ name: 'sign_count', type: 'bigint', default: 0 })
  signCount: string;

  /** Môi trường App Attest lúc đăng ký ('development'|'production'). */
  @Column({ name: 'env', type: 'varchar', length: 20, nullable: true })
  env: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
