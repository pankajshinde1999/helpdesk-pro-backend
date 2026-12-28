import { z } from 'zod';

try {
  process.loadEnvFile();
} catch {
  /* no .env file in production — use real env vars */
}

const csv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  APP_NAME: z.string().default('helpdesk-api'),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGINS: z.string().default('http://localhost:4200').transform(csv),

  MONGO_URI: z.string().min(1),

  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().default(7),
  COOKIE_SECURE: z.stringbool().default(false),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().default(300),

  // Business calendar (SLA engine)
  BUSINESS_TIMEZONE: z.string().default('Asia/Kolkata'),
  BUSINESS_DAYS: z
    .string()
    .default('1,2,3,4,5')
    .transform((s) => csv(s).map(Number))
    .pipe(z.array(z.number().int().min(0).max(6))),
  BUSINESS_START: hhmm.default('09:00'),
  BUSINESS_END: hhmm.default('18:00'),
  HOLIDAYS: z
    .string()
    .default('')
    .transform(csv)
    .pipe(z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))),

  // Jobs & real-time
  RUN_JOBS: z.stringbool().default(true),
  SLA_SCAN_CRON: z.string().default('* * * * *'),
  AUTO_CLOSE_HOURS: z.coerce.number().int().positive().default(72),
  SLA_WARNING_PCT: z.coerce.number().int().min(1).max(99).default(80),
  SOCKET_PATH: z.string().default('/socket.io'),
  SOCKET_ADAPTER: z.enum(['memory', 'mongo']).default('memory'),

  // Attachments
  UPLOAD_DIR: z.string().default('./uploads'),
  ATTACHMENT_MAX_MB: z.coerce.number().positive().default(5),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Logger depends on env, so this is the one place console is allowed.
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration', JSON.stringify(z.treeifyError(parsed.error), null, 2));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export type Env = typeof env;
