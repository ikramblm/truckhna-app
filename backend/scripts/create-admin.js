import pg from 'pg';
import bcrypt from 'bcryptjs';

const email = (process.env.SEED_ADMIN_EMAIL || '').toLowerCase().trim();
const password = process.env.SEED_ADMIN_PASSWORD || '';
if (!email || password.length < 10) {
  console.error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 10 chars) in .env');
  process.exit(1);
}
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const exists = await c.query('SELECT id FROM users WHERE email = $1', [email]);
if (exists.rows.length) {
  console.log('Admin already exists:', email);
} else {
  await c.query('BEGIN');
  const u = await c.query(`INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') RETURNING id`, [email, await bcrypt.hash(password, 12)]);
  await c.query(`INSERT INTO user_profiles (user_id, full_name) VALUES ($1, 'Super Admin')`, [u.rows[0].id]);
  await c.query(`INSERT INTO admin_accounts (user_id, title, is_super) VALUES ($1, 'Super Admin', true)`, [u.rows[0].id]);
  await c.query('COMMIT');
  console.log('Super admin created:', email);
}
await c.end();
