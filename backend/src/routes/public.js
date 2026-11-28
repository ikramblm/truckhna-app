import { Router } from 'express';
import { z } from 'zod';
import { query, one } from '../db.js';
import { ah } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { effectivePrice } from '../lib/subscriptions.js';
import { getSetting } from '../lib/settings.js';

const r = Router();

r.get('/wilayas', ah(async (_req, res) => {
  const { rows } = await query('SELECT code, name_ar, name_fr, lat, lng FROM wilayas ORDER BY code');
  res.set('Cache-Control', 'public, max-age=3600').json({ items: rows });
}));

r.get('/plans', ah(async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(['customer', 'provider']).optional() }), req.query);
  const { rows } = await query(
    `SELECT id, code, name_ar, name_fr, description_ar, description_fr, audience, price_dzd, duration_days,
            promo_price_dzd, promo_label_ar, promo_label_fr, promo_ends_at, features_ar, features_fr, is_featured
       FROM subscription_plans
      WHERE is_active AND ($1::plan_audience IS NULL OR audience IN ('all', $1::plan_audience))
      ORDER BY sort_order, price_dzd`, [role || null]);
  res.json({ items: rows.map((p) => ({ ...p, effective_price_dzd: effectivePrice(p) })) });
}));

r.get('/content', ah(async (_req, res) => {
  const { rows } = await query('SELECT key, value_ar, value_fr FROM site_content');
  res.json({ items: Object.fromEntries(rows.map((x) => [x.key, { ar: x.value_ar, fr: x.value_fr }])) });
}));

/** Public aggregate numbers for the homepage (no personal data). */
r.get('/stats', ah(async (_req, res) => {
  const s = await one(`SELECT
      (SELECT count(*) FROM truck_offers o WHERE moderation='approved' AND status='active' AND available_to >= current_date AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = o.provider_id AND s.status='active' AND s.starts_at <= now() AND s.expires_at > now())) AS offers,
      (SELECT count(*) FROM cargo_requests c WHERE moderation='approved' AND status='open' AND pickup_date >= current_date AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = c.customer_id AND s.status='active' AND s.starts_at <= now() AND s.expires_at > now())) AS cargo,
      (SELECT count(*) FROM transport_providers) AS providers,
      (SELECT count(*) FROM cargo_requests WHERE status='delivered') AS delivered`);
  const byWilaya = await query(`SELECT w.code,
      (SELECT count(*) FROM truck_offers o WHERE o.from_wilaya = w.code AND o.moderation='approved' AND o.status='active' AND o.available_to >= current_date AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = o.provider_id AND s.status='active' AND s.starts_at <= now() AND s.expires_at > now()))
    + (SELECT count(*) FROM cargo_requests c WHERE c.pickup_wilaya = w.code AND c.moderation='approved' AND c.status='open' AND c.pickup_date >= current_date AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = c.customer_id AND s.status='active' AND s.starts_at <= now() AND s.expires_at > now())) AS listings
      FROM wilayas w`);
  res.json({ ...s, by_wilaya: Object.fromEntries(byWilaya.rows.map((x) => [x.code, x.listings])),
    public_preview: await getSetting('public_preview_enabled', true) });
}));

export default r;
