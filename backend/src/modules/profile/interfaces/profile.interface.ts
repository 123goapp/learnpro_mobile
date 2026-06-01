import { Gender } from '../../../common/enums/gender.enum';
import { Level } from '../../../common/enums/level.enum';

export interface ProfileSummary {
  id: string;
  name: string;
  nativeLanguage: string;
  gender: Gender;
  level: Level;
}
