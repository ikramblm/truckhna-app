import crypto from 'node:crypto';
import { config } from '../config.js';

/**
 * Chargily Pay V2 — Algerian gateway supporting CIB and Edahabia cards.
 * Docs: https://dev.chargily.com/pay-v2/introduction
 * Enabled only when CHARGILY_SECRET_KEY is configured. No credentials are stored in code.
 */
export const chargily = {
  id: 'chargily',
  methods: ['edahabia', 'cib'],
  isEnabled: () => Boolean(config.chargily.secretKey),

  async request(path, init = {}) {
    const res = await fetch(`${config.chargily.apiBase}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${config.chargily.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(`Chargily API ${res.status}: ${body.message || 'error'}`);
      err.code = 'GATEWAY_ERROR';
      throw err;
    }
    return body;
  },

  async createCheckout({ payment, method, locale }) {
    const body = await this.request('/checkouts', {
      method: 'POST',
      body: JSON.stringify({
        amount: payment.amount_dzd,
        currency: 'dzd',
        payment_method: method,
        success_url: `${config.appUrl}/payment/return?payment=${payment.id}`,
        failure_url: `${config.appUrl}/payment/return?payment=${payment.id}`,
        webhook_endpoint: `${config.apiPublicUrl}/api/payments/webhooks/chargily`,
        locale: locale === 'fr' ? 'fr' : 'ar',
        description: `TRUCKhna — ${payment.plan_snapshot.name_fr}`,
        metadata: { payment_id: payment.id },
      }),
    });
    if (!body.id || !body.checkout_url) throw Object.assign(new Error('Invalid gateway response'), { code: 'GATEWAY_ERROR' });
    return { providerRef: body.id, checkoutUrl: body.checkout_url };
  },

  async fetchCheckout(providerRef) {
    return this.request(`/checkouts/${encodeURIComponent(providerRef)}`);
  },

  /** HMAC-SHA256 of the raw body with the secret key, hex encoded, in the `signature` header. */
  verifySignature(rawBody, signature) {
    if (!signature || !config.chargily.secretKey) return false;
    const expected = crypto.createHmac('sha256', config.chargily.secretKey).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },

  /** Map gateway checkout status → our payment status. */
  mapStatus(s) {
    return { paid: 'paid', failed: 'failed', canceled: 'cancelled', expired: 'expired' }[s] || null;
  },
};
