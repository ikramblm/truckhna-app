import pg from 'pg';
import { config } from './config.js';

// Return BIGINT/NUMERIC as JS numbers (values here are well within safe range).
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1700, Number);
// Keep DATE columns as 'YYYY-MM-DD' strings (no timezone shifting).
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 15 });

// Parse arrays of our enum types (e.g. cargo_type[]) like text[] instead of returning "{a,b}" strings.
{
  const { rows } = await pool.query(
    `SELECT t.typarray AS oid FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typtype = 'e' AND t.typarray <> 0`);
  const textArray = pg.types.getTypeParser(1009);
  for (const r of rows) pg.types.setTypeParser(r.oid, textArray);
}

export const query = (text, params) => pool.query(text, params);

export async function one(text, params) {
  const { rows } = await pool.query(text, params);
  return rows[0] || null;
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
