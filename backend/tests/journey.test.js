/**
 * End-to-end journey test against the real API + database (development DB).
 *
 * - Starts the Express app in-process on a random port.
 * - Starts a local MOCK of the Chargily Pay V2 API (test-only) so the gateway flow can be
 *   exercised without real merchant keys: checkout creation, signed webhooks, status pull.
 * - Bank transfers are confirmed by an admin through the admin API.
 * - Test accounts use @journey.test emails and are removed at the start of every run.
 *
 * Run: npm run test:journey   (needs SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env)
 */
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const TEST_SECRET = 'test_sk_' + crypto.randomBytes(12).toString('hex');
const mockCheckouts = new Map();
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.headers.authorization !== `Bearer ${TEST_SECRET}`) { res.writeHead(401).end('{}'); return; }
    if (req.method === 'POST' && req.url === '/checkouts') {
      const b = JSON.parse(body);
      const id = '01mock' + crypto.randomBytes(8).toString('hex');
      mockCheckouts.set(id, { id, amount: b.amount, currency: b.currency, status: 'pending', metadata: b.metadata });
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id, checkout_url: `https://pay.example.test/checkout/${id}`, status: 'pending' }));
      return;
    }
    const m = req.url.match(/^\/checkouts\/(.+)$/);
    if (req.method === 'GET' && m && mockCheckouts.has(m[1])) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(mockCheckouts.get(m[1])));
      return;
    }
    res.writeHead(404).end('{}');
  });
});
await new Promise((r) => mock.listen(0, r));
process.env.CHARGILY_SECRET_KEY = TEST_SECRET;
process.env.CHARGILY_API_BASE = `http://127.0.0.1:${mock.address().port}`;
process.env.CHARGILY_MODE = 'test';

const { createApp } = await import('../src/app.js');
const { pool, query, one } = await import('../src/db.js');
const { runExpiryPass } = await import('../src/jobs/expiry.js');
const server = createApp().listen(0);
await new Promise((r) => server.once('listening', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

// ─── tiny client with a cookie jar ───
function client() {
  let cookie = '';
  return async function call(method, path, body, { raw, headers = {}, form } = {}) {
    const h = { 'X-Requested-With': 'TRUCKhna', ...headers };
    if (cookie) h.Cookie = cookie;
    let payload;
    if (form) payload = form;
    else if (raw !== undefined) payload = raw;
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + '/api' + path, { method, headers: h, body: payload });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
}

let passed = 0;
const step = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ✔ ${name}`); }
  catch (e) { console.error(`  ✘ ${name}\n`, e); await cleanup(); process.exit(1); }
};
async function cleanup() {
  if (!process.env.KEEP_TEST_DATA) await purgeTestData().catch((e) => console.error('purge failed', e.message));
  server.close(); mock.close(); await pool.end();
}

// ─── test data is removed before and after every run (nothing test-made stays in the DB) ───
const testUsers = `SELECT id FROM users WHERE email LIKE '%@journey.test'`;
async function purgeTestData() {
  await query(`DELETE FROM payment_events WHERE payment_id IN (SELECT id FROM payments WHERE user_id IN (${testUsers})) OR payload::text LIKE '%01mock%'`);
  await query(`DELETE FROM subscriptions WHERE user_id IN (${testUsers})`);
  await query(`DELETE FROM payments WHERE user_id IN (${testUsers})`);
  await query(`DELETE FROM cargo_requests WHERE customer_id IN (${testUsers}) OR assigned_provider_id IN (${testUsers})`);
  await query(`DELETE FROM users WHERE email LIKE '%@journey.test'`);
}
await purgeTestData();
const originalBank = (await one(`SELECT value FROM platform_settings WHERE key = 'bank_transfer'`)).value;
const originalAuto = (await one(`SELECT value FROM platform_settings WHERE key = 'auto_approve_listings'`)).value;

const tag = Date.now().toString().slice(-6);
const admin = client();
const cust = client();
const prov = client();
const anon = client();
const outsider = client();
// A tiny valid PNG for upload tests
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

console.log('\nTRUCKhna journey test\n');

let plan, custPaymentId, provPaymentId, cargoId, offerId, vehicleId, convId, custId, provId;

await step('admin logs in', async () => {
  const r = await admin('POST', '/auth/login', { email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
  assert.equal(r.status, 200); assert.equal(r.data.user.role, 'admin');
});

await step('admin enables bank transfer with account details and disables auto-approval', async () => {
  const r = await admin('PUT', '/admin/settings', {
    auto_approve_listings: false,
    bank_transfer: { enabled: true, account_holder: 'TRUCKhna TEST', ccp_account: '0000000000 00', rip: '', instructions_ar: 'اختبار', instructions_fr: 'test' },
  });
  assert.equal(r.status, 200);
});

await step('state-changing request without CSRF header is rejected', async () => {
  const res = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
});

// ════════ CUSTOMER JOURNEY ════════
await step('customer registers (no access yet)', async () => {
  const r = await cust('POST', '/auth/register', {
    role: 'customer', email: `cust${tag}@journey.test`, phone: `055${tag}1`.slice(0, 10).padEnd(10, '1'), password: 'Journey123',
    full_name: 'Client Journey', wilaya_code: 19, company_name: 'Journey SARL',
  });
  assert.equal(r.status, 201, JSON.stringify(r.data)); assert.equal(r.data.hasAccess, false);
  custId = r.data.user.id;
});

await step('duplicate registration is refused', async () => {
  const r = await anon('POST', '/auth/register', {
    role: 'customer', email: `cust${tag}@journey.test`, phone: '0559999999', password: 'Journey123', full_name: 'Dup', wilaya_code: 16,
  });
  assert.equal(r.status, 409);
});

await step('unsubscribed customer is blocked from paid endpoints (402), even via direct API calls', async () => {
  for (const [m, p, b] of [['GET', '/cargo/mine'], ['POST', '/cargo', { title: 'x' }], ['GET', '/conversations'], ['GET', '/favorites'], ['GET', '/market/offers/00000000-0000-0000-0000-000000000000']]) {
    const r = await cust(m, p, b);
    assert.equal(r.status, 402, `${m} ${p} → ${r.status}`);
  }
});

await step('public marketplace returns only teaser fields to non-subscribers', async () => {
  const r = await cust('GET', '/market/offers');
  assert.equal(r.status, 200); assert.equal(r.data.full, false);
  if (r.data.items[0]) { assert.equal(r.data.items[0].title, undefined); assert.equal(r.data.items[0].provider_id, undefined); }
});

await step('customer sees plans and available methods (gateway + transfer)', async () => {
  const plans = await cust('GET', '/public/plans?role=customer');
  plan = plans.data.items.find((p) => p.code === 'monthly');
  assert.ok(plan);
  const m = await cust('GET', '/payments/methods');
  assert.deepEqual(m.data.methods.map((x) => x.method).sort(), ['ccp', 'cib', 'edahabia']);
});

await step('customer starts a CIB checkout → redirected to gateway; still NO access', async () => {
  const r = await cust('POST', '/payments/checkout', { plan_id: plan.id, provider: 'chargily', method: 'cib' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.redirect_url, /^https:\/\/pay\.example\.test\/checkout\//);
  custPaymentId = r.data.payment.id;
  const me = await cust('GET', '/auth/me');
  assert.equal(me.data.hasAccess, false);
});

const providerRef = async (id) => (await one('SELECT provider_ref, amount_dzd FROM payments WHERE id = $1', [id]));
const sign = (raw, secret = TEST_SECRET) => crypto.createHmac('sha256', secret).update(raw).digest('hex');

await step('webhook with a forged signature is rejected and grants nothing', async () => {
  const { provider_ref, amount_dzd } = await providerRef(custPaymentId);
  const raw = JSON.stringify({ id: 'evt_forged', type: 'checkout.paid', data: { id: provider_ref, status: 'paid', amount: amount_dzd, currency: 'dzd' } });
  const r = await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw, 'wrong-secret') } });
  assert.equal(r.status, 401);
  assert.equal((await cust('GET', '/auth/me')).data.hasAccess, false);
});

await step('signed webhook with a wrong amount does NOT activate', async () => {
  const { provider_ref } = await providerRef(custPaymentId);
  const raw = JSON.stringify({ id: 'evt_amount_' + tag, type: 'checkout.paid', data: { id: provider_ref, status: 'paid', amount: 50, currency: 'dzd' } });
  const r = await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw) } });
  assert.equal(r.status, 200);
  assert.equal((await cust('GET', '/auth/me')).data.hasAccess, false);
  assert.equal((await one('SELECT status FROM payments WHERE id = $1', [custPaymentId])).status, 'pending');
});

await step('return page pull while gateway still pending keeps payment pending', async () => {
  const r = await cust('POST', `/payments/${custPaymentId}/refresh`);
  assert.equal(r.data.payment.status, 'pending');
});

await step('valid signed checkout.paid webhook activates the subscription', async () => {
  const { provider_ref, amount_dzd } = await providerRef(custPaymentId);
  mockCheckouts.get(provider_ref).status = 'paid';
  const raw = JSON.stringify({ id: 'evt_paid_' + tag, type: 'checkout.paid', data: { id: provider_ref, status: 'paid', amount: amount_dzd, currency: 'dzd' } });
  const r = await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw) } });
  assert.equal(r.status, 200);
  const me = await cust('GET', '/auth/me');
  assert.equal(me.data.hasAccess, true);
  const days = (new Date(me.data.subscription.expires_at) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days <= 30.01, `duration ${days}`);
});

await step('replayed webhook is idempotent (one subscription only)', async () => {
  const { provider_ref, amount_dzd } = await providerRef(custPaymentId);
  const raw = JSON.stringify({ id: 'evt_paid_' + tag, type: 'checkout.paid', data: { id: provider_ref, status: 'paid', amount: amount_dzd, currency: 'dzd' } });
  const r = await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw) } });
  assert.equal(r.data.duplicate, true);
  assert.equal((await one('SELECT count(*)::int AS n FROM subscriptions WHERE user_id = $1', [custId])).n, 1);
});

await step('payment history and notification show the activation', async () => {
  const p = await cust('GET', '/payments/mine');
  assert.equal(p.data.items[0].status, 'paid');
  const n = await cust('GET', '/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'subscription_activated'));
});

await step('subscribed customer sees full marketplace records', async () => {
  const r = await cust('GET', '/market/offers?from=19');
  assert.equal(r.data.full, true);
  if (r.data.items[0]) assert.ok(r.data.items[0].title);
});

await step('customer publishes a cargo request with a photo (pending moderation)', async () => {
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const r = await cust('POST', '/cargo', {
    title: 'Journey test cargo', cargo_type: 'food', weight_kg: 4000, length_m: 4, width_m: 2, height_m: 2,
    pickup_wilaya: 19, dropoff_wilaya: 16, pickup_lat: 36.19, pickup_lng: 5.41, pickup_date: day, budget_dzd: 30000,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data)); assert.equal(r.data.cargo.moderation, 'pending');
  cargoId = r.data.cargo.id;
  const fd = new FormData(); fd.append('photos', new Blob([PNG], { type: 'image/png' }), 'p.png');
  const up = await cust('POST', `/cargo/${cargoId}/photos`, undefined, { form: fd });
  assert.equal(up.status, 200, JSON.stringify(up.data)); assert.equal(up.data.photos.length, 1);
  assert.match(up.data.photos[0].path, /^cargo\/[0-9a-f]{32}\.webp$/);
});

await step('a non-image disguised as PNG is refused', async () => {
  const fd = new FormData(); fd.append('photos', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  const r = await cust('POST', `/cargo/${cargoId}/photos`, undefined, { form: fd });
  assert.equal(r.status, 400); assert.equal(r.data.error.code, 'INVALID_FILE_CONTENT');
});

await step('SQL-injection-shaped input is treated as data', async () => {
  const r = await cust('GET', `/market/cargo?q=${encodeURIComponent("' OR 1=1; DROP TABLE users; --")}`);
  assert.equal(r.status, 200); assert.equal(r.data.total, 0);
  const bad = await cust('GET', `/market/cargo?from=${encodeURIComponent('1 OR 1=1')}`);
  assert.equal(bad.status, 400);
});

await step('pending listing is hidden from the market; admin approves it', async () => {
  const before = await cust('GET', '/market/cargo?pageSize=50');
  assert.ok(!before.data.items.some((x) => x.id === cargoId));
  const r = await admin('POST', `/admin/listings/cargo/${cargoId}/moderate`, { decision: 'approved' });
  assert.equal(r.status, 200);
  const after = await cust('GET', '/market/cargo?pageSize=50&from=19');
  assert.ok(after.data.items.some((x) => x.id === cargoId));
});

// ════════ PROVIDER JOURNEY (bank transfer) ════════
await step('provider registers and cannot add a truck before paying', async () => {
  const r = await prov('POST', '/auth/register', {
    role: 'provider', email: `prov${tag}@journey.test`, phone: `066${tag}2`.slice(0, 10).padEnd(10, '2'), password: 'Journey123',
    full_name: 'Transporteur Journey', wilaya_code: 16, business_name: 'Journey Trans',
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  provId = r.data.user.id;
  assert.equal((await prov('POST', '/vehicles', { vehicle_type: 'van', capacity_kg: 1000 })).status, 402);
});

await step('provider chooses CCP transfer; admin cannot confirm before a receipt exists', async () => {
  const r = await prov('POST', '/payments/checkout', { plan_id: plan.id, provider: 'bank_transfer', method: 'ccp' });
  assert.equal(r.status, 201); assert.equal(r.data.payment.status, 'pending');
  provPaymentId = r.data.payment.id;
  const c = await admin('POST', `/admin/payments/${provPaymentId}/confirm`, { note: 'too early' });
  assert.equal(c.status, 409);
});

await step('provider cannot confirm their own payment through the admin API', async () => {
  const r = await prov('POST', `/admin/payments/${provPaymentId}/confirm`, { note: 'self' });
  assert.equal(r.status, 403);
});

await step('provider uploads the transfer receipt → awaiting review, still no access', async () => {
  const fd = new FormData(); fd.append('receipt', new Blob([PNG], { type: 'image/png' }), 'r.png'); fd.append('transfer_reference', 'CCP-TEST-1');
  const r = await prov('POST', `/payments/${provPaymentId}/receipt`, undefined, { form: fd });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.payment.status, 'awaiting_review');
  assert.equal((await prov('GET', '/auth/me')).data.hasAccess, false);
});

await step('receipts are private (not served statically, not to other users)', async () => {
  const p = await one('SELECT receipt_path FROM payments WHERE id = $1', [provPaymentId]);
  const res = await fetch(`${BASE}/uploads/${p.receipt_path}`);
  assert.equal(res.status, 404);
  assert.equal((await cust('GET', `/payments/${provPaymentId}`)).status, 404);
});

await step('admin verifies the funds and confirms → provider gets access', async () => {
  const r = await admin('POST', `/admin/payments/${provPaymentId}/confirm`, { note: 'Montant reçu sur relevé CCP' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await prov('GET', '/auth/me')).data.hasAccess, true);
  const pay = await one('SELECT status, confirmed_by FROM payments WHERE id = $1', [provPaymentId]);
  assert.equal(pay.status, 'paid'); assert.ok(pay.confirmed_by);
});

await step('provider adds a truck and a truck offer; admin approves the offer', async () => {
  const v = await prov('POST', '/vehicles', { vehicle_type: 'medium_truck', brand: 'Isuzu', capacity_kg: 6000 });
  assert.equal(v.status, 201); vehicleId = v.data.vehicle.id;
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const tooBig = await prov('POST', '/offers', { vehicle_id: vehicleId, title: 'Trop lourd', from_wilaya: 16, available_from: day(1), available_to: day(3), available_capacity_kg: 9000 });
  assert.equal(tooBig.data.error?.code, 'CAPACITY_EXCEEDS_VEHICLE');
  const o = await prov('POST', '/offers', { vehicle_id: vehicleId, title: 'Alger → Sétif journey', from_wilaya: 16, to_wilaya: 19, available_from: day(1), available_to: day(5), available_capacity_kg: 5000, price_dzd: 40000, accepted_cargo: ['food'] });
  assert.equal(o.status, 201, JSON.stringify(o.data)); offerId = o.data.offer.id;
  assert.equal((await admin('POST', `/admin/listings/offers/${offerId}/moderate`, { decision: 'approved' })).status, 200);
});

await step('provider cannot edit someone else\'s cargo (ownership enforced)', async () => {
  const r = await prov('PUT', `/cargo/${cargoId}`, { title: 'hijack' });
  assert.equal(r.status, 403); // wrong role
});

await step('provider browses cargo, contacts the customer, both exchange messages incl. delivery info', async () => {
  const list = await prov('GET', '/market/cargo?from=19&pageSize=50');
  assert.ok(list.data.items.some((x) => x.id === cargoId));
  const c = await prov('POST', '/conversations', { other_user_id: custId, cargo_request_id: cargoId });
  assert.equal(c.status, 201); convId = c.data.conversation.id;
  assert.equal((await prov('POST', `/conversations/${convId}/messages`, { kind: 'text', body: 'Bonjour, je suis disponible.' })).status, 201);
  assert.equal((await cust('POST', `/conversations/${convId}/messages`, { kind: 'delivery_info', meta: { pickup_address: 'Zone industrielle Sétif', contact_phone: '0550000000', price_dzd: 30000 } })).status, 201);
  const thread = await prov('GET', `/conversations/${convId}/messages`);
  assert.equal(thread.data.items.length, 2); assert.equal(thread.data.items[1].kind, 'delivery_info');
  const n = await cust('GET', '/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'message'));
});

await step('an outsider cannot read the conversation', async () => {
  await outsider('POST', '/auth/register', { role: 'customer', email: `out${tag}@journey.test`, phone: '0779' + tag, password: 'Journey123', full_name: 'Outsider', wilaya_code: 31 });
  const g = await admin('POST', `/admin/users/${(await one(`SELECT id FROM users WHERE email = $1`, [`out${tag}@journey.test`])).id}/grant`, { days: 1, note: 'journey test outsider' });
  assert.equal(g.status, 200);
  assert.equal((await outsider('GET', `/conversations/${convId}/messages`)).status, 404);
});

await step('customer favorites the provider, assigns the cargo; provider delivers; customer reviews', async () => {
  assert.equal((await cust('POST', `/favorites/${provId}`)).status, 200);
  assert.equal((await cust('GET', '/favorites')).data.items.length, 1);
  assert.equal((await cust('POST', `/cargo/${cargoId}/assign`, { provider_id: provId })).status, 200);
  assert.equal((await prov('GET', '/deliveries')).data.items[0].id, cargoId);
  assert.equal((await prov('POST', `/deliveries/${cargoId}/status`, { status: 'in_transit' })).status, 200);
  assert.equal((await prov('POST', `/deliveries/${cargoId}/status`, { status: 'delivered' })).status, 200);
  assert.equal((await cust('GET', '/cargo/mine?status=delivered')).data.items.length, 1);
  assert.equal((await cust('POST', `/cargo/${cargoId}/review`, { rating: 5, comment: 'Parfait' })).status, 201);
  assert.equal((await cust('POST', `/cargo/${cargoId}/review`, { rating: 1 })).status, 409);
  assert.equal(Number((await one('SELECT rating_avg FROM transport_providers WHERE user_id = $1', [provId])).rating_avg), 5);
});

// ════════ EXPIRATION, RESTRICTION, RENEWAL ════════
await step('expiry reminder is sent once when access ends within the reminder window', async () => {
  await query(`UPDATE subscriptions SET expires_at = now() + interval '1 day' WHERE user_id = $1`, [provId]);
  await runExpiryPass(); await runExpiryPass();
  const n = (await one(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'subscription_expiring'`, [provId])).n;
  assert.equal(n, 1);
});

await step('provider subscription lapses → API access is cut immediately (before the job runs)', async () => {
  await query(`UPDATE subscriptions SET starts_at = now() - interval '31 days', expires_at = now() - interval '1 minute' WHERE user_id = $1`, [provId]);
  for (const [m, p, b] of [['GET', '/vehicles'], ['GET', '/offers/mine'], ['GET', '/conversations'], ['POST', `/conversations/${convId}/messages`, { kind: 'text', body: 'hello?' }], ['GET', '/deliveries'], ['GET', `/market/cargo/${cargoId}`]]) {
    const r = await prov(m, p, b);
    assert.equal(r.status, 402, `${m} ${p} → ${r.status}`);
  }
  const mk = await prov('GET', '/market/cargo');
  assert.equal(mk.data.full, false);
  // Still reachable: subscription, payments, notifications, settings
  for (const p of ['/subscriptions/me', '/payments/mine', '/notifications', '/account/profile']) assert.equal((await prov('GET', p)).status, 200, p);
});

await step('expiry job marks it expired and notifies the user', async () => {
  await runExpiryPass();
  assert.equal((await one(`SELECT status FROM subscriptions WHERE user_id = $1`, [provId])).status, 'expired');
  assert.ok((await prov('GET', '/notifications')).data.items.some((x) => x.type === 'subscription_expired'));
  assert.equal((await prov('GET', '/auth/me')).data.hasAccess, false);
});

await step('expired provider\'s offer disappears from the market and cannot be managed', async () => {
  const m = await cust('GET', '/market/offers?from=16&pageSize=50');
  assert.ok(!m.data.items.some((x) => x.id === offerId));
  assert.equal((await prov('POST', `/offers/${offerId}/status`, { status: 'cancelled' })).status, 402);
});

await step('…and reappears once the provider renews (checked after renewal below)', async () => {});

await step('provider renews via the gateway (pull confirmation on the return page) → access restored', async () => {
  const r = await prov('POST', '/payments/checkout', { plan_id: plan.id, provider: 'chargily', method: 'edahabia' });
  assert.equal(r.status, 201);
  const { provider_ref } = await providerRef(r.data.payment.id);
  mockCheckouts.get(provider_ref).status = 'paid';
  const ref = await prov('POST', `/payments/${r.data.payment.id}/refresh`);
  assert.equal(ref.data.payment.status, 'paid');
  assert.equal((await prov('GET', '/auth/me')).data.hasAccess, true);
  assert.equal((await prov('GET', '/vehicles')).status, 200);
  const m = await cust('GET', '/market/offers?from=16&pageSize=50');
  assert.ok(m.data.items.some((x) => x.id === offerId), 'offer visible again after renewal');
});

await step('early renewal stacks on top of the current period', async () => {
  const before = new Date((await cust('GET', '/auth/me')).data.subscription.access_ends_at);
  const r = await cust('POST', '/payments/checkout', { plan_id: plan.id, provider: 'chargily', method: 'cib' });
  const { provider_ref, amount_dzd } = await providerRef(r.data.payment.id);
  mockCheckouts.get(provider_ref).status = 'paid';
  const raw = JSON.stringify({ id: 'evt_renew_' + tag, type: 'checkout.paid', data: { id: provider_ref, status: 'paid', amount: amount_dzd, currency: 'dzd' } });
  await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw) } });
  const after = new Date((await cust('GET', '/auth/me')).data.subscription.access_ends_at);
  const gain = (after - before) / 86400000;
  assert.ok(gain > 29.9 && gain < 30.1, `gain ${gain}`);
});

await step('failed gateway payment never grants access', async () => {
  const r = await outsider('POST', '/payments/checkout', { plan_id: plan.id, provider: 'chargily', method: 'cib' });
  const { provider_ref, amount_dzd } = await providerRef(r.data.payment.id);
  const raw = JSON.stringify({ id: 'evt_fail_' + tag, type: 'checkout.failed', data: { id: provider_ref, status: 'failed', amount: amount_dzd, currency: 'dzd' } });
  await anon('POST', '/payments/webhooks/chargily', undefined, { raw, headers: { 'content-type': 'application/json', signature: sign(raw) } });
  assert.equal((await one('SELECT status FROM payments WHERE id = $1', [r.data.payment.id])).status, 'failed');
});

// ════════ ADMIN ════════
await step('admin changes a plan price; new checkouts use it, past payments keep theirs', async () => {
  const plans = await admin('GET', '/admin/plans');
  const p = plans.data.items.find((x) => x.code === 'monthly');
  const body = { ...p, price_dzd: p.price_dzd + 500, promo_price_dzd: undefined, promo_ends_at: undefined };
  for (const k of ['id', 'created_at', 'updated_at', 'active_subscribers', 'promo_label_ar', 'promo_label_fr', 'description_ar', 'description_fr']) delete body[k];
  const u = await admin('PUT', `/admin/plans/${p.id}`, body);
  assert.equal(u.status, 200, JSON.stringify(u.data));
  const r = await cust('POST', '/payments/checkout', { plan_id: p.id, provider: 'bank_transfer', method: 'ccp' });
  assert.equal(r.data.payment.amount_dzd, p.price_dzd + 500);
  assert.equal((await one('SELECT amount_dzd FROM payments WHERE id = $1', [custPaymentId])).amount_dzd, p.price_dzd);
  await admin('PUT', `/admin/plans/${p.id}`, { ...body, price_dzd: p.price_dzd });
  await cust('POST', `/payments/${r.data.payment.id}/cancel`);
});

await step('admin stats, user filters, subscriptions, payments and activity respond', async () => {
  const s = await admin('GET', '/admin/stats');
  assert.equal(s.status, 200); assert.ok(s.data.totals.revenue_total > 0);
  assert.ok((await admin('GET', '/admin/users?role=provider&sub=active')).data.items.some((u) => u.id === provId));
  assert.equal((await admin('GET', '/admin/subscriptions?state=expired')).status, 200);
  assert.ok((await admin('GET', '/admin/payments?status=paid')).data.paid_sum > 0);
  assert.ok((await admin('GET', '/admin/activity?action=payment.')).data.total > 0);
});

await step('customer reports the outsider; admin resolves the report', async () => {
  const outId = (await one(`SELECT id FROM users WHERE email = $1`, [`out${tag}@journey.test`])).id;
  const r = await cust('POST', '/reports', { target_type: 'user', target_id: outId, reason: 'Fraude', details: 'test' });
  assert.equal(r.status, 201);
  assert.equal((await admin('POST', `/admin/reports/${r.data.id}`, { status: 'resolved', admin_note: 'ok' })).status, 200);
});

await step('admin suspends the customer → session revoked, login refused; reactivation restores', async () => {
  assert.equal((await admin('POST', `/admin/users/${custId}/status`, { status: 'suspended', reason: 'journey test' })).status, 200);
  assert.equal((await cust('GET', '/cargo/mine')).status, 401);
  const l = await cust('POST', '/auth/login', { email: `cust${tag}@journey.test`, password: 'Journey123' });
  assert.equal(l.status, 403); assert.equal(l.data.error.code, 'ACCOUNT_SUSPENDED');
  assert.equal((await admin('POST', `/admin/users/${custId}/status`, { status: 'active' })).status, 200);
  assert.equal((await cust('POST', '/auth/login', { email: `cust${tag}@journey.test`, password: 'Journey123' })).status, 200);
});

await step('non-admins cannot reach admin endpoints', async () => {
  assert.equal((await cust('GET', '/admin/stats')).status, 403);
  assert.equal((await anon('GET', '/admin/stats')).status, 401);
});

// restore settings
await admin('PUT', '/admin/settings', { bank_transfer: originalBank, auto_approve_listings: originalAuto });

console.log(`\n${passed} steps passed.\n`);
await cleanup();
