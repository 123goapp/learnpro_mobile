import { config } from 'dotenv';
config();

export const databaseConfig = {
  database: process.env.DATABASE_NAME,
  schema: process.env.DATABASE_SCHEMA,
  host: process.env.DATABASE_HOST,
  port: process.env.DATABASE_PORT,
  username: process.env.DATABASE_USERNAME,
  password: process.env.DATABASE_PASSWORD,
  synchronize: process.env.DATABASE_SYNCHRONIZE,
  autoLoadEntities: process.env.DATABASE_AUTO_LOAD_ENTITIES,
};

export const firebaseConfig = {
  projectId: process.env.FIREBASE_PROJECT_ID,
  privateKey: process.env.FIREBASE_PRIVATE_KEY,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
};

export const aiApiConfig = {
  openAiUrl: process.env.OPENAI_URL,
  geminiUrl: process.env.GEMINI_URL,
  claudeUrl: process.env.CLAUDE_URL,
};

export const modelOpenAI = {
  mmlModel: process.env.MODEL_MML_OPENAI,
};

export const aesConfig = {
  secretKey: process.env.AES_SECRET_KEY,
  expiresIn: parseInt(process.env.AES_EXPIRES_IN),
};

export const appConfig = {
  port: process.env.APP_PORT,
  apiPrefix: process.env.API_PREFIX,
  passSwagger: process.env.PASS_SWAGGER,
  guardAdmin: process.env.GUARD_ADMIN,
};

export const bcryptConfig = {
  saltRound: parseInt(process.env.BCRYPT_SALT_ROUNDS),
};

export const jwtConfig = {
  secret: process.env.JWT_SECRET,
  expiresIn: process.env.JWT_EXPIRES_IN,
  expiresRefreshIn: process.env.JWT_EXPIRES_REFRESH_IN,
};

export const redisConfig = {
  host: process.env.REDIS_HOST,
  port: process.env.REDIS_PORT,
  ttl: parseInt(process.env.REDIS_TTL),
};
