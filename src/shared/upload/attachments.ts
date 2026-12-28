import multer from 'multer';
import crypto from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from 'express';
import { env } from '#config/env.js';
import { BadRequestError } from '#shared/errors/app-error.js';
import type { StoredAttachment } from '#modules/messages/message.model.js';

export const MAX_ATTACHMENTS = 5;

/** Whitelist: extension → allowed MIME types (requirements §11). */
const ALLOWED: Record<string, string[]> = {
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.pdf': ['application/pdf'],
  '.txt': ['text/plain'],
  '.log': ['text/plain', 'application/octet-stream'],
  '.zip': ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
};

export const uploadDir = path.resolve(env.UPLOAD_DIR);
mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDir,
  // Random names: the original name is kept only in the DB, never used on disk.
  filename: (_req, file, cb) => cb(null, `${crypto.randomBytes(16).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
});

const upload = multer({
  storage,
  limits: { fileSize: env.ATTACHMENT_MAX_MB * 1024 * 1024, files: MAX_ATTACHMENTS, fields: 20 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED[ext]?.includes(file.mimetype)) return cb(null, true);
    cb(new BadRequestError(`File type not allowed: ${file.originalname}`, [{ field: 'files', message: 'Allowed: PNG, JPG, PDF, TXT, LOG, ZIP' }]));
  },
});

/** Accepts up to 5 files in the `files` field; JSON requests pass through untouched. */
export const attachmentsUpload: RequestHandler = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  upload.array('files', MAX_ATTACHMENTS)(req, res, next);
};

export const toStoredAttachments = (files: Express.Multer.File[] | undefined): StoredAttachment[] =>
  (files ?? []).map((f) => ({ storedName: f.filename, originalName: f.originalname.slice(0, 200), mimeType: f.mimetype, sizeBytes: f.size }));

/** Removes uploaded files when the request fails after multer stored them. */
export async function discardUploads(files: Express.Multer.File[] | undefined) {
  await Promise.all((files ?? []).map((f) => unlink(f.path).catch(() => undefined)));
}

export const storedPath = (storedName: string) => path.join(uploadDir, path.basename(storedName));
