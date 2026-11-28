import multer from 'multer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { badRequest } from './errors.js';

const MAX_BYTES = 5 * 1024 * 1024;

export const uploadImages = (field, maxCount) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: maxCount, fields: 30 },
    fileFilter: (_req, file, cb) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        return cb(badRequest('INVALID_FILE_TYPE', 'Only JPEG, PNG or WebP images are allowed'));
      }
      cb(null, true);
    },
  }).array(field, maxCount);

function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

/**
 * Verify magic bytes, then re-encode through sharp (strips metadata and any embedded payload)
 * and store under a random name. Returns the public relative path (e.g. "cargo/abc.webp").
 */
export async function storeImage(file, folder) {
  if (!sniff(file.buffer)) throw badRequest('INVALID_FILE_CONTENT', 'File is not a valid image');
  let out;
  try {
    out = await sharp(file.buffer, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw badRequest('INVALID_FILE_CONTENT', 'Image could not be processed');
  }
  const name = crypto.randomBytes(16).toString('hex') + '.webp';
  const dir = path.resolve(config.uploadDir, folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), out);
  return `${folder}/${name}`;
}

export async function removeImage(rel) {
  if (!rel || rel.includes('..')) return;
  await fs.unlink(path.resolve(config.uploadDir, rel)).catch(() => {});
}
