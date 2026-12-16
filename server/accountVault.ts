import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import { IS_SERVERLESS, SESSION_SECRET } from './config.ts';
import { db } from './db.ts';

export const VAULT_COOKIE_NAME = 'fiklib_vault';
export const SESSION_COOKIE_NAME = 'fiklib_session';

const MAX_VAULT_COOKIE_CHARS = 3400;
const VAULT_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

export interface VaultUserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'user';
  affiliation: string;
  department: string;
  member_number: string;
  status: 'active' | 'suspended';
  created_at: string;
  ts: number;
}

const localUserTimestamps = new Map<string, number>();

export function recordLocalUserMutation(email: string, ts = Date.now()): void {
  const clean = email.trim().toLowerCase();
  if (clean) {
    localUserTimestamps.set(clean, ts);
  }
}

function getVaultEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(`fiklib::vault::${SESSION_SECRET}`).digest();
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return IS_SERVERLESS && process.env.NODE_ENV === 'production';
}

function formatCookieAttributeString(
  name: string,
  value: string,
  maxAgeSeconds: number,
  secure: boolean
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function appendSetCookie(res: Response, cookieLine: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieLine);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieLine]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieLine]);
  }
}

function sealRecords(records: VaultUserRecord[]): string {
  const json = JSON.stringify(records);
  const compressed = zlib.deflateRawSync(Buffer.from(json, 'utf8'));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function sealVaultCookieWithLimit(records: VaultUserRecord[]): string {
  const subset = [...records];
  while (subset.length > 0) {
    const sealed = sealRecords(subset);
    if (sealed.length <= MAX_VAULT_COOKIE_CHARS) {
      return sealed;
    }
    // Drop the oldest non-admin user first so admin & recent members always fit
    let dropIdx = -1;
    for (let i = subset.length - 1; i >= 0; i--) {
      if (subset[i].role !== 'admin') {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx === -1) {
      subset.pop();
    } else {
      subset.splice(dropIdx, 1);
    }
  }
  return '';
}

export function unsealVaultCookie(rawCookie: string | undefined): VaultUserRecord[] {
  if (!rawCookie || typeof rawCookie !== 'string') return [];
  const parts = rawCookie.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return [];

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return [];

    const decipher = crypto.createDecipheriv('aes-256-gcm', getVaultEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const json = zlib.inflateRawSync(compressed).toString('utf8');
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];

    const valid: VaultUserRecord[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.email === 'string' &&
        typeof item.password_hash === 'string' &&
        (item.role === 'admin' || item.role === 'user') &&
        (item.status === 'active' || item.status === 'suspended')
      ) {
        valid.push({
          id: item.id,
          name: item.name,
          email: item.email.trim().toLowerCase(),
          password_hash: item.password_hash,
          role: item.role,
          affiliation: typeof item.affiliation === 'string' ? item.affiliation : 'Universitas FikLib',
          department: typeof item.department === 'string' ? item.department : '',
          member_number: typeof item.member_number === 'string' ? item.member_number : '',
          status: item.status,
          created_at:
            typeof item.created_at === 'string' ? item.created_at : new Date().toISOString(),
          ts: typeof item.ts === 'number' ? item.ts : 0,
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function upsertUserRecordsIntoSqlite(records: VaultUserRecord[]): void {
  if (records.length === 0) return;

  const findByEmail = db.prepare('SELECT id, password_hash, role, status FROM users WHERE email = ?');
  const findById = db.prepare('SELECT id FROM users WHERE id = ?');
  const insertStmt = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, affiliation, department, member_number, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateByEmailStmt = db.prepare(`
    UPDATE users
    SET name = ?, password_hash = ?, role = ?, affiliation = ?, department = ?, member_number = ?, status = ?
    WHERE email = ?
  `);

  const tx = db.transaction((items: VaultUserRecord[]) => {
    for (const u of items) {
      const cleanEmail = u.email.trim().toLowerCase();
      if (!cleanEmail || !u.password_hash) continue;

      const existingEmail = findByEmail.get(cleanEmail) as
        | { id: string; password_hash: string; role: string; status: string }
        | undefined;

      if (!existingEmail) {
        const existingId = findById.get(u.id);
        const safeId = existingId ? `usr-${crypto.randomUUID()}` : u.id;
        insertStmt.run(
          safeId,
          u.name,
          cleanEmail,
          u.password_hash,
          u.role,
          u.affiliation,
          u.department,
          u.member_number,
          u.status,
          u.created_at
        );
        localUserTimestamps.set(cleanEmail, u.ts);
      } else {
        const localTs = localUserTimestamps.get(cleanEmail) ?? 0;
        if (u.ts > localTs) {
          updateByEmailStmt.run(
            u.name,
            u.password_hash,
            u.role,
            u.affiliation,
            u.department,
            u.member_number,
            u.status,
            cleanEmail
          );
          localUserTimestamps.set(cleanEmail, u.ts);
        }
      }
    }
  });

  tx(records);
}

export function hydrateAccountsFromRequest(req: Request): void {
  const cookies = parseCookies(req.headers.cookie);
  const rawVault = cookies[VAULT_COOKIE_NAME];
  if (!rawVault) return;
  const records = unsealVaultCookie(rawVault);
  if (records.length > 0) {
    upsertUserRecordsIntoSqlite(records);
  }
}

export function syncAccountVaultCookie(req: Request, res: Response): void {
  try {
    const rows = db
      .prepare(
        `SELECT id, name, email, password_hash, role, affiliation, department, member_number, status, created_at
         FROM users
         ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, created_at DESC`
      )
      .all() as Omit<VaultUserRecord, 'ts'>[];

    if (rows.length === 0) return;

    const records: VaultUserRecord[] = rows.map((row) => {
      const cleanEmail = row.email.trim().toLowerCase();
      const parsedCreated = Date.parse(row.created_at);
      const ts =
        localUserTimestamps.get(cleanEmail) ??
        (Number.isFinite(parsedCreated) ? parsedCreated : Date.now());
      return {
        ...row,
        email: cleanEmail,
        member_number: row.member_number || '',
        affiliation: row.affiliation || 'Universitas FikLib',
        department: row.department || '',
        ts,
      };
    });

    const sealed = sealVaultCookieWithLimit(records);
    if (!sealed) return;

    appendSetCookie(
      res,
      formatCookieAttributeString(VAULT_COOKIE_NAME, sealed, VAULT_MAX_AGE_SECONDS, isSecureRequest(req))
    );
  } catch (err) {
    console.error('Gagal menyinkronkan cookie akun FikLib:', err);
  }
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  appendSetCookie(
    res,
    formatCookieAttributeString(
      SESSION_COOKIE_NAME,
      token,
      SESSION_MAX_AGE_SECONDS,
      isSecureRequest(req)
    )
  );
}

export function clearSessionCookie(req: Request, res: Response): void {
  appendSetCookie(
    res,
    formatCookieAttributeString(SESSION_COOKIE_NAME, '', 0, isSecureRequest(req))
  );
}
