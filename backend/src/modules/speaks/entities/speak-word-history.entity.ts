import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('speak_word_history')
@Index('idx_speak_word_history_user_lesson', ['userId', 'lessonId'])
@Index('idx_speak_word_history_word', ['wordId'])
@Index('idx_speak_word_history_created_at', ['createdAt'])
export class SpeakWordHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  userId: string;

  @Column({ type: 'int' })
  lessonId: number;

  @Column({ type: 'int' })
  wordId: number;

  @Column({ type: 'int', nullable: true })
  nextWordId?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
