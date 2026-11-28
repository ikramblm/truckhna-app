import { fileURLToPath } from 'node:url';

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

export const config = {
  isProd,
  port: Number(process.env.PORT || 4100),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  appUrl: process.env.APP_URL || 'http://localhost:5180',
  apiPublicUrl: process.env.API_PUBLIC_URL || 'http://localhost:4100',
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  // Built frontend served by this process (production); override with WEB_DIST
  webDist: process.env.WEB_DIST || fileURLToPath(new URL('../../frontend/dist', import.meta.url)),
  // Extra image hosts allowed by the CSP, e.g. a custom map tile provider (comma separated)
  extraImgSrc: (process.env.CSP_EXTRA_IMG_SRC || '').split(',').map((s) => s.trim()).filter(Boolean),
  chargily: {
    mode: process.env.CHARGILY_MODE === 'live' ? 'live' : 'test',
    secretKey: process.env.CHARGILY_SECRET_KEY || '',
    apiBase:
      process.env.CHARGILY_API_BASE ||
      (process.env.CHARGILY_MODE === 'live' ? 'https://pay.chargily.net/api/v2' : 'https://pay.chargily.net/test/api/v2'),
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'TRUCKhna <no-reply@truckhna.local>',
  },
};

if (isProd && config.chargily.secretKey && config.chargily.mode !== 'live') {
  console.warn('[config] Chargily is in TEST mode while NODE_ENV=production');
}
