import { z } from 'zod';
import { badRequest } from './errors.js';

// Strip ASCII control characters (except newline/tab) and trim.
const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

export const text = (min, max) => z.string().transform(clean).pipe(z.string().min(min).max(max));
export const optText = (max) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().transform(clean).pipe(z.string().max(max)).optional());
export const optNum = (schema) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());
export const uuid = z.string().uuid();
export const wilaya = z.coerce.number().int().min(1).max(58);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const VEHICLE_TYPES = ['van', 'light_truck', 'medium_truck', 'heavy_truck', 'semi_trailer', 'flatbed', 'refrigerated', 'tanker', 'tipper', 'car_carrier'];
export const CARGO_TYPES = ['general', 'food', 'refrigerated', 'construction', 'furniture', 'agricultural', 'livestock', 'industrial', 'vehicles', 'liquids', 'hazardous', 'other'];

export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw badRequest('VALIDATION_ERROR', 'Invalid input',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return r.data;
}

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export function paged(rows, total, page, pageSize) {
  return { items: rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

// Escape LIKE wildcards in user input
export const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);
