import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, tx } from '../db.js';
import { ah, badRequest, conflict, unauthorized, forbidden } from '../lib/errors.js';
import { parse, text, optText, wilaya } from '../lib/validate.js';
import { signSession, setSessionCookie, clearSessionCookie } from '../lib/tokens.js';
import { logActivity } from '../lib/activity.js';
import { notify } from '../lib/notify.js';
import { getActiveSubscription, getAccessEnd } from '../lib/subscriptions.js';
import { pool } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const r = Router();
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 12);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_ATTEMPTS' } } });

const password = z.string().min(8).max(128)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and digits');

const registerSchema = z.object({
  role: z.enum(['customer', 'provider']),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: z.string().trim().regex(/^0[5-7]\d{8}$/, 'Algerian mobile number, e.g. 0550123456'),
  password,
  full_name: text(2, 120),
  wilaya_code: wilaya,
  language: z.enum(['ar', 'fr']).default('ar'),
  company_name: optText(160),
  business_name: optText(160),
});

export async function sessionPayload(userId) {
  const user = await one(
    `SELECT u.id, u.email, u.phone, u.role, u.status, u.created_at, p.full_name, p.wilaya_code, p.language, p.avatar_path
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`, [userId]);
  const sub = user.role === 'admin' ? null : await getActiveSubscription(userId);
  const client = await pool.connect();
  let accessEnd = null;
  try { accessEnd = user.role === 'admin' ? null : await getAccessEnd(userId, client); } finally { client.release(); }
  return { user, subscription: sub ? { ...sub, access_ends_at: accessEnd } : null, hasAccess: user.role === 'admin' || !!sub };
}

r.post('/register', authLimiter, ah(async (req, res) => {
  const d = parse(registerSchema, req.body);
  const exists = await one('SELECT 1 FROM users WHERE email = $1 OR phone = $2', [d.email, d.phone]);
  if (exists) throw conflict('ACCOUNT_EXISTS', 'Email or phone already registered');
  const hash = await bcrypt.hash(d.password, 12);
  const user = await tx(async (c) => {
    const { rows } = await c.query(
      'INSERT INTO users (email, phone, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id, role, token_version',
      [d.email, d.phone, hash, d.role]);
    const u = rows[0];
    await c.query('INSERT INTO user_profiles (user_id, full_name, wilaya_code, language) VALUES ($1,$2,$3,$4)',
      [u.id, d.full_name, d.wilaya_code, d.language]);
    if (d.role === 'customer') {
      await c.query('INSERT INTO customers (user_id, customer_type, company_name) VALUES ($1,$2,$3)',
        [u.id, d.company_name ? 'business' : 'individual', d.company_name || null]);
    } else {
      await c.query('INSERT INTO transport_providers (user_id, business_name, service_wilayas) VALUES ($1,$2,$3)',
        [u.id, d.business_name || null, [d.wilaya_code]]);
    }
    await notify(u.id, { type: 'welcome', title: 'مرحباً بك في TRUCKhna', body: 'اختر خطة اشتراك لتفعيل حسابك والوصول إلى السوق.', link: '/subscribe' }, c);
    return u;
  });
  req.user = { id: user.id };
  await logActivity(req, 'user.registered', 'user', user.id, { role: d.role });
  setSessionCookie(res, signSession(user));
  res.status(201).json(await sessionPayload(user.id));
}));

r.post('/login', authLimiter, ah(async (req, res) => {
  const d = parse(z.object({ email: z.string().trim().toLowerCase().max(254), password: z.string().max(128) }), req.body);
  const user = await one('SELECT id, role, status, password_hash, token_version, suspended_reason FROM users WHERE email = $1', [d.email]);
  // Constant-ish work even when the user does not exist
  const ok = await bcrypt.compare(d.password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) throw unauthorized('INVALID_CREDENTIALS');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED');
  await one('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
  req.user = { id: user.id };
  await logActivity(req, 'user.login', 'user', user.id);
  setSessionCookie(res, signSession(user));
  res.json(await sessionPayload(user.id));
}));

r.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

r.get('/me', ah(async (req, res) => {
  if (!req.user) return res.json({ user: null, subscription: null, hasAccess: false });
  res.json(await sessionPayload(req.user.id));
}));

r.post('/change-password', requireAuth, authLimiter, ah(async (req, res) => {
  const d = parse(z.object({ current_password: z.string().max(128), new_password: password }), req.body);
  const u = await one('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(d.current_password, u.password_hash))) throw badRequest('WRONG_PASSWORD');
  const hash = await bcrypt.hash(d.new_password, 12);
  const updated = await one('UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING id, role, token_version', [req.user.id, hash]);
  setSessionCookie(res, signSession(updated));
  await logActivity(req, 'user.password_changed', 'user', req.user.id);
  res.json({ ok: true });
}));

export default r;
