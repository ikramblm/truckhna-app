import { getAccessEnd } from '../lib/subscriptions.js';
import { notify } from '../lib/notify.js';

/**
 * Marks a payment as paid and grants the subscription — ONLY call this after the payment
 * provider (gateway webhook/API) or an admin verifying a bank transfer has confirmed the funds.
 * Idempotent: a payment that is already paid is left untouched.
 * Renewals stack: the new period starts when the current access ends.
 */
export async function activatePayment(client, paymentId, { confirmedBy = null, note = null } = {}) {
  const { rows } = await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId]);
  const payment = rows[0];
  if (!payment) throw new Error('payment not found');
  if (payment.status === 'paid') return { alreadyPaid: true, payment };
  if (!['pending', 'awaiting_review'].includes(payment.status)) {
    throw Object.assign(new Error(`payment in status ${payment.status} cannot be activated`), { code: 'BAD_STATE' });
  }

  // Serialise activations per user so stacking computes from the right end date.
  await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [payment.user_id]);
  const accessEnd = await getAccessEnd(payment.user_id, client);
  const start = accessEnd && new Date(accessEnd) > new Date() ? new Date(accessEnd) : new Date();
  const days = payment.plan_snapshot.duration_days;
  const expires = new Date(start.getTime() + days * 86400_000);

  await client.query(
    `UPDATE payments SET status = 'paid', confirmed_at = now(), confirmed_by = $2, review_note = COALESCE($3, review_note) WHERE id = $1`,
    [paymentId, confirmedBy, note]
  );
  const sub = await client.query(
    `INSERT INTO subscriptions (user_id, plan_id, payment_id, source, status, starts_at, expires_at)
     VALUES ($1, $2, $3, 'payment', 'active', $4, $5) RETURNING *`,
    [payment.user_id, payment.plan_id, paymentId, start, expires]
  );
  await client.query(
    `INSERT INTO activity_log (actor_id, action, entity_type, entity_id, details) VALUES ($1, 'payment.confirmed', 'payment', $2, $3)`,
    [confirmedBy, paymentId, { amount_dzd: payment.amount_dzd, provider: payment.provider }]
  );
  await notify(payment.user_id, {
    type: 'subscription_activated',
    title: 'تم تفعيل اشتراكك',
    body: `تم تأكيد الدفع (${payment.amount_dzd} دج). اشتراكك صالح حتى ${expires.toISOString().slice(0, 10)}.`,
    link: '/dashboard/subscription',
    email: true,
  }, client);
  return { alreadyPaid: false, payment, subscription: sub.rows[0] };
}
