import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // Branding — the platform's public name, used in emails, API docs and payment notes
  APP_NAME: z.string().default('GhanaMarket'),
  APP_TAGLINE: z.string().default('Online Mall'),
  SUPPORT_EMAIL: z.string().email().default('support@ghanamarket.com'),

  // Server
  PORT: z.string().default('3001'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // How many reverse proxies (load balancer, Nginx, Cloudflare...) sit in front of
  // this server. 0 = none. Needed to see visitors' real IPs; too high lets them fake it.
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  FRONTEND_URL: z.string().default('http://localhost:3000'),

  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  // JWT
  JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  // R2 Storage
  R2_ACCOUNT_ID: z.string().min(1, 'R2_ACCOUNT_ID is required'),
  R2_ACCESS_KEY_ID: z.string().min(1, 'R2_ACCESS_KEY_ID is required'),
  R2_SECRET_ACCESS_KEY: z.string().min(1, 'R2_SECRET_ACCESS_KEY is required'),
  R2_BUCKET_NAME: z.string().min(1, 'R2_BUCKET_NAME is required'),
  R2_PUBLIC_URL: z.string().url('R2_PUBLIC_URL must be a valid URL'),

  // Paystack
  // Required in production. Left empty in development, payments are simulated
  // (paystack.service.ts); a test key (sk_test_...) uses Paystack's test mode.
  PAYSTACK_SECRET_KEY: z.string().default(''),
  PAYSTACK_PUBLIC_KEY: z.string().default(''),
  // Where Paystack sends webhooks from (paystack.com/docs/payments/webhooks). Comma-separated;
  // "off" accepts any address (the signature is still checked). Enforced in production only.
  PAYSTACK_WEBHOOK_IPS: z.string().default('52.31.139.75,52.49.173.169,52.214.14.220'),

  // Email
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.string().default('587'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(), // defaults to "<platform name> <noreply@ghanamarket.com>"

  // Admin
  // Signs admin sessions. Must match ADMIN_JWT_SECRET in the frontend.
  ADMIN_JWT_SECRET: z.string().min(1).optional(),
  ADMIN_EMAIL: z.string().email().default('admin@ghanamarket.com'),
  // Encrypts admin two-factor secrets at rest. Required in production; any long random string.
  ADMIN_2FA_ENCRYPTION_KEY: z.string().min(32, 'ADMIN_2FA_ENCRYPTION_KEY must be at least 32 characters').optional(),

  // Google Auth
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // WhatsApp Cloud API (phone verification codes). Without the first two, codes are
  // printed in the API's console in development, and unavailable in production.
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TEMPLATE: z.string().default('verification_code'),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().default('en'),
  WHATSAPP_API_VERSION: z.string().regex(/^v\d+\.\d+$/).default('v23.0'),

  // Uploads
  UPLOADS_BASE_URL: z.string().default('http://localhost:3001'),


  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),
}).superRefine((env, ctx) => {
  // The test suite supplies its own. Everywhere else there is no fallback:
  // a known default would let anyone who has read this code sign in as admin.
  if (env.NODE_ENV !== 'test' && !env.ADMIN_JWT_SECRET) {
    ctx.addIssue({ code: 'custom', path: ['ADMIN_JWT_SECRET'], message: 'ADMIN_JWT_SECRET is required' });
  }
  if (env.NODE_ENV !== 'production') return;
  if (!env.PAYSTACK_SECRET_KEY) {
    ctx.addIssue({ code: 'custom', path: ['PAYSTACK_SECRET_KEY'], message: 'PAYSTACK_SECRET_KEY is required in production' });
  }
  if (!env.PAYSTACK_PUBLIC_KEY) {
    ctx.addIssue({ code: 'custom', path: ['PAYSTACK_PUBLIC_KEY'], message: 'PAYSTACK_PUBLIC_KEY is required in production' });
  }
  if ((env.ADMIN_JWT_SECRET ?? '').length < 32) {
    ctx.addIssue({ code: 'custom', path: ['ADMIN_JWT_SECRET'], message: 'ADMIN_JWT_SECRET must be at least 32 characters in production' });
  }
  if (env.ADMIN_JWT_SECRET && env.ADMIN_JWT_SECRET === env.JWT_SECRET) {
    ctx.addIssue({ code: 'custom', path: ['ADMIN_JWT_SECRET'], message: 'ADMIN_JWT_SECRET must differ from JWT_SECRET' });
  }
  if (!env.ADMIN_2FA_ENCRYPTION_KEY) {
    ctx.addIssue({ code: 'custom', path: ['ADMIN_2FA_ENCRYPTION_KEY'], message: 'ADMIN_2FA_ENCRYPTION_KEY is required in production' });
  }
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables:\n', _env.error.format());
  throw new Error('Invalid environment variables');
}

const env = _env.data;

export const config = {
  appName: env.APP_NAME,
  appTagline: env.APP_TAGLINE,
  supportEmail: env.SUPPORT_EMAIL,
  port: parseInt(env.PORT, 10),
  nodeEnv: env.NODE_ENV,
  trustProxy: env.TRUST_PROXY,
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  refreshTokenExpiresIn: 7 * 24 * 60 * 60 * 1000,
  corsOrigin: env.CORS_ORIGIN,
  frontendUrl: env.FRONTEND_URL,
  
  smtpHost: env.SMTP_HOST,
  smtpPort: parseInt(env.SMTP_PORT, 10),
  smtpUser: env.SMTP_USER,
  smtpPass: env.SMTP_PASS,
  /** A fixed sender from EMAIL_FROM; without it emails come from the platform's current name */
  emailFromOverride: env.EMAIL_FROM,
  emailFromAddress: 'noreply@ghanamarket.com',
  
  emailVerificationExpiresIn: 24 * 60 * 60 * 1000,
  passwordResetExpiresIn: 60 * 60 * 1000,
  
  adminEmail: env.ADMIN_EMAIL,
  adminJwtSecret: env.ADMIN_JWT_SECRET,
  admin2faEncryptionKey: env.ADMIN_2FA_ENCRYPTION_KEY,
  uploadsBaseUrl: env.UPLOADS_BASE_URL,
  googleClientId: env.GOOGLE_CLIENT_ID,
  googleClientSecret: env.GOOGLE_CLIENT_SECRET,

  r2: {
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucketName: env.R2_BUCKET_NAME,
    publicUrl: env.R2_PUBLIC_URL,
  },
  
  paystack: {
    secretKey: env.PAYSTACK_SECRET_KEY,
    publicKey: env.PAYSTACK_PUBLIC_KEY,
    /** null: any address may send webhooks */
    webhookIps:
      env.PAYSTACK_WEBHOOK_IPS.trim().toLowerCase() === 'off'
        ? null
        : env.PAYSTACK_WEBHOOK_IPS.split(',').map((ip) => ip.trim()).filter(Boolean),
  },


  whatsapp: {
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    template: env.WHATSAPP_TEMPLATE,
    templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE,
    apiVersion: env.WHATSAPP_API_VERSION,
  },

  redisUrl: env.REDIS_URL,
} as const;
