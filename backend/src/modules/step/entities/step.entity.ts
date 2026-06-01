// src/entities/step.entity.ts
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum StepType {
  GREETING = 'greeting',
  VOCABULARY = 'vocabulary',
  CONVERSATION = 'conversation',
  BLANK = 'blank',
  GRAMMAR = 'grammar',
}

@Entity('steps')
@Index('IDX_step_id', ['id'])
@Index('IDX_step_type', ['type'])
export class Step {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column()
  title: string;

  @Column({
    type: 'enum',
    enum: StepType,
  })
  type: StepType;

  @Column({ default: 1 })
  order: number;

  @Column({ type: 'varchar', default: 'en' })
  language: string;

  @Column({ type: 'varchar', nullable: true })
  example: string;

  @Column()
  word_or_structure: string;

  @Column({ default: 3 })
  maxAttempts: number;

  @Column({ type: 'boolean', nullable: true })
  userAction: boolean;

  @Column({ type: 'varchar', nullable: true })
  audio_name?: string;

  @Column({ type: 'varchar', nullable: true })
  audio_link?: string;

  @Column({ nullable: true })
  lessonId?: number;

  @ManyToOne(() => LearningLesson, (lesson) => lesson.steps, {
    onDelete: 'CASCADE',
    nullable: true,
  })
  @JoinColumn({ name: 'lessonId' })
  lesson?: LearningLesson;

  @OneToMany(() => StepContent, (content) => content.step, { cascade: true })
  contents?: StepContent[];
}

@Entity('step_contents')
@Index(['stepId', 'language'], { unique: true })
export class StepContent {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column()
  language: string; // 'vi', 'en', 'jp'...

  @Column('text')
  content: string;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  voice_link: string;

  @ManyToOne(() => Step, (step) => step.contents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'stepId' })
  step: Step;

  @Column()
  stepId: number;
}
