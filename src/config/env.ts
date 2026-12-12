import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

loadDotenv({ path: '.env.local', override: false });
loadDotenv({ path: '.env', override: false });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  REALTIME_HOST: z.string().min(1).default('0.0.0.0'),
  REALTIME_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),

  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: z.string().min(1).max(20).default('gs'),
  REDIS_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),
  REDIS_MAX_RETRIES: z.coerce.number().int().min(0).default(10),
  REDIS_ENABLE_ADAPTER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://gajasentinel:gajasentinel_dev_only@localhost:5432/gajasentinel'),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  PG_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
  PG_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).default(5000),

  AUTH_PROVIDER_MODE: z.enum(['mock', 'hmac', 'http']).default('mock'),
  AUTH_JWT_SECRET: z.string().optional(),
  AUTH_VERIFY_URL: z.string().url().optional().or(z.literal('')),

  GPS_MAX_ACCURACY_METERS: z.coerce.number().positive().default(150),
  GPS_STALE_THRESHOLD_SECONDS: z.coerce.number().int().positive().default(90),
  GPS_MAX_CLOCK_SKEW_SECONDS: z.coerce.number().int().min(0).default(30),
  GPS_REDIS_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  GPS_PRESENCE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
  GPS_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(10000),
  GPS_RATE_LIMIT_MAX_UPDATES: z.coerce.number().int().positive().default(10),
  GPS_MIN_PERSIST_INTERVAL_MS: z.coerce.number().int().min(0).default(5000),
  GPS_MIN_PERSIST_DISTANCE_METERS: z.coerce.number().min(0).default(15),
  GPS_MIN_BROADCAST_INTERVAL_MS: z.coerce.number().int().min(0).default(2000),
  GPS_MIN_GEOFENCE_CHECK_DISTANCE_METERS: z.coerce.number().min(0).default(20),

  GEO_DEFAULT_VILLAGE_RADIUS_METERS: z.coerce.number().positive().default(5000),
  GEO_DEFAULT_RESPONDER_RADIUS_METERS: z.coerce.number().positive().default(15000),
  GEO_CLUSTER_RADIUS_METERS: z.coerce.number().positive().default(2000),
  GEO_CLUSTER_WINDOW_MINUTES: z.coerce.number().int().positive().default(120),
  GEO_PUBLIC_FUZZ_RADIUS_METERS: z.coerce.number().min(0).default(750),

  ROUTING_PROVIDER_MODE: z.enum(['straight_line', 'osrm']).default('straight_line'),
  ROUTING_BASE_URL: z.string().url().optional().or(z.literal('')),
  ROUTING_ASSUMED_SPEED_KMH: z.coerce.number().positive().default(35),

  EVENT_DEDUPE_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  EVENT_RECOVERY_BUFFER_SIZE: z.coerce.number().int().positive().default(200),
  EVENT_RECOVERY_TTL_SECONDS: z.coerce.number().int().positive().default(1800),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(overrides: Record<string, string | undefined> = {}): AppEnv {
  const merged: Record<string, string | undefined> = { ...process.env, ...overrides };
  if (
    !Object.prototype.hasOwnProperty.call(overrides, 'REALTIME_PORT') &&
    !merged.REALTIME_PORT &&
    merged.PORT
  ) {
    merged.REALTIME_PORT = merged.PORT;
  }
  if (
    !Object.prototype.hasOwnProperty.call(overrides, 'AUTH_JWT_SECRET') &&
    !merged.AUTH_JWT_SECRET &&
    merged.JWT_SECRET
  ) {
    merged.AUTH_JWT_SECRET = merged.JWT_SECRET;
  }
  const parsed = envSchema.safeParse(merged);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid Member 3 environment configuration: ${details}`);
  }

  const config = parsed.data;

  // Enforce strict security guardrails in production
  if (config.NODE_ENV === 'production') {
    if (config.AUTH_PROVIDER_MODE === 'mock') {
      throw new Error(
        'SECURITY VIOLATION: AUTH_PROVIDER_MODE=mock is strictly forbidden in production.',
      );
    }
    if (
      config.AUTH_PROVIDER_MODE === 'hmac' &&
      (!config.AUTH_JWT_SECRET ||
        config.AUTH_JWT_SECRET.length < 32 ||
        config.AUTH_JWT_SECRET.includes('replace-with'))
    ) {
      throw new Error(
        'SECURITY VIOLATION: AUTH_JWT_SECRET must be at least 32 non-placeholder characters in production.',
      );
    }
    if (config.AUTH_PROVIDER_MODE === 'http' && !config.AUTH_VERIFY_URL) {
      throw new Error(
        'SECURITY VIOLATION: AUTH_VERIFY_URL is required when AUTH_PROVIDER_MODE=http.',
      );
    }
  }

  if (config.ROUTING_PROVIDER_MODE === 'osrm' && !config.ROUTING_BASE_URL) {
    throw new Error('ROUTING_BASE_URL is required when ROUTING_PROVIDER_MODE=osrm.');
  }

  return config;
}
