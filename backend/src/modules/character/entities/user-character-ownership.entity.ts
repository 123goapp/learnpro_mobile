import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { AppBaseEntity } from '../../../common/base/entities/app-base.entity';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';
import { User } from '../../user/entities/user.entity';
import { Character } from './character.entity';

@Entity('user_character_ownerships')
@Index('idx_user_character_user_id', ['userId'])
@Index('idx_user_character_character_id', ['characterId'])
@Index('idx_user_character_unique', ['userId', 'characterId'], { unique: true })
export class UserCharacterOwnership extends AppBaseEntity {
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string;

  @Column({ name: 'character_id', type: 'uuid' })
  characterId: string;

  @Column({
    name: 'response_length',
    type: 'enum',
    enum: ResponseLength,
    enumName: 'ownership_response_length_enum',
    nullable: true,
  })
  responseLength?: ResponseLength | null;

  @Column({
    name: 'feedback_style',
    type: 'enum',
    enum: FeedbackStyle,
    enumName: 'ownership_feedback_style_enum',
    nullable: true,
  })
  feedbackStyle?: FeedbackStyle | null;

  @ManyToOne(() => User, (user) => user.ownedCharacters, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Character, (character) => character.ownerships, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'character_id' })
  character: Character;
}
