import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();

export const PORT = Number(process.env.PORT) || 3000;
export const DB_PATH = path.resolve(ROOT_DIR, process.env.DB_PATH || './storage/fiklib.db');
export const STORAGE_DIR = path.resolve(ROOT_DIR, process.env.STORAGE_DIR || './storage/pdfs');
export const AUDIO_STORAGE_DIR = path.resolve(ROOT_DIR, process.env.AUDIO_STORAGE_DIR || './storage/audio');
export const COVER_STORAGE_DIR = path.resolve(ROOT_DIR, process.env.COVER_STORAGE_DIR || './storage/covers');
export const ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();

// Session signing key from environment, persisted locally so tokens survive server restarts
const SESSION_SECRET_FILE = path.resolve(path.dirname(DB_PATH), '.session-secret');

function loadOrCreateSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  try {
    fs.mkdirSync(path.dirname(SESSION_SECRET_FILE), { recursive: true });
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

export const SESSION_SECRET = loadOrCreateSessionSecret();

export function ensureStorageDirectories(): void {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_STORAGE_DIR, { recursive: true });
  fs.mkdirSync(COVER_STORAGE_DIR, { recursive: true });
}

export function resolveSafePdfPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  const cleanName = path.basename(filename);
  if (cleanName !== filename || !cleanName.endsWith('.pdf')) return null;
  const resolved = path.resolve(STORAGE_DIR, cleanName);
  if (!resolved.startsWith(STORAGE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.m4a', '.ogg', '.wav']);

export function resolveSafeAudioPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  const cleanName = path.basename(filename);
  const ext = path.extname(cleanName).toLowerCase();
  if (cleanName !== filename || !ALLOWED_AUDIO_EXTS.has(ext)) return null;
  const resolved = path.resolve(AUDIO_STORAGE_DIR, cleanName);
  if (!resolved.startsWith(AUDIO_STORAGE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const ALLOWED_COVER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export function resolveSafeCoverPath(filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  const cleanName = path.basename(filename);
  const ext = path.extname(cleanName).toLowerCase();
  if (cleanName !== filename || !ALLOWED_COVER_EXTS.has(ext)) return null;
  const resolved = path.resolve(COVER_STORAGE_DIR, cleanName);
  if (!resolved.startsWith(COVER_STORAGE_DIR + path.sep)) {
    return null;
  }
  return resolved;
}
