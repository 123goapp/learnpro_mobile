import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, OneToOne } from 'typeorm';
import { Exclude } from 'class-transformer';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { ResponseLength } from '../../../common/enums/response-length.enum';
import { PaymentStatus } from '../../../common/enums/payment-status.enum';
import { Character } from '../../character/entities/character.entity';
import { UserCharacterOwnership } from '../../character/entities/user-character-ownership.entity';
import { Device } from '../../device/entities/device.entity';
import { Feedback } from '../../feedback/entities/feedback.entity';
import { Profile } from '../../profile/entities/profile.entity';
import { Report } from '../../report/entities/report.entity';
import { Session } from '../../session/entities/session.entity';
import { Survey } from '../../survey/entities/survey.entity';
import { UserProgressHistory } from '../../history/entities/history-progress-learning.entity';
import { HistoryRoleplayLivekit } from '@modules/role-play-livekit/entities/history-roleplay-livekit.entity';
import { FreetalkHistory } from '@modules/freetalk/entities/freetalk-history.entity';

@Entity('users')
@Index('idx_users_email_unique', ['email'], { unique: true })
@Index('idx_users_device_id_unique', ['deviceId'], { unique: true })
@Index('idx_users_firebase_uid_unique', ['firebaseUid'], { unique: true })
@Index('idx_users_created_at', ['createdAt'])
@Index('idx_users_last_login_at', ['lastLoginAt'])
@Index('idx_users_selected_character_id', ['selectedCharacterId'])
@Index('idx_users_payment_status', ['paymentStatus'])
@Index('idx_users_payment_updated_at', ['paymentUpdatedAt'])
export class User extends AppBaseEntity {
  @Column({ type: 'varchar', nullable: true })
  email?: string | null;

  @Exclude()
  @Column({ name: 'password_hash', type: 'varchar', select: false, nullable: true })
  passwordHash?: string | null;

  @Column({ name: 'device_id', type: 'varchar', nullable: true })
  deviceId?: string | null;

  @Column({ name: 'firebase_uid', type: 'varchar', nullable: true })
  firebaseUid?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name?: string | null;

  @Column({ name: 'avatar_url', type: 'varchar', length: 500, nullable: true })
  avatarUrl?: string | null;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt?: Date | null;

  @Column({ name: 'is_new', type: 'boolean', default: true })
  isNew: boolean;

  // --- Premium-trial theo LẦN MỞ APP (additive) ---
  // Lần mở app ĐẦU TIÊN (login/device đầu): bật premium trial cho cả phiên.
  // `premiumTrialActive` = đang trong phiên dùng thử Premium (mở app lần 1).
  // Mở app lần 2+: set false → revert về Free (với user FREE).
  @Column({ name: 'premium_trial_active', type: 'boolean', default: false })
  premiumTrialActive: boolean;

  // Đã tiêu trial chưa (đủ 20' học với AI) — để báo "downgraded" cho FE hiện
  // popup, và không cấp lại trial.
  @Column({ name: 'premium_trial_used', type: 'boolean', default: false })
  premiumTrialUsed: boolean;

  // Tổng số GIÂY đã học với AI trong cửa sổ trial (cộng dồn từ PATCH /users/:id/time).
  // Đủ PREMIUM_TRIAL_SECONDS (mặc định 1200=20') → set premiumTrialUsed=true.
  @Column({ name: 'premium_trial_used_seconds', type: 'int', default: 0 })
  premiumTrialUsedSeconds: number;

  // ── Giới hạn FREE 5'/NGÀY (2026-06-18) — ĐỘC LẬP với trial 20' ở trên ──
  // Cộng dồn giây dùng AI trong NGÀY (theo delta PATCH /users/:id/time).
  @Column({ name: 'free_daily_used_seconds', type: 'int', default: 0 })
  freeDailyUsedSeconds: number;

  // Mốc reset TUYỆT ĐỐI (UTC) = nửa đêm kế tiếp theo tz user, chốt lúc bắt đầu
  // ngày. Reset chỉ khi serverNow >= mốc này → chống hack đổi ngày/tz device.
  @Column({ name: 'free_daily_reset_at', type: 'timestamptz', nullable: true })
  freeDailyResetAt?: Date | null;

  // true = đã dùng hết 5'/ngày (FREE). FE/agent đọc để chặn dùng AI tới khi reset.
  @Column({ name: 'free_daily_limited', type: 'boolean', default: false })
  freeDailyLimited: boolean;

  // Thời điểm (GIỜ SERVER) chuyển freeDailyLimited=true.
  @Column({ name: 'free_daily_limited_at', type: 'timestamptz', nullable: true })
  freeDailyLimitedAt?: Date | null;

  @Column({ name: 'native_language', type: 'varchar', length: 50, nullable: true })
  nativeLanguage?: string | null;

  // 2026-06-12: chứa IANA Time Zone Identifier (vd "America/Argentina/Buenos_Aires"
  // = 30 ký tự) → nới length 20→64. FE chốt gửi IANA (xem docs/FE_BE_timezone_contract.md).
  @Column({ name: 'time_zone', type: 'varchar', length: 64, nullable: true })
  timeZone?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  balance: string;

  @Column({ type: 'int', nullable: true })
  time: number;

  @Column({
    name: 'is_pronunciation_milestone_rewarded',
    type: 'boolean',
    default: false,
  })
  isPronunciationMilestoneRewarded: boolean;

  // 2026-06-22: cờ one-time cho milestone "đạt điểm TỔNG (overallScore Home) >= 90
  // lần đầu" → +20 coin (SCORE_MILESTONE_90). Tách RIÊNG cờ pronunciation cũ (giữ
  // data lịch sử) — đây là milestone điểm tổng, không phải phát âm.
  @Column({
    name: 'is_total_score_milestone_rewarded',
    type: 'boolean',
    default: false,
  })
  isTotalScoreMilestoneRewarded: boolean;

  @Column({
    name: 'response_length',
    type: 'enum',
    enum: ResponseLength,
    enumName: 'user_response_length_enum',
    nullable: true,
  })
  responseLength?: ResponseLength | null;

  @Column({ name: 'selected_character_id', type: 'uuid', nullable: true })
  selectedCharacterId?: string | null;

  @Column({
    name: 'payment_status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'user_payment_status_enum',
    default: PaymentStatus.FREE,
  })
  paymentStatus: PaymentStatus;

  @Column({ name: 'payment_expired_at', type: 'timestamptz', nullable: true })
  paymentExpiredAt?: Date | null;

  @Column({ name: 'payment_updated_at', type: 'timestamptz', nullable: true })
  paymentUpdatedAt?: Date | null;

  @ManyToOne(() => Character, { nullable: true })
  @JoinColumn({ name: 'selected_character_id' })
  selectedCharacter?: Character | null;

  @OneToOne(() => Profile, (profile) => profile.user, { cascade: true })
  profile?: Profile;

  @OneToOne(() => Survey, (survey) => survey.user, { cascade: true })
  survey?: Survey;

  @OneToMany(() => UserCharacterOwnership, (ownership) => ownership.user, { cascade: true })
  ownedCharacters?: UserCharacterOwnership[];

  @OneToMany(() => Feedback, (feedback) => feedback.user, { cascade: true })
  feedbacks?: Feedback[];

  @OneToMany(() => Report, (report) => report.user, { cascade: true })
  reports?: Report[];

  @OneToMany(() => Session, (session) => session.user, { cascade: true })
  sessions?: Session[];

  @OneToMany(() => Device, (device) => device.user, { cascade: true })
  devices?: Device[];

  @OneToMany(() => UserProgressHistory, (history) => history.user, { cascade: true })
  progressHistories?: UserProgressHistory[];

  @OneToMany(() => HistoryRoleplayLivekit, (history) => history.user, { cascade: true })
  historiesRoleplay?: HistoryRoleplayLivekit[];

  @OneToMany(() => FreetalkHistory, (history) => history.user, { cascade: true })
  freetalkHistories?: FreetalkHistory[];
}
