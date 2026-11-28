import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { query, one, tx } from '../db.js';
import { ah, badRequest, notFound, forbidden } from '../lib/errors.js';
import { parse, text, optText, optNum, wilaya, uuid } from '../lib/validate.js';
import { requireAuth, requireRole, requireSubscription } from '../middleware/auth.js';
import { uploadImages, storeImage, removeImage } from '../lib/uploads.js';
import { notify } from '../lib/notify.js';
import { logActivity } from '../lib/activity.js';

// ═════════════ Account (no subscription needed: settings must stay reachable) ═════════════
export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get('/profile', ah(async (req, res) => {
  const base = await one(
    `SELECT u.id, u.email, u.phone, u.role, u.created_at, p.full_name, p.wilaya_code, p.address, p.bio, p.language,
            p.avatar_path, p.email_notifications
       FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`, [req.user.id]);
  const extra = req.user.role === 'customer'
    ? await one('SELECT customer_type, company_name, tax_id FROM customers WHERE user_id = $1', [req.user.id])
    : req.user.role === 'provider'
      ? await one('SELECT business_name, license_number, years_experience, service_wilayas, is_verified, rating_avg, rating_count FROM transport_providers WHERE user_id = $1', [req.user.id])
      : {};
  res.json({ profile: { ...base, ...extra } });
}));

const profileSchema = z.object({
  full_name: text(2, 120),
  phone: z.string().trim().regex(/^0[5-7]\d{8}$/),
  wilaya_code: wilaya,
  address: optText(300),
  bio: optText(1000),
  language: z.enum(['ar', 'fr']),
  email_notifications: z.coerce.boolean(),
  company_name: optText(160),
  tax_id: optText(40),
  business_name: optText(160),
  license_number: optText(60),
  years_experience: optNum(z.coerce.number().int().min(0).max(70)),
  service_wilayas: z.array(wilaya).max(58).optional(),
});

accountRouter.put('/profile', ah(async (req, res) => {
  const d = parse(profileSchema, req.body);
  const clash = await one('SELECT 1 FROM users WHERE phone = $1 AND id <> $2', [d.phone, req.user.id]);
  if (clash) throw badRequest('PHONE_TAKEN');
  await tx(async (c) => {
    await c.query('UPDATE users SET phone = $2 WHERE id = $1', [req.user.id, d.phone]);
    await c.query(
      `UPDATE user_profiles SET full_name=$2, wilaya_code=$3, address=$4, bio=$5, language=$6, email_notifications=$7, updated_at=now() WHERE user_id=$1`,
      [req.user.id, d.full_name, d.wilaya_code, d.address || null, d.bio || null, d.language, d.email_notifications]);
    if (req.user.role === 'customer') {
      await c.query(`UPDATE customers SET company_name=$2, tax_id=$3, customer_type=CASE WHEN $2::text IS NULL THEN 'individual' ELSE 'business' END WHERE user_id=$1`,
        [req.user.id, d.company_name || null, d.tax_id || null]);
    } else if (req.user.role === 'provider') {
      await c.query(`UPDATE transport_providers SET business_name=$2, license_number=$3, years_experience=$4, service_wilayas=$5 WHERE user_id=$1`,
        [req.user.id, d.business_name || null, d.license_number || null, d.years_experience ?? null, d.service_wilayas || []]);
    }
  });
  res.json({ ok: true });
}));

accountRouter.post('/avatar', uploadImages('avatar', 1), ah(async (req, res) => {
  if (!req.files?.length) throw badRequest('NO_FILES');
  const rel = await storeImage(req.files[0], 'avatars');
  const old = await one('SELECT avatar_path FROM user_profiles WHERE user_id = $1', [req.user.id]);
  await query('UPDATE user_profiles SET avatar_path = $2 WHERE user_id = $1', [req.user.id, rel]);
  if (old?.avatar_path) await removeImage(old.avatar_path);
  res.json({ avatar_path: rel });
}));

// ═════════════ Notifications (reachable without subscription: renewal notices) ═════════════
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', ah(async (req, res) => {
  const { rows } = await query(
    'SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  const unread = (await one('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL', [req.user.id])).n;
  const unreadMessages = (await one(
    `SELECT count(*)::int AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE (c.customer_id = $1 OR c.provider_id = $1) AND m.sender_id <> $1 AND m.read_at IS NULL`, [req.user.id])).n;
  res.json({ items: rows, unread, unreadMessages });
}));

notificationsRouter.post('/read-all', ah(async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
}));

notificationsRouter.post('/:id/read', ah(async (req, res) => {
  await query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2', [parse(uuid, req.params.id), req.user.id]);
  res.json({ ok: true });
}));

// ═════════════ Favorites (customers) ═════════════
export const favoritesRouter = Router();
favoritesRouter.use(requireAuth, requireRole('customer'), requireSubscription);

favoritesRouter.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT tp.user_id AS provider_id, pr.full_name, pr.wilaya_code, tp.business_name, tp.rating_avg, tp.rating_count, tp.is_verified, f.created_at,
            (SELECT count(*)::int FROM truck_offers o WHERE o.provider_id = tp.user_id AND o.status='active' AND o.moderation='approved' AND o.available_to >= current_date) AS active_offers
       FROM favorites f JOIN transport_providers tp ON tp.user_id = f.provider_id JOIN user_profiles pr ON pr.user_id = f.provider_id
      WHERE f.customer_id = $1 ORDER BY f.created_at DESC`, [req.user.id]);
  res.json({ items: rows });
}));

favoritesRouter.post('/:providerId', ah(async (req, res) => {
  const pid = parse(uuid, req.params.providerId);
  const p = await one('SELECT 1 FROM transport_providers WHERE user_id = $1', [pid]);
  if (!p) throw notFound();
  await query('INSERT INTO favorites (customer_id, provider_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.user.id, pid]);
  res.json({ ok: true });
}));

favoritesRouter.delete('/:providerId', ah(async (req, res) => {
  await query('DELETE FROM favorites WHERE customer_id = $1 AND provider_id = $2', [req.user.id, parse(uuid, req.params.providerId)]);
  res.json({ ok: true });
}));

// ═════════════ Messaging (both sides must be subscribed to write) ═════════════
export const conversationsRouter = Router();
conversationsRouter.use(requireAuth, requireRole('customer', 'provider'), requireSubscription);

const msgLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => req.user.id, message: { error: { code: 'TOO_MANY_MESSAGES' } } });

conversationsRouter.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.customer_id, c.provider_id, c.cargo_request_id, c.truck_offer_id, c.last_message_at,
            op.full_name AS other_name, op.avatar_path AS other_avatar,
            CASE WHEN c.customer_id = $1 THEN c.provider_id ELSE c.customer_id END AS other_id,
            (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_body,
            (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread
       FROM conversations c
       JOIN user_profiles op ON op.user_id = CASE WHEN c.customer_id = $1 THEN c.provider_id ELSE c.customer_id END
      WHERE c.customer_id = $1 OR c.provider_id = $1
      ORDER BY c.last_message_at DESC LIMIT 100`, [req.user.id]);
  res.json({ items: rows });
}));

/** Open (or reuse) the conversation with the other party. Customers ↔ providers only. */
conversationsRouter.post('/', ah(async (req, res) => {
  const d = parse(z.object({ other_user_id: uuid, cargo_request_id: optNum(uuid), truck_offer_id: optNum(uuid) }), req.body);
  const other = await one(`SELECT id, role, status FROM users WHERE id = $1`, [d.other_user_id]);
  if (!other || other.status !== 'active') throw notFound('USER_NOT_FOUND');
  const me = req.user.role;
  if (!((me === 'customer' && other.role === 'provider') || (me === 'provider' && other.role === 'customer'))) throw forbidden('INVALID_PARTICIPANTS');
  const customerId = me === 'customer' ? req.user.id : other.id;
  const providerId = me === 'provider' ? req.user.id : other.id;
  const conv = await one(
    `INSERT INTO conversations (customer_id, provider_id, cargo_request_id, truck_offer_id) VALUES ($1,$2,$3,$4)
     ON CONFLICT (customer_id, provider_id) DO UPDATE SET
       cargo_request_id = COALESCE(EXCLUDED.cargo_request_id, conversations.cargo_request_id),
       truck_offer_id = COALESCE(EXCLUDED.truck_offer_id, conversations.truck_offer_id)
     RETURNING *`, [customerId, providerId, d.cargo_request_id || null, d.truck_offer_id || null]);
  res.status(201).json({ conversation: conv });
}));

async function myConversation(req) {
  const c = await one('SELECT * FROM conversations WHERE id = $1 AND (customer_id = $2 OR provider_id = $2)', [parse(uuid, req.params.id), req.user.id]);
  if (!c) throw notFound();
  return c;
}

conversationsRouter.get('/:id/messages', ah(async (req, res) => {
  const c = await myConversation(req);
  const { rows } = await query(
    `SELECT id, sender_id, kind, body, meta, read_at, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 500`, [c.id]);
  await query('UPDATE messages SET read_at = now() WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL', [c.id, req.user.id]);
  const otherId = c.customer_id === req.user.id ? c.provider_id : c.customer_id;
  const other = await one(`SELECT u.id, u.role, p.full_name, p.avatar_path FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`, [otherId]);
  const ctx = {
    cargo: c.cargo_request_id ? await one('SELECT id, title, status, customer_id, assigned_provider_id FROM cargo_requests WHERE id = $1', [c.cargo_request_id]) : null,
    offer: c.truck_offer_id ? await one('SELECT id, title, status FROM truck_offers WHERE id = $1', [c.truck_offer_id]) : null,
  };
  res.json({ conversation: c, other, context: ctx, items: rows });
}));

const deliveryMeta = z.object({
  pickup_address: optText(300), dropoff_address: optText(300),
  pickup_date: optText(10), pickup_time: optText(5),
  contact_name: optText(120), contact_phone: optText(20), price_dzd: optNum(z.coerce.number().int().min(0).max(100000000)),
  notes: optText(500),
});

conversationsRouter.post('/:id/messages', msgLimiter, ah(async (req, res) => {
  const c = await myConversation(req);
  const d = parse(z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('text'), body: text(1, 4000) }),
    z.object({ kind: z.literal('delivery_info'), body: optText(500), meta: deliveryMeta }),
  ]), req.body);
  const body = d.kind === 'text' ? d.body : (d.body || 'معلومات التوصيل');
  const m = await one(
    `INSERT INTO messages (conversation_id, sender_id, kind, body, meta) VALUES ($1,$2,$3,$4,$5) RETURNING id, sender_id, kind, body, meta, read_at, created_at`,
    [c.id, req.user.id, d.kind, body, d.kind === 'delivery_info' ? d.meta : null]);
  await query('UPDATE conversations SET last_message_at = now() WHERE id = $1', [c.id]);
  const otherId = c.customer_id === req.user.id ? c.provider_id : c.customer_id;
  // One unread "new message" notification per conversation at a time
  const pending = await one(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'message' AND link = $2 AND read_at IS NULL`, [otherId, `/dashboard/messages/${c.id}`]);
  if (!pending) {
    await notify(otherId, { type: 'message', title: `رسالة جديدة من ${req.user.full_name}`, body: body.slice(0, 140), link: `/dashboard/messages/${c.id}`, email: true });
  }
  res.status(201).json({ message: m });
}));

// ═════════════ Reports (any signed-in user, also used for complaints) ═════════════
export const reportsRouter = Router();
reportsRouter.use(requireAuth);
const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => req.user.id, message: { error: { code: 'TOO_MANY_REPORTS' } } });

reportsRouter.post('/', reportLimiter, ah(async (req, res) => {
  const d = parse(z.object({
    target_type: z.enum(['user', 'cargo_request', 'truck_offer', 'message']),
    target_id: uuid, reason: text(3, 80), details: optText(2000),
  }), req.body);
  const table = { user: 'users', cargo_request: 'cargo_requests', truck_offer: 'truck_offers', message: 'messages' }[d.target_type];
  const exists = await one(`SELECT 1 FROM ${table} WHERE id = $1`, [d.target_id]);
  if (!exists) throw notFound('TARGET_NOT_FOUND');
  const r = await one('INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [req.user.id, d.target_type, d.target_id, d.reason, d.details || null]);
  await logActivity(req, 'report.created', 'report', r.id, { target_type: d.target_type });
  res.status(201).json({ id: r.id });
}));

reportsRouter.get('/mine', ah(async (req, res) => {
  const { rows } = await query('SELECT id, target_type, reason, status, admin_note, created_at FROM reports WHERE reporter_id = $1 ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  res.json({ items: rows });
}));

// ═════════════ Dashboard summary ═════════════
export const dashboardRouter = Router();
dashboardRouter.use(requireAuth, requireRole('customer', 'provider'));

dashboardRouter.get('/summary', ah(async (req, res) => {
  const id = req.user.id;
  const s = req.user.role === 'customer'
    ? await one(`SELECT
        (SELECT count(*) FROM cargo_requests WHERE customer_id = $1) AS total_requests,
        (SELECT count(*) FROM cargo_requests WHERE customer_id = $1 AND status IN ('open','assigned','in_transit')) AS active_requests,
        (SELECT count(*) FROM cargo_requests WHERE customer_id = $1 AND status = 'delivered') AS completed,
        (SELECT count(*) FROM cargo_requests WHERE customer_id = $1 AND moderation = 'pending') AS pending_review,
        (SELECT count(*) FROM favorites WHERE customer_id = $1) AS favorites`, [id])
    : await one(`SELECT
        (SELECT count(*) FROM vehicles WHERE provider_id = $1) AS vehicles,
        (SELECT count(*) FROM truck_offers WHERE provider_id = $1 AND status = 'active' AND available_to >= current_date) AS active_offers,
        (SELECT count(*) FROM truck_offers WHERE provider_id = $1 AND moderation = 'pending') AS pending_review,
        (SELECT count(*) FROM cargo_requests WHERE assigned_provider_id = $1 AND status IN ('assigned','in_transit')) AS active_deliveries,
        (SELECT count(*) FROM cargo_requests WHERE assigned_provider_id = $1 AND status = 'delivered') AS completed,
        (SELECT rating_avg FROM transport_providers WHERE user_id = $1) AS rating`, [id]);
  res.json({ summary: s });
}));
