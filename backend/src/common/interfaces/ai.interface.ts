import { Readable } from 'stream';
import { Express, Request } from 'express';
import { AIKey } from './ai.key';

export interface IToken {
  token: string;
  expiredAt: Date;
}

export interface IAIPayload {
  content?: string;
  subContent?: string;
  maxOutputTokens?: number;
  struct?: object;
  voice?: string;
  instructions?: string;
  imageUrl?: string;
  file?: Express.Multer.File;
  files?: Express.Multer.File[];
  stream?: boolean;
  mode?: AIResponseMode;
  tools?: unknown[]; // List of tools available for the AI
  tool_choice?: object;
  generationConfig?: object; // Configuration for AI generation
  systemInstruction?: object; // System-level instructions for the AI
  cachedContent?: string; // Cached content for AI to reference
  isGenImage?: boolean; // Flag to indicate if image generation is enabled
  codeProject?: string; // Code project identifier for tracking
  api?: string; // API endpoint being called
  model?: AITypeEnum; // AI model to be used
  modelId?: string; // AI model to be used
  temperature?: number; // Temperature setting for AI response
  formatStream?: boolean;
  feature?: AIFeatureApiEnum; // Detected intent of the request
}

export interface IAIPayloadProxy extends IAIPayload {
  codeProject?: string; // Code project identifier for tracking
  appVersion?: string; // Application version making the request
  location?: string; // Location of the user
  req?: Request; // Express request object for additional context
}

export interface IMessageContent {
  type: string;
  text?: string;
  image_url?: { url: string };
  file_id?: string;
}

export interface IMessage {
  role: 'user' | 'system';
  content: IMessageContent[] | string;
}

export enum AIResponseMode {
  CHAT = 'chat',
  THINKING = 'thinking',
  SEARCH = 'search',
  TOOLS = 'tools',
  READ = 'read',
  CODE = 'code',
}

export interface IElbLogStats {
  imageGemini: number;
  textGemini: number;
  openAiCallText: number;
  openAiFallbackText: number;
  openAiSearch: number;
  openAiTools: number;
  speechToText: number;
  textToSpeech: number;
  openAiCallTextFromMidnight: number;
  openAiFallbackTextFromMidnight: number;
}

export interface IDataAPI {
  prompt: IAIPayload;
  key?: string;
  model?: AITypeEnum;
  modelImage?: AITypeEnum;
  isBusiness?: boolean;
}

export interface IDetectIntentResult {
  feature: AIFeatureApiEnum;
  config: object;
}

export enum AITypeEnum {
  ChatGPT35 = 'gpt-3.5-turbo',
  ChatGPT40 = 'gpt-4o',
  ChatGPT41 = 'gpt-4.1',
  ChatGPT41MINI = 'gpt-4.1-mini',
  ChatGPT40MINI = 'gpt-4o-mini',
  ChatGpt5 = 'gpt-5',
  ChatGpt5_NANO = 'gpt-5-nano',
  ChatGpt5MINI = 'gpt-5-mini',
  ChatGpt51 = 'gpt-5.1',
  ChatGpt51_CHAT = 'gpt-5.1-chat-latest',
  ChatGpt52 = 'gpt-5.2',
  ChatGpt52_CHAT = 'gpt-5.2-chat-latest',
  ChatGPT40MINITTS = 'gpt-4o-mini-tts',
  GEMINI = 'gemini-pro',
  GEMINI_TEXT_25_FLASH = 'gemini-2.5-flash',
  GEMINI_TEXT_25_PRO = 'gemini-2.5-pro',
  GEMINI_TEXT_3_FLASH = 'gemini-3-flash-preview',
  GEMINI_TEXT_3_PRO = 'gemini-3-pro-preview',
  GEMINI_IMAGE_20_FLASH = 'gemini-2.0-flash-preview-image-generation',
  GEMINI_IMAGE_25_FLASH = 'gemini-2.5-flash-image',
  CLAUDE_35 = 'claude-3-5-sonnet-20241022',
  CLAUDE_HAIKU_45 = 'claude-haiku-4-5',
  DEEPSEEK_CHAT = 'deepseek-chat',
  DEEPSEEK_REASONER = 'deepseek-reasoner',
  DEEPSEEK_32 = 'DeepSeek-V3.2',
  DEEPSEEK_R1 = 'DeepSeek-R1',
  GROK_4_FAST_NON_REASONING = 'grok-4-fast-non-reasoning',
  GROK_4_REASONING = 'grok-4-fast-reasoning',
  LLAMA_4 = 'Llama-4-Maverick-17B-128E-Instruct-FP8',
  PROX_SEARCH_IMAGE = 'prox-search-image',
  PROX_FACE_SWAP_IMAGE = 'prox-face-swap-image',
  PROX_GEN_LOGO_IMAGE = 'prox-gen-logo-image',
}

export enum AITypeFuncEnum {
  OPENAI_TEXT = 'openai_text',
  OPENAI_IMAGE = 'openai_image',
  OPENAI_SEARCH = 'openai_search',
  OPENAI_TOOLS = 'openai_tools',
  OPENAI_STT = 'openai_stt',
  OPENAI_TTS = 'openai_tts',
  GEMINI_TEXT = 'gemini_text',
  GROK_TEXT = 'grok_text',
  LLAMA_TEXT = 'llama_text',
  GEMINI_IMAGE_TO_IMAGE = 'gemini_image_to_image',
  GEMINI_IMAGE_TO_MULTI_IMAGE = 'gemini_image_to_multi_image',
  GEMINI_TEXT_TO_IMAGE = 'gemini_text_to_image',
  GEMINI_READ_FILE = 'gemini_read_file',
  CLAUDE_TEXT = 'claude_text',
  DEEPSEEK_TEXT = 'deepseek_text',
  YESCALE_TEXT = 'yescale_text',
  ASSEMBLYAI_STT = 'assemblyai_stt',
  DEEPGRAM_STT = 'deepgram_stt',
  ASSEMBLYAI_TTS = 'assemblyai_tts',
  DEEPGRAM_TTS = 'deepgram_tts',
  AZURE_TTS = 'azure_tts',
  AZURE_STT = 'azure_stt',
  PROX_SEARCH_IMAGE = 'prox_search_image',
  PROX_FACE_SWAP_IMAGE = 'prox_face_swap_image',
  PROX_GEN_LOGO_IMAGE = 'prox_gen_logo_image',
}

export const MODEL_ID_CONFIG: Record<string, string> = {
  [AITypeEnum.ChatGPT40MINI]: '1',
  [AITypeEnum.ChatGpt5_NANO]: '2',
  [AITypeEnum.ChatGpt51_CHAT]: '3',
  [AITypeEnum.ChatGpt52_CHAT]: '4',
  [AITypeEnum.GEMINI_TEXT_25_FLASH]: '5',
  [AITypeEnum.GEMINI_TEXT_25_PRO]: '6',
  [AITypeEnum.GEMINI_TEXT_3_FLASH]: '7',
  [AITypeEnum.GEMINI_TEXT_3_PRO]: '8',
  [AITypeEnum.GEMINI_IMAGE_25_FLASH]: '9',
  [AITypeEnum.CLAUDE_HAIKU_45]: '10',
  [AITypeEnum.DEEPSEEK_32]: '11',
  [AITypeEnum.GROK_4_FAST_NON_REASONING]: '12',
  [AITypeEnum.LLAMA_4]: '13',
  [AITypeEnum.PROX_SEARCH_IMAGE]: '14',
  [AITypeEnum.PROX_FACE_SWAP_IMAGE]: '15',
  [AITypeEnum.PROX_GEN_LOGO_IMAGE]: '16',
};

export enum ImageGenTypeEnum {
  TEXT_TO_IMAGE = 't2i',
  IMAGE_TO_IMAGE = 'i2i',
}

export enum AIKeyTypeEnum {
  OPENAI = 'openai',
  GEMINI = 'gemini',
  CLAUDE = 'claude',
  DEEPSEEK = 'deepseek',
  YESCALE = 'yescale',
  ASSEMBLYAI = 'assemblyai',
  DEEPGRAM = 'deepgram',
  AZURE = 'azure',
  PROX_IMAGE = 'prox_image',
  GROK = 'grok',
  LLAMA = 'llama',
  AZURE_OPENAI = 'azure_openai',
  AZURE_DEESEEK = 'azure_deepseek',
  AZURE_GROK = 'azure_grok',
  AZURE_LLAMA = 'azure_llama',
  AZURE_CLAUDE = 'azure_claude',
}

export enum AIProjectEnum {
  GO = 'Go',
  FARI = 'Fari',
  BEE = 'Bee',
  LEARN = 'Learn',
}

export enum AIFeatureEnum {
  LOGO_DESIGN = 'LogoDesign',
  IMAGE_GEN = 'ImageGen',
  CHAT = 'Chat',
}

export enum AIFeatureApiEnum {
  LOGO_DESIGN = 'logo-design',
  LOGOS_DESIGN = 'logos-design',
  IMAGE_GEN = 'gen-image',
  CHAT = 'chat',
  READ_FILE = 'read-file',
  AI_SIGNATURE = 'ai-signature',
}

export enum AISpeechEnum {
  OPENAI = 'openai',
  ASSEMBLYAI = 'assemblyai',
  DEEPGRAM = 'deepgram',
  AZURE = 'azure',
}

export enum DeviceTypeEnum {
  IOS = 'IOS',
  ANDROID = 'android',
}

export const AITypeList = {
  [AITypeEnum.ChatGPT35]: AIKeyTypeEnum.OPENAI,
  [AITypeEnum.ChatGPT40]: AIKeyTypeEnum.OPENAI,
  [AITypeEnum.ChatGPT40MINI]: AIKeyTypeEnum.OPENAI,
  [AITypeEnum.GEMINI]: AIKeyTypeEnum.GEMINI,
  [AITypeEnum.CLAUDE_35]: AIKeyTypeEnum.CLAUDE,
};

export enum TypeLimitEnum {
  ACTIVE = 0,
  RPM = 1,
  RPD = 2,
  TPM = 3,
  INVALID = 4,
}

export enum ChatLogPurchaseEnum {
  PURCHASE = 1,
  VERIFY_AND = 2,
  VERIFY_IOS = 3,
  VERIFY_GOOGLE = 4,
}

export interface IAIConfig {
  models: Array<{
    type: AITypeEnum;
    percent: number;
    status: boolean;
  }>;
  keys: {
    [key in AIKeyTypeEnum]?: string[];
  };
}

// export interface IAIKeyUsage {
//   key: string;
//   perMin: number;
//   perDay: number;
//   timePerMin?: Date;
// }

export interface ICustomLock {
  key: string;
  value: string;
}

export interface IAIKeyUsage {
  key: string;
  perMin?: number;
  perDay?: number;
  tokenLimit?: number;
  timePerMin?: Date;
  timePerDay?: Date;
  isBlocked?: boolean; // Đánh dấu key không khả dụng
  isTokenLimit?: boolean; // Đánh dấu key đã bị xóa
  isRequestLimit?: boolean; // Đánh dấu key đã bị giới hạn request
  isRequestImageLimit?: boolean; // Đánh dấu key đã bị giới hạn request
}

export interface IKeyError {
  key: string;
  code: string;
  errorTurn: number;
  keyLength?: number;
  keyType?: AIKeyTypeEnum | string;
  message?: string;
  func?: string;
  codeProject?: string;
  api?: string;
  files?: Express.Multer.File[];
}

export interface IValidKey {
  aiKeyUsage: IAIKeyUsage | null;
  lock: ICustomLock | null;
  lockKey: string | null;
}

export interface ITotalRequestELB {
  loadBalancer: string;
  startTime: string;
  endTime: string;
  totalRequests: number;
  message?: string;
}

export interface IQuotaLimitIntegrity {
  countQuotaLimit: number;
  status: boolean;
}

export interface IChatUpdateQuota {
  userId: string;
  modelId: string;
}
export interface ITokenCheckIntegrityParams {
  ischecktoken: string;
  token: string;
  packagename: string;
  productid: string;
  ip: string;
  codeProject: string;
  appVersion: string;
  device: string;
  deviceid?: string;
  checkindex?: string;
  location: string;
  req: Request;
}

export interface IKeys {
  length: number;
  keys: AIKey[] | string[];
}

export interface IKeyLimit {
  key: string;
  typeLimit: number;
}

export interface ISpeechToTextRes {
  text: string;
  usage?: {
    type?: string;
    seconds?: number;
  };
}

export interface IImageFariRes {
  dataUrl?: Readable | null;
  dataBase64?: Readable | null;
}

export interface IExtractTokenUsage {
  dto: unknown;
  model: string;
  fullText?: string;
  usage?: unknown;
}

export interface IQueueTokenUsage {
  tokenInput: number;
  tokenOutput: number;
  model: string;
  service: string;
  appName: string;
  userTier: string;
}

export interface IPurchaseLog {
  type?: DeviceTypeEnum | string;
  ip?: string;
  token?: string;
  status?: boolean;
  country?: string;
  timeReq?: string | Date;
  timeRes?: string | Date;
  packageName?: string;
  productId?: string;
  paymentState?: number;
  codeProject?: string;
  appVersion?: string;
  device?: string;
  deviceId?: string;
  checkIndex?: string;
  appRecognitionVerdict?: string;
  certificateSha256Digest?: string;
  cause?: string;
}
export interface IHandleTokenLog
  extends Omit<
    IQueueTokenUsage,
    'tokenInput' | 'tokenOutput' | 'provider' | 'appName' | 'userTier'
  > {
  dto: unknown;
  fullText?: string;
  usage?: unknown;
}

export interface IPurchaseChatGo {
  packageName: string;
  productId: string;
  token: string;
  isSubscription?: boolean;
  ip?: string;
  codeProject?: string;
  appVersion?: string;
  device?: string;
  deviceId?: string;
  checkIndex?: string;
  location?: string;
}

export interface ICredentialPurchaseAnd {
  clientEmail: string;
  privateKey: string;
}
export interface ICredentialAppIntegrity {
  googleClientEmail: string;
  googlePrivateKey: string;
  packageName: string;
}

export interface IIntegrityData {
  timestampMillis: number;
  requestPackageName?: string;
  packageName?: string;
  appRecognitionVerdict?: string;
  certificateSha256Digest?: string;
  versionCode?: string;
  appLicensingVerdict?: string;
}

export interface IIntegrityPayload {
  requestDetails?: {
    timestampMillis?: string | number;
    nonce?: string;
    requestPackageName?: string;
  };
  appIntegrity?: {
    packageName?: string;
    appRecognitionVerdict?: string;
    versionCode?: string;
    certificateSha256Digest?: string[];
  };
  accountDetails?: {
    appLicensingVerdict?: string;
  };
}

export interface IVerifyPurchaseParams {
  packageName: string;
  productId: string;
  tokenPurchase: string;
  isSubscription: boolean;
  ip: string;
  codeProject: string;
  appVersion?: string;
  device?: string;
  deviceId?: string;
  checkIndex?: string;
  location?: string;
}

export interface IFaceSwapPayload {
  templateBase64: string;
  sourceFace: Express.Multer.File;
  skipEnhance?: boolean;
}

export interface IBaseChatTracking {
  userType: string | null;
  userId: string | null;
  deviceId: string | null;
  deviceName: string | null;
  deviceType: string | null;
  model: string | null;
  ip: string | null;
  messageRes: string | null;
  countryId: string | null;
  language: string | null;
  appVersion: string | null;
  content: string | null;
  productId: string | null;
  packageName: string | null;
  tokenIntegrity: string | null;
  tokenIntegrityIps: string | null;
  tokenPurchase: string | null;
  project: string | null;
  serviceApi: string | null;
}

export enum TrackingTypeEnum {
  AI_SUCCESS = 'ai-success',
  AI_ERROR = 'ai-error',
  GUARD_ERROR = 'guard-error',
}

export interface IChatTrackingOptions {
  type: TrackingTypeEnum;

  /** ms xử lý */
  ms?: string;
  msTotal?: string;

  /** response của AI khi success */
  aiResponse?: {
    text?: string;
    [key: string]: unknown;
  };

  /** error khi fail */
  error?: unknown;
}

export interface IChatTrackingLog extends IBaseChatTracking {
  messageText: string | null;
  messageRes: string | null;
  imageInput?: string[] | null;
  imageOutput?: string[] | null;
  responseTime: string;
  responseTimeTotal: string;
  code: string | null;
  errorMessage: string | null;
  apiServer: string | null;
}

export interface IOutputStreamFormat {
  contentText?: string;
  contentTextReasoning?: string;
  action?: {
    type?: string;
    query?: string;
  };
  annotations?: Array<{
    type?: string;
    start_index?: number;
    end_index?: number;
    title?: string;
    url?: string;
  }>;
}
