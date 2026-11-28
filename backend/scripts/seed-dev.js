/**
 * DEVELOPMENT SAMPLE DATA — never run against production.
 * - Every sample user has users.is_sample = true and an @sample.truckhna.local email.
 * - Sample access is granted as 'admin_grant' subscriptions: no payment rows are created.
 * - Re-running deletes previous sample users (and their listings) first.
 * Credentials are written to backend/.dev-accounts.txt (gitignored).
 */
import pg from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed sample data with NODE_ENV=production');
  process.exit(1);
}

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();

const password = 'Sample' + crypto.randomBytes(4).toString('hex') + '1';
const hash = await bcrypt.hash(password, 12);
const day = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);

const customers = [
  { name: 'شركة الهضاب للمواد الغذائية', email: 'hidhab', phone: '0550100001', w: 19, company: 'Sarl El Hidhab' },
  { name: 'ياسين بن علي', email: 'yacine', phone: '0660100002', w: 16 },
  { name: 'مؤسسة البناء الحديث', email: 'binaa', phone: '0770100003', w: 31, company: 'EURL Binaa Moderne' },
  { name: 'سارة قاسمي', email: 'sara', phone: '0550100004', w: 25 },
];
const providers = [
  { name: 'نقل الشرق السريع', email: 'charq', phone: '0550200001', w: 19, biz: 'Transport Charq Express', years: 12, verified: true },
  { name: 'كريم حداد', email: 'karim', phone: '0660200002', w: 16, biz: 'Haddad Logistique', years: 7, verified: true },
  { name: 'الغرب للنقل المبرد', email: 'gharb', phone: '0770200003', w: 31, biz: 'Gharb Frigo', years: 9, verified: false },
  { name: 'نور الدين بوزيد', email: 'nour', phone: '0550200004', w: 23, biz: null, years: 4, verified: false },
  { name: 'بجاية ترانس', email: 'bejaia', phone: '0660200005', w: 6, biz: 'Béjaïa Trans', years: 15, verified: true },
];

try {
  await c.query('BEGIN');
  await c.query(`DELETE FROM payments WHERE user_id IN (SELECT id FROM users WHERE is_sample)`);
  await c.query(`DELETE FROM cargo_requests WHERE assigned_provider_id IN (SELECT id FROM users WHERE is_sample)`);
  await c.query(`DELETE FROM users WHERE is_sample`);

  const admin = (await c.query(`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`)).rows[0];

  async function mkUser(u, role) {
    const id = (await c.query(
      `INSERT INTO users (email, phone, password_hash, role, is_sample) VALUES ($1,$2,$3,$4,true) RETURNING id`,
      [`${u.email}@sample.truckhna.local`, u.phone, hash, role])).rows[0].id;
    await c.query('INSERT INTO user_profiles (user_id, full_name, wilaya_code) VALUES ($1,$2,$3)', [id, u.name, u.w]);
    await c.query(
      `INSERT INTO subscriptions (user_id, source, status, starts_at, expires_at, granted_by, note)
       VALUES ($1, 'admin_grant', 'active', now(), now() + interval '60 days', $2, 'DEV SAMPLE DATA')`, [id, admin?.id || null]);
    return id;
  }

  const cust = [];
  for (const u of customers) {
    const id = await mkUser(u, 'customer');
    await c.query('INSERT INTO customers (user_id, customer_type, company_name) VALUES ($1,$2,$3)', [id, u.company ? 'business' : 'individual', u.company || null]);
    cust.push(id);
  }
  const prov = [];
  for (const u of providers) {
    const id = await mkUser(u, 'provider');
    await c.query('INSERT INTO transport_providers (user_id, business_name, years_experience, is_verified, service_wilayas) VALUES ($1,$2,$3,$4,$5)',
      [id, u.biz, u.years, u.verified, [u.w]]);
    prov.push(id);
  }

  const vehicles = [
    [prov[0], 'semi_trailer', 'Mercedes-Benz', 'Actros', 2019, 25000, 80, false],
    [prov[0], 'heavy_truck', 'Renault', 'Kerax', 2016, 18000, 45, false],
    [prov[1], 'medium_truck', 'Isuzu', 'NPR', 2021, 6000, 30, false],
    [prov[2], 'refrigerated', 'Iveco', 'Eurocargo', 2020, 10000, 40, true],
    [prov[3], 'light_truck', 'Hyundai', 'HD35', 2022, 3500, 15, false],
    [prov[4], 'flatbed', 'MAN', 'TGS', 2018, 22000, 60, false],
    [prov[4], 'tipper', 'Shacman', 'X3000', 2021, 30000, 20, false],
  ];
  const vid = [];
  for (const v of vehicles) {
    vid.push((await c.query(
      `INSERT INTO vehicles (provider_id, vehicle_type, brand, model, year, capacity_kg, volume_m3, has_refrigeration) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, v)).rows[0].id);
  }

  const offers = [
    [prov[0], vid[0], 'سطيف → الجزائر العاصمة، نصف مقطورة متاحة', 19, 16, [34, 10], 1, 4, 20000, 45000, 'trip', ['general', 'industrial', 'construction']],
    [prov[0], vid[1], 'رحلة عودة من وهران إلى سطيف', 31, 19, [], 3, 6, 15000, 60000, 'trip', ['general', 'agricultural']],
    [prov[1], vid[2], 'نقل داخل العاصمة وضواحيها', 16, 9, [], 0, 10, 5000, 8000, 'trip', ['furniture', 'general']],
    [prov[2], vid[3], 'شاحنة مبردة وهران ← تلمسان', 31, 13, [46], 2, 5, 9000, 25000, 'trip', ['food', 'refrigerated']],
    [prov[3], vid[4], 'نقل خفيف عنابة وقسنطينة', 23, 25, [24], 1, 8, 3000, null, 'negotiable', ['furniture', 'general']],
    [prov[4], vid[5], 'بجاية → سطيف → باتنة، شاحنة مسطحة', 6, 5, [19], 2, 7, 20000, 55000, 'trip', ['construction', 'industrial', 'vehicles']],
    [prov[4], vid[6], 'نقل مواد البناء (قلاب) في كامل الشرق', 6, null, [], 0, 20, 28000, 120, 'km', ['construction']],
  ];
  for (const o of offers) {
    await c.query(
      `INSERT INTO truck_offers (provider_id, vehicle_id, title, from_wilaya, to_wilaya, via_wilayas, available_from, available_to,
         available_capacity_kg, price_dzd, price_unit, accepted_cargo, moderation, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::cargo_type[],'approved','بيانات تجريبية للتطوير')`,
      [o[0], o[1], o[2], o[3], o[4], o[5], day(o[6]), day(o[7]), o[8], o[9], o[10], o[11]]);
  }

  const cargo = [
    [cust[0], 'نقل 12 طن من المواد الغذائية المعلبة', 'food', 12000, 19, 16, 2, 90000, 'semi_trailer'],
    [cust[0], 'منتجات ألبان تحتاج تبريد', 'refrigerated', 5000, 19, 25, 3, 40000, 'refrigerated'],
    [cust[1], 'نقل أثاث منزل كامل', 'furniture', 1500, 16, 15, 4, 18000, 'light_truck'],
    [cust[2], 'حديد البناء 20 طن', 'construction', 20000, 31, 22, 1, 70000, 'flatbed'],
    [cust[2], 'إسمنت 30 طن نحو مستغانم', 'construction', 30000, 31, 27, 5, null, 'tipper'],
    [cust[3], 'معدات صناعية خفيفة', 'industrial', 2500, 25, 23, 2, 22000, null],
    [cust[3], 'منتجات فلاحية (بطاطا)', 'agricultural', 8000, 5, 16, 6, 50000, 'heavy_truck'],
  ];
  for (const x of cargo) {
    await c.query(
      `INSERT INTO cargo_requests (customer_id, title, cargo_type, weight_kg, pickup_wilaya, dropoff_wilaya, pickup_date, budget_dzd, vehicle_type, moderation, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'approved','بيانات تجريبية للتطوير')`,
      [x[0], x[1], x[2], x[3], x[4], x[5], day(x[6]), x[7], x[8]]);
  }
  // One pending listing so the admin moderation queue is not empty
  await c.query(
    `INSERT INTO cargo_requests (customer_id, title, cargo_type, weight_kg, pickup_wilaya, dropoff_wilaya, pickup_date, moderation, description)
     VALUES ($1, 'آلات زراعية (بانتظار المراجعة)', 'agricultural', 4000, 14, 17, $2, 'pending', 'بيانات تجريبية للتطوير')`, [cust[1], day(3)]);

  await c.query('COMMIT');
} catch (e) {
  await c.query('ROLLBACK');
  throw e;
} finally {
  await c.end();
}

const lines = ['# TRUCKhna development sample accounts (password shared by all sample users)', `password: ${password}`, '',
  ...customers.map((u) => `customer  ${u.email}@sample.truckhna.local`),
  ...providers.map((u) => `provider  ${u.email}@sample.truckhna.local`)];
await fs.writeFile(new URL('../.dev-accounts.txt', import.meta.url), lines.join('\n') + '\n');
console.log('Sample data seeded. Accounts written to backend/.dev-accounts.txt');
