import { query } from '../db.js';

export async function logActivity(req, action, entityType = null, entityId = null, details = null) {
  try {
    await query(
      'INSERT INTO activity_log (actor_id, action, entity_type, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)',
      [req?.user?.id || null, action, entityType, entityId ? String(entityId) : null, details, req?.ip || null]
    );
  } catch (e) {
    console.error('[activity] failed to log', action, e.message);
  }
}
