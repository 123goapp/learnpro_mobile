import { CharacterSpeed } from '../../../common/enums/character-speed.enum';
import { CharacterStatus } from '../../../common/enums/character-status.enum';
import { FeedbackStyle } from '../../../common/enums/feedback-style.enum';
import { ResponseLanguage } from '../../../common/enums/response-language.enum';
import { ResponseLength } from '../../../common/enums/response-length.enum';
import { ResponseMode } from '../../../common/enums/response-mode.enum';

export interface CharacterSummary {
  id: string;
  name: string;
  speed: CharacterSpeed;
  status: CharacterStatus;
  responseLanguage: ResponseLanguage;
  responseMode: ResponseMode;
  feedbackStyle: FeedbackStyle;
  responseLength: ResponseLength;
}
