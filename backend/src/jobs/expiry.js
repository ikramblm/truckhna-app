import { query } from '../db.js';
import { notify } from '../lib/notify.js';
import { getSetting } from '../lib/settings.js';

/**
 * Housekeeping that keeps stored state in line with time. Access control itself never depends on
 * this job: every protected request checks expires_at > now() directly.
 */
export async function runExpiryPass() {
  // 1. Expire lapsed subscriptions; notify users left with no access.
  const { rows: expired } = await query(
    `UPDATE subscriptions SET status = 'expired' WHERE status = 'active' AND expires_at <= now() RETURNING user_id`);
  for (const uid of new Set(expired.map((r) => r.user_id))) {
    const still = await query(`SELECT 1 FROM subscriptions WHERE user_id = $1 AND status = 'active' AND expires_at > now()`, [uid]);
    if (!still.rows.length) {
      await notify(uid, { type: 'subscription_expired', title: 'انتهى اشتراكك', body: 'جدّد اشتراكك لاستعادة الوصول إلى السوق والرسائل.', link: '/subscribe', email: true });
    }
  }

  // 2. Reminder N days before the end of access (once per subscription, skipped if already renewed).
  const days = Number(await getSetting('expiry_reminder_days', 3));
  if (days > 0) {
    const { rows } = await query(
      `UPDATE subscriptions s SET reminder_sent = true
        WHERE s.status = 'active' AND NOT s.reminder_sent AND s.expires_at > now() AND s.expires_at <= now() + make_interval(days => $1)
          AND NOT EXISTS (SELECT 1 FROM subscriptions s2 WHERE s2.user_id = s.user_id AND s2.status = 'active' AND s2.expires_at > s.expires_at)
        RETURNING s.user_id, s.expires_at`, [days]);
    for (const r of rows) {
      await notify(r.user_id, {
        type: 'subscription_expiring', title: 'اشتراكك على وشك الانتهاء',
        body: `ينتهي اشتراكك في ${new Date(r.expires_at).toISOString().slice(0, 10)}.`, link: '/subscribe', email: true,
      });
    }
  }

  // 3. Abandoned gateway checkouts and past truck offers.
  await query(`UPDATE payments SET status = 'expired' WHERE status = 'pending' AND provider = 'chargily' AND created_at < now() - interval '24 hours'`);
  await query(`UPDATE truck_offers SET status = 'expired' WHERE status = 'active' AND available_to < current_date`);
  return { expired: expired.length };
}

export function startExpiryJob(intervalMs = 10 * 60 * 1000) {
  const tick = () => runExpiryPass().catch((e) => console.error('[expiry] failed:', e.message));
  tick();
  return setInterval(tick, intervalMs);
}
