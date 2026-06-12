import { Level } from 'src/common/enums/level.enum';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CategoryRoleplay } from './category-roleplay.entity';
import { HistoryRoleplayLivekit } from './history-roleplay-livekit.entity';
import { RoleplayTask } from './task-roleplay.entity';

export enum TypeRoleplayLearning {
  LEARNING = 'LEARNING',
  ROLEPLAY = 'ROLEPLAY',
  CUSTOM = 'CUSTOM',
}

@Entity()
@Index('idx_roleplay_category', ['categoryId'])
@Index('idx_roleplay_category_id', ['categoryId', 'id'])
@Index('idx_roleplay_level', ['levelId'])
@Index('idx_roleplay_level_id', ['levelId', 'id'])
@Index('idx_roleplay_user', ['userId'])
@Index('idx_roleplay_character', ['characterId'])
@Index('idx_roleplay_custom', ['isCustom'])
@Index('idx_roleplay_created', ['createdAt'])
export class Roleplay {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ nullable: true })
  name: string;

  // Short display label (e.g. "Meet & Greet") sourced from the RolePlay v2
  // material's "Scenario Name short (EN)" column. Additive/nullable: the full
  // `name` stays the canonical title; FE may prefer this compact label in the
  // RolePlay list/header where space is tight. NULL for rows with no short name
  // (e.g. LEARNING per-lesson roleplays not covered by the RolePlay-tab Excel).
  @Column({ nullable: true, type: 'varchar' })
  nameShort: string;

  @Column({ nullable: true, type: 'text' })
  scenario: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column({ nullable: true, type: 'varchar' })
  subTheme: string;

  @Column({ nullable: true, array: true, type: 'varchar' })
  keyVocabularies: string[];

  @Column({ nullable: true })
  levelId: Level;

  @Column({ nullable: true })
  scenarioTag: string;

  @Column({ default: false })
  isPremium: boolean;

  @Column({ nullable: true })
  openingLine: string;

  @Column({ type: 'enum', enum: TypeRoleplayLearning, nullable: true })
  typeLearning: TypeRoleplayLearning;

  @Column({ nullable: true, type: 'varchar' })
  roleLearner: string;

  @Column({ nullable: true, type: 'varchar' })
  roleAI: string;

  // Giọng OpenAI TTS riêng cho scenario tab RolePlay (file ID voice Model_Roleplay
  // V2.0). RolePlay không dùng ElevenLabs nên chỉ lưu giọng OpenAI. NULL ⇒ agent
  // dùng giọng mặc định cfg.openai_tts_voice (nova).
  @Column({ name: 'openai_voice', type: 'varchar', nullable: true })
  openaiVoice?: string | null;

  @Column({ nullable: true })
  userId: string;

  @Column({ nullable: true, type: 'uuid' })
  characterId: string;

  @Column({ nullable: true, type: 'varchar' })
  icon: string;
  // ---------- MEDIA ----------

  @Column({ nullable: true })
  urlThumb: string;

  @Column({ nullable: true })
  urlLargeThumb: string;

  @Column({ nullable: true })
  lessonBackground: string;

  @Column({ nullable: true })
  avatar: string;

  @Column({ nullable: true })
  thumbnailUrl: string;

  @Column({ nullable: true })
  avatarUrl: string;

  @Column({ nullable: true })
  horizontalImageUrl: string;

  @Column({ nullable: true })
  silentVideoUrl: string;

  @Column({ nullable: true })
  speakVideoUrl: string;

  @Column({ nullable: true })
  horizontalVideoUrl: string;

  @Column({ nullable: true })
  verticalVideoUrl: string;

  @Column({ name: 'time_voice_learn', type: 'varchar', nullable: true })
  timeVoiceLearn: string;

  @Column({ name: 'time_silient_learn', type: 'varchar', nullable: true })
  timeSilientLearn: string;

  // Thời lượng dự kiến của phiên roleplay (PHÚT) — khớp cột "Duration (min)" trong
  // file học liệu. Cột DB `duration` đã có data đúng nhưng entity TRƯỚC ĐÂY không
  // map → `...roleplay` spread không kèm → API không trả → FE không hiển thị được.
  // Thêm mapping (additive) để getAllDataRoleplay/getLessonDetail expose ra app.
  @Column({ nullable: true })
  duration: number;

  // ---------- RELATIONS ----------

  @Column({ nullable: true })
  categoryId: number;

  @Column({ type: 'boolean', default: false })
  isCustom: boolean;

  @ManyToOne(() => CategoryRoleplay)
  @JoinColumn({ name: 'categoryId' })
  categoryRoleplay: CategoryRoleplay;

  @OneToMany(() => RoleplayTask, (task) => task.roleplay, { cascade: true })
  tasks: RoleplayTask[];

  @OneToMany(() => HistoryRoleplayLivekit, (history) => history.roleplay, { cascade: true })
  historiesRoleplay: HistoryRoleplayLivekit[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
