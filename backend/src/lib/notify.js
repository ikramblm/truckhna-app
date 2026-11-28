import { query } from '../db.js';
import { sendMail } from './mailer.js';

/** Create an in-app notification and (if the user allows) send an email copy. */
export async function notify(userId, { type, title, body = null, link = null, email = false }, client = null) {
  const db = client || { query };
  await db.query('INSERT INTO notifications (user_id, type, title, body, link) VALUES ($1,$2,$3,$4,$5)', [
    userId, type, title, body, link,
  ]);
  if (email) {
    const { rows } = await db.query(
      `SELECT u.email, COALESCE(p.email_notifications, true) AS ok
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1`,
      [userId]
    );
    if (rows[0]?.ok) sendMail(rows[0].email, `TRUCKhna — ${title}`, body || title);
  }
}
