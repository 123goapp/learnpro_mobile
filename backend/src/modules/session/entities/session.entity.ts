import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { Device } from '../../device/entities/device.entity';
import { User } from '../../user/entities/user.entity';

@Entity('sessions')
@Index('idx_sessions_refresh_token_hash', ['refreshTokenHash'])
@Index('idx_sessions_is_revoked', ['isRevoked'])
@Index('idx_sessions_user_id', ['userId'])
@Index('idx_sessions_device_id', ['deviceId'])
export class Session extends AppBaseEntity {
  @Column({ name: 'refresh_token_hash', type: 'varchar' })
  refreshTokenHash: string;

  @Column({ name: 'is_revoked', type: 'boolean', default: false })
  isRevoked: boolean;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId: string;

  @ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Device, (device) => device.sessions, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'device_id' })
  device: Device;
}
