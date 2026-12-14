import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  // Branding — the platform's public name, used in emails, API docs and payment notes
  APP_NAME: z.string().default('GhanaMarket'),
  SUPPORT_EMAIL: z.string().email().default('support@ghanamarket.com'),

  // Server
  PORT: z.string().default('3001'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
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
  PAYSTACK_SECRET_KEY: z.string().min(1, 'PAYSTACK_SECRET_KEY is required'),
  PAYSTACK_PUBLIC_KEY: z.string().min(1, 'PAYSTACK_PUBLIC_KEY is required'),

  // Email
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.string().default('587'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().optional(), // defaults to "<APP_NAME> <noreply@ghanamarket.com>"

  // Admin
  ADMIN_EMAIL: z.string().email().default('admin@ghanamarket.com'),
  // Encrypts admin two-factor secrets at rest. Required in production; any long random string.
  ADMIN_2FA_ENCRYPTION_KEY: z.string().min(32, 'ADMIN_2FA_ENCRYPTION_KEY must be at least 32 characters').optional(),

  // Google Auth
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // Uploads
  UPLOADS_BASE_URL: z.string().default('http://localhost:3001'),

  // MoMo (MTN Mobile Money)
  MOMO_API_URL: z.string().default('https://sandbox.momodeveloper.mtn.com'),
  MOMO_SUBSCRIPTION_KEY: z.string().optional(),
  MOMO_API_USER: z.string().optional(),
  MOMO_API_KEY: z.string().optional(),
  // Public URL MTN calls when a payment settles, e.g. https://api.example.com/api/payments/momo/webhook
  MOMO_CALLBACK_URL: z.string().url().optional(),

  // Redis
  REDIS_URL: z.string().default('redis://localhost:6379'),
});

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables:\n', _env.error.format());
  throw new Error('Invalid environment variables');
}

const env = _env.data;

export const config = {
  appName: env.APP_NAME,
  supportEmail: env.SUPPORT_EMAIL,
  port: parseInt(env.PORT, 10),
  nodeEnv: env.NODE_ENV,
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
  emailFrom: env.EMAIL_FROM || `${env.APP_NAME} <noreply@ghanamarket.com>`,
  
  emailVerificationExpiresIn: 24 * 60 * 60 * 1000,
  passwordResetExpiresIn: 60 * 60 * 1000,
  
  adminEmail: env.ADMIN_EMAIL,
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
  },

  momo: {
    apiUrl: env.MOMO_API_URL,
    subscriptionKey: env.MOMO_SUBSCRIPTION_KEY,
    apiUser: env.MOMO_API_USER,
    apiKey: env.MOMO_API_KEY,
    callbackUrl: env.MOMO_CALLBACK_URL,
  },

  redisUrl: env.REDIS_URL,
} as const;
