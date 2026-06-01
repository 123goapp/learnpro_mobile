import { Column, Entity, Index, OneToMany } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { CharacterSpeed } from '../../../common/enums/character-speed.enum';
import { CharacterStatus } from '../../../common/enums/character-status.enum';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLanguage } from '../../../common/enums/response-language.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';
import { ResponseMode } from '../../../common/enums/response-mode.enum';
import { UserCharacterOwnership } from './user-character-ownership.entity';
import { Gender } from 'src/common/enums/gender.enum';

@Entity('characters')
@Index('idx_characters_name', ['name'])
@Index('idx_characters_status', ['status'])
@Index('idx_characters_country_code', ['countryCode'])
@Index('idx_characters_response_language', ['responseLanguage'])
@Index('idx_characters_price', ['price'])
@Index('idx_characters_open_date', ['openDate'])
@Index('idx_characters_is_active', ['isActive'])
export class Character extends AppBaseEntity {
  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'text', array: true })
  personality: string[];

  @Column({ type: 'enum', enum: CharacterSpeed, enumName: 'character_speed_enum' })
  speed: CharacterSpeed;

  @Column({ type: 'varchar', length: 500 })
  avatar: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  avatarBackground: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  picture: string;

  @Column({ name: 'country_code', type: 'varchar', length: 10 })
  countryCode: string;

  @Column({
    name: 'gender',
    type: 'enum',
    enum: Gender,
    enumName: 'gender_enum',
    nullable: true,
    default: Gender.MALE,
  })
  gender: Gender;

  @Column({ type: 'enum', enum: CharacterStatus, enumName: 'character_status_enum' })
  status: CharacterStatus;

  @Column({ name: 'open_date', type: 'timestamptz', nullable: true })
  openDate?: Date | null;

  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive: boolean;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price: string;

  @Column({ name: 'video_url', type: 'varchar', length: 500 })
  videoUrl: string;

  @Column({ name: 'picture_home', type: 'varchar', length: 500, nullable: true })
  picturehome: string;

  @Column({ name: 'background_home', type: 'varchar', length: 500, nullable: true })
  backgroundHome: string;

  @Column({ name: 'thumbnail_video_vert', type: 'varchar', length: 500, nullable: true })
  thumbnailVideoVert: string;

  @Column({ name: 'thumbnail_video_hor', type: 'varchar', length: 500, nullable: true })
  thumbnailVideoHor: string;

  @Column({ name: 'time_voice_learn', type: 'varchar', nullable: true })
  timeVoiceLearn: string;

  @Column({ name: 'time_silient_learn', type: 'varchar', nullable: true })
  timeSilientLearn: string;

  @Column({ name: 'video_vert_listen_url', type: 'varchar', length: 500, nullable: true })
  videoVertListenUrl: string;

  @Column({ name: 'video_vert_speak_url', type: 'varchar', length: 500, nullable: true })
  videoVertSpeakUrl: string;

  @Column({ name: 'video_heri_listen_url', type: 'varchar', length: 500, nullable: true })
  videoHeriListenUrl: string;

  @Column({ name: 'video_heri_speak_url', type: 'varchar', length: 500, nullable: true })
  videoHeriSpeakUrl: string;

  @Column({ name: 'voice_intro', type: 'text' })
  voiceIntro: string;

  @Column({ name: 'intro_message', type: 'text' })
  introMessage: string;

  @Column({
    name: 'response_language',
    type: 'enum',
    enum: ResponseLanguage,
    enumName: 'response_language_enum',
  })
  responseLanguage: ResponseLanguage;

  @Column({
    name: 'response_mode',
    type: 'enum',
    enum: ResponseMode,
    enumName: 'response_mode_enum',
  })
  responseMode: ResponseMode;

  @Column({
    name: 'feedback_style',
    type: 'enum',
    enum: FeedbackStyle,
    enumName: 'feedback_style_enum',
  })
  feedbackStyle: FeedbackStyle;

  @Column({
    name: 'response_length',
    type: 'enum',
    enum: ResponseLength,
    enumName: 'response_length_enum',
  })
  responseLength: ResponseLength;

  @OneToMany(() => UserCharacterOwnership, (ownership) => ownership.character)
  ownerships?: UserCharacterOwnership[];
}
