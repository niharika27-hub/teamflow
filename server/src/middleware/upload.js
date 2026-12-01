import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { AppError } from '../utils/AppError.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_ROOT = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.resolve(here, '../../uploads');

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const ATTACHMENT_TYPES = { ...IMAGE_TYPES, 'application/pdf': '.pdf', 'text/plain': '.txt', 'text/csv': '.csv' };

// Magic numbers: the real content must match the declared type (blocks renamed executables).
const SIGNATURES = {
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  'image/webp': [Buffer.from('RIFF')],
  'application/pdf': [Buffer.from('%PDF')],
};

export const folderFor = (kind) => path.join(UPLOAD_ROOT, kind);

function makeUploader(kind, allowed, maxMb) {
  const dir = folderFor(kind);
  fs.mkdirSync(dir, { recursive: true });
  return multer({
    storage: multer.diskStorage({
      destination: dir,
      // Unique, unguessable name; the extension comes from the validated MIME type, never from the client.
      filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${allowed[file.mimetype]}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) =>
      allowed[file.mimetype] ? cb(null, true) : cb(AppError.badRequest('File type not allowed', 'FILE_TYPE_NOT_ALLOWED')),
  });
}

export const avatarUpload = makeUploader('avatars', IMAGE_TYPES, 2).single('file');
export const logoUpload = makeUploader('logos', IMAGE_TYPES, 2).single('file');
export const attachmentUpload = makeUploader('attachments', ATTACHMENT_TYPES, 5).single('file');

/** After multer: verify file signature. Deletes the file and rejects on mismatch. */
export async function verifyUploadedFile(file) {
  const sigs = SIGNATURES[file.mimetype];
  if (!sigs) return; // text types have no signature
  const fd = await fs.promises.open(file.path, 'r');
  const buf = Buffer.alloc(8);
  await fd.read(buf, 0, 8, 0);
  await fd.close();
  if (!sigs.some((s) => buf.subarray(0, s.length).equals(s))) {
    await fs.promises.unlink(file.path).catch(() => {});
    throw AppError.badRequest('File content does not match its type', 'FILE_CONTENT_MISMATCH');
  }
}

/** Delete a stored file (used when a file is replaced or removed). Safe against path traversal. */
export async function removeStoredFile(kind, filename) {
  if (!filename) return;
  const safe = path.basename(filename);
  await fs.promises.unlink(path.join(folderFor(kind), safe)).catch(() => {});
}

/** Run a multer middleware as a promise so controllers can use async/await. */
export const runUpload = (mw, req, res) =>
  new Promise((resolve, reject) => mw(req, res, (err) => (err ? reject(err) : resolve())));
