import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LearningContent } from './content.entity';

@Entity()
export class LearningGrammarPoint {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  grammarPoint: string; // e.g., "Determiners"

  @Column({ type: 'varchar', nullable: true })
  example?: string; // e.g., "chase"

  @ManyToOne(() => LearningContent, (content) => content.grammarPoints, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'contentId' })
  content: LearningContent;

  @Column({ nullable: true })
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
