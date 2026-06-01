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
export class LearningWord {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', nullable: true })
  text: string; // e.g., "chase"

  @Column({ type: 'varchar', nullable: true }) // <-- Đổi ở đây
  ipa: string;

  @Column({ type: 'varchar', nullable: true })
  meaning?: string; // e.g., "chase"

  @Column({ type: 'varchar', nullable: true })
  pronunciationAudioUrl: string; // e.g., URL or null

  @ManyToOne(() => LearningContent, (content) => content.words, {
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
