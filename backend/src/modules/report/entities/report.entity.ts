import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { ReportType } from '../../../common/enums/report-type.enum';
import { User } from '../../user/entities/user.entity';

@Entity('reports')
@Index('idx_reports_type', ['type'])
@Index('idx_reports_rate', ['rate'])
@Index('idx_reports_user_id', ['userId'])
export class Report extends AppBaseEntity {
  @Column({ type: 'int', nullable: true })
  rate?: number | null;

  @Column({ type: 'enum', enum: ReportType, enumName: 'report_type_enum', nullable: true })
  type?: ReportType | null;

  @Column({ type: 'text', nullable: true })
  content?: string | null;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @ManyToOne(() => User, (user) => user.reports, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
