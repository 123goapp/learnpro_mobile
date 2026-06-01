import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';

export interface FillBlankQuestion {
  sentence: string;
  blank: string;
  choices: string[];
  correctIdx: number;
}

export interface WarmupScript {
  opening: string;
  prompts: string[];
}

@Entity('learning_content_curated')
@Index('idx_learning_content_curated_lesson', ['lessonId'])
export class LearningContentCurated {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int', unique: true })
  lessonId: number;

  @OneToOne(() => LearningLesson, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lessonId' })
  lesson?: LearningLesson;

  @Column({ type: 'jsonb', nullable: true })
  fillBlankQuestions?: FillBlankQuestion[];

  @Column({ type: 'jsonb', nullable: true })
  warmupScript?: WarmupScript;

  @Column({ type: 'jsonb', nullable: true })
  vocabTeachingNotes?: Record<string, { note: string; exampleSentence?: string }>;

  @Column({ type: 'jsonb', nullable: true })
  grammarExamplesExtended?: Record<string, string[]>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
