import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Speak } from './speak.entity';

@Entity('speak_steps')
@Index('idx_speak_steps_speak', ['speakId'])
export class SpeakStep {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Speak, (speak) => speak.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'speakId' })
  speak: Speak;

  @Column({ type: 'int', nullable: true })
  speakId: number | null;

  @Column({ type: 'int', nullable: true })
  order: number;

  @Column({
    type: 'varchar',
    nullable: true,
  })
  example: string;

  @OneToMany(() => SpeakStepContents, (stepContent) => stepContent.step, { cascade: true })
  speakContents: SpeakStepContents[];

  @Column({ type: 'date', default: () => 'CURRENT_DATE' })
  createdAt: Date;

  @Column({
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;
}

@Entity('speak_step_contents')
@Index('idx_speak_step_contents_step', ['stepId'])
export class SpeakStepContents {
  @PrimaryGeneratedColumn()
  id?: number;

  @Column({ type: 'varchar', nullable: false })
  language: string;

  @Column({ type: 'jsonb', nullable: true })
  voices: { voiceUrl: string; voiceName: string }[];

  @Column({ type: 'boolean', nullable: true })
  isEvaluation: boolean;

  @Column({ type: 'varchar', nullable: false })
  content: string;

  @Column({ type: 'text', nullable: true })
  meaning?: string | null;

  @ManyToOne(() => SpeakStep, (step) => step.speakContents, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'stepId' })
  step: SpeakStep;

  @Column({ type: 'varchar' })
  stepId: string;
}
