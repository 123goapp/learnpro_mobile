import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { Speak } from '@modules/speaks/entities/speak.entity';
import { LearningUnit } from '@modules/learning/entities/unit.entity';

@Entity('lesson_bundle')
@Index('IDX_lesson_bundle_unit', ['unitId'])
@Index('IDX_lesson_bundle_lesson', ['learningLessonId'])
@Index('IDX_lesson_bundle_roleplay', ['roleplayId'])
@Index('IDX_lesson_bundle_speak', ['speakId'])
export class LessonBundle {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  unitId: number;

  @Column({ nullable: true })
  learningLessonId: number;

  @Column({ nullable: true })
  roleplayId: number;

  @Column({ nullable: true })
  speakId: number;

  @ManyToOne(() => LearningUnit, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'unitId' })
  unit?: LearningUnit;

  @OneToOne(() => LearningLesson, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'learningLessonId' })
  learningLesson?: LearningLesson;

  @OneToOne(() => Roleplay, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'roleplayId' })
  roleplay?: Roleplay;

  @OneToOne(() => Speak, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'speakId' })
  speak?: Speak;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
