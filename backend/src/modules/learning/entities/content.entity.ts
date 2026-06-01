import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningLesson } from './lesson.entity';
import { LearningWord } from './word.entity';
import { LearningGrammarPoint } from './grammar-point.entity';

@Entity()
export class LearningContent {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string; // e.g., "On the run"

  @Column({ type: 'text' })
  description: string; // e.g., "Experience learning with your own friendly virtual tutor."

  @Column({ type: 'varchar', nullable: true })
  prompt?: string; // e.g., "Grammar"

  @Column({ type: 'int' })
  exerciseWordsCount: number; // e.g., 2

  @Column({ type: 'int' })
  exerciseGrammarCount: number; // e.g., 1

  @Column({ type: 'boolean' })
  lectureAvailable: boolean;

  @Column({ type: 'boolean' })
  practiceAvailable: boolean;

  @ManyToOne(() => LearningLesson, (lesson) => lesson.contents, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'lessonId' })
  lesson: LearningLesson;

  @Column({ nullable: true })
  lessonId: number; // Foreign key to LessonPath entity

  @OneToMany(() => LearningWord, (word) => word.content, { cascade: true })
  words: LearningWord[];

  @OneToMany(() => LearningGrammarPoint, (grammar) => grammar.content, {
    cascade: true,
  })
  grammarPoints: LearningGrammarPoint[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
