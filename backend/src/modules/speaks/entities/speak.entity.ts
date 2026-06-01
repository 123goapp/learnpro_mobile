import { LearningLevel } from '@modules/learning/entities/level.entity';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { SpeakStep } from './step.entity';

export enum TypeSpeak {
  LEARNING = 'LEARNING',
  SPEAK = 'SPEAK',
  FOLDER = 'FOLDER',
}

export enum TypeGoalSpeak {
  Career_And_Work = 'Career & Work',
  Daily_Conversation = 'Daily Conversation',
  Travel_And_Living_Abroad = 'Travel & Living Abroad',
  Exams_And_Academic = 'Exams & Academic',
  Confidence_And_Fluency = 'Confidence & Fluency',
  My_Vocab = 'My Vocab',
}

@Entity('speak')
@Index('idx_speak_user', ['userId'])
@Index('idx_speak_type_learning', ['typeLearning'])
export class Speak {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  title: string;

  @Column({ type: 'varchar' })
  description: string;

  @Column({ type: 'enum', enum: TypeSpeak, nullable: true })
  typeLearning: TypeSpeak;

  @Column({ type: 'varchar', nullable: true })
  typeLevel: string;

  @Column({ type: 'enum', enum: TypeGoalSpeak, nullable: true })
  typeGoal: TypeGoalSpeak;

  @Column({ type: 'varchar', nullable: true })
  icon: string;

  @Column({ type: 'int', default: 0 })
  words: number;

  @Column({ type: 'int', default: 0 })
  sentences: number;

  @Column({ type: 'varchar', nullable: true })
  userId?: string | null;

  @Column({
    type: 'int',
  })
  levelId: number;

  @ManyToOne(() => LearningLevel, (level) => level.speaks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'levelId' })
  levelSpeak: LearningLevel;

  @Column({ type: 'varchar' })
  duration: string;

  @Column({ type: 'varchar' })
  thumbnail: string;

  @Column({ type: 'int', default: 0 })
  order: number;

  // @OneToMany(() => SpeakExample, (speakExample) => speakExample.speak, { cascade: true })
  // examples: SpeakExample[];

  @OneToMany(() => SpeakStep, (speakStep) => speakStep.speak, { cascade: true })
  steps: SpeakStep[];

  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;
}
