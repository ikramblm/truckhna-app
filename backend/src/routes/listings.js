import { Router } from 'express';
import { z } from 'zod';
import { query, one, tx } from '../db.js';
import { ah, badRequest, notFound, conflict, forbidden } from '../lib/errors.js';
import { parse, text, optText, optNum, wilaya, isoDate, uuid, VEHICLE_TYPES, CARGO_TYPES } from '../lib/validate.js';
import { requireAuth, requireRole, requireSubscription } from '../middleware/auth.js';
import { uploadImages, storeImage, removeImage } from '../lib/uploads.js';
import { getSetting } from '../lib/settings.js';
import { notify } from '../lib/notify.js';
import { logActivity } from '../lib/activity.js';

const today = () => new Date().toISOString().slice(0, 10);
const MAX_PHOTOS = 6;

async function initialModeration() {
  return (await getSetting('auto_approve_listings', false)) ? 'approved' : 'pending';
}

// ═════════════ Cargo requests (customers) ═════════════
export const cargoRouter = Router();
cargoRouter.use(requireAuth, requireRole('customer'), requireSubscription);

const lat = optNum(z.coerce.number().min(18).max(38));
const lng = optNum(z.coerce.number().min(-9).max(12));
const cargoSchema = z.object({
  title: text(3, 140),
  description: optText(2000),
  cargo_type: z.enum(CARGO_TYPES),
  weight_kg: z.coerce.number().int().min(1).max(100000),
  length_m: optNum(z.coerce.number().positive().max(30)),
  width_m: optNum(z.coerce.number().positive().max(5)),
  height_m: optNum(z.coerce.number().positive().max(5)),
  pickup_wilaya: wilaya, pickup_address: optText(300), pickup_lat: lat, pickup_lng: lng,
  dropoff_wilaya: wilaya, dropoff_address: optText(300), dropoff_lat: lat, dropoff_lng: lng,
  pickup_date: isoDate.refine((d) => d >= today(), 'Date must be today or later'),
  flexible_date: z.coerce.boolean().default(false),
  budget_dzd: optNum(z.coerce.number().int().min(0).max(100000000)),
  vehicle_type: optNum(z.enum(VEHICLE_TYPES)),
});
const CARGO_COLS = ['title', 'description', 'cargo_type', 'weight_kg', 'length_m', 'width_m', 'height_m', 'pickup_wilaya', 'pickup_address',
  'pickup_lat', 'pickup_lng', 'dropoff_wilaya', 'dropoff_address', 'dropoff_lat', 'dropoff_lng', 'pickup_date', 'flexible_date', 'budget_dzd', 'vehicle_type'];

cargoRouter.get('/mine', ah(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['open', 'assigned', 'in_transit', 'delivered', 'cancelled', 'active']).optional() }), req.query);
  const { rows } = await query(
    `SELECT c.*, pr.full_name AS provider_name,
            (SELECT path FROM cargo_photos p WHERE p.cargo_id = c.id ORDER BY created_at LIMIT 1) AS photo,
            (SELECT count(*)::int FROM cargo_photos p WHERE p.cargo_id = c.id) AS photo_count,
            EXISTS (SELECT 1 FROM reviews r WHERE r.cargo_id = c.id) AS reviewed
       FROM cargo_requests c LEFT JOIN user_profiles pr ON pr.user_id = c.assigned_provider_id
      WHERE c.customer_id = $1
        AND ($2::text IS NULL OR ($2 = 'active' AND c.status IN ('open','assigned','in_transit')) OR c.status::text = $2)
      ORDER BY c.created_at DESC LIMIT 200`, [req.user.id, status || null]);
  res.json({ items: rows });
}));

cargoRouter.post('/', ah(async (req, res) => {
  const d = parse(cargoSchema, req.body);
  const moderation = await initialModeration();
  const vals = CARGO_COLS.map((k) => d[k] ?? null);
  const c = await one(
    `INSERT INTO cargo_requests (customer_id, moderation, ${CARGO_COLS.join(',')})
     VALUES ($1, $2, ${CARGO_COLS.map((_, i) => `$${i + 3}`).join(',')}) RETURNING *`,
    [req.user.id, moderation, ...vals]);
  await logActivity(req, 'cargo.created', 'cargo_request', c.id);
  res.status(201).json({ cargo: c });
}));

async function ownCargo(req) {
  const id = parse(uuid, req.params.id);
  const c = await one('SELECT * FROM cargo_requests WHERE id = $1 AND customer_id = $2', [id, req.user.id]);
  if (!c) throw notFound();
  return c;
}

cargoRouter.put('/:id', ah(async (req, res) => {
  const c = await ownCargo(req);
  if (c.status !== 'open') throw conflict('CARGO_LOCKED', 'Only open requests can be edited');
  const d = parse(cargoSchema, req.body);
  const moderation = await initialModeration();
  const sets = CARGO_COLS.map((k, i) => `${k} = $${i + 3}`).join(', ');
  const updated = await one(`UPDATE cargo_requests SET ${sets}, moderation = $2, moderation_note = NULL WHERE id = $1 RETURNING *`,
    [c.id, moderation, ...CARGO_COLS.map((k) => d[k] ?? null)]);
  res.json({ cargo: updated });
}));

cargoRouter.post('/:id/photos', uploadImages('photos', MAX_PHOTOS), ah(async (req, res) => {
  const c = await ownCargo(req);
  const count = (await one('SELECT count(*)::int AS n FROM cargo_photos WHERE cargo_id = $1', [c.id])).n;
  if (!req.files?.length) throw badRequest('NO_FILES');
  if (count + req.files.length > MAX_PHOTOS) throw badRequest('TOO_MANY_PHOTOS');
  for (const f of req.files) {
    const rel = await storeImage(f, 'cargo');
    await query('INSERT INTO cargo_photos (cargo_id, path) VALUES ($1, $2)', [c.id, rel]);
  }
  const { rows } = await query('SELECT id, path FROM cargo_photos WHERE cargo_id = $1 ORDER BY created_at', [c.id]);
  res.json({ photos: rows });
}));

cargoRouter.delete('/:id/photos/:photoId', ah(async (req, res) => {
  const c = await ownCargo(req);
  const ph = await one('DELETE FROM cargo_photos WHERE id = $1 AND cargo_id = $2 RETURNING path', [parse(uuid, req.params.photoId), c.id]);
  if (!ph) throw notFound();
  await removeImage(ph.path);
  res.json({ ok: true });
}));

cargoRouter.post('/:id/cancel', ah(async (req, res) => {
  const c = await ownCargo(req);
  if (!['open', 'assigned'].includes(c.status)) throw conflict('CARGO_LOCKED');
  await query(`UPDATE cargo_requests SET status = 'cancelled' WHERE id = $1`, [c.id]);
  if (c.assigned_provider_id) {
    await notify(c.assigned_provider_id, { type: 'cargo_cancelled', title: 'تم إلغاء طلب شحن', body: c.title, link: '/dashboard/deliveries' });
  }
  res.json({ ok: true });
}));

/** Customer hands the job to a provider they have agreed with (after messaging). */
cargoRouter.post('/:id/assign', ah(async (req, res) => {
  const c = await ownCargo(req);
  if (c.status !== 'open') throw conflict('CARGO_NOT_OPEN');
  if (c.moderation !== 'approved') throw conflict('CARGO_NOT_APPROVED');
  const { provider_id } = parse(z.object({ provider_id: uuid }), req.body);
  const p = await one(`SELECT tp.user_id FROM transport_providers tp JOIN users u ON u.id = tp.user_id WHERE tp.user_id = $1 AND u.status = 'active'`, [provider_id]);
  if (!p) throw notFound('PROVIDER_NOT_FOUND');
  await query(`UPDATE cargo_requests SET status = 'assigned', assigned_provider_id = $2 WHERE id = $1`, [c.id, provider_id]);
  await notify(provider_id, { type: 'cargo_assigned', title: 'تم إسناد شحنة إليك', body: c.title, link: '/dashboard/deliveries', email: true });
  await logActivity(req, 'cargo.assigned', 'cargo_request', c.id, { provider_id });
  res.json({ ok: true });
}));

cargoRouter.post('/:id/confirm-delivery', ah(async (req, res) => {
  const c = await ownCargo(req);
  if (!['assigned', 'in_transit'].includes(c.status)) throw conflict('CARGO_NOT_IN_PROGRESS');
  await query(`UPDATE cargo_requests SET status = 'delivered', delivered_at = now() WHERE id = $1`, [c.id]);
  await notify(c.assigned_provider_id, { type: 'cargo_delivered', title: 'أكد العميل استلام الشحنة', body: c.title, link: '/dashboard/deliveries' });
  res.json({ ok: true });
}));

cargoRouter.post('/:id/review', ah(async (req, res) => {
  const c = await ownCargo(req);
  if (c.status !== 'delivered' || !c.assigned_provider_id) throw conflict('NOT_DELIVERED');
  const d = parse(z.object({ rating: z.coerce.number().int().min(1).max(5), comment: optText(1000) }), req.body);
  await tx(async (cl) => {
    const ins = await cl.query(
      `INSERT INTO reviews (cargo_id, customer_id, provider_id, rating, comment) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (cargo_id) DO NOTHING RETURNING id`,
      [c.id, req.user.id, c.assigned_provider_id, d.rating, d.comment || null]);
    if (!ins.rows.length) throw conflict('ALREADY_REVIEWED');
    await cl.query(
      `UPDATE transport_providers SET rating_count = s.n, rating_avg = s.a
         FROM (SELECT count(*) AS n, round(avg(rating)::numeric, 2) AS a FROM reviews WHERE provider_id = $1) s WHERE user_id = $1`,
      [c.assigned_provider_id]);
  });
  await notify(c.assigned_provider_id, { type: 'review', title: `تقييم جديد: ${d.rating}/5`, body: d.comment || c.title, link: '/dashboard' });
  res.status(201).json({ ok: true });
}));

// ═════════════ Vehicles (providers) ═════════════
export const vehiclesRouter = Router();
vehiclesRouter.use(requireAuth, requireRole('provider'), requireSubscription);

const vehicleSchema = z.object({
  vehicle_type: z.enum(VEHICLE_TYPES),
  brand: optText(60), model: optText(60),
  year: optNum(z.coerce.number().int().min(1960).max(2100)),
  plate_number: optText(20),
  capacity_kg: z.coerce.number().int().min(50).max(100000),
  volume_m3: optNum(z.coerce.number().positive().max(500)),
  has_refrigeration: z.coerce.boolean().default(false),
  is_active: z.coerce.boolean().default(true),
});
const VEH_COLS = ['vehicle_type', 'brand', 'model', 'year', 'plate_number', 'capacity_kg', 'volume_m3', 'has_refrigeration', 'is_active'];

vehiclesRouter.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT v.*, COALESCE((SELECT json_agg(json_build_object('id', id, 'path', path) ORDER BY created_at) FROM vehicle_photos WHERE vehicle_id = v.id), '[]') AS photos
       FROM vehicles v WHERE v.provider_id = $1 ORDER BY v.created_at DESC`, [req.user.id]);
  res.json({ items: rows });
}));

vehiclesRouter.post('/', ah(async (req, res) => {
  const d = parse(vehicleSchema, req.body);
  const n = (await one('SELECT count(*)::int AS n FROM vehicles WHERE provider_id = $1', [req.user.id])).n;
  if (n >= 50) throw badRequest('TOO_MANY_VEHICLES');
  const v = await one(
    `INSERT INTO vehicles (provider_id, ${VEH_COLS.join(',')}) VALUES ($1, ${VEH_COLS.map((_, i) => `$${i + 2}`).join(',')}) RETURNING *`,
    [req.user.id, ...VEH_COLS.map((k) => d[k] ?? null)]);
  res.status(201).json({ vehicle: v });
}));

async function ownVehicle(req) {
  const v = await one('SELECT * FROM vehicles WHERE id = $1 AND provider_id = $2', [parse(uuid, req.params.id), req.user.id]);
  if (!v) throw notFound();
  return v;
}

vehiclesRouter.put('/:id', ah(async (req, res) => {
  const v = await ownVehicle(req);
  const d = parse(vehicleSchema, req.body);
  const upd = await one(`UPDATE vehicles SET ${VEH_COLS.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [v.id, ...VEH_COLS.map((k) => d[k] ?? null)]);
  res.json({ vehicle: upd });
}));

vehiclesRouter.delete('/:id', ah(async (req, res) => {
  const v = await ownVehicle(req);
  const used = await one(`SELECT 1 FROM truck_offers WHERE vehicle_id = $1 AND status = 'active'`, [v.id]);
  if (used) throw conflict('VEHICLE_IN_USE', 'Cancel the active offers that use this vehicle first');
  const { rows } = await query('SELECT path FROM vehicle_photos WHERE vehicle_id = $1', [v.id]);
  await query('DELETE FROM vehicles WHERE id = $1', [v.id]);
  for (const p of rows) await removeImage(p.path);
  res.json({ ok: true });
}));

vehiclesRouter.post('/:id/photos', uploadImages('photos', MAX_PHOTOS), ah(async (req, res) => {
  const v = await ownVehicle(req);
  const count = (await one('SELECT count(*)::int AS n FROM vehicle_photos WHERE vehicle_id = $1', [v.id])).n;
  if (!req.files?.length) throw badRequest('NO_FILES');
  if (count + req.files.length > MAX_PHOTOS) throw badRequest('TOO_MANY_PHOTOS');
  for (const f of req.files) {
    const rel = await storeImage(f, 'vehicles');
    await query('INSERT INTO vehicle_photos (vehicle_id, path) VALUES ($1, $2)', [v.id, rel]);
  }
  const { rows } = await query('SELECT id, path FROM vehicle_photos WHERE vehicle_id = $1 ORDER BY created_at', [v.id]);
  res.json({ photos: rows });
}));

vehiclesRouter.delete('/:id/photos/:photoId', ah(async (req, res) => {
  const v = await ownVehicle(req);
  const ph = await one('DELETE FROM vehicle_photos WHERE id = $1 AND vehicle_id = $2 RETURNING path', [parse(uuid, req.params.photoId), v.id]);
  if (!ph) throw notFound();
  await removeImage(ph.path);
  res.json({ ok: true });
}));

// ═════════════ Truck offers (providers) ═════════════
export const offersRouter = Router();
offersRouter.use(requireAuth, requireRole('provider'), requireSubscription);

const offerSchema = z.object({
  vehicle_id: uuid,
  title: text(3, 140),
  description: optText(2000),
  from_wilaya: wilaya,
  to_wilaya: optNum(wilaya),
  via_wilayas: z.array(wilaya).max(10).default([]),
  available_from: isoDate.refine((d) => d >= today(), 'Date must be today or later'),
  available_to: isoDate,
  available_capacity_kg: z.coerce.number().int().min(50).max(100000),
  price_dzd: optNum(z.coerce.number().int().min(0).max(100000000)),
  price_unit: z.enum(['trip', 'km', 'ton', 'negotiable']).default('trip'),
  accepted_cargo: z.array(z.enum(CARGO_TYPES)).max(12).default([]),
}).refine((d) => d.available_to >= d.available_from, { path: ['available_to'], message: 'End date must be after start date' });
const OFFER_COLS = ['vehicle_id', 'title', 'description', 'from_wilaya', 'to_wilaya', 'via_wilayas', 'available_from', 'available_to',
  'available_capacity_kg', 'price_dzd', 'price_unit', 'accepted_cargo'];

async function checkVehicle(req, d) {
  const v = await one('SELECT capacity_kg FROM vehicles WHERE id = $1 AND provider_id = $2 AND is_active', [d.vehicle_id, req.user.id]);
  if (!v) throw badRequest('VEHICLE_NOT_FOUND');
  if (d.available_capacity_kg > v.capacity_kg) throw badRequest('CAPACITY_EXCEEDS_VEHICLE');
}

offersRouter.get('/mine', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT o.*, v.vehicle_type, v.brand, v.model FROM truck_offers o JOIN vehicles v ON v.id = o.vehicle_id
      WHERE o.provider_id = $1 ORDER BY o.created_at DESC LIMIT 200`, [req.user.id]);
  res.json({ items: rows });
}));

offersRouter.post('/', ah(async (req, res) => {
  const d = parse(offerSchema, req.body);
  await checkVehicle(req, d);
  const moderation = await initialModeration();
  const o = await one(
    `INSERT INTO truck_offers (provider_id, moderation, ${OFFER_COLS.join(',')})
     VALUES ($1, $2, ${OFFER_COLS.map((_, i) => `$${i + 3}`).join(',')}) RETURNING *`,
    [req.user.id, moderation, ...OFFER_COLS.map((k) => d[k] ?? null)]);
  await logActivity(req, 'offer.created', 'truck_offer', o.id);
  res.status(201).json({ offer: o });
}));

async function ownOffer(req) {
  const o = await one('SELECT * FROM truck_offers WHERE id = $1 AND provider_id = $2', [parse(uuid, req.params.id), req.user.id]);
  if (!o) throw notFound();
  return o;
}

offersRouter.put('/:id', ah(async (req, res) => {
  const o = await ownOffer(req);
  if (o.status !== 'active') throw conflict('OFFER_LOCKED');
  const d = parse(offerSchema, req.body);
  await checkVehicle(req, d);
  const moderation = await initialModeration();
  const upd = await one(
    `UPDATE truck_offers SET ${OFFER_COLS.map((k, i) => `${k} = $${i + 3}`).join(', ')}, moderation = $2, moderation_note = NULL WHERE id = $1 RETURNING *`,
    [o.id, moderation, ...OFFER_COLS.map((k) => d[k] ?? null)]);
  res.json({ offer: upd });
}));

offersRouter.post('/:id/status', ah(async (req, res) => {
  const o = await ownOffer(req);
  const { status } = parse(z.object({ status: z.enum(['active', 'booked', 'cancelled']) }), req.body);
  if (o.status === 'cancelled' || o.status === 'expired') throw conflict('OFFER_CLOSED');
  await query('UPDATE truck_offers SET status = $2 WHERE id = $1', [o.id, status]);
  res.json({ ok: true });
}));

// ═════════════ Deliveries (providers: cargo assigned to them) ═════════════
export const deliveriesRouter = Router();
deliveriesRouter.use(requireAuth, requireRole('provider'), requireSubscription);

deliveriesRouter.get('/', ah(async (req, res) => {
  const { scope } = parse(z.object({ scope: z.enum(['active', 'completed', 'all']).default('active') }), req.query);
  const filter = { active: `AND c.status IN ('assigned','in_transit')`, completed: `AND c.status = 'delivered'`, all: '' }[scope];
  const { rows } = await query(
    `SELECT c.*, pr.full_name AS customer_name, u.phone AS customer_phone
       FROM cargo_requests c JOIN user_profiles pr ON pr.user_id = c.customer_id JOIN users u ON u.id = c.customer_id
      WHERE c.assigned_provider_id = $1 ${filter} ORDER BY c.pickup_date DESC LIMIT 200`, [req.user.id]);
  res.json({ items: rows });
}));

deliveriesRouter.post('/:id/status', ah(async (req, res) => {
  const id = parse(uuid, req.params.id);
  const { status } = parse(z.object({ status: z.enum(['in_transit', 'delivered']) }), req.body);
  const c = await one('SELECT * FROM cargo_requests WHERE id = $1 AND assigned_provider_id = $2', [id, req.user.id]);
  if (!c) throw notFound();
  const allowed = { assigned: ['in_transit', 'delivered'], in_transit: ['delivered'] }[c.status] || [];
  if (!allowed.includes(status)) throw conflict('INVALID_TRANSITION');
  await query(`UPDATE cargo_requests SET status = $2::cargo_status, delivered_at = CASE WHEN $2::cargo_status = 'delivered' THEN now() ELSE delivered_at END WHERE id = $1`, [id, status]);
  await notify(c.customer_id, {
    type: `cargo_${status}`,
    title: status === 'delivered' ? 'تم تسليم شحنتك' : 'شحنتك في الطريق',
    body: c.title, link: '/dashboard/requests', email: status === 'delivered',
  });
  res.json({ ok: true });
}));

export { forbidden };
