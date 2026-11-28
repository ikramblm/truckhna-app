import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { HttpError } from './lib/errors.js';
import { loadUser, csrfGuard } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import publicRoutes from './routes/public.js';
import marketRoutes from './routes/market.js';
import paymentRoutes, { subscriptionsRouter } from './routes/payments.js';
import { cargoRouter, vehiclesRouter, offersRouter, deliveriesRouter } from './routes/listings.js';
import { accountRouter, notificationsRouter, favoritesRouter, conversationsRouter, reportsRouter, dashboardRouter } from './routes/social.js';
import adminRoutes from './routes/admin.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.isProd ? 1 : false);
  app.disable('x-powered-by');
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    // OpenStreetMap's tile policy requires a Referer: send only the origin, never full URLs
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    // Covers both the API and the built website served below (single origin in production).
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Leaflet markers use inline style attributes; Google Fonts stylesheet
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        // Uploaded images, truck photography (Unsplash) and map tiles (configurable provider)
        imgSrc: ["'self'", 'data:', 'https://images.unsplash.com', 'https://*.tile.openstreetmap.org', ...config.extraImgSrc],
        connectSrc: ["'self'"],
        // Chargily hosted checkout is reached by a full-page redirect, not a form post
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
      },
    },
  }));

  // Public images under unguessable names. Receipts are never served here (see /api/payments/:id/receipt).
  app.use('/uploads', (req, res, next) => {
    if (req.path.startsWith('/receipts')) return res.status(404).end();
    next();
  }, express.static(path.resolve(config.uploadDir), {
    dotfiles: 'deny', index: false, maxAge: '7d',
    setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff'),
  }));

  // Built website (frontend/dist), served by the same process in production.
  const webDist = config.webDist;
  const hasWeb = fs.existsSync(path.join(webDist, 'index.html'));
  if (hasWeb) {
    app.use(express.static(webDist, {
      index: false,
      setHeaders: (res, file) => {
        // Hashed assets can be cached forever; index.html must always be fresh
        res.set('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }));
  }

  app.use(rateLimit({
    windowMs: 60 * 1000, limit: config.isProd ? 300 : 3000, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED' } },
  }));
  app.use(cookieParser());
  app.use(csrfGuard);
  // Webhooks need the raw body for signature checks, so JSON parsing skips them.
  const json = express.json({ limit: '200kb' });
  app.use((req, res, next) => (req.path.startsWith('/api/payments/webhooks/') ? next() : json(req, res, next)));
  app.use(loadUser);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/market', marketRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/subscriptions', subscriptionsRouter);
  app.use('/api/cargo', cargoRouter);
  app.use('/api/vehicles', vehiclesRouter);
  app.use('/api/offers', offersRouter);
  app.use('/api/deliveries', deliveriesRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/favorites', favoritesRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND' } }));

  // Single-page app: any other GET returns index.html so client-side routes survive a refresh
  if (hasWeb) {
    app.get(/^(?!\/api\/|\/uploads\/).*/, (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(webDist, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: { code: 'FILE_TOO_LARGE' } });
    if (err?.code === 'LIMIT_FILE_COUNT' || err?.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ error: { code: 'TOO_MANY_FILES' } });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'INVALID_JSON' } });
    if (err?.code === '23505') return res.status(409).json({ error: { code: 'DUPLICATE' } });
    if (['23514', '22P02', '23503', '22007', '22008'].includes(err?.code)) return res.status(400).json({ error: { code: 'CONSTRAINT_VIOLATION' } });
    console.error('[error]', req.method, req.originalUrl, err);
    res.status(500).json({ error: { code: 'SERVER_ERROR' } });
  });
  return app;
}
