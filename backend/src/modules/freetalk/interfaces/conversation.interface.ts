export enum ConversationRoleEnum {
  USER = 'user',
  ASSISTANT = 'assistant',
}
export interface IConversationSavedToRedis {
  role: ConversationRoleEnum;
  content: string;
  timestamp: number;
  room_id: string;
}
