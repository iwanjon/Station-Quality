// Document files on disk. Every path is confined to the storage root.
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');
const STORAGE_PREFIX = 'storage/documents'; // as stored in documents.file_path
const STORAGE_ROOT = path.resolve(SERVER_ROOT, STORAGE_PREFIX);

/** Absolute path of a stored file. Throws for anything outside the storage root. */
export function resolveStoredPath(relativePath) {
  const absolutePath = path.resolve(SERVER_ROOT, relativePath);
  if (absolutePath !== STORAGE_ROOT && !absolutePath.startsWith(`${STORAGE_ROOT}${path.sep}`)) {
    throw new Error('Invalid document storage path');
  }
  return absolutePath;
}

/** A new random relative path keeping the extension of `originalName`. */
export const newStoredPath = (originalName) =>
  `${STORAGE_PREFIX}/${randomUUID()}${path.extname(originalName).toLowerCase()}`;

export async function saveFile(relativePath, buffer) {
  await fs.mkdir(STORAGE_ROOT, { recursive: true });
  // "wx": create only, never overwrite.
  await fs.writeFile(resolveStoredPath(relativePath), buffer, { flag: 'wx' });
}

/** Deletes a stored file; a file that is already gone is not an error. */
export async function removeFile(relativePath) {
  try {
    await fs.unlink(resolveStoredPath(relativePath));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function fileExists(absolutePath) {
  try {
    await fs.access(absolutePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}
