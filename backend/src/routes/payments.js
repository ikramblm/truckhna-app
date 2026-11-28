import { Router } from 'express';
import express from 'express';
import path from 'node:path';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { one, query, tx } from '../db.js';
import { config } from '../config.js';
import { ah, badRequest, notFound, forbidden, conflict, HttpError } from '../lib/errors.js';
import { parse, optText, uuid } from '../lib/validate.js';
import { requireAuth } from '../middleware/auth.js';
import { effectivePrice, planFitsRole, getActiveSubscription } from '../lib/subscriptions.js';
import { chargily } from '../payments/chargily.js';
import { listAvailableMethods } from '../payments/index.js';
import { activatePayment } from '../payments/activation.js';
import { uploadImages, storeImage } from '../lib/uploads.js';
import { notify } from '../lib/notify.js';
import { logActivity } from '../lib/activity.js';
import { getSetting } from '../lib/settings.js';

const r = Router();

const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: { code: 'TOO_MANY_ATTEMPTS' } },
});

export const PAYMENT_FIELDS = `id, plan_id, provider, method, amount_dzd, currency, status, checkout_url, transfer_reference,
  (receipt_path IS NOT NULL) AS has_receipt, plan_snapshot, confirmed_at, review_note, created_at, updated_at`;

// ─── Gateway webhook (raw body, signature verified, no session) ───
r.post('/webhooks/chargily', express.raw({ type: '*/*', limit: '256kb' }), ah(async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  const signatureOk = chargily.verifySignature(raw, req.get('signature'));
  if (!signatureOk) {
    console.warn('[webhook:chargily] rejected: invalid signature');
    return res.status(401).json({ error: { code: 'INVALID_SIGNATURE' } });
  }
  let event;
  try { event = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).json({ error: { code: 'BAD_PAYLOAD' } }); }
  const eventId = String(event?.id || '');
  const checkout = event?.data || {};
  if (!eventId || !checkout.id) return res.status(400).json({ error: { code: 'BAD_PAYLOAD' } });

  const payment = await one(`SELECT * FROM payments WHERE provider = 'chargily' AND provider_ref = $1`, [String(checkout.id)]);
  // Idempotency: each gateway event is processed once
  const ins = await query(
    `INSERT INTO payment_events (provider, event_id, event_type, payment_id, signature_ok, payload)
     VALUES ('chargily', $1, $2, $3, true, $4) ON CONFLICT (provider, event_id) DO NOTHING RETURNING id`,
    [eventId, String(event.type || ''), payment?.id || null, event]);
  if (!ins.rows.length) return res.json({ ok: true, duplicate: true });
  if (!payment) return res.json({ ok: true, ignored: 'unknown checkout' });

  await applyGatewayStatus(payment, checkout, req);
  res.json({ ok: true });
}));

/** Applies a gateway-confirmed checkout to our payment. Amount and currency must match exactly. */
async function applyGatewayStatus(payment, checkout, req) {
  const mapped = chargily.mapStatus(checkout.status);
  if (!mapped) return payment.status;
  if (mapped === 'paid') {
    const amountOk = Number(checkout.amount) === payment.amount_dzd && String(checkout.currency).toLowerCase() === 'dzd';
    if (!amountOk) {
      console.error('[payments] amount mismatch for', payment.id, checkout.amount, checkout.currency);
      await query(`UPDATE payments SET review_note = 'gateway amount mismatch — manual review required' WHERE id = $1`, [payment.id]);
      return payment.status;
    }
    await tx((c) => activatePayment(c, payment.id));
    return 'paid';
  }
  if (payment.status === 'pending') {
    await query(`UPDATE payments SET status = $2 WHERE id = $1 AND status = 'pending'`, [payment.id, mapped]);
    await logActivity(req, `payment.${mapped}`, 'payment', payment.id);
  }
  return mapped;
}

// ─── Authenticated routes (no subscription needed: this is how users obtain one) ───
r.use(requireAuth);

r.get('/methods', ah(async (_req, res) => {
  res.json({ methods: await listAvailableMethods() });
}));

r.post('/checkout', checkoutLimiter, ah(async (req, res) => {
  if (req.user.role === 'admin') throw forbidden('ADMINS_DO_NOT_SUBSCRIBE');
  const d = parse(z.object({
    plan_id: uuid,
    provider: z.enum(['chargily', 'bank_transfer']),
    method: z.enum(['edahabia', 'cib', 'ccp']),
  }), req.body);

  const plan = await one('SELECT * FROM subscription_plans WHERE id = $1 AND is_active', [d.plan_id]);
  if (!plan) throw notFound('PLAN_NOT_FOUND');
  if (!planFitsRole(plan, req.user.role)) throw badRequest('PLAN_NOT_FOR_ROLE');

  const methods = await listAvailableMethods();
  if (!methods.some((m) => m.provider === d.provider && m.method === d.method)) throw badRequest('METHOD_UNAVAILABLE');

  const amount = effectivePrice(plan);
  const snapshot = {
    code: plan.code, name_ar: plan.name_ar, name_fr: plan.name_fr, duration_days: plan.duration_days,
    list_price_dzd: plan.price_dzd, charged_dzd: amount,
  };
  const payment = await one(
    `INSERT INTO payments (user_id, plan_id, provider, method, amount_dzd, plan_snapshot) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.user.id, plan.id, d.provider, d.method, amount, snapshot]);
  await logActivity(req, 'payment.created', 'payment', payment.id, { provider: d.provider, amount_dzd: amount });

  if (d.provider === 'chargily') {
    try {
      const { providerRef, checkoutUrl } = await chargily.createCheckout({ payment, method: d.method, locale: req.user.language });
      await query('UPDATE payments SET provider_ref = $2, checkout_url = $3 WHERE id = $1', [payment.id, providerRef, checkoutUrl]);
      return res.status(201).json({
        payment: await one(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = $1`, [payment.id]),
        redirect_url: checkoutUrl,
      });
    } catch (e) {
      await query(`UPDATE payments SET status = 'failed', review_note = 'gateway checkout creation failed' WHERE id = $1`, [payment.id]);
      console.error('[payments] chargily checkout failed:', e.message);
      throw new HttpError(502, 'GATEWAY_ERROR', 'Payment gateway unavailable, please try again');
    }
  }
  res.status(201).json({ payment: await one(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = $1`, [payment.id]) });
}));

r.get('/mine', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT ${PAYMENT_FIELDS} FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [req.user.id]);
  res.json({ items: rows });
}));

async function ownPayment(req) {
  const id = parse(uuid, req.params.id);
  const p = await one('SELECT * FROM payments WHERE id = $1', [id]);
  if (!p || (p.user_id !== req.user.id && req.user.role !== 'admin')) throw notFound('PAYMENT_NOT_FOUND');
  return p;
}

r.get('/:id', ah(async (req, res) => {
  const p = await ownPayment(req);
  res.json({ payment: await one(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = $1`, [p.id]) });
}));

/** Pulls the status from the gateway (return page), in case the webhook is delayed. */
r.post('/:id/refresh', checkoutLimiter, ah(async (req, res) => {
  const p = await ownPayment(req);
  if (p.provider === 'chargily' && p.status === 'pending' && p.provider_ref && chargily.isEnabled()) {
    try {
      const checkout = await chargily.fetchCheckout(p.provider_ref);
      await applyGatewayStatus(p, checkout, req);
    } catch (e) {
      console.error('[payments] refresh failed:', e.message);
    }
  }
  res.json({ payment: await one(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = $1`, [p.id]) });
}));

r.post('/:id/cancel', ah(async (req, res) => {
  const p = await ownPayment(req);
  if (p.user_id !== req.user.id) throw forbidden();
  const upd = await one(`UPDATE payments SET status = 'cancelled' WHERE id = $1 AND status = 'pending' RETURNING id`, [p.id]);
  if (!upd) throw conflict('PAYMENT_NOT_CANCELLABLE');
  res.json({ ok: true });
}));

/** Bank/CCP transfer: the user uploads proof; an admin verifies it against the account statement. */
r.post('/:id/receipt', checkoutLimiter, uploadImages('receipt', 1), ah(async (req, res) => {
  const p = await ownPayment(req);
  if (p.user_id !== req.user.id) throw forbidden();
  if (p.provider !== 'bank_transfer') throw badRequest('NOT_A_TRANSFER');
  if (!['pending', 'awaiting_review'].includes(p.status)) throw conflict('PAYMENT_CLOSED');
  const d = parse(z.object({ transfer_reference: optText(80) }), req.body);
  if (!req.files?.length) throw badRequest('RECEIPT_REQUIRED');
  const rel = await storeImage(req.files[0], 'receipts');
  await query(`UPDATE payments SET receipt_path = $2, transfer_reference = $3, status = 'awaiting_review' WHERE id = $1`,
    [p.id, rel, d.transfer_reference || null]);
  const { rows: admins } = await query(`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`);
  for (const a of admins) {
    await notify(a.id, { type: 'payment_review', title: 'إيصال دفع بانتظار المراجعة', body: `${p.amount_dzd} دج`, link: '/admin/payments' });
  }
  await logActivity(req, 'payment.receipt_uploaded', 'payment', p.id);
  res.json({ payment: await one(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = $1`, [p.id]) });
}));

/** Receipts are private: only the payer and admins can download them. */
r.get('/:id/receipt', ah(async (req, res) => {
  const p = await ownPayment(req);
  if (!p.receipt_path) throw notFound();
  res.sendFile(path.resolve(config.uploadDir, p.receipt_path), { headers: { 'Cache-Control': 'private, no-store' } });
}));

export const subscriptionsRouter = Router();
subscriptionsRouter.use(requireAuth);
subscriptionsRouter.get('/me', ah(async (req, res) => {
  const active = await getActiveSubscription(req.user.id);
  const { rows } = await query(
    `SELECT s.id, s.source, s.status, s.starts_at, s.expires_at, s.note,
            p.name_ar AS plan_name_ar, p.name_fr AS plan_name_fr
       FROM subscriptions s LEFT JOIN subscription_plans p ON p.id = s.plan_id
      WHERE s.user_id = $1 ORDER BY s.starts_at DESC LIMIT 50`, [req.user.id]);
  const reminderDays = Number(await getSetting('expiry_reminder_days', 3));
  res.json({ active, history: rows, reminderDays });
}));

export default r;
