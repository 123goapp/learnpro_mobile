import { Column, Entity, Index, JoinColumn, OneToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { User } from '../../user/entities/user.entity';

@Entity('surveys')
@Index('idx_surveys_progress', ['progress'])
@Index('idx_surveys_user_id_unique', ['userId'], { unique: true })
export class Survey extends AppBaseEntity {
  @Column({ type: 'text', array: true })
  achievement: string[];

  @Column({ type: 'varchar', length: 120 })
  progress: string;

  @Column({ type: 'text', array: true })
  challenges: string[];

  @Column({ type: 'text', array: true })
  hobbies: string[];

  @Column({ name: 'practice_daily', type: 'varchar', length: 50 })
  practiceDaily: string;

  @Column({ name: 'time_practice', type: 'varchar', length: 50 })
  timePractice: string;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @OneToOne(() => User, (user) => user.survey, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
