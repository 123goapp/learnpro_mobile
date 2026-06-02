import { ForbiddenException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';
import { FreetalkHistoryType } from '@modules/freetalk/const/freetalk.const';
import { Level } from 'src/common/enums/level.enum';
import { PaymentStatus } from 'src/common/enums/payment-status.enum';
import { aesConfig } from '../../configs/configs.constants';

const secretKey = aesConfig.secretKey;
const keyExpiration = aesConfig.expiresIn;

const FREETALK_AGENT_NAME = 'freetalk-agent';
const DEMO_PRO_AGENT_NAME = 'demo-agent';
const LEARN_PRO_AGENT_NAME = 'learnpro';
const ROLEPLAY_AGENT_NAME = 'roleplay-agent';
const TRANSLATE_AGENT_NAME = 'translate-agent';

const DISPATCH_LOCK_TTL_MS = Number(process.env.LIVEKIT_DISPATCH_LOCK_TTL_MS || 3 * 60 * 60 * 1000);
const DISPATCH_LOCK_DIR = process.env.LIVEKIT_DISPATCH_LOCK_DIR || '/tmp/livekit-dispatch-locks';

type DispatchLockPayload = {
  room: string;
  agentName: string;
  livekitUrl: string;
  createdAt: number;
  expiresAt: number;
};

type DispatchLockResult = {
  acquired: boolean;
  lockFile: string;
  lockedByAgentName?: string;
  expiresAt?: number;
};

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing ${name}`);
  }

  return value;
}

function getDispatchLockFile(livekitUrl: string, room: string): string {
  const rawKey = `${livekitUrl}:${room}`;
  const hash = crypto.createHash('sha256').update(rawKey).digest('hex');

  return `${DISPATCH_LOCK_DIR}/${hash}.json`;
}

function isFileExistsError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'EEXIST'
  );
}

function isFileNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  );
}

async function ensureDispatchLockDir(): Promise<void> {
  await fs.mkdir(DISPATCH_LOCK_DIR, { recursive: true });
}

async function readDispatchLock(lockFile: string): Promise<DispatchLockPayload | null> {
  try {
    const raw = await fs.readFile(lockFile, 'utf8');
    const parsed = JSON.parse(raw) as DispatchLockPayload;

    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

async function removeDispatchLock(lockFile: string): Promise<void> {
  try {
    await fs.unlink(lockFile);
  } catch (error) {
    if (!isFileNotFoundError(error)) {
      throw error;
    }
  }
}

async function acquireDispatchLock(params: {
  livekitUrl: string;
  room: string;
  agentName: string;
}): Promise<DispatchLockResult> {
  const { livekitUrl, room, agentName } = params;

  await ensureDispatchLockDir();

  const now = Date.now();
  const lockFile = getDispatchLockFile(livekitUrl, room);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const payload: DispatchLockPayload = {
        room,
        agentName,
        livekitUrl,
        createdAt: now,
        expiresAt: now + DISPATCH_LOCK_TTL_MS,
      };

      const handle = await fs.open(lockFile, 'wx');

      try {
        await handle.writeFile(JSON.stringify(payload));
      } finally {
        await handle.close();
      }

      return {
        acquired: true,
        lockFile,
        lockedByAgentName: agentName,
        expiresAt: payload.expiresAt,
      };
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error;
      }

      const existingLock = await readDispatchLock(lockFile);

      if (!existingLock || !existingLock.expiresAt || existingLock.expiresAt <= now) {
        await removeDispatchLock(lockFile);
        continue;
      }

      return {
        acquired: false,
        lockFile,
        lockedByAgentName: existingLock.agentName,
        expiresAt: existingLock.expiresAt,
      };
    }
  }

  const existingLock = await readDispatchLock(lockFile);

  return {
    acquired: false,
    lockFile,
    lockedByAgentName: existingLock?.agentName,
    expiresAt: existingLock?.expiresAt,
  };
}

function isLiveKitDispatchAlreadyExistsError(error: unknown): boolean {
  const message = String(
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : JSON.stringify(error),
  ).toLowerCase();

  return (
    message.includes('already exists') ||
    message.includes('already dispatched') ||
    message.includes('duplicate') ||
    message.includes('409') ||
    message.includes('conflict')
  );
}

async function createDispatchOnce(params: {
  livekitUrl: string;
  apiKey: string;
  apiSecret: string;
  room: string;
  agentName: string;
  metadata: string;
}): Promise<void> {
  const { livekitUrl, apiKey, apiSecret, room, agentName, metadata } = params;

  const lock = await acquireDispatchLock({
    livekitUrl,
    room,
    agentName,
  });

  if (!lock.acquired) {
    console.log(
      `[LiveKitDispatch] skipped room=${room} agent=${agentName} lockedBy=${lock.lockedByAgentName || 'unknown'}`,
    );
    return;
  }

  try {
    const dispatchClient = new AgentDispatchClient(livekitUrl, apiKey, apiSecret);

    await dispatchClient.createDispatch(room, agentName, {
      metadata,
    });

    console.log(`[LiveKitDispatch] created room=${room} agent=${agentName}`);
  } catch (error) {
    if (isLiveKitDispatchAlreadyExistsError(error)) {
      console.log(`[LiveKitDispatch] already_exists room=${room} agent=${agentName}`);
      return;
    }

    await removeDispatchLock(lock.lockFile);
    throw error;
  }
}

export function parseKey(timeStamps: number, key: string): boolean {
  const detailKey = hashHmacSha512(timeStamps, secretKey);

  if (Date.now() - timeStamps > keyExpiration) {
    throw new ForbiddenException('Time stamps over');
  }

  if (key !== detailKey) {
    throw new ForbiddenException('Key is invalid');
  }

  return true;
}

export function hashHmacSha512(valueToHash: number, secretKey?: string): string {
  secretKey = aesConfig.secretKey;

  const valueBytes = Buffer.from(valueToHash.toString());
  const hmac = crypto.createHmac('sha512', Buffer.from(secretKey));

  return hmac.update(valueBytes).digest('base64');
}

export interface DecodedLiveKitToken extends JwtPayload {
  iss: string;
  sub: string;
  name?: string;
  metadata?: string;
  video?: {
    roomJoin?: boolean;
    room?: string;
    canPublish?: boolean;
    canSubscribe?: boolean;
  };
}

export function decodeLiveKitToken(token: string): DecodedLiveKitToken {
  const decoded = jwt.decode(token);

  if (!decoded || typeof decoded === 'string') {
    throw new Error('Invalid LiveKit token');
  }

  return decoded as DecodedLiveKitToken;
}

export async function generateToken(params: {
  identity: string;
  lessonId: number;
  name: string;
  room: string;
  language: string;
  level: Level;
  paymentStatus: PaymentStatus;
  conversationType?: FreetalkHistoryType;
}): Promise<string> {
  const { identity, lessonId, name, room, language, level, paymentStatus, conversationType } =
    params;

  const apiKey = getRequiredEnv('LIVEKIT_API_KEY_LEARN_PATH');
  const apiSecret = getRequiredEnv('LIVEKIT_API_SECRET_LEARN_PATH');
  const livekitUrl = getRequiredEnv('LIVEKIT_WS_URL');

  // For the FREETALK / TRANSLATE flows the `lessonId` iOS sends here
  // is actually a `FreetalkHistory.id` (a conversation primary key,
  // not a learning lesson). We embed it under BOTH `lesson_id` (kept
  // for backward-compat with anything that already reads it) and
  // `conversation_id` (the name the Python `agent-freetalk` worker
  // actually uses to fetch its context). iOS code is unchanged.
  const metadata = JSON.stringify({
    char_id: 'daisy',
    user_id: identity,
    userId: identity,
    lesson_id: lessonId,
    lessonId,
    conversation_id: lessonId,
    conversationId: lessonId,
    language,
    level: mappingLevelName(level),
    conversation_type: conversationType ?? FreetalkHistoryType.FREETALK,
    type_user:
      paymentStatus === PaymentStatus.PAID || paymentStatus === PaymentStatus.FREE_TRIAL
        ? PaymentStatus.PAID
        : PaymentStatus.FREE,
  });

  await createDispatchOnce({
    livekitUrl,
    apiKey,
    apiSecret,
    room,
    agentName: FREETALK_AGENT_NAME,
    metadata,
  });

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name,
    metadata,
    ttl: '24h',
  });

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export async function generateTokenDemo(params: {
  identity: string;
  name: string;
  level: Level;
  nativeLanguage: string;
  room: string;
}): Promise<string> {
  const { identity, name, room, level, nativeLanguage } = params;

  const apiKey = getRequiredEnv('LIVEKIT_API_KEY_LEARN_PATH');
  const apiSecret = getRequiredEnv('LIVEKIT_API_SECRET_LEARN_PATH');
  const livekitUrl = getRequiredEnv('LIVEKIT_WS_URL');

  const metadata = JSON.stringify({
    user_id: identity,
    userId: identity,
    level: mappingLevelName(level),
    native_language: nativeLanguage,
  });

  await createDispatchOnce({
    livekitUrl,
    apiKey,
    apiSecret,
    room,
    agentName: DEMO_PRO_AGENT_NAME,
    metadata,
  });

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name,
    metadata,
    ttl: '24h',
  });

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export async function generateTokenLearnPath(params: {
  identity: string;
  name: string;
  room: string;
  lessonId: number;
  language?: string;
  voice?: string;
}): Promise<string> {
  const { identity, name, room, lessonId, language, voice } = params;

  const apiKey = getRequiredEnv('LIVEKIT_API_KEY_LEARN_PATH');
  const apiSecret = getRequiredEnv('LIVEKIT_API_SECRET_LEARN_PATH');
  const livekitUrl = getRequiredEnv('LIVEKIT_WS_URL');

  const metadata = JSON.stringify({
    user_id: identity,
    userId: identity,
    lesson_id: lessonId,
    lessonId,
    language: language || 'en',
    target_language: language || 'en',
    targetLanguage: language || 'en',
    voice,
  });

  await createDispatchOnce({
    livekitUrl,
    apiKey,
    apiSecret,
    room,
    agentName: LEARN_PRO_AGENT_NAME,
    metadata,
  });

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name,
    metadata,
    ttl: '24h',
  });

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export async function generateTokenTranslate(params: {
  identity: string;
  sourceLanguage: string;
  targetLanguage: string;
  room: string;
  conversationType: string;
  conversationId?: number;
}): Promise<string> {
  const { identity, sourceLanguage, targetLanguage, room, conversationType, conversationId } =
    params;

  const apiKey = getRequiredEnv('LIVEKIT_TRANSLATE_API_KEY');
  const apiSecret = getRequiredEnv('LIVEKIT_TRANSLATE_API_SECRET');
  const livekitUrl = getRequiredEnv('LIVEKIT_TRANSLATE_WS_URL');

  // The Python `agent-livetranslate` worker reads `src_lang` / `tgt_lang`
  // for the interpreter direction and `conversation_id` to persist each turn
  // to the TRANSLATE FreetalkHistory. We embed every alias so the agent's
  // `_pick_first` resolves regardless of which key it checks. iOS is
  // unchanged (it never reads these dispatch-only keys).
  const metadata = JSON.stringify({
    user_id: identity,
    userId: identity,
    src_lang: sourceLanguage,
    source_language: sourceLanguage,
    sourceLanguage,
    tgt_lang: targetLanguage,
    target_language: targetLanguage,
    targetLanguage,
    conversation_id: conversationId,
    conversationId,
    conversation_type: conversationType,
    conversationType,
  });

  // Explicit dispatch — same mechanism as freetalk/roleplay/learnpath. Without
  // this no `translate-agent` joins the room and the mic just echoes silence.
  await createDispatchOnce({
    livekitUrl,
    apiKey,
    apiSecret,
    room,
    agentName: TRANSLATE_AGENT_NAME,
    metadata,
  });

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    metadata,
    ttl: '24h',
  });

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export async function generateTokenRoleplay(params: {
  identity: string;
  name: string;
  room: string;
  lessonId: number;
  language: string;
  level: Level;
  paymentStatus: PaymentStatus;
}): Promise<string> {
  const { identity, name, room, lessonId, level, language, paymentStatus } = params;

  const apiKey = getRequiredEnv('LIVEKIT_API_KEY_LEARN_PATH');
  const apiSecret = getRequiredEnv('LIVEKIT_API_SECRET_LEARN_PATH');
  const livekitUrl = getRequiredEnv('LIVEKIT_WS_URL');

  const metadata = JSON.stringify({
    char_id: 'daisy',
    user_id: identity,
    userId: identity,
    lesson_id: lessonId,
    lessonId,
    language,
    level: mappingLevelName(level),
    type_user:
      paymentStatus === PaymentStatus.PAID || paymentStatus === PaymentStatus.FREE_TRIAL
        ? PaymentStatus.PAID
        : PaymentStatus.FREE,
  });

  await createDispatchOnce({
    livekitUrl,
    apiKey,
    apiSecret,
    room,
    agentName: ROLEPLAY_AGENT_NAME,
    metadata,
  });

  const token = new AccessToken(apiKey, apiSecret, {
    identity,
    name,
    metadata,
    ttl: '24h',
  });

  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

export function mappingLevelName(level: Level): string {
  const levelMap: Record<Level, string> = {
    [Level.A1]: 'A1',
    [Level.A2]: 'A2',
    [Level.B1]: 'B1',
    [Level.B2]: 'B2',
    [Level.C1]: 'C1',
    [Level.C2]: 'C2',
  };

  return levelMap[level] ?? 'A1';
}
