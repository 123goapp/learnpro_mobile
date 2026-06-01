import { Character } from '../../character/entities/character.entity';
import { UserCharacterOwnership } from '../../character/entities/user-character-ownership.entity';
import { Device } from '../../device/entities/device.entity';
import { Feedback } from '../../feedback/entities/feedback.entity';
import { Profile } from '../../profile/entities/profile.entity';
import { Report } from '../../report/entities/report.entity';
import { Session } from '../../session/entities/session.entity';
import { Survey } from '../../survey/entities/survey.entity';

export interface UserRelations {
  profile?: Profile | null;
  survey?: Survey | null;
  ownedCharacters?: UserCharacterOwnership[];
  selectedCharacter?: Character | null;
  feedbacks?: Feedback[];
  reports?: Report[];
  sessions?: Session[];
  devices?: Device[];
}

export enum IUserLevel {
  Foundation = 1, // Foundation (Pre-A1)
  Elementary = 2, // Elementary (A1)
  PreIntermediate = 3, // Pre-Intermediate (A2)
  Intermediate = 4, // Intermediate (B1)
  UpperIntermediate = 5, // Upper-Intermediate (B2)
}
