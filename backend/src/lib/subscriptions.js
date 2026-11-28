import { query } from '../db.js';

/** The subscription currently granting access, or null. Server-side source of truth. */
export async function getActiveSubscription(userId, client = null) {
  const db = client || { query };
  const { rows } = await db.query(
    `SELECT s.id, s.plan_id, s.source, s.starts_at, s.expires_at, p.name_ar AS plan_name_ar, p.name_fr AS plan_name_fr
       FROM subscriptions s LEFT JOIN subscription_plans p ON p.id = s.plan_id
      WHERE s.user_id = $1 AND s.status = 'active' AND s.starts_at <= now() AND s.expires_at > now()
      ORDER BY s.expires_at DESC LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

/** Latest expiry among active (possibly future-starting, i.e. renewed) subscriptions. */
export async function getAccessEnd(userId, client) {
  const { rows } = await client.query(
    `SELECT max(expires_at) AS end FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()`,
    [userId]
  );
  return rows[0].end;
}

/** Effective price of a plan right now (promotion if valid). */
export function effectivePrice(plan, now = new Date()) {
  if (plan.promo_price_dzd && (!plan.promo_ends_at || new Date(plan.promo_ends_at) > now)) return plan.promo_price_dzd;
  return plan.price_dzd;
}

export function planFitsRole(plan, role) {
  return plan.audience === 'all' || plan.audience === role;
}
