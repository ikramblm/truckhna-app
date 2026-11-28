import { Router } from 'express';
import { z } from 'zod';
import { query, one } from '../db.js';
import { ah, notFound, paymentRequired, forbidden } from '../lib/errors.js';
import { parse, pageQuery, paged, wilaya, isoDate, likeEscape, VEHICLE_TYPES, CARGO_TYPES, uuid } from '../lib/validate.js';
import { getActiveSubscription } from '../lib/subscriptions.js';
import { getSetting } from '../lib/settings.js';
import { requireSubscription } from '../middleware/auth.js';

const r = Router();

/** Does the caller have paid access? (server-side; never trust the client) */
async function hasAccess(req) {
  if (!req.user || req.user.status === 'suspended') return false;
  if (req.user.role === 'admin') return true;
  return Boolean(await getActiveSubscription(req.user.id));
}

const opt = (s) => z.preprocess((v) => (v === '' ? undefined : v), s.optional());

const offerFilters = pageQuery.extend({
  from: opt(wilaya), to: opt(wilaya),
  vehicle_type: opt(z.enum(VEHICLE_TYPES)),
  cargo_type: opt(z.enum(CARGO_TYPES)),
  date: opt(isoDate),
  min_capacity: opt(z.coerce.number().int().min(0).max(100000)),
  max_price: opt(z.coerce.number().int().min(0)),
  q: opt(z.string().trim().max(80)),
  sort: opt(z.enum(['newest', 'date', 'price', 'capacity'])),
});

/**
 * Truck offers. Subscribers get full records; anonymous / unsubscribed visitors get a
 * teaser (route, date, vehicle class) only when the admin enables the public preview.
 */
r.get('/offers', ah(async (req, res) => {
  const f = parse(offerFilters, req.query);
  const full = await hasAccess(req);
  if (!full && !(await getSetting('public_preview_enabled', true))) throw paymentRequired();

  const where = [`o.moderation = 'approved'`, `o.status = 'active'`, `o.available_to >= current_date`, `u.status = 'active'`, `EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = o.provider_id AND s.status = 'active' AND s.starts_at <= now() AND s.expires_at > now())`];
  const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (f.from) add('o.from_wilaya = ?', f.from);
  if (f.to) add('(o.to_wilaya = ? OR o.to_wilaya IS NULL)', f.to);
  if (f.vehicle_type) add('v.vehicle_type = ?', f.vehicle_type);
  if (f.cargo_type) add(`(? = ANY(o.accepted_cargo) OR cardinality(o.accepted_cargo) = 0)`, f.cargo_type);
  if (f.date) add('? BETWEEN o.available_from AND o.available_to', f.date);
  if (f.min_capacity) add('o.available_capacity_kg >= ?', f.min_capacity);
  if (f.max_price && full) add('o.price_dzd <= ?', f.max_price);
  if (f.q && full) add(`(o.title ILIKE ? ESCAPE '\\')`, `%${likeEscape(f.q)}%`);
  const order = { newest: 'o.created_at DESC', date: 'o.available_from ASC', price: 'o.price_dzd ASC NULLS LAST', capacity: 'o.available_capacity_kg DESC' }[f.sort || 'newest'];

  const base = `FROM truck_offers o JOIN vehicles v ON v.id = o.vehicle_id JOIN users u ON u.id = o.provider_id
                JOIN wilayas wf ON wf.code = o.from_wilaya LEFT JOIN wilayas wt ON wt.code = o.to_wilaya
                WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${base}`, p)).n;
  const cols = full
    ? `o.id, o.title, o.description, o.from_wilaya, o.to_wilaya, o.via_wilayas, o.available_from, o.available_to,
       o.available_capacity_kg, o.price_dzd, o.price_unit, o.accepted_cargo, o.created_at, o.provider_id,
       v.vehicle_type, v.brand, v.model, v.capacity_kg, v.has_refrigeration,
       pr.full_name AS provider_name, tp.business_name, tp.rating_avg, tp.rating_count, tp.is_verified,
       (SELECT path FROM vehicle_photos vp WHERE vp.vehicle_id = v.id ORDER BY created_at LIMIT 1) AS photo`
    : `o.id, o.from_wilaya, o.to_wilaya, o.available_from, o.available_to, o.available_capacity_kg, v.vehicle_type, o.created_at`;
  const joins = full ? 'JOIN user_profiles pr ON pr.user_id = o.provider_id JOIN transport_providers tp ON tp.user_id = o.provider_id' : '';
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT ${cols}, wf.lat AS from_lat, wf.lng AS from_lng, wt.lat AS to_lat, wt.lng AS to_lng
       FROM truck_offers o JOIN vehicles v ON v.id = o.vehicle_id JOIN users u ON u.id = o.provider_id
       JOIN wilayas wf ON wf.code = o.from_wilaya LEFT JOIN wilayas wt ON wt.code = o.to_wilaya ${joins}
      WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json({ ...paged(rows, total, f.page, f.pageSize), full });
}));

const cargoFilters = pageQuery.extend({
  from: opt(wilaya), to: opt(wilaya),
  cargo_type: opt(z.enum(CARGO_TYPES)),
  vehicle_type: opt(z.enum(VEHICLE_TYPES)),
  date: opt(isoDate),
  max_weight: opt(z.coerce.number().int().min(0).max(100000)),
  q: opt(z.string().trim().max(80)),
  sort: opt(z.enum(['newest', 'date', 'weight', 'budget'])),
});

r.get('/cargo', ah(async (req, res) => {
  const f = parse(cargoFilters, req.query);
  const full = await hasAccess(req);
  if (!full && !(await getSetting('public_preview_enabled', true))) throw paymentRequired();

  const where = [`c.moderation = 'approved'`, `c.status = 'open'`, `c.pickup_date >= current_date - (CASE WHEN c.flexible_date THEN 7 ELSE 0 END)`, `u.status = 'active'`, `EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = c.customer_id AND s.status = 'active' AND s.starts_at <= now() AND s.expires_at > now())`];
  const p = [];
  const add = (sql, v) => { p.push(v); where.push(sql.replace('?', `$${p.length}`)); };
  if (f.from) add('c.pickup_wilaya = ?', f.from);
  if (f.to) add('c.dropoff_wilaya = ?', f.to);
  if (f.cargo_type) add('c.cargo_type = ?', f.cargo_type);
  if (f.vehicle_type) add('(c.vehicle_type = ? OR c.vehicle_type IS NULL)', f.vehicle_type);
  if (f.date) add('c.pickup_date = ?', f.date);
  if (f.max_weight) add('c.weight_kg <= ?', f.max_weight);
  if (f.q && full) add(`(c.title ILIKE ? ESCAPE '\\')`, `%${likeEscape(f.q)}%`);
  const order = { newest: 'c.created_at DESC', date: 'c.pickup_date ASC', weight: 'c.weight_kg DESC', budget: 'c.budget_dzd DESC NULLS LAST' }[f.sort || 'newest'];

  const base = `FROM cargo_requests c JOIN users u ON u.id = c.customer_id WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT count(*)::int AS n ${base}`, p)).n;
  const cols = full
    ? `c.id, c.title, c.description, c.cargo_type, c.weight_kg, c.length_m, c.width_m, c.height_m, c.pickup_wilaya, c.dropoff_wilaya,
       c.pickup_date, c.flexible_date, c.budget_dzd, c.vehicle_type, c.created_at, c.customer_id, pr.full_name AS customer_name,
       COALESCE(c.pickup_lat, wf.lat) AS from_lat, COALESCE(c.pickup_lng, wf.lng) AS from_lng,
       COALESCE(c.dropoff_lat, wt.lat) AS to_lat, COALESCE(c.dropoff_lng, wt.lng) AS to_lng,
       (SELECT path FROM cargo_photos cp WHERE cp.cargo_id = c.id ORDER BY created_at LIMIT 1) AS photo`
    : `c.id, c.cargo_type, c.weight_kg, c.pickup_wilaya, c.dropoff_wilaya, c.pickup_date, c.created_at,
       wf.lat AS from_lat, wf.lng AS from_lng, wt.lat AS to_lat, wt.lng AS to_lng`;
  p.push(f.pageSize, (f.page - 1) * f.pageSize);
  const { rows } = await query(
    `SELECT ${cols} FROM cargo_requests c JOIN users u ON u.id = c.customer_id
       JOIN user_profiles pr ON pr.user_id = c.customer_id
       JOIN wilayas wf ON wf.code = c.pickup_wilaya JOIN wilayas wt ON wt.code = c.dropoff_wilaya
      WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT $${p.length - 1} OFFSET $${p.length}`, p);
  res.json({ ...paged(rows, total, f.page, f.pageSize), full });
}));

// ─── Details: paid access only ───
r.get('/offers/:id', requireSubscription, ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const o = await one(
    `SELECT o.*, v.vehicle_type, v.brand, v.model, v.year, v.capacity_kg, v.volume_m3, v.has_refrigeration,
            pr.full_name AS provider_name, pr.wilaya_code AS provider_wilaya, u.phone AS provider_phone,
            tp.business_name, tp.rating_avg, tp.rating_count, tp.is_verified, tp.years_experience,
            COALESCE((SELECT json_agg(path ORDER BY created_at) FROM vehicle_photos WHERE vehicle_id = v.id), '[]') AS photos
       FROM truck_offers o JOIN vehicles v ON v.id = o.vehicle_id JOIN users u ON u.id = o.provider_id
       JOIN user_profiles pr ON pr.user_id = o.provider_id JOIN transport_providers tp ON tp.user_id = o.provider_id
      WHERE o.id = $1`, [id]);
  const owner = o && o.provider_id === req.user.id;
  if (!o || (!owner && req.user.role !== 'admin' && (o.moderation !== 'approved'))) throw notFound();
  if (req.user.role === 'customer') {
    o.is_favorite = Boolean(await one('SELECT 1 FROM favorites WHERE customer_id = $1 AND provider_id = $2', [req.user.id, o.provider_id]));
  }
  res.json({ offer: o });
}));

r.get('/cargo/:id', requireSubscription, ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const c = await one(
    `SELECT c.*, pr.full_name AS customer_name, pr.wilaya_code AS customer_wilaya, cu.company_name, u.phone AS customer_phone,
            COALESCE((SELECT json_agg(path ORDER BY created_at) FROM cargo_photos WHERE cargo_id = c.id), '[]') AS photos,
            COALESCE((SELECT json_agg(json_build_object('id', id, 'path', path) ORDER BY created_at) FROM cargo_photos WHERE cargo_id = c.id), '[]') AS photo_items
       FROM cargo_requests c JOIN users u ON u.id = c.customer_id JOIN user_profiles pr ON pr.user_id = c.customer_id
       JOIN customers cu ON cu.user_id = c.customer_id
      WHERE c.id = $1`, [id]);
  const owner = c && c.customer_id === req.user.id;
  const assigned = c && c.assigned_provider_id === req.user.id;
  if (!c || (!owner && !assigned && req.user.role !== 'admin' && c.moderation !== 'approved')) throw notFound();
  res.json({ cargo: c });
}));

r.get('/providers/:id', requireSubscription, ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const p = await one(
    `SELECT tp.*, pr.full_name, pr.wilaya_code, pr.bio, pr.avatar_path, u.created_at AS member_since
       FROM transport_providers tp JOIN user_profiles pr ON pr.user_id = tp.user_id JOIN users u ON u.id = tp.user_id
      WHERE tp.user_id = $1 AND u.status = 'active'`, [id]);
  if (!p) throw notFound();
  const vehicles = await query(
    `SELECT v.id, v.vehicle_type, v.brand, v.model, v.year, v.capacity_kg, v.volume_m3, v.has_refrigeration,
            COALESCE((SELECT json_agg(path ORDER BY created_at) FROM vehicle_photos WHERE vehicle_id = v.id), '[]') AS photos
       FROM vehicles v WHERE v.provider_id = $1 AND v.is_active`, [id]);
  const reviews = await query(
    `SELECT r.rating, r.comment, r.created_at, pr.full_name AS customer_name
       FROM reviews r JOIN user_profiles pr ON pr.user_id = r.customer_id WHERE r.provider_id = $1 ORDER BY r.created_at DESC LIMIT 20`, [id]);
  res.json({ provider: p, vehicles: vehicles.rows, reviews: reviews.rows });
}));

export default r;
