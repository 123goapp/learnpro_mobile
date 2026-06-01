import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningUnit } from './unit.entity';
import { Level } from 'src/common/enums/level.enum';
import { Speak } from '@modules/speaks/entities/speak.entity';

@Entity()
export class LearningLevel {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'enum', enum: Level, enumName: 'level_enum' })
  name: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @OneToMany(() => LearningUnit, (unit) => unit.level, { cascade: true })
  units: LearningUnit[];

  @OneToMany(() => Speak, (speak) => speak.levelSpeak, { cascade: true })
  speaks: Speak[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
