import fs from 'node:fs/promises';
import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { rows } = await client.query(`SELECT to_regclass('public.users') AS t`);
if (!rows[0].t) {
  console.log('Applying schema.sql ...');
  await client.query(await fs.readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
} else {
  console.log('Schema already present, skipping schema.sql');
}
console.log('Applying seed-base.sql (idempotent) ...');
await client.query(await fs.readFile(new URL('../../database/seed-base.sql', import.meta.url), 'utf8'));
await client.end();
console.log('Done.');
