import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Demo Learning ("Học thử") content — 1 trial lesson per (CEFR level × goal).
 *
 * Sourced from `linaoi_demo_learning_content_EN.xlsx` (25 rows = 5 levels
 * {A1,A2,B1,B2,C1} × 5 goals {Workplace Communication, Travel, Academic,
 * Self-Development, General / Other}). The Demo agent (`agent-learndemo`,
 * registered as `demo-agent`) selects the single row matching the user's
 * (level, goal) chosen during the Survey and teaches it via a 5-step prompt.
 *
 * Read-only at runtime (seeded by migration). ADD-only: a brand-new table, no
 * existing contract touched. FE never queries it directly — the agent fetches
 * it through `GET /internal/agent-context/demo`.
 */
@Entity('demo_lessons')
@Index('uq_demo_lessons_level_goal', ['cefrLevel', 'goal'], { unique: true })
export class DemoLesson {
  @PrimaryGeneratedColumn()
  id: number;

  // CEFR code: "A1".."C1" (the demo grid has no C2 row).
  @Column({ name: 'cefr_level', type: 'varchar', length: 8 })
  cefrLevel: string;

  // One of: Workplace Communication | Travel | Academic | Self-Development |
  // General / Other.
  @Column({ name: 'goal', type: 'varchar', length: 64 })
  goal: string;

  @Column({ name: 'topic', type: 'varchar', length: 255, nullable: true })
  topic?: string | null;

  @Column({ name: 'title', type: 'varchar', length: 255, nullable: true })
  title?: string | null;

  // The English sentence the learner practises (the {{phrase}} variable).
  @Column({ name: 'phrase', type: 'text' })
  phrase: string;

  @Column({ name: 'meaning', type: 'text', nullable: true })
  meaning?: string | null;

  @Column({ name: 'situation', type: 'text', nullable: true })
  situation?: string | null;

  @Column({ name: 'keywords', type: 'text', nullable: true })
  keywords?: string | null;

  @Column({ name: 'grammar', type: 'text', nullable: true })
  grammar?: string | null;

  // {{expansion}} — a related variation suggested in Step 5.
  @Column({ name: 'expansion', type: 'text', nullable: true })
  expansion?: string | null;

  @Column({ name: 'hook', type: 'text', nullable: true })
  hook?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
