import { one } from '../db.js';
import { COOKIE_NAME, verifySession, clearSessionCookie } from '../lib/tokens.js';
import { forbidden, paymentRequired, unauthorized } from '../lib/errors.js';
import { getActiveSubscription } from '../lib/subscriptions.js';

/** Loads req.user from the session cookie when present. Never throws for anonymous requests. */
export async function loadUser(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return next();
  try {
    const payload = verifySession(token);
    const user = await one(
      `SELECT u.id, u.email, u.role, u.status, u.token_version, p.full_name, p.language
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [payload.sub]
    );
    if (!user || user.token_version !== payload.tv) {
      clearSessionCookie(res);
      return next();
    }
    req.user = user;
    next();
  } catch {
    clearSessionCookie(res);
    next();
  }
}

export function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.status === 'suspended') return next(forbidden('ACCOUNT_SUSPENDED'));
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden('WRONG_ROLE'));
  next();
};

/** Paid-access gate. Admins bypass; everyone else needs an active, unexpired subscription. */
export async function requireSubscription(req, _res, next) {
  try {
    if (!req.user) return next(unauthorized());
    if (req.user.status === 'suspended') return next(forbidden('ACCOUNT_SUSPENDED'));
    if (req.user.role === 'admin') return next();
    const sub = await getActiveSubscription(req.user.id);
    if (!sub) return next(paymentRequired());
    req.subscription = sub;
    next();
  } catch (e) {
    next(e);
  }
}

/**
 * CSRF defence for cookie auth: state-changing requests must carry a custom header,
 * which browsers cannot send cross-origin without a CORS preflight we do not allow.
 */
export function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/api/payments/webhooks/')) return next();
  if (req.get('X-Requested-With') !== 'TRUCKhna') return next(forbidden('CSRF_CHECK_FAILED'));
  next();
}
