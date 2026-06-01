export function validateEnv(config: Record<string, string | number | boolean | undefined>) {
  const required = [
    'JWT_PRIVATE_KEY',
    'JWT_PUBLIC_KEY',
    'REDIS_HOST',
    'REDIS_PORT',
    'REDIS_PASSWORD',
    'FIREBASE_SERVICE_ACCOUNT_BASE64',
  ];

  const missing = required.filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  return config;
}
