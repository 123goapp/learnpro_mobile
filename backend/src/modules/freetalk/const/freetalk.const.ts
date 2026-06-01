export const FREETALK_MESSAGE = {
  NOT_FOUND: 'Conversation not found',
  USER_NOT_FOUND: 'User not found',
  SUMMARY_NOT_ENOUGH: 'Not enough messages to summarize',
  SUMMARY_SUCCESS: 'Summary generated successfully',
} as const;

export enum FreetalkUserType {
  USER = 'user',
  AI = 'ai',
}

export enum FreetalkHistoryType {
  FREETALK = 'freetalk',
  TRANSLATE = 'translate',
}
