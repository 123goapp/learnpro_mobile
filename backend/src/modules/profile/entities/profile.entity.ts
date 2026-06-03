import { Column, Entity, Index, JoinColumn, OneToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { Gender } from '../../../common/enums/gender.enum';
import { Level } from '../../../common/enums/level.enum';
import { User } from '../../user/entities/user.entity';

@Entity('profiles')
@Index('idx_profiles_gender', ['gender'])
@Index('idx_profiles_level', ['level'])
@Index('idx_profiles_user_id_unique', ['userId'], { unique: true })
export class Profile extends AppBaseEntity {
  @Column({ name: 'native_language', type: 'varchar', length: 50 })
  nativeLanguage: string;

  // ISO code (e.g. "vi", "es", "zh-Hans") the FE uses as translate targetLang.
  // Additive: nullable so existing rows are unaffected; absence falls back to
  // the FE default ("en"). Persisted so a profile reload does not wipe it.
  @Column({ name: 'native_language_code', type: 'varchar', length: 20, nullable: true })
  nativeLanguageCode?: string | null;

  // Tutor SPEAKING/TEACHING language ("Ngôn ngữ của gia sư" on the Learning
  // settings sheet). FREE-FORM string (the FE picker offers ~50 languages as
  // display names e.g. "Vietnamese (Tiếng Việt)"), so this is NOT the strict
  // `response_language_enum` used by Character (EN/ES/FR/DE/TH). Distinct from
  // `nativeLanguage` which is the TRANSLATION language. Additive + nullable:
  // when absent the tutor language DEFAULTS to `nativeLanguage` (resolved at
  // read time in agent-context), so existing rows are unaffected.
  @Column({ name: 'response_language', type: 'varchar', length: 50, nullable: true })
  responseLanguage?: string | null;

  @Column({ name: 'country_code', type: 'varchar', length: 10, nullable: true })
  countryCode: string;

  @Column({ type: 'varchar', length: 20 })
  age: string;

  @Column({ type: 'enum', enum: Gender, enumName: 'gender_enum' })
  gender: Gender;

  @Column({ type: 'varchar', nullable: true })
  prediction: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'enum', enum: Level, enumName: 'level_enum' })
  level: Level;

  @Column({
    name: 'current_level',
    type: 'enum',
    enum: Level,
    enumName: 'level_enum',
    nullable: true,
  })
  currentLevel?: Level | null;

  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @OneToOne(() => User, (user) => user.profile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;
}
