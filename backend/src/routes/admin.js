import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { query, one, tx } from '../db.js';
import { ah, badRequest, notFound, conflict, forbidden } from '../lib/errors.js';
import { parse, text, optText, optNum, pageQuery, paged, uuid, likeEscape } from '../lib/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { activatePayment } from '../payments/activation.js';
import { PAYMENT_FIELDS } from './payments.js';
import { notify } from '../lib/notify.js';
import { logActivity } from '../lib/activity.js';
import { getSetting, setSetting } from '../lib/settings.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

const opt = (s) => z.preprocess((v) => (v === '' ? undefined : v), s.optional());

// ─── Analytics ───
r.get('/stats', ah(async (_req, res) => {
  const totals = await one(`SELECT
    (SELECT count(*) FROM users WHERE role <> 'admin') AS users,
    (SELECT count(*) FROM users WHERE role = 'customer') AS customers,
    (SELECT count(*) FROM users WHERE role = 'provider') AS providers,
    (SELECT count(*) FROM users WHERE status = 'suspended') AS suspended,
    (SELECT count(DISTINCT user_id) FROM subscriptions WHERE status = 'active' AND starts_at <= now() AND expires_at > now()) AS active_subscribers,
    (SELECT count(*) FROM users u WHERE role <> 'admin' AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status='active' AND s.expires_at > now())) AS expired_subscribers,
    (SELECT count(*) FROM users u WHERE role <> 'admin' AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id)) AS never_subscribed,
    (SELECT COALESCE(sum(amount_dzd), 0) FROM payments WHERE status = 'paid') AS revenue_total,
    (SELECT COALESCE(sum(amount_dzd), 0) FROM payments WHERE status = 'paid' AND confirmed_at >= date_trunc('month', now())) AS revenue_month,
    (SELECT count(*) FROM payments WHERE status = 'awaiting_review') AS payments_to_review,
    (SELECT count(*) FROM cargo_requests WHERE moderation = 'pending') AS cargo_pending,
    (SELECT count(*) FROM truck_offers WHERE moderation = 'pending') AS offers_pending,
    (SELECT count(*) FROM cargo_requests WHERE status IN ('open','assigned','in_transit') AND moderation='approved') AS cargo_active,
    (SELECT count(*) FROM truck_offers WHERE status = 'active' AND moderation='approved' AND available_to >= current_date) AS offers_active,
    (SELECT count(*) FROM cargo_requests WHERE status = 'delivered') AS deliveries,
    (SELECT count(*) FROM reports WHERE status IN ('open','in_review')) AS open_reports,
    (SELECT count(*) FROM messages WHERE created_at > now() - interval '7 days') AS messages_week`);
  const revenue = await query(`SELECT to_char(m, 'YYYY-MM') AS month, COALESCE(sum(p.amount_dzd), 0)::int AS amount
      FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
      LEFT JOIN payments p ON p.status = 'paid' AND date_trunc('month', p.confirmed_at) = m GROUP BY m ORDER BY m`);
  const signups = await query(`SELECT to_char(d, 'MM-DD') AS day,
        count(u.id) FILTER (WHERE u.role = 'customer')::int AS customers, count(u.id) FILTER (WHERE u.role = 'provider')::int AS providers
      FROM generate_series(current_date - 29, current_date, interval '1 day') d
      LEFT JOIN users u ON u.created_at::date = d::date GROUP BY d ORDER BY d`);
  const topRoutes = await query(`SELECT pickup_wilaya AS from_w, dropoff_wilaya AS to_w, count(*)::int AS n
      FROM cargo_requests GROUP BY 1, 2 ORDER BY n DESC LIMIT 5`);
  res.json({ totals, revenue: revenue.rows, signups: signups.rows, topRoutes: topRoutes.rows });
}));

// ─── Users ───
r.get('/users', ah(async (req, res) => {
  const f = parse(pageQuery.extend({
    q: opt(z.string().trim().max(80)),
    role: opt(z.enum(['customer', 'provider', 'admin'])),
    status: opt(z.enum(['active', 'suspended'])),
    sub: opt(z.enum(['active', 'expired', 'none'])),
  }), req.query);
  const where = ['true']; const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replaceAll('?', `$${p.length}`)); };
  if (f.q) add(`(u.email ILIKE ? ESCAPE '\\' OR pr.full_name ILIKE ? ESCAPE '\\' OR u.phone ILIKE ? ESCAPE '\\')`, `%${likeEscape(f.q)}%`);
  if (f.role) add('u.role = ?', f.role);
  if (f.status) add('u.status = ?', f.status);
  const activeSub = `EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.status='active' AND s.starts_at <= now() AND s.expires_at > now())`;
  if (f.sub === 'active') where.push(activeSub);
  if (f.sub === 'expired') where.push(`NOT ${activeSub} AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id)`);
  if (f.sub === 'none') where.push(`NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id)`);
  const from = `FROM users u JOIN user_profiles pr ON pr.user_id = u.id WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, p)).n;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT u.id, u.email, u.phone, u.role, u.status, u.is_sample, u.created_at, u.last_login_at, pr.full_name, pr.wilaya_code,
            (SELECT max(expires_at) FROM subscriptions s WHERE s.user_id = u.id AND s.status = 'active') AS access_until,
            ${activeSub} AS subscribed
       ${from} ORDER BY u.created_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json(paged(rows, total, f.page, f.pageSize));
}));

r.get('/users/:id', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const u = await one(
    `SELECT u.id, u.email, u.phone, u.role, u.status, u.suspended_reason, u.created_at, u.last_login_at, u.is_sample, pr.*,
            c.company_name, c.customer_type, tp.business_name, tp.license_number, tp.is_verified, tp.rating_avg, tp.rating_count
       FROM users u JOIN user_profiles pr ON pr.user_id = u.id LEFT JOIN customers c ON c.user_id = u.id
       LEFT JOIN transport_providers tp ON tp.user_id = u.id WHERE u.id = $1`, [id]);
  if (!u) throw notFound();
  const subs = await query(`SELECT s.*, p.name_ar AS plan_name_ar FROM subscriptions s LEFT JOIN subscription_plans p ON p.id = s.plan_id WHERE s.user_id = $1 ORDER BY s.starts_at DESC`, [id]);
  const pays = await query(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE user_id = $1 ORDER BY created_at DESC`, [id]);
  res.json({ user: u, subscriptions: subs.rows, payments: pays.rows });
}));

r.post('/users/:id/status', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const d = parse(z.object({ status: z.enum(['active', 'suspended']), reason: optText(300) }), req.body);
  if (id === req.user.id) throw badRequest('CANNOT_SUSPEND_SELF');
  const u = await one(`UPDATE users SET status = $2::account_status, suspended_reason = $3, token_version = token_version + CASE WHEN $2::account_status = 'suspended' THEN 1 ELSE 0 END
                       WHERE id = $1 RETURNING id, role`, [id, d.status, d.status === 'suspended' ? (d.reason || null) : null]);
  if (!u) throw notFound();
  await logActivity(req, `user.${d.status}`, 'user', id, { reason: d.reason });
  if (d.status === 'active') await notify(id, { type: 'account', title: 'تمت إعادة تفعيل حسابك' });
  res.json({ ok: true });
}));

r.post('/users/:id/verify', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { verified } = parse(z.object({ verified: z.coerce.boolean() }), req.body);
  const u = await one('UPDATE transport_providers SET is_verified = $2 WHERE user_id = $1 RETURNING user_id', [id, verified]);
  if (!u) throw notFound();
  await logActivity(req, 'provider.verified', 'user', id, { verified });
  res.json({ ok: true });
}));

/** Complimentary access granted by an admin (recorded as admin_grant, never as a payment). */
r.post('/users/:id/grant', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const d = parse(z.object({ days: z.coerce.number().int().min(1).max(1100), note: text(3, 300) }), req.body);
  const u = await one(`SELECT id, role FROM users WHERE id = $1 AND role <> 'admin'`, [id]);
  if (!u) throw notFound();
  await tx(async (c) => {
    await c.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [id]);
    const { rows } = await c.query(`SELECT max(expires_at) AS e FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()`, [id]);
    const start = rows[0].e ? new Date(rows[0].e) : new Date();
    await c.query(`INSERT INTO subscriptions (user_id, source, status, starts_at, expires_at, granted_by, note) VALUES ($1, 'admin_grant', 'active', $2, $3, $4, $5)`,
      [id, start, new Date(start.getTime() + d.days * 86400_000), req.user.id, d.note]);
    await notify(id, { type: 'subscription_activated', title: `تم منحك اشتراكاً لمدة ${d.days} يوماً`, link: '/dashboard/subscription' }, c);
  });
  await logActivity(req, 'subscription.granted', 'user', id, d);
  res.json({ ok: true });
}));

r.post('/subscriptions/:id/cancel', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { note } = parse(z.object({ note: text(3, 300) }), req.body);
  const s = await one(`UPDATE subscriptions SET status = 'cancelled', note = $2 WHERE id = $1 AND status = 'active' RETURNING user_id`, [id, note]);
  if (!s) throw notFound();
  await notify(s.user_id, { type: 'subscription_cancelled', title: 'تم إلغاء اشتراكك من طرف الإدارة', body: note, email: true });
  await logActivity(req, 'subscription.cancelled', 'subscription', id, { note });
  res.json({ ok: true });
}));

r.get('/subscriptions', ah(async (req, res) => {
  const f = parse(pageQuery.extend({ state: opt(z.enum(['active', 'expired', 'cancelled', 'upcoming'])), q: opt(z.string().trim().max(80)) }), req.query);
  const where = ['true']; const p = [];
  if (f.state === 'active') where.push(`s.status = 'active' AND s.starts_at <= now() AND s.expires_at > now()`);
  if (f.state === 'upcoming') where.push(`s.status = 'active' AND s.starts_at > now()`);
  if (f.state === 'expired') where.push(`(s.status = 'expired' OR (s.status = 'active' AND s.expires_at <= now()))`);
  if (f.state === 'cancelled') where.push(`s.status = 'cancelled'`);
  if (f.q) { p.push(`%${likeEscape(f.q)}%`); where.push(`(u.email ILIKE $${p.length} ESCAPE '\\' OR pr.full_name ILIKE $${p.length} ESCAPE '\\')`); }
  const from = `FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN user_profiles pr ON pr.user_id = s.user_id
                LEFT JOIN subscription_plans pl ON pl.id = s.plan_id WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, p)).n;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT s.id, s.user_id, s.source, s.status, s.starts_at, s.expires_at, s.note, u.email, u.role, pr.full_name, pl.name_ar AS plan_name_ar, pl.name_fr AS plan_name_fr,
            (s.status = 'active' AND s.starts_at <= now() AND s.expires_at > now()) AS is_current
       ${from} ORDER BY s.expires_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json(paged(rows, total, f.page, f.pageSize));
}));

// ─── Plans ───
const planSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_-]{2,40}$/),
  name_ar: text(2, 80), name_fr: text(2, 80),
  description_ar: optText(300), description_fr: optText(300),
  audience: z.enum(['customer', 'provider', 'all']),
  price_dzd: z.coerce.number().int().min(50).max(10000000),
  duration_days: z.coerce.number().int().min(1).max(1100),
  promo_price_dzd: optNum(z.coerce.number().int().min(50).max(10000000)),
  promo_label_ar: optText(80), promo_label_fr: optText(80),
  promo_ends_at: optNum(z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))),
  features_ar: z.array(text(1, 120)).max(12).default([]),
  features_fr: z.array(text(1, 120)).max(12).default([]),
  is_active: z.coerce.boolean().default(true),
  is_featured: z.coerce.boolean().default(false),
  sort_order: z.coerce.number().int().min(0).max(1000).default(0),
}).refine((d) => !d.promo_price_dzd || d.promo_price_dzd < d.price_dzd, { path: ['promo_price_dzd'], message: 'Promo price must be lower than price' });
const PLAN_COLS = ['code', 'name_ar', 'name_fr', 'description_ar', 'description_fr', 'audience', 'price_dzd', 'duration_days', 'promo_price_dzd',
  'promo_label_ar', 'promo_label_fr', 'promo_ends_at', 'features_ar', 'features_fr', 'is_active', 'is_featured', 'sort_order'];

r.get('/plans', ah(async (_req, res) => {
  const { rows } = await query(`SELECT p.*, (SELECT count(*)::int FROM subscriptions s WHERE s.plan_id = p.id AND s.status='active' AND s.expires_at > now()) AS active_subscribers
                                  FROM subscription_plans p ORDER BY sort_order, price_dzd`);
  res.json({ items: rows });
}));

r.post('/plans', ah(async (req, res) => {
  const d = parse(planSchema, req.body);
  if (await one('SELECT 1 FROM subscription_plans WHERE code = $1', [d.code])) throw conflict('PLAN_CODE_EXISTS');
  const p = await one(`INSERT INTO subscription_plans (${PLAN_COLS.join(',')}) VALUES (${PLAN_COLS.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
    PLAN_COLS.map((k) => d[k] ?? null));
  await logActivity(req, 'plan.created', 'plan', p.id, { code: d.code, price_dzd: d.price_dzd });
  res.status(201).json({ plan: p });
}));

r.put('/plans/:id', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const d = parse(planSchema, req.body);
  if (await one('SELECT 1 FROM subscription_plans WHERE code = $1 AND id <> $2', [d.code, id])) throw conflict('PLAN_CODE_EXISTS');
  const p = await one(`UPDATE subscription_plans SET ${PLAN_COLS.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [id, ...PLAN_COLS.map((k) => d[k] ?? null)]);
  if (!p) throw notFound();
  await logActivity(req, 'plan.updated', 'plan', id, { price_dzd: d.price_dzd, duration_days: d.duration_days, is_active: d.is_active });
  res.json({ plan: p });
}));

// ─── Payments ───
r.get('/payments', ah(async (req, res) => {
  const f = parse(pageQuery.extend({
    status: opt(z.enum(['pending', 'awaiting_review', 'paid', 'failed', 'cancelled', 'expired', 'rejected'])),
    provider: opt(z.enum(['chargily', 'bank_transfer'])),
    q: opt(z.string().trim().max(80)),
  }), req.query);
  const where = ['true']; const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replaceAll('?', `$${p.length}`)); };
  if (f.status) add('py.status = ?', f.status);
  if (f.provider) add('py.provider = ?', f.provider);
  if (f.q) add(`(u.email ILIKE ? ESCAPE '\\' OR pr.full_name ILIKE ? ESCAPE '\\' OR py.transfer_reference ILIKE ? ESCAPE '\\')`, `%${likeEscape(f.q)}%`);
  const from = `FROM payments py JOIN users u ON u.id = py.user_id JOIN user_profiles pr ON pr.user_id = py.user_id WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, p)).n;
  const sum = (await one(`SELECT COALESCE(sum(py.amount_dzd) FILTER (WHERE py.status = 'paid'), 0)::int AS s ${from}`, p)).s;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT py.id, py.user_id, py.provider, py.method, py.amount_dzd, py.status, py.provider_ref, py.transfer_reference,
            (py.receipt_path IS NOT NULL) AS has_receipt, py.plan_snapshot, py.confirmed_at, py.review_note, py.created_at,
            u.email, u.role, pr.full_name
       ${from} ORDER BY py.created_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json({ ...paged(rows, total, f.page, f.pageSize), paid_sum: sum });
}));

/** An admin confirms a bank/CCP transfer after checking the funds actually arrived on the account statement. */
r.post('/payments/:id/confirm', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { note } = parse(z.object({ note: text(3, 300) }), req.body);
  const p = await one('SELECT provider, status FROM payments WHERE id = $1', [id]);
  if (!p) throw notFound();
  if (p.provider !== 'bank_transfer') throw forbidden('GATEWAY_PAYMENTS_ARE_CONFIRMED_BY_WEBHOOK');
  if (p.status !== 'awaiting_review') throw conflict('PAYMENT_NOT_AWAITING_REVIEW');
  await tx((c) => activatePayment(c, id, { confirmedBy: req.user.id, note }));
  res.json({ ok: true });
}));

r.post('/payments/:id/reject', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { note } = parse(z.object({ note: text(3, 300) }), req.body);
  const p = await one(`UPDATE payments SET status = 'rejected', review_note = $2 WHERE id = $1 AND provider = 'bank_transfer' AND status IN ('pending','awaiting_review') RETURNING user_id, amount_dzd`, [id, note]);
  if (!p) throw conflict('PAYMENT_NOT_REJECTABLE');
  await notify(p.user_id, { type: 'payment_rejected', title: 'تم رفض إثبات الدفع', body: note, link: '/dashboard/subscription', email: true });
  await logActivity(req, 'payment.rejected', 'payment', id, { note });
  res.json({ ok: true });
}));

// ─── Listings moderation ───
r.get('/listings/:kind', ah(async (req, res) => {
  const kind = parse(z.enum(['cargo', 'offers']), req.params.kind);
  const f = parse(pageQuery.extend({
    moderation: opt(z.enum(['pending', 'approved', 'rejected'])),
    status: opt(z.string().max(20)),
    q: opt(z.string().trim().max(80)),
  }), req.query);
  const t = kind === 'cargo' ? 'cargo_requests' : 'truck_offers';
  const owner = kind === 'cargo' ? 'customer_id' : 'provider_id';
  const where = ['true']; const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replaceAll('?', `$${p.length}`)); };
  if (f.moderation) add('x.moderation = ?', f.moderation);
  if (f.status) add('x.status::text = ?', f.status);
  if (f.q) add(`(x.title ILIKE ? ESCAPE '\\' OR pr.full_name ILIKE ? ESCAPE '\\')`, `%${likeEscape(f.q)}%`);
  const from = `FROM ${t} x JOIN user_profiles pr ON pr.user_id = x.${owner} WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${from}`, p)).n;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const extra = kind === 'cargo'
    ? 'x.pickup_wilaya AS from_w, x.dropoff_wilaya AS to_w, x.pickup_date AS date, x.cargo_type, x.weight_kg'
    : 'x.from_wilaya AS from_w, x.to_wilaya AS to_w, x.available_from AS date, x.available_capacity_kg AS weight_kg, x.price_dzd';
  const { rows } = await query(
    `SELECT x.id, x.title, x.description, x.status, x.moderation, x.moderation_note, x.created_at, x.${owner} AS owner_id, pr.full_name AS owner_name, ${extra}
       ${from} ORDER BY (x.moderation = 'pending') DESC, x.created_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json(paged(rows, total, f.page, f.pageSize));
}));

r.post('/listings/:kind/:id/moderate', ah(async (req, res) => {
  const kind = parse(z.enum(['cargo', 'offers']), req.params.kind);
  const id = parse(uuid, req.params.id);
  const d = parse(z.object({ decision: z.enum(['approved', 'rejected']), note: optText(300) }), req.body);
  if (d.decision === 'rejected' && !d.note) throw badRequest('NOTE_REQUIRED');
  const t = kind === 'cargo' ? 'cargo_requests' : 'truck_offers';
  const owner = kind === 'cargo' ? 'customer_id' : 'provider_id';
  const x = await one(`UPDATE ${t} SET moderation = $2, moderation_note = $3 WHERE id = $1 RETURNING ${owner} AS owner_id, title`, [id, d.decision, d.note || null]);
  if (!x) throw notFound();
  await notify(x.owner_id, {
    type: `listing_${d.decision}`,
    title: d.decision === 'approved' ? 'تمت الموافقة على إعلانك' : 'تم رفض إعلانك',
    body: d.note ? `${x.title} — ${d.note}` : x.title,
    link: kind === 'cargo' ? '/dashboard/requests' : '/dashboard/offers',
  });
  await logActivity(req, `listing.${d.decision}`, kind, id, { note: d.note });
  res.json({ ok: true });
}));

// ─── Reports ───
r.get('/reports', ah(async (req, res) => {
  const f = parse(pageQuery.extend({ status: opt(z.enum(['open', 'in_review', 'resolved', 'dismissed'])) }), req.query);
  const p = []; let where = 'true';
  if (f.status) { p.push(f.status); where = 'r.status = $1'; }
  const total = (await one(`SELECT count(*)::int AS n FROM reports r WHERE ${where}`, p)).n;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT r.*, pr.full_name AS reporter_name, u.email AS reporter_email
       FROM reports r JOIN users u ON u.id = r.reporter_id JOIN user_profiles pr ON pr.user_id = r.reporter_id
      WHERE ${where} ORDER BY (r.status IN ('open','in_review')) DESC, r.created_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json(paged(rows, total, f.page, f.pageSize));
}));

r.post('/reports/:id', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const d = parse(z.object({ status: z.enum(['in_review', 'resolved', 'dismissed']), admin_note: optText(1000) }), req.body);
  const x = await one('UPDATE reports SET status = $2, admin_note = $3, handled_by = $4 WHERE id = $1 RETURNING reporter_id', [id, d.status, d.admin_note || null, req.user.id]);
  if (!x) throw notFound();
  if (d.status !== 'in_review') await notify(x.reporter_id, { type: 'report', title: 'تم معالجة بلاغك', body: d.admin_note || null });
  await logActivity(req, 'report.updated', 'report', id, d);
  res.json({ ok: true });
}));

// ─── Activity, content, settings ───
r.get('/activity', ah(async (req, res) => {
  const f = parse(pageQuery.extend({ action: opt(z.string().trim().max(60)) }), req.query);
  const p = []; let where = 'true';
  if (f.action) { p.push(`${likeEscape(f.action)}%`); where = `a.action LIKE $1 ESCAPE '\\'`; }
  const total = (await one(`SELECT count(*)::int AS n FROM activity_log a WHERE ${where}`, p)).n;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at, pr.full_name AS actor_name, u.role AS actor_role
       FROM activity_log a LEFT JOIN users u ON u.id = a.actor_id LEFT JOIN user_profiles pr ON pr.user_id = a.actor_id
      WHERE ${where} ORDER BY a.created_at DESC LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json(paged(rows, total, f.page, f.pageSize));
}));

r.get('/content', ah(async (_req, res) => {
  const { rows } = await query('SELECT key, value_ar, value_fr, updated_at FROM site_content ORDER BY key');
  res.json({ items: rows });
}));

r.put('/content/:key', ah(async (req, res) => {
  const key = parse(z.string().regex(/^[a-z0-9_.-]{2,60}$/), req.params.key);
  const d = parse(z.object({ value_ar: z.string().max(5000), value_fr: z.string().max(5000) }), req.body);
  await query(`INSERT INTO site_content (key, value_ar, value_fr, updated_by, updated_at) VALUES ($1,$2,$3,$4,now())
               ON CONFLICT (key) DO UPDATE SET value_ar = EXCLUDED.value_ar, value_fr = EXCLUDED.value_fr, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key, d.value_ar.trim(), d.value_fr.trim(), req.user.id]);
  await logActivity(req, 'content.updated', 'content', key);
  res.json({ ok: true });
}));

r.get('/settings', ah(async (_req, res) => {
  const { rows } = await query('SELECT key, value, updated_at FROM platform_settings ORDER BY key');
  res.json({ items: Object.fromEntries(rows.map((x) => [x.key, x.value])) });
}));

const settingsSchema = z.object({
  auto_approve_listings: z.boolean(),
  public_preview_enabled: z.boolean(),
  expiry_reminder_days: z.number().int().min(0).max(30),
  bank_transfer: z.object({
    enabled: z.boolean(),
    account_holder: z.string().trim().max(120), ccp_account: z.string().trim().max(40), rip: z.string().trim().max(40),
    instructions_ar: z.string().trim().max(1000), instructions_fr: z.string().trim().max(1000),
  }).refine((b) => !b.enabled || (b.account_holder && (b.ccp_account || b.rip)), { message: 'Account details are required to enable transfers' }),
}).partial();

r.put('/settings', ah(async (req, res) => {
  const d = parse(settingsSchema, req.body);
  for (const [k, v] of Object.entries(d)) await setSetting(k, v, req.user.id);
  await logActivity(req, 'settings.updated', 'settings', null, { keys: Object.keys(d) });
  res.json({ ok: true });
}));

// ─── Admin accounts (super admins only) ───
r.post('/admins', ah(async (req, res) => {
  const me = await one('SELECT is_super FROM admin_accounts WHERE user_id = $1', [req.user.id]);
  if (!me?.is_super) throw forbidden('SUPER_ADMIN_ONLY');
  const d = parse(z.object({
    email: z.string().trim().toLowerCase().email(), full_name: text(2, 120), title: optText(80),
    password: z.string().min(10).max(128),
  }), req.body);
  if (await one('SELECT 1 FROM users WHERE email = $1', [d.email])) throw conflict('ACCOUNT_EXISTS');
  const hash = await bcrypt.hash(d.password, 12);
  const id = await tx(async (c) => {
    const u = (await c.query(`INSERT INTO users (email, password_hash, role) VALUES ($1,$2,'admin') RETURNING id`, [d.email, hash])).rows[0];
    await c.query('INSERT INTO user_profiles (user_id, full_name) VALUES ($1,$2)', [u.id, d.full_name]);
    await c.query('INSERT INTO admin_accounts (user_id, title, created_by) VALUES ($1,$2,$3)', [u.id, d.title || null, req.user.id]);
    return u.id;
  });
  await logActivity(req, 'admin.created', 'user', id);
  res.status(201).json({ id });
}));

r.get('/admins', ah(async (_req, res) => {
  const { rows } = await query(`SELECT u.id, u.email, u.status, u.last_login_at, pr.full_name, a.title, a.is_super, a.created_at
                                  FROM admin_accounts a JOIN users u ON u.id = a.user_id JOIN user_profiles pr ON pr.user_id = a.user_id ORDER BY a.created_at`);
  res.json({ items: rows });
}));

export default r;
