import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { Provider } from '../../../common/enums/provider.enum';
import { User } from '../../user/entities/user.entity';
import { Session } from '@modules/session/entities/session.entity';

@Entity('devices')
@Index('idx_devices_device_id_unique', ['deviceId'], { unique: true })
@Index('idx_devices_provider', ['provider'])
@Index('idx_devices_device_category', ['deviceCategory'])
@Index('idx_devices_user_id', ['userId'])
@Index('idx_devices_created_at', ['createdAt'])
export class Device extends AppBaseEntity {
  @Column({ name: 'device_id', type: 'varchar', nullable: true })
  deviceId: string;

  @Column({
    name: 'device_category',
    type: 'enum',
    enum: DeviceCategory,
    enumName: 'device_category_enum',
  })
  deviceCategory: DeviceCategory;

  @Column({ type: 'enum', enum: Provider, enumName: 'device_provider_enum' })
  provider: Provider;

  @Column({ name: 'user_id', type: 'varchar', nullable: true })
  userId?: string | null;

  @ManyToOne(() => User, (user) => user.devices, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user?: User | null;

  @OneToMany(() => Session, (session) => session.device)
  sessions?: Session[];
}
