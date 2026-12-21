import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import { parseCookies } from './accountVault.ts';
import { IS_SERVERLESS, SESSION_SECRET } from './config.ts';
import { db } from './db.ts';
import { getSupabaseServerClient, isSupabaseConfigured } from './supabaseClient.ts';

export const LOANS_VAULT_COOKIE_NAME = 'fiklib_loans';

const MAX_LOANS_COOKIE_CHARS = 3400;
const LOANS_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 90; // 90 days
const SUPABASE_STATE_BUCKET = 'fiklib-state';
const SUPABASE_STATE_OBJECT = 'circulation-state.json';
const SUPABASE_STATE_TTL_MS = 2500;

interface LoanRecordSync {
  id: string;
  user_id: string;
  collection_id: string;
  request_date: string;
  loan_date: string | null;
  due_date: string | null;
  returned_date: string | null;
  duration_days: number;
  extensions_count: number;
  status: string;
  notes: string;
  rejection_reason: string;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

interface LoanExtensionSync {
  id: string;
  loan_id: string;
  user_id: string;
  requested_days: number;
  previous_due_date: string;
  new_due_date: string | null;
  status: string;
  reason: string;
  admin_note: string;
  reviewed_by: string | null;
  created_at: string;
}

interface ReturnRecordSync {
  id: string;
  loan_id: string;
  collection_id: string;
  user_id: string;
  returned_at: string;
  book_condition: string;
  late_days: number;
  fine_amount: number;
  condition_note: string;
  processed_by: string;
  created_at: string;
}

interface NotificationSync {
  id: string;
  user_id: string;
  loan_id: string | null;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

interface StockSyncEntry {
  id: string;
  stock_available: number;
  loans_count: number;
  updated_at: string;
}

export interface CirculationSnapshot {
  v: 1;
  loans: LoanRecordSync[];
  extensions: LoanExtensionSync[];
  returns: ReturnRecordSync[];
  notifications?: NotificationSync[];
  stocks?: StockSyncEntry[];
  deletedLoanIds: string[];
}

const VALID_LOAN_STATUSES = new Set([
  'Menunggu Persetujuan',
  'Disetujui',
  'Ditolak',
  'Sedang Dipinjam',
  'Menunggu Pengembalian',
  'Dikembalikan',
  'Terlambat',
  'Dibatalkan',
]);

const VALID_EXT_STATUSES = new Set(['Menunggu', 'Disetujui', 'Ditolak']);
const VALID_RETURN_CONDITIONS = new Set(['Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang']);

const deletedLoanIdsSet = new Set<string>();
let lastSupabaseStateSyncAt = 0;
let supabaseBucketEnsured = false;

export function recordDeletedLoanId(loanId: string): void {
  const clean = loanId.trim();
  if (!clean) return;
  deletedLoanIdsSet.add(clean);
  if (deletedLoanIdsSet.size > 100) {
    const first = deletedLoanIdsSet.values().next().value;
    if (first) deletedLoanIdsSet.delete(first);
  }
}

function getCirculationKey(): Buffer {
  return crypto.createHash('sha256').update(`fiklib::circulation::${SESSION_SECRET}`).digest();
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return IS_SERVERLESS && process.env.NODE_ENV === 'production';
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

function formatCookie(name: string, value: string, maxAge: number, secure: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function parseTimestampMs(iso: string | null | undefined): number {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function sanitizeLoanRow(item: unknown): LoanRecordSync | null {
  if (!item || typeof item !== 'object') return null;
  const r = item as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.user_id !== 'string' ||
    typeof r.collection_id !== 'string' ||
    typeof r.status !== 'string' ||
    !VALID_LOAN_STATUSES.has(r.status)
  ) {
    return null;
  }
  const fallbackIso = new Date().toISOString();
  return {
    id: r.id.trim(),
    user_id: r.user_id,
    collection_id: r.collection_id,
    request_date: typeof r.request_date === 'string' ? r.request_date : fallbackIso,
    loan_date: typeof r.loan_date === 'string' ? r.loan_date : null,
    due_date: typeof r.due_date === 'string' ? r.due_date : null,
    returned_date: typeof r.returned_date === 'string' ? r.returned_date : null,
    duration_days: Number.isFinite(Number(r.duration_days)) ? Math.max(1, Number(r.duration_days)) : 7,
    extensions_count: Number.isFinite(Number(r.extensions_count))
      ? Math.max(0, Number(r.extensions_count))
      : 0,
    status: r.status,
    notes: typeof r.notes === 'string' ? r.notes.slice(0, 400) : '',
    rejection_reason: typeof r.rejection_reason === 'string' ? r.rejection_reason.slice(0, 400) : '',
    approved_by: typeof r.approved_by === 'string' ? r.approved_by : null,
    created_at: typeof r.created_at === 'string' ? r.created_at : fallbackIso,
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : fallbackIso,
  };
}

function sanitizeExtensionRow(item: unknown): LoanExtensionSync | null {
  if (!item || typeof item !== 'object') return null;
  const r = item as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.loan_id !== 'string' ||
    typeof r.user_id !== 'string' ||
    typeof r.previous_due_date !== 'string' ||
    typeof r.status !== 'string' ||
    !VALID_EXT_STATUSES.has(r.status)
  ) {
    return null;
  }
  return {
    id: r.id,
    loan_id: r.loan_id,
    user_id: r.user_id,
    requested_days: Number.isFinite(Number(r.requested_days)) ? Math.max(1, Number(r.requested_days)) : 5,
    previous_due_date: r.previous_due_date,
    new_due_date: typeof r.new_due_date === 'string' ? r.new_due_date : null,
    status: r.status,
    reason: typeof r.reason === 'string' ? r.reason.slice(0, 300) : '',
    admin_note: typeof r.admin_note === 'string' ? r.admin_note.slice(0, 300) : '',
    reviewed_by: typeof r.reviewed_by === 'string' ? r.reviewed_by : null,
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
  };
}

function sanitizeReturnRow(item: unknown): ReturnRecordSync | null {
  if (!item || typeof item !== 'object') return null;
  const r = item as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.loan_id !== 'string' ||
    typeof r.collection_id !== 'string' ||
    typeof r.user_id !== 'string' ||
    typeof r.returned_at !== 'string' ||
    typeof r.processed_by !== 'string'
  ) {
    return null;
  }
  const condition =
    typeof r.book_condition === 'string' && VALID_RETURN_CONDITIONS.has(r.book_condition)
      ? r.book_condition
      : 'Baik';
  return {
    id: r.id,
    loan_id: r.loan_id,
    collection_id: r.collection_id,
    user_id: r.user_id,
    returned_at: r.returned_at,
    book_condition: condition,
    late_days: Number.isFinite(Number(r.late_days)) ? Math.max(0, Number(r.late_days)) : 0,
    fine_amount: Number.isFinite(Number(r.fine_amount)) ? Math.max(0, Number(r.fine_amount)) : 0,
    condition_note: typeof r.condition_note === 'string' ? r.condition_note.slice(0, 400) : '',
    processed_by: r.processed_by,
    created_at: typeof r.created_at === 'string' ? r.created_at : r.returned_at,
  };
}

function sanitizeNotificationRow(item: unknown): NotificationSync | null {
  if (!item || typeof item !== 'object') return null;
  const r = item as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    typeof r.user_id !== 'string' ||
    typeof r.type !== 'string' ||
    typeof r.title !== 'string' ||
    typeof r.message !== 'string'
  ) {
    return null;
  }
  return {
    id: r.id,
    user_id: r.user_id,
    loan_id: typeof r.loan_id === 'string' ? r.loan_id : null,
    type: r.type,
    title: r.title.slice(0, 200),
    message: r.message.slice(0, 600),
    is_read: r.is_read ? 1 : 0,
    created_at: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
  };
}

function sanitizeSnapshot(raw: unknown): CirculationSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return null;

  const loans = Array.isArray(obj.loans)
    ? obj.loans.map(sanitizeLoanRow).filter((x): x is LoanRecordSync => Boolean(x))
    : [];
  const extensions = Array.isArray(obj.extensions)
    ? obj.extensions.map(sanitizeExtensionRow).filter((x): x is LoanExtensionSync => Boolean(x))
    : [];
  const returns = Array.isArray(obj.returns)
    ? obj.returns.map(sanitizeReturnRow).filter((x): x is ReturnRecordSync => Boolean(x))
    : [];
  const notifications = Array.isArray(obj.notifications)
    ? obj.notifications.map(sanitizeNotificationRow).filter((x): x is NotificationSync => Boolean(x))
    : undefined;
  const stocks = Array.isArray(obj.stocks)
    ? obj.stocks
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .filter((s) => typeof s.id === 'string' && Number.isFinite(Number(s.stock_available)))
        .map((s) => ({
          id: String(s.id),
          stock_available: Math.max(0, Math.floor(Number(s.stock_available))),
          loans_count: Number.isFinite(Number(s.loans_count))
            ? Math.max(0, Math.floor(Number(s.loans_count)))
            : 0,
          updated_at: typeof s.updated_at === 'string' ? s.updated_at : new Date().toISOString(),
        }))
    : undefined;
  const deletedLoanIds = Array.isArray(obj.deletedLoanIds)
    ? obj.deletedLoanIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];

  return { v: 1, loans, extensions, returns, notifications, stocks, deletedLoanIds };
}

export function buildLocalCirculationSnapshot(includeNotificationsAndStocks = true): CirculationSnapshot {
  const loans = db
    .prepare(
      `SELECT id, user_id, collection_id, request_date, loan_date, due_date, returned_date,
        duration_days, extensions_count, status, notes, rejection_reason, approved_by, created_at, updated_at
       FROM loans
       ORDER BY
         CASE status
           WHEN 'Menunggu Pengembalian' THEN 0
           WHEN 'Menunggu Persetujuan' THEN 1
           WHEN 'Terlambat' THEN 2
           WHEN 'Sedang Dipinjam' THEN 3
           WHEN 'Disetujui' THEN 4
           ELSE 5
         END,
         updated_at DESC
       LIMIT 200`
    )
    .all() as LoanRecordSync[];

  const extensions = db
    .prepare(
      `SELECT id, loan_id, user_id, requested_days, previous_due_date, new_due_date,
        status, reason, admin_note, reviewed_by, created_at
       FROM loan_extensions
       ORDER BY created_at DESC
       LIMIT 300`
    )
    .all() as LoanExtensionSync[];

  const returns = db
    .prepare(
      `SELECT id, loan_id, collection_id, user_id, returned_at, book_condition,
        late_days, fine_amount, condition_note, processed_by, created_at
       FROM returns
       ORDER BY returned_at DESC
       LIMIT 200`
    )
    .all() as ReturnRecordSync[];

  const deletedLoanIds = Array.from(deletedLoanIdsSet).slice(-50);

  if (!includeNotificationsAndStocks) {
    return { v: 1, loans, extensions, returns, deletedLoanIds };
  }

  const notifications = db
    .prepare(
      `SELECT id, user_id, loan_id, type, title, message, is_read, created_at
       FROM notifications
       ORDER BY created_at DESC
       LIMIT 200`
    )
    .all() as NotificationSync[];

  const stocks = db
    .prepare(
      `SELECT id, stock_available, loans_count, updated_at
       FROM collections
       WHERE collection_mode = 'physical'`
    )
    .all() as StockSyncEntry[];

  return { v: 1, loans, extensions, returns, notifications, stocks, deletedLoanIds };
}

export function mergeCirculationSnapshotIntoSqlite(snapshot: CirculationSnapshot): void {
  const deletedSet = new Set(snapshot.deletedLoanIds);
  for (const id of snapshot.deletedLoanIds) {
    recordDeletedLoanId(id);
  }

  const getLoan = db.prepare('SELECT id, updated_at FROM loans WHERE id = ?');
  const insertLoan = db.prepare(`
    INSERT INTO loans (
      id, user_id, collection_id, request_date, loan_date, due_date, returned_date,
      duration_days, extensions_count, status, notes, rejection_reason, approved_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateLoan = db.prepare(`
    UPDATE loans SET
      user_id = ?, collection_id = ?, request_date = ?, loan_date = ?, due_date = ?, returned_date = ?,
      duration_days = ?, extensions_count = ?, status = ?, notes = ?, rejection_reason = ?, approved_by = ?, updated_at = ?
    WHERE id = ?
  `);
  const ensureLoanItem = db.prepare(`
    INSERT OR IGNORE INTO loan_items (id, loan_id, collection_id, quantity, created_at)
    VALUES (?, ?, ?, 1, ?)
  `);
  const deleteLoan = db.prepare('DELETE FROM loans WHERE id = ?');
  const deleteReturnsByLoan = db.prepare('DELETE FROM returns WHERE loan_id = ?');
  const deleteExtByLoan = db.prepare('DELETE FROM loan_extensions WHERE loan_id = ?');
  const deleteItemsByLoan = db.prepare('DELETE FROM loan_items WHERE loan_id = ?');
  const deleteNotifsByLoan = db.prepare('DELETE FROM notifications WHERE loan_id = ?');

  const getExt = db.prepare('SELECT id, status FROM loan_extensions WHERE id = ?');
  const insertExt = db.prepare(`
    INSERT INTO loan_extensions (
      id, loan_id, user_id, requested_days, previous_due_date, new_due_date,
      status, reason, admin_note, reviewed_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateExt = db.prepare(`
    UPDATE loan_extensions SET
      new_due_date = ?, status = ?, admin_note = ?, reviewed_by = ?
    WHERE id = ?
  `);

  const insertReturn = db.prepare(`
    INSERT OR IGNORE INTO returns (
      id, loan_id, collection_id, user_id, returned_at, book_condition,
      late_days, fine_amount, condition_note, processed_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const getNotif = db.prepare('SELECT id, is_read FROM notifications WHERE id = ?');
  const insertNotif = db.prepare(`
    INSERT OR IGNORE INTO notifications (
      id, user_id, loan_id, type, title, message, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const markNotifRead = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?');

  const getCol = db.prepare('SELECT id, stock_total, updated_at FROM collections WHERE id = ?');
  const updateColStock = db.prepare(
    'UPDATE collections SET stock_available = ?, loans_count = ?, updated_at = ? WHERE id = ?'
  );

  // Synced snapshots are authenticated (AES-256-GCM cookie or server-side Supabase service role).
  // Temporarily allow inserting rows referencing users/collections that may hydrate slightly later on cold instances.
  db.pragma('foreign_keys = OFF');
  try {
    const tx = db.transaction(() => {
      for (const delId of deletedSet) {
        deleteReturnsByLoan.run(delId);
        deleteExtByLoan.run(delId);
        deleteItemsByLoan.run(delId);
        deleteNotifsByLoan.run(delId);
        deleteLoan.run(delId);
      }

      for (const loan of snapshot.loans) {
        if (deletedLoanIdsSet.has(loan.id)) continue;
        const existing = getLoan.get(loan.id) as { id: string; updated_at: string } | undefined;
        if (!existing) {
          insertLoan.run(
            loan.id,
            loan.user_id,
            loan.collection_id,
            loan.request_date,
            loan.loan_date,
            loan.due_date,
            loan.returned_date,
            loan.duration_days,
            loan.extensions_count,
            loan.status,
            loan.notes,
            loan.rejection_reason,
            loan.approved_by,
            loan.created_at,
            loan.updated_at
          );
          ensureLoanItem.run(`li-${loan.id}`, loan.id, loan.collection_id, loan.created_at);
        } else if (parseTimestampMs(loan.updated_at) > parseTimestampMs(existing.updated_at)) {
          updateLoan.run(
            loan.user_id,
            loan.collection_id,
            loan.request_date,
            loan.loan_date,
            loan.due_date,
            loan.returned_date,
            loan.duration_days,
            loan.extensions_count,
            loan.status,
            loan.notes,
            loan.rejection_reason,
            loan.approved_by,
            loan.updated_at,
            loan.id
          );
        }
      }

      for (const ext of snapshot.extensions) {
        if (deletedLoanIdsSet.has(ext.loan_id)) continue;
        const existing = getExt.get(ext.id) as { id: string; status: string } | undefined;
        if (!existing) {
          insertExt.run(
            ext.id,
            ext.loan_id,
            ext.user_id,
            ext.requested_days,
            ext.previous_due_date,
            ext.new_due_date,
            ext.status,
            ext.reason,
            ext.admin_note,
            ext.reviewed_by,
            ext.created_at
          );
        } else if (existing.status === 'Menunggu' && ext.status !== 'Menunggu') {
          updateExt.run(ext.new_due_date, ext.status, ext.admin_note, ext.reviewed_by, ext.id);
        }
      }

      for (const ret of snapshot.returns) {
        if (deletedLoanIdsSet.has(ret.loan_id)) continue;
        insertReturn.run(
          ret.id,
          ret.loan_id,
          ret.collection_id,
          ret.user_id,
          ret.returned_at,
          ret.book_condition,
          ret.late_days,
          ret.fine_amount,
          ret.condition_note,
          ret.processed_by,
          ret.created_at
        );
      }

      if (snapshot.notifications) {
        for (const ntf of snapshot.notifications) {
          if (ntf.loan_id && deletedLoanIdsSet.has(ntf.loan_id)) continue;
          const existing = getNotif.get(ntf.id) as { id: string; is_read: number } | undefined;
          if (!existing) {
            insertNotif.run(
              ntf.id,
              ntf.user_id,
              ntf.loan_id,
              ntf.type,
              ntf.title,
              ntf.message,
              ntf.is_read,
              ntf.created_at
            );
          } else if (!existing.is_read && ntf.is_read) {
            markNotifRead.run(ntf.id);
          }
        }
      }

      if (snapshot.stocks) {
        for (const st of snapshot.stocks) {
          const existing = getCol.get(st.id) as
            | { id: string; stock_total: number; updated_at: string }
            | undefined;
          if (!existing) continue;
          if (parseTimestampMs(st.updated_at) > parseTimestampMs(existing.updated_at)) {
            const safeAvail =
              existing.stock_total > 0
                ? Math.min(existing.stock_total, Math.max(0, st.stock_available))
                : Math.max(0, st.stock_available);
            updateColStock.run(safeAvail, Math.max(0, st.loans_count), st.updated_at, st.id);
          }
        }
      }
    });
    tx();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function sealCirculationSnapshot(snapshot: CirculationSnapshot): string {
  const compressed = zlib.deflateRawSync(Buffer.from(JSON.stringify(snapshot), 'utf8'));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getCirculationKey(), iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `c1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function sealCookieWithinLimit(snapshot: CirculationSnapshot): string {
  const subset: CirculationSnapshot = {
    v: 1,
    loans: [...snapshot.loans],
    extensions: [...snapshot.extensions],
    returns: [...snapshot.returns],
    deletedLoanIds: snapshot.deletedLoanIds.slice(-20),
  };

  while (subset.loans.length > 0 || subset.deletedLoanIds.length > 0) {
    const sealed = sealCirculationSnapshot(subset);
    if (sealed.length <= MAX_LOANS_COOKIE_CHARS) {
      return sealed;
    }
    if (subset.extensions.length > 0) {
      subset.extensions.pop();
    } else if (subset.returns.length > 0) {
      subset.returns.pop();
    } else if (subset.loans.length > 0) {
      // Drop oldest completed loan first so pending/active/return-requested loans always fit
      let dropIdx = -1;
      for (let i = subset.loans.length - 1; i >= 0; i--) {
        if (
          ['Dikembalikan', 'Ditolak', 'Dibatalkan'].includes(subset.loans[i].status)
        ) {
          dropIdx = i;
          break;
        }
      }
      if (dropIdx === -1) {
        subset.loans.pop();
      } else {
        subset.loans.splice(dropIdx, 1);
      }
    } else {
      subset.deletedLoanIds.shift();
    }
  }
  return '';
}

function unsealCirculationCookie(raw: string | undefined): CirculationSnapshot | null {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split('.');
  if (parts.length !== 4 || parts[0] !== 'c1') return null;

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', getCirculationKey(), iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(zlib.inflateRawSync(compressed).toString('utf8'));
    return sanitizeSnapshot(parsed);
  } catch {
    return null;
  }
}

export function hydrateCirculationFromRequest(req: Request): void {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[LOANS_VAULT_COOKIE_NAME];
  if (!raw) return;
  const snapshot = unsealCirculationCookie(raw);
  if (snapshot) {
    mergeCirculationSnapshotIntoSqlite(snapshot);
  }
}

export function syncCirculationVaultCookie(req: Request, res: Response): void {
  try {
    const snapshot = buildLocalCirculationSnapshot(false);
    if (snapshot.loans.length === 0 && snapshot.deletedLoanIds.length === 0) return;
    const sealed = sealCookieWithinLimit(snapshot);
    if (!sealed) return;
    appendSetCookie(
      res,
      formatCookie(LOANS_VAULT_COOKIE_NAME, sealed, LOANS_COOKIE_MAX_AGE_SECONDS, isSecureRequest(req))
    );
  } catch (err) {
    console.error('Gagal menyinkronkan cookie sirkulasi FikLib:', err);
  }
}

async function ensureSupabaseStateBucket(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  if (supabaseBucketEnsured) return true;
  const client = getSupabaseServerClient();
  if (!client) return false;
  try {
    const { data: buckets, error: listErr } = await client.storage.listBuckets();
    if (!listErr && buckets?.some((b) => b.name === SUPABASE_STATE_BUCKET)) {
      supabaseBucketEnsured = true;
      return true;
    }
    const { error: createErr } = await client.storage.createBucket(SUPABASE_STATE_BUCKET, {
      public: false,
    });
    if (!createErr || String(createErr.message || '').toLowerCase().includes('already exists')) {
      supabaseBucketEnsured = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function hydrateCirculationStateFromSupabase(force = false): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const now = Date.now();
  if (!force && now - lastSupabaseStateSyncAt < SUPABASE_STATE_TTL_MS) {
    return;
  }
  const client = getSupabaseServerClient();
  if (!client) return;

  try {
    const { data, error } = await client.storage
      .from(SUPABASE_STATE_BUCKET)
      .download(SUPABASE_STATE_OBJECT);
    if (error || !data) {
      lastSupabaseStateSyncAt = Date.now();
      return;
    }
    const text = await data.text();
    const parsed = sanitizeSnapshot(JSON.parse(text));
    if (parsed) {
      mergeCirculationSnapshotIntoSqlite(parsed);
    }
    lastSupabaseStateSyncAt = Date.now();
  } catch {
    // Non-fatal: continue with local SQLite state
  }
}

export async function pushCirculationStateToSupabase(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseServerClient();
  if (!client) return;

  try {
    const ready = await ensureSupabaseStateBucket();
    if (!ready) return;
    const snapshot = buildLocalCirculationSnapshot(true);
    const buffer = Buffer.from(JSON.stringify(snapshot), 'utf8');
    await client.storage.from(SUPABASE_STATE_BUCKET).upload(SUPABASE_STATE_OBJECT, buffer, {
      upsert: true,
      contentType: 'application/json',
      cacheControl: '0',
    });
    lastSupabaseStateSyncAt = Date.now();
  } catch (err) {
    console.error('Gagal menyimpan state sirkulasi ke Supabase:', err);
  }
}
