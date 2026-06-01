import { Step } from '@modules/step/entities/step.entity';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserProgressHistory } from '../../history/entities/history-progress-learning.entity';
import { LearningContent } from './content.entity';
import { LearningUnit } from './unit.entity';

@Entity()
@Index('IDX_lesson_id', ['id'])
@Index('IDX_level_order_isActive_lesson', ['level', 'order', 'isActive'])
export class LearningLesson {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string; // e.g., "Capturing the Perfect Shot of My Dog"

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'int', nullable: true })
  level?: number;

  @Column({ type: 'varchar' })
  type: string; // e.g., "Grammar"

  @Column({ type: 'int' })
  order: number; // e.g., 1, 2

  @Column({ type: 'varchar', nullable: true })
  icon: string;

  @ManyToOne(() => LearningUnit, (unit) => unit.lessons, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'unitId' })
  unit: LearningUnit;

  @Column({ nullable: true })
  unitId: number; // Foreign key to Unit entity

  @Column({ type: 'bool', nullable: true })
  isActive?: boolean;

  @OneToMany(() => Step, (step) => step.lesson, { cascade: true })
  steps?: Step[];

  @OneToMany(() => LearningContent, (content) => content.lesson, {
    cascade: true,
  })
  contents?: LearningContent[];

  // @OneToMany(() => LearningLessonQuestion, (question) => question.lesson)
  // questions: LearningLessonQuestion[];

  @Column({ type: 'int', nullable: true })
  lesson_benchmark_time?: number;

  @OneToMany(() => UserProgressHistory, (history) => history.lesson, {
    nullable: true,
    cascade: true,
  })
  progressHistories?: UserProgressHistory[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
