import nodemailer from 'nodemailer';
import { config } from '../config.js';

// Without SMTP settings, emails are written to the console (development only).
const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true });

export async function sendMail(to, subject, text) {
  try {
    const info = await transport.sendMail({ from: config.smtp.from, to, subject, text });
    if (!config.smtp.host) console.log(`[mail:console] to=${to} subject="${subject}"`);
    return info;
  } catch (e) {
    console.error('[mail] send failed:', e.message);
  }
}
