import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  recordLocalUserMutation,
  setSessionCookie,
  syncAccountVaultCookie,
} from './accountVault.ts';
import {
  hydrateCirculationStateFromSupabase,
  pushCirculationStateToSupabase,
  recordDeletedLoanId,
  syncCirculationVaultCookie,
} from './circulationVault.ts';
import {
  type AuthenticatedRequest,
  extractSessionToken,
  getSetupStatus,
  hashPassword,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from './auth.ts';
import {
  ADMIN_PASSCODE,
  AUDIO_STORAGE_DIR,
  COVER_STORAGE_DIR,
  IS_SERVERLESS,
  STORAGE_DIR,
  resolveSafeAudioPath,
  resolveSafeCoverPath,
  resolveSafePdfPath,
} from './config.ts';
import { db } from './db.ts';
import { hydrateUsersFromSupabase, syncUserToSupabase } from './supabaseUsers.ts';
import {
  type TtsVoiceName,
  VALID_TTS_VOICES,
  buildSummaryNarrationScript,
  generateSummaryNarrationWav,
  isPlaceholderToneWav,
} from './audioGenerator.ts';
import {
  buildCollectionReadingText,
  ensurePdfExistsCheck,
  getRichCollectionSections,
} from './collectionContent.ts';
import { writeSamplePdfFile } from './pdfGenerator.ts';
import { inspectPopupUrl, searchYouTubeVideos } from './popupHelper.ts';
import { runViccBotChat } from './viccbot.ts';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, STORAGE_DIR);
  },
  filename: (_req, _file, cb) => {
    cb(null, `${crypto.randomUUID()}.pdf`);
  },
});

const uploadPdf = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.mimetype === 'application/pdf' || ext === '.pdf') {
      cb(null, true);
    } else {
      cb(new Error('Hanya berkas PDF (.pdf) yang diperbolehkan.'));
    }
  },
});

const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.ogg', '.wav']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'application/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
]);
const ALLOWED_COVER_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_COVER_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const audioUploadStorage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'cover') {
      cb(null, COVER_STORAGE_DIR);
    } else {
      cb(null, AUDIO_STORAGE_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'cover') {
      const safeExt = ALLOWED_COVER_EXTENSIONS.has(ext) ? ext : '.jpg';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    } else {
      const safeExt = ALLOWED_AUDIO_EXTENSIONS.has(ext) ? ext : '.mp3';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    }
  },
});

const uploadAudiobookMedia = multer({
  storage: audioUploadStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'cover') {
      if (ALLOWED_COVER_EXTENSIONS.has(ext) || ALLOWED_COVER_MIMES.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Sampul hanya mendukung format JPG, PNG, atau WebP.'));
      }
      return;
    }
    if (file.fieldname === 'audio') {
      if (ALLOWED_AUDIO_EXTENSIONS.has(ext) || ALLOWED_AUDIO_MIMES.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Audio hanya mendukung format MP3, M4A, OGG, atau WAV.'));
      }
      return;
    }
    cb(new Error('Field unggahan tidak dikenal.'));
  },
});

function verifyPdfMagicBytes(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(5);
    const bytesRead = fs.readSync(fd, buf, 0, 5, 0);
    fs.closeSync(fd);
    return bytesRead === 5 && buf.toString('ascii') === '%PDF-';
  } catch {
    return false;
  }
}

function getAudioMimeType(filename: string, fallback = 'audio/mpeg'): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  return fallback;
}

function getCoverMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

function removeFileQuietly(filename: string | null | undefined): void {
  if (!filename) return;
  const safePath = resolveSafePdfPath(filename);
  if (safePath && fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // ignore
    }
  }
}

function removeAudioFileQuietly(filename: string | null | undefined): void {
  if (!filename) return;
  const safePath = resolveSafeAudioPath(filename);
  if (safePath && fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // ignore
    }
  }
}

function removeCoverFileQuietly(filename: string | null | undefined): void {
  if (!filename) return;
  const safePath = resolveSafeCoverPath(filename);
  if (safePath && fs.existsSync(safePath)) {
    try {
      fs.unlinkSync(safePath);
    } catch {
      // ignore
    }
  }
}

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'dokumen.pdf';
}

interface LoanSettingsRow {
  id: number;
  max_books_per_user: number;
  loan_duration_days: number;
  max_extensions: number;
  extension_duration_days: number;
  late_grace_days: number;
  fine_enabled: number;
  fine_per_day: number;
  allow_borrow_with_active_loan: number;
  allow_overdue_user_borrow: number;
  require_admin_approval: number;
  updated_at: string;
}

function getLoanSettings(): LoanSettingsRow {
  return db.prepare('SELECT * FROM loan_settings WHERE id = 1').get() as LoanSettingsRow;
}

function formatLoanSettingsForClient(row: LoanSettingsRow) {
  return {
    max_books_per_user: row.max_books_per_user,
    loan_duration_days: row.loan_duration_days,
    max_extensions: row.max_extensions,
    extension_duration_days: row.extension_duration_days,
    late_grace_days: row.late_grace_days,
    fine_enabled: Boolean(row.fine_enabled),
    fine_per_day: row.fine_per_day,
    allow_borrow_with_active_loan: Boolean(row.allow_borrow_with_active_loan),
    allow_overdue_user_borrow: Boolean(row.allow_overdue_user_borrow),
    require_admin_approval: Boolean(row.require_admin_approval),
    updated_at: row.updated_at,
  };
}

function createNotification(
  userId: string,
  loanId: string | null,
  type: string,
  title: string,
  message: string
): void {
  db.prepare(
    'INSERT INTO notifications (id, user_id, loan_id, type, title, message, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(`ntf-${crypto.randomUUID()}`, userId, loanId, type, title, message, new Date().toISOString());
}

function notifyAdmins(
  loanId: string | null,
  type: string,
  title: string,
  message: string
): void {
  const admins = db
    .prepare("SELECT id FROM users WHERE role = 'admin' AND status = 'active'")
    .all() as { id: string }[];
  for (const admin of admins) {
    createNotification(admin.id, loanId, type, title, message);
  }
}

function parseSafeIsoDate(raw: unknown, fallbackIso: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return fallbackIso;
  const trimmed = raw.trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T00:00:00.000Z`)
    : new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function decodeLoanId(raw: string | undefined): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

function getAdminLoanSummary() {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN status = 'Menunggu Persetujuan' THEN 1 ELSE 0 END), 0) AS pendingLoans,
        COALESCE(SUM(CASE WHEN status IN ('Sedang Dipinjam', 'Disetujui', 'Menunggu Pengembalian') THEN 1 ELSE 0 END), 0) AS activeLoans,
        COALESCE(SUM(CASE WHEN status = 'Menunggu Pengembalian' THEN 1 ELSE 0 END), 0) AS returnRequestedLoans,
        COALESCE(SUM(CASE WHEN status = 'Terlambat' THEN 1 ELSE 0 END), 0) AS overdueLoans,
        COALESCE(SUM(CASE WHEN status = 'Dikembalikan' THEN 1 ELSE 0 END), 0) AS returnedLoans
       FROM loans`
    )
    .get() as {
    total: number;
    pendingLoans: number;
    activeLoans: number;
    returnRequestedLoans: number;
    overdueLoans: number;
    returnedLoans: number;
  };

  const extRow = db
    .prepare("SELECT COUNT(*) AS count FROM loan_extensions WHERE status = 'Menunggu'")
    .get() as { count: number };

  return {
    ...counts,
    pendingExtensions: extRow?.count || 0,
  };
}

/**
 * Synchronizes overdue status against due_date + late_grace_days and generates
 * due_soon / overdue notifications without duplicating existing alerts.
 */
function syncOverdueAndLoanNotifications(targetUserId?: string): void {
  const settings = getLoanSettings();
  const nowMs = Date.now();
  const dayMs = 1000 * 60 * 60 * 24;

  const activeLoans = (
    targetUserId
      ? db
          .prepare(
            "SELECT l.*, c.dc_title FROM loans l JOIN collections c ON c.id = l.collection_id WHERE l.user_id = ? AND l.status IN ('Sedang Dipinjam', 'Disetujui')"
          )
          .all(targetUserId)
      : db
          .prepare(
            "SELECT l.*, c.dc_title FROM loans l JOIN collections c ON c.id = l.collection_id WHERE l.status IN ('Sedang Dipinjam', 'Disetujui')"
          )
          .all()
  ) as Array<{
    id: string;
    user_id: string;
    due_date: string | null;
    dc_title: string;
    status: string;
  }>;

  const checkNotif = db.prepare(
    'SELECT 1 FROM notifications WHERE loan_id = ? AND type = ? LIMIT 1'
  );

  for (const loan of activeLoans) {
    if (!loan.due_date) continue;
    const dueMs = new Date(loan.due_date).getTime();
    const diffDays = Math.ceil((dueMs - nowMs) / dayMs);

    if (nowMs > dueMs + settings.late_grace_days * dayMs) {
      db.prepare("UPDATE loans SET status = 'Terlambat', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        loan.id
      );
      if (!checkNotif.get(loan.id, 'overdue')) {
        createNotification(
          loan.user_id,
          loan.id,
          'overdue',
          'Peminjaman Terlambat',
          `Peminjaman "${loan.dc_title}" (${loan.id}) telah melewati batas jatuh tempo. Harap segera lakukan pengembalian ke perpustakaan.`
        );
        notifyAdmins(
          loan.id,
          'admin_loan_overdue',
          'Keterlambatan Peminjaman',
          `Peminjaman "${loan.dc_title}" (${loan.id}) melewati jatuh tempo dan perlu tindak lanjut pengembalian.`
        );
      }
    } else if (diffDays >= 0 && diffDays <= 2) {
      if (!checkNotif.get(loan.id, 'due_soon')) {
        createNotification(
          loan.user_id,
          loan.id,
          'due_soon',
          'Mendekati Jatuh Tempo',
          `Peminjaman "${loan.dc_title}" (${loan.id}) akan jatuh tempo dalam ${diffDays === 0 ? 'hari ini' : `${diffDays} hari`}.`
        );
      }
    }
  }
}

interface CollectionRow {
  id: string;
  category_id: string;
  collection_mode: 'physical' | 'digital';
  dc_title: string;
  dc_description: string;
  dc_type: string;
  dc_date: number;
  dc_date_full: string;
  dc_publisher: string;
  dc_identifier: string;
  dc_language: string;
  dc_rights: string;
  dc_format: string;
  dc_source: string;
  dc_coverage: string;
  dc_relation: string;
  isbn: string;
  classification_number: string;
  shelf_location: string;
  stock_total: number;
  stock_available: number;
  is_borrowable: number;
  allow_download: number;
  cover_url: string;
  keywords: string;
  status: string;
  verification_note: string;
  pdf_filename: string;
  pdf_original_name: string;
  pdf_size: number;
  downloads_count: number;
  views_count: number;
  loans_count: number;
  submitted_by: string | null;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
}

function hydrateCollections(rows: CollectionRow[], userId?: string) {
  if (rows.length === 0) return [];

  const getAuthors = db.prepare(`
    SELECT a.id, a.name, a.email, a.affiliation, a.orcid, a.bio
    FROM authors a
    JOIN collection_authors ca ON ca.author_id = a.id
    WHERE ca.collection_id = ?
    ORDER BY ca.author_order ASC
  `);

  const getSubjects = db.prepare(`
    SELECT s.id, s.name, s.code, s.description
    FROM subjects s
    JOIN collection_subjects cs ON cs.subject_id = s.id
    WHERE cs.collection_id = ?
    ORDER BY s.name ASC
  `);

  const checkFav = userId
    ? db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND collection_id = ?')
    : null;

  return rows.map((row) => {
    const authors = getAuthors.all(row.id);
    const subjects = getSubjects.all(row.id);
    const isFavorite = checkFav ? Boolean(checkFav.get(userId, row.id)) : false;

    return {
      ...row,
      is_borrowable: Boolean(row.is_borrowable),
      allow_download: Boolean(row.allow_download),
      authors,
      subjects,
      is_favorite: isFavorite,
      pdf_url:
        row.collection_mode === 'digital' && row.pdf_filename
          ? `/api/collections/${encodeURIComponent(row.id)}/pdf`
          : '',
    };
  });
}

function hydrateLoans(rows: Array<Record<string, unknown>>) {
  const getExtensions = db.prepare(
    'SELECT * FROM loan_extensions WHERE loan_id = ? ORDER BY created_at DESC'
  );
  const getReturn = db.prepare('SELECT * FROM returns WHERE loan_id = ? LIMIT 1');

  return rows.map((row) => ({
    ...row,
    extensions: getExtensions.all(String(row.id)),
    return_record: getReturn.get(String(row.id)) || null,
  }));
}

function generateCollectionId(year: number, mode: 'physical' | 'digital'): string {
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  const countRow = db.prepare('SELECT COUNT(*) AS count FROM collections').get() as { count: number };
  const seq = String(countRow.count + 1).padStart(3, '0');
  return `${mode === 'physical' ? 'BK' : 'FL'}-${year}-${seq}-${rand}`;
}

function parseIdArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((v) => String(v).trim()).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => String(v).trim()).filter(Boolean);
      } catch {
        return [];
      }
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function constantTimeMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function computeLateFine(dueDateIso: string | null, settings: LoanSettingsRow) {
  if (!dueDateIso) return { lateDays: 0, fineAmount: 0 };
  const dueMs = new Date(dueDateIso).getTime();
  if (Number.isNaN(dueMs)) return { lateDays: 0, fineAmount: 0 };
  const nowMs = Date.now();
  const dayMs = 1000 * 60 * 60 * 24;
  const rawDaysLate = Math.floor((nowMs - dueMs) / dayMs);
  const effectiveLateDays = Math.max(0, rawDaysLate - settings.late_grace_days);
  const fineAmount =
    settings.fine_enabled && effectiveLateDays > 0 ? effectiveLateDays * settings.fine_per_day : 0;
  return { lateDays: effectiveLateDays, fineAmount };
}

export function registerApiRoutes(app: express.Application): void {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'fiklib-repository' });
  });

  // ─────────────────────────────────────────────────────────────
  // AUTHENTICATION & PROFILE
  // ─────────────────────────────────────────────────────────────
  router.get('/auth/setup-status', async (req: Request, res: Response) => {
    await hydrateUsersFromSupabase();
    syncAccountVaultCookie(req, res);
    res.json(getSetupStatus());
  });

  router.get('/auth/session', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (!req.user) {
      await hydrateUsersFromSupabase();
    }
    const token = req.user ? extractSessionToken(req) || signSessionToken(req.user.id) : null;
    if (req.user) {
      syncAccountVaultCookie(req, res);
    }
    res.json({
      authenticated: Boolean(req.user),
      user: req.user ?? null,
      token,
    });
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.post('/auth/claim-admin', async (req: Request, res: Response) => {
    const { name, email, password, passcode } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama administrator minimal 2 karakter.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Alamat email tidak valid.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
      return;
    }

    if (ADMIN_PASSCODE) {
      if (typeof passcode !== 'string' || !constantTimeMatch(passcode.trim(), ADMIN_PASSCODE)) {
        res.status(403).json({ error: 'Passcode administrator tidak sesuai.' });
        return;
      }
    }

    await hydrateUsersFromSupabase(true);

    const cleanEmail = email.trim().toLowerCase();
    const userId = `usr-${crypto.randomUUID()}`;
    const memberNo = `ADM-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);

    const claimTx = db.transaction(() => {
      const adminCount = (
        db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get() as {
          count: number;
        }
      ).count;

      if (adminCount > 0 && !ADMIN_PASSCODE) {
        throw new Error('ADMIN_ALREADY_CLAIMED');
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (existing) {
        throw new Error('EMAIL_EXISTS');
      }

      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, affiliation, department, member_number, status, created_at)
         VALUES (?, ?, ?, ?, 'admin', 'UPT Perpustakaan Universitas FikLib', 'Manajemen Repository & Sirkulasi', ?, 'active', ?)`
      ).run(userId, name.trim(), cleanEmail, passwordHash, memberNo, now);
    });

    try {
      claimTx();
      recordLocalUserMutation(cleanEmail);
      const user = db
        .prepare(
          'SELECT id, name, email, role, affiliation, department, member_number, status, created_at FROM users WHERE id = ?'
        )
        .get(userId) as {
          id: string;
          name: string;
          email: string;
          role: 'admin' | 'user';
          affiliation: string;
          department: string;
          member_number: string;
          status: 'active' | 'suspended';
          created_at: string;
        };

      await syncUserToSupabase({ ...user, password_hash: passwordHash }, password);

      const token = signSessionToken(userId);
      setSessionCookie(req, res, token);
      syncAccountVaultCookie(req, res);
      res.status(201).json({ token, user });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ADMIN_ALREADY_CLAIMED') {
        res.status(409).json({
          error: 'Akun Administrator utama sudah diaktifkan. Silakan masuk dengan akun Anda.',
        });
        return;
      }
      if (msg === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'Email sudah terdaftar.' });
        return;
      }
      res.status(500).json({ error: 'Gagal mengaktifkan akun administrator.' });
    }
  });

  router.post('/auth/register', async (req: Request, res: Response) => {
    try {
      const { name, email, password, affiliation, department } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
        return;
      }
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        res.status(400).json({ error: 'Format email tidak valid.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
        return;
      }

      await hydrateUsersFromSupabase();

      const cleanEmail = email.trim().toLowerCase();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (existing) {
        res.status(409).json({ error: 'Alamat email sudah terdaftar.' });
        return;
      }

      const userId = `usr-${crypto.randomUUID()}`;
      const memberNo = `MBR-${new Date().getFullYear()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(password);

      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, affiliation, department, member_number, status, created_at)
         VALUES (?, ?, ?, ?, 'user', ?, ?, ?, 'active', ?)`
      ).run(
        userId,
        name.trim(),
        cleanEmail,
        passwordHash,
        typeof affiliation === 'string' && affiliation.trim()
          ? affiliation.trim().slice(0, 120)
          : 'Universitas FikLib',
        typeof department === 'string' ? department.trim().slice(0, 120) : '',
        memberNo,
        now
      );

      recordLocalUserMutation(cleanEmail);

      const user = db
        .prepare(
          'SELECT id, name, email, role, affiliation, department, member_number, status, created_at FROM users WHERE id = ?'
        )
        .get(userId) as {
          id: string;
          name: string;
          email: string;
          role: 'admin' | 'user';
          affiliation: string;
          department: string;
          member_number: string;
          status: 'active' | 'suspended';
          created_at: string;
        };

      await syncUserToSupabase({ ...user, password_hash: passwordHash }, password);

      const token = signSessionToken(userId);
      setSessionCookie(req, res, token);
      syncAccountVaultCookie(req, res);
      res.status(201).json({ token, user });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Terjadi kesalahan server saat mendaftarkan akun.' });
    }
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body ?? {};
      if (
        typeof email !== 'string' ||
        typeof password !== 'string' ||
        !email.trim() ||
        !password
      ) {
        res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      let row = db
        .prepare(
          'SELECT id, name, email, password_hash, role, affiliation, department, member_number, status, created_at FROM users WHERE email = ?'
        )
        .get(cleanEmail) as
        | (Record<string, unknown> & { password_hash: string; status: string; id: string })
        | undefined;

      if (!row) {
        await hydrateUsersFromSupabase(true);
        row = db
          .prepare(
            'SELECT id, name, email, password_hash, role, affiliation, department, member_number, status, created_at FROM users WHERE email = ?'
          )
          .get(cleanEmail) as
          | (Record<string, unknown> & { password_hash: string; status: string; id: string })
          | undefined;
      }

      if (!row || !verifyPassword(password, row.password_hash)) {
        res.status(401).json({ error: 'Email atau kata sandi salah.' });
        return;
      }
      if (row.status !== 'active') {
        res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
        return;
      }

      const { password_hash: _removed, ...user } = row;
      const token = signSessionToken(row.id);
      setSessionCookie(req, res, token);
      syncAccountVaultCookie(req, res);
      res.json({ token, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Terjadi kesalahan server saat memproses login.' });
    }
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  router.patch('/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const { name, affiliation, department, currentPassword, newPassword } = req.body ?? {};
    const userId = req.user!.id;

    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama minimal 2 karakter.' });
      return;
    }

    let nextPasswordForSync: string | undefined;
    if (newPassword) {
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
        return;
      }
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as {
        password_hash: string;
      };
      if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, row.password_hash)) {
        res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
        return;
      }
      const nextHash = hashPassword(newPassword);
      nextPasswordForSync = newPassword;
      db.prepare(
        'UPDATE users SET name = ?, affiliation = ?, department = ?, password_hash = ? WHERE id = ?'
      ).run(
        name.trim().slice(0, 120),
        typeof affiliation === 'string' ? affiliation.trim().slice(0, 120) : '',
        typeof department === 'string' ? department.trim().slice(0, 120) : '',
        nextHash,
        userId
      );
    } else {
      db.prepare('UPDATE users SET name = ?, affiliation = ?, department = ? WHERE id = ?').run(
        name.trim().slice(0, 120),
        typeof affiliation === 'string' ? affiliation.trim().slice(0, 120) : '',
        typeof department === 'string' ? department.trim().slice(0, 120) : '',
        userId
      );
    }

    const updated = db
      .prepare(
        'SELECT id, name, email, password_hash, role, affiliation, department, member_number, status, created_at FROM users WHERE id = ?'
      )
      .get(userId) as {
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
      };

    recordLocalUserMutation(updated.email);
    await syncUserToSupabase(updated, nextPasswordForSync);
    syncAccountVaultCookie(req, res);

    const { password_hash: _hidden, ...publicUser } = updated;
    res.json({ user: publicUser });
  });

  // ─────────────────────────────────────────────────────────────
  // PUBLIC SETTINGS, POLICY, CATEGORIES, STATS & CATALOG
  // ─────────────────────────────────────────────────────────────
  router.get('/site-settings', (_req: Request, res: Response) => {
    const settings = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
    res.json({ settings });
  });

  router.get('/loan-policy', (_req: Request, res: Response) => {
    res.json({ policy: formatLoanSettingsForClient(getLoanSettings()) });
  });

  router.get('/categories', (_req: Request, res: Response) => {
    const categories = db
      .prepare(
        `SELECT cat.*, COUNT(DISTINCT c.id) AS collection_count
         FROM categories cat
         LEFT JOIN collections c ON c.dc_type = cat.name AND c.status = 'published'
         GROUP BY cat.id
         ORDER BY cat.name ASC`
      )
      .all();
    res.json({ categories });
  });

  router.get('/stats', (_req: Request, res: Response) => {
    const totalCollections = (
      db.prepare("SELECT COUNT(*) AS count FROM collections WHERE status = 'published'").get() as {
        count: number;
      }
    ).count;
    const totalPhysicalBooks = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM collections WHERE status = 'published' AND collection_mode = 'physical'"
        )
        .get() as { count: number }
    ).count;
    const totalDigitalDocs = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM collections WHERE status = 'published' AND collection_mode = 'digital'"
        )
        .get() as { count: number }
    ).count;
    const totalAuthors = (db.prepare('SELECT COUNT(*) AS count FROM authors').get() as { count: number }).count;
    const totalDownloads = (
      db
        .prepare("SELECT COALESCE(SUM(downloads_count), 0) AS total FROM collections WHERE status = 'published'")
        .get() as { total: number }
    ).total;
    const totalLoans = (
      db
        .prepare("SELECT COALESCE(SUM(loans_count), 0) AS total FROM collections WHERE status = 'published'")
        .get() as { total: number }
    ).total;
    const activeLoans = (
      db
        .prepare("SELECT COUNT(*) AS count FROM loans WHERE status IN ('Sedang Dipinjam', 'Disetujui', 'Terlambat')")
        .get() as { count: number }
    ).count;
    const totalSubjects = (db.prepare('SELECT COUNT(*) AS count FROM subjects').get() as { count: number }).count;

    const byType = db
      .prepare(
        "SELECT dc_type AS type, COUNT(*) AS count FROM collections WHERE status = 'published' GROUP BY dc_type"
      )
      .all();

    const years = db
      .prepare(
        "SELECT DISTINCT dc_date AS year FROM collections WHERE status = 'published' ORDER BY dc_date DESC"
      )
      .all() as { year: number }[];

    res.json({
      totalCollections,
      totalPhysicalBooks,
      totalDigitalDocs,
      totalAuthors,
      totalDownloads,
      totalLoans,
      activeLoans,
      totalSubjects,
      byType,
      years: years.map((y) => y.year),
    });
  });

  router.get('/collections', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const year = typeof req.query.year === 'string' ? Number(req.query.year) : 0;
    const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
    const borrowable = typeof req.query.borrowable === 'string' ? req.query.borrowable : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'latest';
    const limitParam = Math.min(Math.max(Number(req.query.limit) || 60, 1), 150);

    const conditions: string[] = ["c.status = 'published'"];
    const params: unknown[] = [];

    if (type) {
      conditions.push('c.dc_type = ?');
      params.push(type);
    }

    if (mode === 'physical' || mode === 'digital') {
      conditions.push('c.collection_mode = ?');
      params.push(mode);
    }

    if (borrowable === '1') {
      conditions.push("c.collection_mode = 'physical' AND c.is_borrowable = 1 AND c.stock_available > 0");
    }

    if (year > 1900 && year < 2100) {
      conditions.push('c.dc_date = ?');
      params.push(year);
    }

    if (subject) {
      conditions.push(
        'EXISTS (SELECT 1 FROM collection_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.collection_id = c.id AND (s.id = ? OR LOWER(s.name) = LOWER(?)))'
      );
      params.push(subject, subject);
    }

    if (q) {
      const pattern = `%${q}%`;
      conditions.push(`(
        c.dc_title LIKE ? OR
        c.dc_description LIKE ? OR
        c.dc_publisher LIKE ? OR
        c.keywords LIKE ? OR
        c.isbn LIKE ? OR
        c.dc_identifier LIKE ? OR
        c.classification_number LIKE ? OR
        CAST(c.dc_date AS TEXT) LIKE ? OR
        EXISTS (
          SELECT 1 FROM collection_authors ca
          JOIN authors a ON a.id = ca.author_id
          WHERE ca.collection_id = c.id AND a.name LIKE ?
        ) OR
        EXISTS (
          SELECT 1 FROM collection_subjects cs
          JOIN subjects s ON s.id = cs.subject_id
          WHERE cs.collection_id = c.id AND s.name LIKE ?
        )
      )`);
      params.push(pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern, pattern);
    }

    let orderClause = 'c.dc_date DESC, c.created_at DESC';
    if (sort === 'popular') {
      orderClause = '(c.downloads_count + c.loans_count * 10) DESC, c.views_count DESC';
    } else if (sort === 'title') {
      orderClause = 'c.dc_title ASC';
    }

    const sql = `
      SELECT c.* FROM collections c
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderClause}
      LIMIT ?
    `;
    params.push(limitParam);

    const rows = db.prepare(sql).all(...params) as CollectionRow[];
    res.json({ collections: hydrateCollections(rows, req.user?.id) });
  });

  router.get('/collections/:id', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as
      | CollectionRow
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || req.user.id === row.submitted_by);
    if (row.status !== 'published' && !isOwnerOrAdmin) {
      res.status(404).json({ error: 'Koleksi belum diterbitkan atau tidak tersedia.' });
      return;
    }

    if (row.status === 'published') {
      db.prepare('UPDATE collections SET views_count = views_count + 1 WHERE id = ?').run(row.id);
      row.views_count += 1;
    }

    const [hydrated] = hydrateCollections([row], req.user?.id);
    res.json({ collection: hydrated });
  });

  router.get('/collections/:id/pdf', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const isDownload = req.query.download === '1';

    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as
      | CollectionRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || req.user.id === row.submitted_by);
    if (row.status !== 'published' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Dokumen belum dipublikasikan.' });
      return;
    }

    if (isDownload) {
      res.status(403).json({
        error: 'Fitur unduh koleksi PDF dinonaktifkan. Koleksi hanya dapat dibaca secara daring.',
      });
      return;
    }

    let filename = row.pdf_filename || `${row.id.toLowerCase()}.pdf`;
    let safePath = resolveSafePdfPath(filename);

    // Self-heal missing or corrupted PDF files for seeded/readable collections so every book & document opens cleanly
    if (!safePath || !ensurePdfExistsCheck(safePath)) {
      const fallbackFilename = `${row.id.toLowerCase()}.pdf`;
      const fallbackPath = resolveSafePdfPath(fallbackFilename);
      if (fallbackPath) {
        const authors = (
          db
            .prepare(
              `SELECT a.name FROM authors a
               JOIN collection_authors ca ON ca.author_id = a.id
               WHERE ca.collection_id = ?
               ORDER BY ca.author_order ASC`
            )
            .all(row.id) as { name: string }[]
        ).map((a) => a.name);

        const regeneratedSize = writeSamplePdfFile(fallbackPath, {
          id: row.id,
          title: row.dc_title,
          authors,
          docType: row.dc_type,
          year: row.dc_date,
          publisher: row.dc_publisher,
          abstract: row.dc_description,
          identifier: row.dc_identifier,
          keywords: row.keywords,
          classificationNumber: row.classification_number,
          shelfLocation: row.shelf_location,
        });
        filename = fallbackFilename;
        safePath = fallbackPath;
        db.prepare(
          'UPDATE collections SET pdf_filename = ?, pdf_original_name = ?, pdf_size = ?, allow_download = 0 WHERE id = ?'
        ).run(
          filename,
          row.pdf_original_name || `${row.id}_${row.dc_type.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
          regeneratedSize,
          row.id
        );
      }
    }

    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Berkas PDF tidak tersedia di storage server.' });
      return;
    }

    const safeName = sanitizeDownloadFilename(row.pdf_original_name || `${row.id}.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.sendFile(safePath);
  });

  router.get('/collections/:id/reading-content', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(req.params.id) as
      | CollectionRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || req.user.id === row.submitted_by);
    if (row.status !== 'published' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Koleksi belum dipublikasikan.' });
      return;
    }

    const authors = (
      db
        .prepare(
          `SELECT a.name FROM authors a
           JOIN collection_authors ca ON ca.author_id = a.id
           WHERE ca.collection_id = ?
           ORDER BY ca.author_order ASC`
        )
        .all(row.id) as { name: string }[]
    ).map((a) => a.name);

    const sections = getRichCollectionSections({
      id: row.id,
      title: row.dc_title,
      docType: row.dc_type,
      description: row.dc_description,
      authors,
      keywords: row.keywords,
    });

    const abstractScript = buildCollectionReadingText({
      id: row.id,
      title: row.dc_title,
      docType: row.dc_type,
      authors,
      year: row.dc_date,
      publisher: row.dc_publisher,
      description: row.dc_description,
      keywords: row.keywords,
      mode: 'abstract',
    });

    const contentScript = buildCollectionReadingText({
      id: row.id,
      title: row.dc_title,
      docType: row.dc_type,
      authors,
      year: row.dc_date,
      publisher: row.dc_publisher,
      description: row.dc_description,
      keywords: row.keywords,
      mode: 'content',
    });

    const fullScript = buildCollectionReadingText({
      id: row.id,
      title: row.dc_title,
      docType: row.dc_type,
      authors,
      year: row.dc_date,
      publisher: row.dc_publisher,
      description: row.dc_description,
      keywords: row.keywords,
      mode: 'both',
    });

    res.json({
      id: row.id,
      title: row.dc_title,
      docType: row.dc_type,
      collection_mode: row.collection_mode,
      authors,
      year: row.dc_date,
      publisher: row.dc_publisher,
      abstract: row.dc_description,
      keywords: row.keywords,
      sections,
      abstractScript,
      contentScript,
      fullScript,
    });
  });

  const collectionTtsLocks = new Map<string, Promise<void>>();

  router.get('/collections/:id/tts', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    const row = db.prepare('SELECT * FROM collections WHERE id = ?').get(req.params.id) as
      | CollectionRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
      return;
    }

    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || req.user.id === row.submitted_by);
    if (row.status !== 'published' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Koleksi belum dipublikasikan.' });
      return;
    }

    const rawMode = typeof req.query.mode === 'string' ? req.query.mode.trim() : 'both';
    const mode: 'abstract' | 'content' | 'both' =
      rawMode === 'abstract' || rawMode === 'content' ? rawMode : 'both';

    const cacheFilename = `col-${row.id.replace(/[^a-zA-Z0-9_-]/g, '_')}-${mode}.wav`;
    const cachePath = resolveSafeAudioPath(cacheFilename);
    if (!cachePath) {
      res.status(400).json({ error: 'Nama berkas audio tidak valid.' });
      return;
    }

    if (!fs.existsSync(cachePath) || isPlaceholderToneWav(cachePath)) {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'Layanan suara server belum aktif.' });
        return;
      }

      const lockKey = `${row.id}:${mode}`;
      let pending = collectionTtsLocks.get(lockKey);
      if (!pending) {
        pending = (async () => {
          const authors = (
            db
              .prepare(
                `SELECT a.name FROM authors a
                 JOIN collection_authors ca ON ca.author_id = a.id
                 WHERE ca.collection_id = ?
                 ORDER BY ca.author_order ASC`
              )
              .all(row.id) as { name: string }[]
          ).map((a) => a.name);

          const scriptText = buildCollectionReadingText({
            id: row.id,
            title: row.dc_title,
            docType: row.dc_type,
            authors,
            year: row.dc_date,
            publisher: row.dc_publisher,
            description: row.dc_description,
            keywords: row.keywords,
            mode,
          }).slice(0, 3600);

          await generateSummaryNarrationWav({
            destPath: cachePath,
            scriptText,
            voice: 'Charon',
          });
        })().finally(() => {
          collectionTtsLocks.delete(lockKey);
        });
        collectionTtsLocks.set(lockKey, pending);
      }

      try {
        await pending;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membuat narasi suara koleksi.';
        res.status(502).json({ error: msg });
        return;
      }
    }

    if (!fs.existsSync(cachePath)) {
      res.status(404).json({ error: 'Audio koleksi belum tersedia.' });
      return;
    }

    const stat = fs.statSync(cachePath);
    const totalSize = stat.size;
    const range = req.headers.range;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;
      if (Number.isNaN(start) || start < 0 || start >= totalSize || end >= totalSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(cachePath, { start, end }).pipe(res);
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(totalSize));
      fs.createReadStream(cachePath).pipe(res);
    }
  });

  router.get('/authors', (_req: Request, res: Response) => {
    const authors = db
      .prepare(
        `SELECT a.*, COUNT(DISTINCT c.id) AS collection_count
         FROM authors a
         LEFT JOIN collection_authors ca ON ca.author_id = a.id
         LEFT JOIN collections c ON c.id = ca.collection_id AND c.status = 'published'
         GROUP BY a.id
         ORDER BY a.name ASC`
      )
      .all();
    res.json({ authors });
  });

  router.get('/subjects', (_req: Request, res: Response) => {
    const subjects = db
      .prepare(
        `SELECT s.*, COUNT(DISTINCT c.id) AS collection_count
         FROM subjects s
         LEFT JOIN collection_subjects cs ON cs.subject_id = s.id
         LEFT JOIN collections c ON c.id = cs.collection_id AND c.status = 'published'
         GROUP BY s.id
         ORDER BY s.name ASC`
      )
      .all();
    res.json({ subjects });
  });

  // ─────────────────────────────────────────────────────────────
  // USER WORKSPACE: LOANS, FAVORITES, DOWNLOADS, NOTIFICATIONS
  // ─────────────────────────────────────────────────────────────
  router.get('/user/dashboard', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await hydrateCirculationStateFromSupabase();
    const uid = req.user!.id;
    syncOverdueAndLoanNotifications(uid);

    const activeLoans = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status IN ('Sedang Dipinjam', 'Disetujui', 'Menunggu Pengembalian')"
        )
        .get(uid) as { count: number }
    ).count;

    const returnedLoans = (
      db
        .prepare("SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status = 'Dikembalikan'")
        .get(uid) as { count: number }
    ).count;

    const pendingLoans = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status = 'Menunggu Persetujuan'"
        )
        .get(uid) as { count: number }
    ).count;

    const overdueLoans = (
      db
        .prepare("SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status = 'Terlambat'")
        .get(uid) as { count: number }
    ).count;

    const now = new Date();
    const twoDaysLater = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const dueSoonLoans = (
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status IN ('Sedang Dipinjam', 'Disetujui') AND due_date IS NOT NULL AND due_date >= ? AND due_date <= ?"
        )
        .get(uid, now.toISOString(), twoDaysLater) as { count: number }
    ).count;

    const unreadNotifications = (
      db
        .prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0')
        .get(uid) as { count: number }
    ).count;

    const recentLoans = db
      .prepare(
        `SELECT l.*, c.dc_title, c.dc_type, c.classification_number, c.shelf_location, c.isbn
         FROM loans l
         JOIN collections c ON c.id = l.collection_id
         WHERE l.user_id = ?
         ORDER BY l.created_at DESC
         LIMIT 6`
      )
      .all(uid) as Array<Record<string, unknown>>;

    const popularRows = db
      .prepare(
        `SELECT * FROM collections
         WHERE status = 'published'
         ORDER BY (loans_count * 4 + downloads_count * 2 + views_count) DESC
         LIMIT 6`
      )
      .all() as CollectionRow[];

    res.json({
      summary: {
        activeLoans,
        returnedLoans,
        pendingLoans,
        dueSoonLoans,
        overdueLoans,
        unreadNotifications,
      },
      recentLoans: hydrateLoans(recentLoans),
      popularRecommendations: hydrateCollections(popularRows, uid),
    });
  });

  router.get('/user/loans', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await hydrateCirculationStateFromSupabase();
    const uid = req.user!.id;
    syncOverdueAndLoanNotifications(uid);
    const rows = db
      .prepare(
        `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title,
          COALESCE(c.dc_type, 'Buku') AS dc_type,
          COALESCE(c.classification_number, '-') AS classification_number,
          COALESCE(c.shelf_location, '-') AS shelf_location,
          COALESCE(c.isbn, '') AS isbn,
          COALESCE(c.cover_url, '') AS cover_url
         FROM loans l
         LEFT JOIN collections c ON c.id = l.collection_id
         WHERE l.user_id = ?
         ORDER BY l.created_at DESC`
      )
      .all(uid) as Array<Record<string, unknown>>;
    syncCirculationVaultCookie(req, res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ loans: hydrateLoans(rows) });
  });

  router.post('/loans', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await hydrateCirculationStateFromSupabase();
    const uid = req.user!.id;
    const { collection_id, notes } = req.body ?? {};
    if (typeof collection_id !== 'string' || !collection_id.trim()) {
      res.status(400).json({ error: 'Koleksi buku wajib dipilih.' });
      return;
    }

    syncOverdueAndLoanNotifications(uid);

    const loanId = `LN-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const now = new Date();
    const nowIso = now.toISOString();

    const createLoanTx = db.transaction(() => {
      const settings = getLoanSettings();
      const col = db
        .prepare('SELECT * FROM collections WHERE id = ?')
        .get(collection_id.trim()) as CollectionRow | undefined;

      if (!col || col.status !== 'published') {
        throw new Error('Koleksi tidak ditemukan atau belum diterbitkan.');
      }
      if (col.collection_mode !== 'physical') {
        throw new Error(
          'Dokumen digital hanya tersedia untuk dibaca atau diunduh dan tidak memerlukan peminjaman fisik.'
        );
      }
      if (!col.is_borrowable) {
        throw new Error('Koleksi ini ditetapkan sebagai baca di tempat dan tidak dapat dipinjam.');
      }
      if (col.stock_available <= 0) {
        throw new Error('Stok koleksi fisik saat ini sedang habis.');
      }

      // Prevent duplicate pending/active loan on the same book
      const dup = db
        .prepare(
          "SELECT id FROM loans WHERE user_id = ? AND collection_id = ? AND status IN ('Menunggu Persetujuan', 'Disetujui', 'Sedang Dipinjam', 'Menunggu Pengembalian', 'Terlambat')"
        )
        .get(uid, col.id);
      if (dup) {
        throw new Error('Anda sudah memiliki permohonan atau peminjaman aktif untuk koleksi ini.');
      }

      // Check overdue restriction policy
      const overdueCount = (
        db
          .prepare("SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status = 'Terlambat'")
          .get(uid) as { count: number }
      ).count;
      if (overdueCount > 0 && !settings.allow_overdue_user_borrow) {
        throw new Error(
          'Anda masih memiliki peminjaman terlambat. Harap kembalikan terlebih dahulu sebelum meminjam lagi.'
        );
      }

      // Check active loan policy
      const activeCount = (
        db
          .prepare(
            "SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status IN ('Disetujui', 'Sedang Dipinjam', 'Menunggu Pengembalian', 'Terlambat')"
          )
          .get(uid) as { count: number }
      ).count;

      if (activeCount > 0 && !settings.allow_borrow_with_active_loan) {
        throw new Error(
          'Kebijakan saat ini tidak mengizinkan peminjaman baru selama masih ada pinjaman aktif.'
        );
      }

      const totalOpenCount = (
        db
          .prepare(
            "SELECT COUNT(*) AS count FROM loans WHERE user_id = ? AND status IN ('Menunggu Persetujuan', 'Disetujui', 'Sedang Dipinjam', 'Menunggu Pengembalian', 'Terlambat')"
          )
          .get(uid) as { count: number }
      ).count;

      if (totalOpenCount >= settings.max_books_per_user) {
        throw new Error(
          `Batas maksimal peminjaman adalah ${settings.max_books_per_user} buku per pengguna.`
        );
      }

      const needsApproval = Boolean(settings.require_admin_approval);
      const initialStatus = needsApproval ? 'Menunggu Persetujuan' : 'Sedang Dipinjam';
      const dueDateIso = new Date(
        now.getTime() + settings.loan_duration_days * 24 * 60 * 60 * 1000
      ).toISOString();

      if (!needsApproval) {
        const decResult = db
          .prepare(
            'UPDATE collections SET stock_available = stock_available - 1, loans_count = loans_count + 1, updated_at = ? WHERE id = ? AND stock_available > 0'
          )
          .run(nowIso, col.id);
        if (decResult.changes === 0) {
          throw new Error('Stok buku baru saja habis. Silakan pilih koleksi lain.');
        }
      }

      db.prepare(
        `INSERT INTO loans (
          id, user_id, collection_id, request_date, loan_date, due_date,
          duration_days, extensions_count, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).run(
        loanId,
        uid,
        col.id,
        nowIso,
        needsApproval ? null : nowIso,
        needsApproval ? null : dueDateIso,
        settings.loan_duration_days,
        initialStatus,
        typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
        nowIso,
        nowIso
      );

      db.prepare(
        'INSERT INTO loan_items (id, loan_id, collection_id, quantity, created_at) VALUES (?, ?, ?, 1, ?)'
      ).run(`li-${crypto.randomUUID()}`, loanId, col.id, nowIso);

      const borrowerLabel = req.user!.name || req.user!.email;
      if (needsApproval) {
        createNotification(
          uid,
          loanId,
          'loan_requested',
          'Permohonan Peminjaman Terkirim',
          `Permohonan peminjaman "${col.dc_title}" (${loanId}) sedang menunggu persetujuan petugas perpustakaan.`
        );
        notifyAdmins(
          loanId,
          'admin_loan_requested',
          'Permohonan Peminjaman Baru',
          `${borrowerLabel} mengajukan peminjaman "${col.dc_title}" (${loanId}). Silakan tinjau dan setujui.`
        );
      } else {
        createNotification(
          uid,
          loanId,
          'loan_approved',
          'Peminjaman Otomatis Disetujui',
          `Peminjaman "${col.dc_title}" (${loanId}) aktif hingga ${new Date(dueDateIso).toLocaleDateString('id-ID')}.`
        );
        notifyAdmins(
          loanId,
          'admin_loan_auto_approved',
          'Peminjaman Baru Aktif',
          `${borrowerLabel} meminjam "${col.dc_title}" (${loanId}) secara otomatis. Jatuh tempo ${new Date(dueDateIso).toLocaleDateString('id-ID')}.`
        );
      }
    });

    try {
      createLoanTx();
      syncCirculationVaultCookie(req, res);
      await pushCirculationStateToSupabase();
      const created = db
        .prepare(
          `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title,
            COALESCE(c.dc_type, 'Buku') AS dc_type,
            COALESCE(c.classification_number, '-') AS classification_number,
            COALESCE(c.shelf_location, '-') AS shelf_location,
            COALESCE(c.isbn, '') AS isbn
           FROM loans l LEFT JOIN collections c ON c.id = l.collection_id WHERE l.id = ?`
        )
        .get(loanId) as Record<string, unknown>;
      res.status(201).json({ loan: hydrateLoans([created])[0] });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengajukan peminjaman.',
      });
    }
  });

  router.post('/loans/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const loanId = decodeLoanId(req.params.id);
    const findUserLoan = () =>
      db
        .prepare(
          `SELECT l.id, l.status, COALESCE(c.dc_title, l.collection_id) AS dc_title
           FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
           WHERE l.id = ? AND l.user_id = ?`
        )
        .get(loanId, uid) as { id: string; status: string; dc_title: string } | undefined;

    await hydrateCirculationStateFromSupabase();
    let loan = findUserLoan();
    if (!loan) {
      await hydrateCirculationStateFromSupabase(true);
      loan = findUserLoan();
    }

    if (!loan) {
      res.status(404).json({ error: 'Transaksi peminjaman tidak ditemukan.' });
      return;
    }
    if (loan.status !== 'Menunggu Persetujuan') {
      res.status(400).json({ error: 'Hanya permohonan yang belum disetujui yang dapat dibatalkan.' });
      return;
    }

    db.prepare("UPDATE loans SET status = 'Dibatalkan', updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      loan.id
    );
    notifyAdmins(
      loan.id,
      'admin_loan_cancelled',
      'Permohonan Peminjaman Dibatalkan',
      `${req.user!.name || req.user!.email} membatalkan permohonan "${loan.dc_title}" (${loan.id}).`
    );
    syncCirculationVaultCookie(req, res);
    await pushCirculationStateToSupabase();
    res.json({ ok: true });
  });

  router.post('/loans/:id/extend', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const uid = req.user!.id;
    const loanId = decodeLoanId(req.params.id);
    const { reason } = req.body ?? {};
    const settings = getLoanSettings();

    const findUserLoan = () =>
      db
        .prepare(
          `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title FROM loans l
           LEFT JOIN collections c ON c.id = l.collection_id
           WHERE l.id = ? AND l.user_id = ?`
        )
        .get(loanId, uid) as
        | {
            id: string;
            status: string;
            due_date: string | null;
            extensions_count: number;
            dc_title: string;
          }
        | undefined;

    await hydrateCirculationStateFromSupabase();
    let loan = findUserLoan();
    if (!loan) {
      await hydrateCirculationStateFromSupabase(true);
      loan = findUserLoan();
    }

    if (!loan) {
      res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
      return;
    }
    if (!['Sedang Dipinjam', 'Disetujui'].includes(loan.status) || !loan.due_date) {
      res.status(400).json({ error: 'Peminjaman ini tidak memenuhi syarat perpanjangan.' });
      return;
    }
    if (settings.max_extensions <= 0 || loan.extensions_count >= settings.max_extensions) {
      res.status(400).json({
        error: `Batas maksimal perpanjangan (${settings.max_extensions} kali) telah tercapai.`,
      });
      return;
    }

    const pendingExt = db
      .prepare("SELECT id FROM loan_extensions WHERE loan_id = ? AND status = 'Menunggu'")
      .get(loan.id);
    if (pendingExt) {
      res.status(409).json({ error: 'Permohonan perpanjangan untuk buku ini masih diproses.' });
      return;
    }

    const extId = `ext-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const proposedDue = new Date(
      new Date(loan.due_date).getTime() + settings.extension_duration_days * 24 * 60 * 60 * 1000
    ).toISOString();

    db.prepare(
      `INSERT INTO loan_extensions (id, loan_id, user_id, requested_days, previous_due_date, new_due_date, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Menunggu', ?, ?)`
    ).run(
      extId,
      loan.id,
      uid,
      settings.extension_duration_days,
      loan.due_date,
      proposedDue,
      typeof reason === 'string' ? reason.trim().slice(0, 300) : '',
      now
    );

    createNotification(
      uid,
      loan.id,
      'extension_requested',
      'Permohonan Perpanjangan Dikirim',
      `Pengajuan perpanjangan ${settings.extension_duration_days} hari untuk "${loan.dc_title}" sedang ditinjau admin.`
    );
    notifyAdmins(
      loan.id,
      'admin_extension_requested',
      'Permohonan Perpanjangan Peminjaman',
      `${req.user!.name || req.user!.email} mengajukan perpanjangan ${settings.extension_duration_days} hari untuk "${loan.dc_title}" (${loan.id}).`
    );

    syncCirculationVaultCookie(req, res);
    await pushCirculationStateToSupabase();
    res.status(201).json({ ok: true });
  });

  router.post(
    '/loans/:id/request-return',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.user!.id;
      const loanId = decodeLoanId(req.params.id);
      const findUserLoan = () =>
        db
          .prepare(
            `SELECT l.id, l.status, COALESCE(c.dc_title, l.collection_id) AS dc_title
             FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ? AND l.user_id = ?`
          )
          .get(loanId, uid) as { id: string; status: string; dc_title: string } | undefined;

      await hydrateCirculationStateFromSupabase();
      let loan = findUserLoan();
      if (!loan) {
        await hydrateCirculationStateFromSupabase(true);
        loan = findUserLoan();
      }

      if (!loan) {
        res.status(404).json({ error: 'Peminjaman tidak ditemukan.' });
        return;
      }
      if (!['Sedang Dipinjam', 'Disetujui', 'Terlambat'].includes(loan.status)) {
        res.status(400).json({ error: 'Status peminjaman tidak dapat diajukan pengembalian.' });
        return;
      }
      db.prepare("UPDATE loans SET status = 'Menunggu Pengembalian', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        loan.id
      );
      createNotification(
        uid,
        loan.id,
        'return_requested',
        'Pengajuan Pengembalian Dicatat',
        `Pengembalian "${loan.dc_title}" (${loan.id}) menunggu verifikasi petugas perpustakaan.`
      );
      notifyAdmins(
        loan.id,
        'admin_return_requested',
        'Pengajuan Pengembalian Buku',
        `${req.user!.name || req.user!.email} mengajukan pengembalian "${loan.dc_title}" (${loan.id}). Silakan verifikasi dan terima buku.`
      );
      syncCirculationVaultCookie(req, res);
      await pushCirculationStateToSupabase();
      res.json({ ok: true });
    }
  );

  router.get('/user/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    await hydrateCirculationStateFromSupabase();
    syncOverdueAndLoanNotifications(req.user!.id);
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
      .all(req.user!.id);
    res.json({ notifications });
  });

  router.patch(
    '/user/notifications/:id/read',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        req.params.id,
        req.user!.id
      );
      await pushCirculationStateToSupabase();
      res.json({ ok: true });
    }
  );

  router.post(
    '/user/notifications/read-all',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
      await pushCirculationStateToSupabase();
      res.json({ ok: true });
    }
  );

  router.get('/user/favorites', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT c.* FROM collections c
         JOIN favorites f ON f.collection_id = c.id
         WHERE f.user_id = ? AND c.status = 'published'
         ORDER BY f.created_at DESC`
      )
      .all(req.user!.id) as CollectionRow[];
    res.json({ favorites: hydrateCollections(rows, req.user!.id) });
  });

  router.post(
    '/user/favorites/:collectionId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const { collectionId } = req.params;
      const col = db
        .prepare("SELECT id FROM collections WHERE id = ? AND status = 'published'")
        .get(collectionId);
      if (!col) {
        res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
        return;
      }
      db.prepare(
        'INSERT OR IGNORE INTO favorites (id, user_id, collection_id, created_at) VALUES (?, ?, ?, ?)'
      ).run(`fav-${crypto.randomUUID()}`, req.user!.id, collectionId, new Date().toISOString());
      res.json({ ok: true, is_favorite: true });
    }
  );

  router.delete(
    '/user/favorites/:collectionId',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      db.prepare('DELETE FROM favorites WHERE user_id = ? AND collection_id = ?').run(
        req.user!.id,
        req.params.collectionId
      );
      res.json({ ok: true, is_favorite: false });
    }
  );

  router.get('/user/downloads', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const downloads = db
      .prepare(
        `SELECT dh.id AS history_id, dh.downloaded_at, c.id, c.dc_title, c.dc_type, c.dc_date, c.dc_identifier, c.pdf_original_name, c.pdf_size
         FROM download_history dh
         JOIN collections c ON c.id = dh.collection_id
         WHERE dh.user_id = ?
         ORDER BY dh.downloaded_at DESC
         LIMIT 50`
      )
      .all(req.user!.id);
    res.json({ downloads });
  });

  router.get('/user/submissions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM collections WHERE submitted_by = ? ORDER BY created_at DESC')
      .all(req.user!.id) as CollectionRow[];
    res.json({ submissions: hydrateCollections(rows, req.user!.id) });
  });

  router.post(
    '/collections/submit',
    requireAuth,
    uploadPdf.single('pdf'),
    (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Berkas PDF wajib diunggah.' });
        return;
      }

      const uploadedSafePath = resolveSafePdfPath(file.filename);
      if (!uploadedSafePath || !verifyPdfMagicBytes(uploadedSafePath)) {
        removeFileQuietly(file.filename);
        res.status(400).json({ error: 'Berkas bukan dokumen PDF yang valid.' });
        return;
      }

      const body = req.body ?? {};
      const title = typeof body.dc_title === 'string' ? body.dc_title.trim() : '';
      const description = typeof body.dc_description === 'string' ? body.dc_description.trim() : '';
      const docType = typeof body.dc_type === 'string' ? body.dc_type.trim() : '';
      const year = Number(body.dc_date) || new Date().getFullYear();

      if (title.length < 5 || description.length < 10 || !docType) {
        removeFileQuietly(file.filename);
        res.status(400).json({
          error: 'Judul, abstrak, dan kategori koleksi wajib diisi.',
        });
        return;
      }

      const id = generateCollectionId(year, 'digital');
      const now = new Date().toISOString();
      const authorIds = parseIdArray(body.authorIds);
      const subjectIds = parseIdArray(body.subjectIds);
      const customAuthorName =
        typeof body.authorName === 'string' && body.authorName.trim()
          ? body.authorName.trim()
          : req.user!.name;

      const insertTx = db.transaction(() => {
        db.prepare(
          `INSERT INTO collections (
            id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
            dc_publisher, dc_identifier, dc_language, dc_rights, dc_format,
            dc_source, dc_coverage, dc_relation, keywords, status,
            verification_note, pdf_filename, pdf_original_name, pdf_size,
            allow_download, is_borrowable, downloads_count, views_count, submitted_by, created_at, updated_at
          ) VALUES (?, 'digital', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'application/pdf', ?, ?, ?, ?, 'pending', '', ?, ?, ?, 1, 0, 0, 0, ?, ?, ?)`
        ).run(
          id,
          title.slice(0, 300),
          description.slice(0, 4000),
          docType,
          year,
          typeof body.dc_date_full === 'string' && body.dc_date_full.trim()
            ? body.dc_date_full.trim()
            : now.slice(0, 10),
          typeof body.dc_publisher === 'string' && body.dc_publisher.trim()
            ? body.dc_publisher.trim()
            : 'Universitas FikLib',
          `oai:fiklib.ac.id:${id}`,
          body.dc_language === 'en' ? 'en' : 'id',
          typeof body.dc_rights === 'string' && body.dc_rights.trim()
            ? body.dc_rights.trim()
            : 'Open Access (CC BY-NC-SA 4.0)',
          typeof body.dc_source === 'string' ? body.dc_source.trim() : req.user!.department || '',
          typeof body.dc_coverage === 'string' && body.dc_coverage.trim()
            ? body.dc_coverage.trim()
            : 'Indonesia',
          typeof body.dc_relation === 'string' ? body.dc_relation.trim() : '',
          typeof body.keywords === 'string' ? body.keywords.trim() : '',
          file.filename,
          file.originalname.slice(0, 180),
          file.size,
          req.user!.id,
          now,
          now
        );

        if (authorIds.length > 0) {
          const linkA = db.prepare(
            'INSERT OR IGNORE INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, ?)'
          );
          authorIds.forEach((aid, idx) => linkA.run(id, aid, idx));
        } else {
          let existingAuthor = db
            .prepare('SELECT id FROM authors WHERE LOWER(name) = LOWER(?)')
            .get(customAuthorName) as { id: string } | undefined;
          if (!existingAuthor) {
            const newAuthId = `auth-${crypto.randomUUID()}`;
            db.prepare(
              'INSERT INTO authors (id, name, email, affiliation, orcid, bio, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
            ).run(
              newAuthId,
              customAuthorName,
              req.user!.email,
              req.user!.affiliation || 'Universitas FikLib',
              '',
              '',
              now
            );
            existingAuthor = { id: newAuthId };
          }
          db.prepare(
            'INSERT INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, 0)'
          ).run(id, existingAuthor.id);
        }

        const linkS = db.prepare(
          'INSERT OR IGNORE INTO collection_subjects (collection_id, subject_id) VALUES (?, ?)'
        );
        subjectIds.forEach((sid) => linkS.run(id, sid));
      });

      insertTx();
      const created = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as CollectionRow;
      res.status(201).json({ collection: hydrateCollections([created], req.user!.id)[0] });
    }
  );

  // ─────────────────────────────────────────────────────────────
  // ADMIN DASHBOARD, LOANS, RETURNS, SETTINGS & TAXONOMY
  // ─────────────────────────────────────────────────────────────
  router.get('/admin/overview', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await hydrateUsersFromSupabase();
    await hydrateCirculationStateFromSupabase();
    syncOverdueAndLoanNotifications();

    const totals = db
      .prepare(
        `SELECT
          COUNT(*) AS totalCollections,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS publishedCollections,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingCollections,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedCollections,
          SUM(CASE WHEN collection_mode = 'physical' THEN 1 ELSE 0 END) AS physicalCollections,
          SUM(CASE WHEN collection_mode = 'digital' THEN 1 ELSE 0 END) AS digitalCollections,
          COALESCE(SUM(downloads_count), 0) AS totalDownloads,
          COALESCE(SUM(views_count), 0) AS totalViews
         FROM collections`
      )
      .get();

    res.setHeader('Cache-Control', 'no-store');
    const summary = getAdminLoanSummary();
    const loanStats = {
      activeLoans: summary.activeLoans,
      pendingLoans: summary.pendingLoans,
      returnRequestedLoans: summary.returnRequestedLoans,
      pendingExtensions: summary.pendingExtensions,
      totalReturns: summary.returnedLoans,
      overdueLoans: summary.overdueLoans,
    };

    const totalUsers = (db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number })
      .count;
    const totalAuthors = (db.prepare('SELECT COUNT(*) AS count FROM authors').get() as { count: number })
      .count;
    const totalSubjects = (
      db.prepare('SELECT COUNT(*) AS count FROM subjects').get() as { count: number }
    ).count;

    const byType = db
      .prepare(
        `SELECT dc_type AS type, COUNT(*) AS count, COALESCE(SUM(downloads_count), 0) AS downloads, COALESCE(SUM(loans_count), 0) AS loans, COALESCE(SUM(views_count), 0) AS views
         FROM collections
         GROUP BY dc_type
         ORDER BY count DESC`
      )
      .all();

    const topDownloaded = db
      .prepare(
        `SELECT id, dc_title, dc_type, dc_date, collection_mode, downloads_count, loans_count, views_count, status
         FROM collections
         ORDER BY (downloads_count + loans_count * 10) DESC
         LIMIT 5`
      )
      .all();

    res.json({
      totals,
      loanStats,
      totalUsers,
      totalAuthors,
      totalSubjects,
      byType,
      topDownloaded,
    });
  });

  router.get('/admin/collections', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (status && ['pending', 'published', 'rejected'].includes(status)) {
      conditions.push('c.status = ?');
      params.push(status);
    }
    if (mode === 'physical' || mode === 'digital') {
      conditions.push('c.collection_mode = ?');
      params.push(mode);
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        '(c.dc_title LIKE ? OR c.dc_identifier LIKE ? OR c.isbn LIKE ? OR c.keywords LIKE ? OR c.dc_type LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern, pattern);
    }

    const rows = db
      .prepare(
        `SELECT c.* FROM collections c WHERE ${conditions.join(' AND ')} ORDER BY c.created_at DESC`
      )
      .all(...params) as CollectionRow[];

    res.json({ collections: hydrateCollections(rows, req.user!.id) });
  });

  router.post(
    '/admin/collections',
    requireAdmin,
    uploadPdf.single('pdf'),
    (req: AuthenticatedRequest, res: Response) => {
      const file = req.file;
      const body = req.body ?? {};
      const collectionMode: 'physical' | 'digital' =
        body.collection_mode === 'physical' ? 'physical' : 'digital';

      if (file) {
        const uploadedSafePath = resolveSafePdfPath(file.filename);
        if (!uploadedSafePath || !verifyPdfMagicBytes(uploadedSafePath)) {
          removeFileQuietly(file.filename);
          res.status(400).json({ error: 'Berkas yang diunggah bukan PDF yang valid.' });
          return;
        }
      } else if (collectionMode === 'digital') {
        res.status(400).json({ error: 'Dokumen PDF wajib diunggah untuk koleksi digital.' });
        return;
      }

      const title = typeof body.dc_title === 'string' ? body.dc_title.trim() : '';
      const description = typeof body.dc_description === 'string' ? body.dc_description.trim() : '';
      const docType = typeof body.dc_type === 'string' ? body.dc_type.trim() : '';
      const year = Number(body.dc_date) || new Date().getFullYear();
      const status =
        body.status === 'pending' || body.status === 'published' ? body.status : 'published';

      if (title.length < 3 || description.length < 5 || !docType) {
        if (file) removeFileQuietly(file.filename);
        res.status(400).json({ error: 'Judul, abstrak, dan kategori wajib diisi dengan benar.' });
        return;
      }

      const stockTotal = Math.max(0, Number(body.stock_total) || (collectionMode === 'physical' ? 1 : 0));
      const stockAvailable = Math.min(
        stockTotal,
        Math.max(0, body.stock_available !== undefined ? Number(body.stock_available) : stockTotal)
      );
      const isBorrowable =
        collectionMode === 'physical' && (body.is_borrowable === 'true' || body.is_borrowable === true || body.is_borrowable === '1')
          ? 1
          : 0;
      const allowDownload = 0;

      const id = generateCollectionId(year, collectionMode);
      const now = new Date().toISOString();
      const authorIds = parseIdArray(body.authorIds);
      const subjectIds = parseIdArray(body.subjectIds);

      const createTx = db.transaction(() => {
        db.prepare(
          `INSERT INTO collections (
            id, category_id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
            dc_publisher, dc_identifier, dc_language, dc_rights, dc_format,
            dc_source, dc_coverage, dc_relation, isbn, classification_number, shelf_location,
            stock_total, stock_available, is_borrowable, allow_download, cover_url, keywords, status,
            verification_note, pdf_filename, pdf_original_name, pdf_size,
            downloads_count, views_count, loans_count, submitted_by, verified_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?)`
        ).run(
          id,
          typeof body.category_id === 'string' ? body.category_id.trim() : '',
          collectionMode,
          title.slice(0, 300),
          description.slice(0, 5000),
          docType,
          year,
          typeof body.dc_date_full === 'string' && body.dc_date_full.trim()
            ? body.dc_date_full.trim()
            : now.slice(0, 10),
          typeof body.dc_publisher === 'string' && body.dc_publisher.trim()
            ? body.dc_publisher.trim()
            : 'Fikri Library Press',
          typeof body.dc_identifier === 'string' && body.dc_identifier.trim()
            ? body.dc_identifier.trim()
            : collectionMode === 'physical' && typeof body.isbn === 'string' && body.isbn.trim()
              ? `ISBN ${body.isbn.trim()}`
              : `oai:fiklib.ac.id:${id}`,
          body.dc_language === 'en' ? 'en' : 'id',
          typeof body.dc_rights === 'string' && body.dc_rights.trim()
            ? body.dc_rights.trim()
            : 'Open Access (CC BY-NC-SA 4.0)',
          collectionMode === 'physical' ? 'Cetak / Hardcover' : 'application/pdf',
          typeof body.dc_source === 'string' ? body.dc_source.trim() : '',
          typeof body.dc_coverage === 'string' && body.dc_coverage.trim()
            ? body.dc_coverage.trim()
            : 'Indonesia',
          typeof body.dc_relation === 'string' ? body.dc_relation.trim() : '',
          typeof body.isbn === 'string' ? body.isbn.trim() : '',
          typeof body.classification_number === 'string' ? body.classification_number.trim() : '',
          collectionMode === 'physical' && typeof body.shelf_location === 'string'
            ? body.shelf_location.trim()
            : '',
          stockTotal,
          stockAvailable,
          isBorrowable,
          allowDownload,
          typeof body.cover_url === 'string' ? body.cover_url.trim() : '',
          typeof body.keywords === 'string' ? body.keywords.trim() : '',
          status,
          status === 'published' ? 'Diterbitkan langsung oleh Administrator' : '',
          file ? file.filename : '',
          file ? file.originalname.slice(0, 180) : '',
          file ? file.size : 0,
          req.user!.id,
          status === 'published' ? req.user!.id : null,
          now,
          now
        );

        const linkA = db.prepare(
          'INSERT OR IGNORE INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, ?)'
        );
        authorIds.forEach((aid, idx) => linkA.run(id, aid, idx));

        const linkS = db.prepare(
          'INSERT OR IGNORE INTO collection_subjects (collection_id, subject_id) VALUES (?, ?)'
        );
        subjectIds.forEach((sid) => linkS.run(id, sid));
      });

      createTx();
      const created = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as CollectionRow;
      res.status(201).json({ collection: hydrateCollections([created], req.user!.id)[0] });
    }
  );

  router.put(
    '/admin/collections/:id',
    requireAdmin,
    uploadPdf.single('pdf'),
    (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const existing = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as
        | CollectionRow
        | undefined;
      if (!existing) {
        if (req.file) removeFileQuietly(req.file.filename);
        res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
        return;
      }

      const file = req.file;
      if (file) {
        const safePath = resolveSafePdfPath(file.filename);
        if (!safePath || !verifyPdfMagicBytes(safePath)) {
          removeFileQuietly(file.filename);
          res.status(400).json({ error: 'Berkas pengganti bukan PDF yang valid.' });
          return;
        }
      }

      const body = req.body ?? {};
      const collectionMode: 'physical' | 'digital' =
        body.collection_mode === 'physical'
          ? 'physical'
          : body.collection_mode === 'digital'
            ? 'digital'
            : existing.collection_mode;

      const title =
        typeof body.dc_title === 'string' && body.dc_title.trim()
          ? body.dc_title.trim()
          : existing.dc_title;
      const description =
        typeof body.dc_description === 'string' && body.dc_description.trim()
          ? body.dc_description.trim()
          : existing.dc_description;
      const docType =
        typeof body.dc_type === 'string' && body.dc_type.trim()
          ? body.dc_type.trim()
          : existing.dc_type;
      const year = Number(body.dc_date) || existing.dc_date;
      const status =
        typeof body.status === 'string' && ['pending', 'published', 'rejected'].includes(body.status)
          ? body.status
          : existing.status;

      const stockTotal =
        body.stock_total !== undefined ? Math.max(0, Number(body.stock_total)) : existing.stock_total;
      const stockAvailable =
        body.stock_available !== undefined
          ? Math.min(stockTotal, Math.max(0, Number(body.stock_available)))
          : Math.min(stockTotal, existing.stock_available);

      const isBorrowable =
        collectionMode === 'physical'
          ? body.is_borrowable !== undefined
            ? body.is_borrowable === 'true' || body.is_borrowable === true || body.is_borrowable === '1'
              ? 1
              : 0
            : existing.is_borrowable
          : 0;
      const allowDownload = 0;

      const authorIds = body.authorIds !== undefined ? parseIdArray(body.authorIds) : null;
      const subjectIds = body.subjectIds !== undefined ? parseIdArray(body.subjectIds) : null;
      const now = new Date().toISOString();

      const updateTx = db.transaction(() => {
        db.prepare(
          `UPDATE collections SET
            category_id = ?, collection_mode = ?, dc_title = ?, dc_description = ?, dc_type = ?, dc_date = ?, dc_date_full = ?,
            dc_publisher = ?, dc_identifier = ?, dc_language = ?, dc_rights = ?, dc_format = ?,
            dc_source = ?, dc_coverage = ?, dc_relation = ?, isbn = ?, classification_number = ?, shelf_location = ?,
            stock_total = ?, stock_available = ?, is_borrowable = ?, allow_download = ?, cover_url = ?, keywords = ?,
            status = ?, pdf_filename = ?, pdf_original_name = ?, pdf_size = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          typeof body.category_id === 'string' ? body.category_id.trim() : existing.category_id,
          collectionMode,
          title.slice(0, 300),
          description.slice(0, 5000),
          docType,
          year,
          typeof body.dc_date_full === 'string' && body.dc_date_full.trim()
            ? body.dc_date_full.trim()
            : existing.dc_date_full,
          typeof body.dc_publisher === 'string' ? body.dc_publisher.trim() : existing.dc_publisher,
          typeof body.dc_identifier === 'string' && body.dc_identifier.trim()
            ? body.dc_identifier.trim()
            : existing.dc_identifier,
          body.dc_language === 'en' ? 'en' : body.dc_language === 'id' ? 'id' : existing.dc_language,
          typeof body.dc_rights === 'string' ? body.dc_rights.trim() : existing.dc_rights,
          collectionMode === 'physical' ? 'Cetak / Hardcover' : 'application/pdf',
          typeof body.dc_source === 'string' ? body.dc_source.trim() : existing.dc_source,
          typeof body.dc_coverage === 'string' ? body.dc_coverage.trim() : existing.dc_coverage,
          typeof body.dc_relation === 'string' ? body.dc_relation.trim() : existing.dc_relation,
          typeof body.isbn === 'string' ? body.isbn.trim() : existing.isbn,
          typeof body.classification_number === 'string'
            ? body.classification_number.trim()
            : existing.classification_number,
          typeof body.shelf_location === 'string'
            ? body.shelf_location.trim()
            : existing.shelf_location,
          stockTotal,
          stockAvailable,
          isBorrowable,
          allowDownload,
          typeof body.cover_url === 'string' ? body.cover_url.trim() : existing.cover_url,
          typeof body.keywords === 'string' ? body.keywords.trim() : existing.keywords,
          status,
          file ? file.filename : existing.pdf_filename,
          file ? file.originalname.slice(0, 180) : existing.pdf_original_name,
          file ? file.size : existing.pdf_size,
          now,
          id
        );

        if (authorIds !== null) {
          db.prepare('DELETE FROM collection_authors WHERE collection_id = ?').run(id);
          const linkA = db.prepare(
            'INSERT OR IGNORE INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, ?)'
          );
          authorIds.forEach((aid, idx) => linkA.run(id, aid, idx));
        }

        if (subjectIds !== null) {
          db.prepare('DELETE FROM collection_subjects WHERE collection_id = ?').run(id);
          const linkS = db.prepare(
            'INSERT OR IGNORE INTO collection_subjects (collection_id, subject_id) VALUES (?, ?)'
          );
          subjectIds.forEach((sid) => linkS.run(id, sid));
        }
      });

      updateTx();
      if (file && existing.pdf_filename && existing.pdf_filename !== file.filename) {
        removeFileQuietly(existing.pdf_filename);
      }

      const updated = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as CollectionRow;
      res.json({ collection: hydrateCollections([updated], req.user!.id)[0] });
    }
  );

  router.patch(
    '/admin/collections/:id/verify',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const { status, verification_note } = req.body ?? {};
      if (status !== 'published' && status !== 'rejected' && status !== 'pending') {
        res.status(400).json({ error: 'Status verifikasi tidak valid.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM collections WHERE id = ?').get(id);
      if (!existing) {
        res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(
        'UPDATE collections SET status = ?, verification_note = ?, verified_by = ?, updated_at = ? WHERE id = ?'
      ).run(
        status,
        typeof verification_note === 'string' ? verification_note.trim().slice(0, 500) : '',
        req.user!.id,
        now,
        id
      );

      const updated = db.prepare('SELECT * FROM collections WHERE id = ?').get(id) as CollectionRow;
      res.json({ collection: hydrateCollections([updated], req.user!.id)[0] });
    }
  );

  router.delete(
    '/admin/collections/:id',
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const id = req.params.id;
      const activeLoan = db
        .prepare(
          "SELECT id FROM loans WHERE collection_id = ? AND status IN ('Menunggu Persetujuan', 'Disetujui', 'Sedang Dipinjam', 'Menunggu Pengembalian', 'Terlambat')"
        )
        .get(id);
      if (activeLoan) {
        res.status(409).json({
          error: 'Koleksi tidak dapat dihapus karena masih memiliki transaksi peminjaman aktif.',
        });
        return;
      }

      const existing = db.prepare('SELECT pdf_filename FROM collections WHERE id = ?').get(id) as
        | { pdf_filename: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Koleksi tidak ditemukan.' });
        return;
      }

      db.prepare('DELETE FROM collections WHERE id = ?').run(id);
      removeFileQuietly(existing.pdf_filename);
      res.json({ ok: true });
    }
  );

  // Admin Categories CRUD
  router.post('/admin/categories', requireAdmin, (req: Request, res: Response) => {
    const { name, description, default_mode } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama kategori minimal 2 karakter.' });
      return;
    }
    const cleanName = name.trim().slice(0, 80);
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const existing = db.prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)').get(cleanName);
    if (existing) {
      res.status(409).json({ error: 'Kategori sudah tersedia.' });
      return;
    }
    const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      'INSERT INTO categories (id, name, slug, description, default_mode, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      cleanName,
      slug,
      typeof description === 'string' ? description.trim().slice(0, 300) : '',
      default_mode === 'physical' ? 'physical' : 'digital',
      new Date().toISOString()
    );
    res.status(201).json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(id) });
  });

  router.put('/admin/categories/:id', requireAdmin, (req: Request, res: Response) => {
    const { name, description, default_mode } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama kategori minimal 2 karakter.' });
      return;
    }
    const cleanName = name.trim().slice(0, 80);
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const info = db
      .prepare('UPDATE categories SET name = ?, slug = ?, description = ?, default_mode = ? WHERE id = ?')
      .run(
        cleanName,
        slug,
        typeof description === 'string' ? description.trim().slice(0, 300) : '',
        default_mode === 'physical' ? 'physical' : 'digital',
        req.params.id
      );
    if (info.changes === 0) {
      res.status(404).json({ error: 'Kategori tidak ditemukan.' });
      return;
    }
    res.json({ category: db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id) });
  });

  router.delete('/admin/categories/:id', requireAdmin, (req: Request, res: Response) => {
    const info = db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Kategori tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  // Admin Authors CRUD
  router.post('/admin/authors', requireAdmin, (req: Request, res: Response) => {
    const { name, email, affiliation, orcid, bio } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama penulis minimal 2 karakter.' });
      return;
    }
    const id = `auth-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO authors (id, name, email, affiliation, orcid, bio, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      name.trim().slice(0, 120),
      typeof email === 'string' ? email.trim().slice(0, 120) : '',
      typeof affiliation === 'string' && affiliation.trim()
        ? affiliation.trim().slice(0, 160)
        : 'Universitas FikLib',
      typeof orcid === 'string' ? orcid.trim().slice(0, 40) : '',
      typeof bio === 'string' ? bio.trim().slice(0, 600) : '',
      now
    );
    res.status(201).json({ author: db.prepare('SELECT * FROM authors WHERE id = ?').get(id) });
  });

  router.put('/admin/authors/:id', requireAdmin, (req: Request, res: Response) => {
    const { name, email, affiliation, orcid, bio } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama penulis minimal 2 karakter.' });
      return;
    }
    const info = db
      .prepare('UPDATE authors SET name = ?, email = ?, affiliation = ?, orcid = ?, bio = ? WHERE id = ?')
      .run(
        name.trim().slice(0, 120),
        typeof email === 'string' ? email.trim().slice(0, 120) : '',
        typeof affiliation === 'string' ? affiliation.trim().slice(0, 160) : '',
        typeof orcid === 'string' ? orcid.trim().slice(0, 40) : '',
        typeof bio === 'string' ? bio.trim().slice(0, 600) : '',
        req.params.id
      );
    if (info.changes === 0) {
      res.status(404).json({ error: 'Penulis tidak ditemukan.' });
      return;
    }
    res.json({ author: db.prepare('SELECT * FROM authors WHERE id = ?').get(req.params.id) });
  });

  router.delete('/admin/authors/:id', requireAdmin, (req: Request, res: Response) => {
    const info = db.prepare('DELETE FROM authors WHERE id = ?').run(req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Penulis tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  // Admin Subjects CRUD
  router.post('/admin/subjects', requireAdmin, (req: Request, res: Response) => {
    const { name, code, description } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama subjek minimal 2 karakter.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM subjects WHERE LOWER(name) = LOWER(?)').get(name.trim());
    if (existing) {
      res.status(409).json({ error: 'Nama subjek sudah ada.' });
      return;
    }
    const id = `sub-${crypto.randomUUID()}`;
    db.prepare(
      'INSERT INTO subjects (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(
      id,
      name.trim().slice(0, 120),
      typeof code === 'string' ? code.trim().slice(0, 30) : '',
      typeof description === 'string' ? description.trim().slice(0, 400) : '',
      new Date().toISOString()
    );
    res.status(201).json({ subject: db.prepare('SELECT * FROM subjects WHERE id = ?').get(id) });
  });

  router.put('/admin/subjects/:id', requireAdmin, (req: Request, res: Response) => {
    const { name, code, description } = req.body ?? {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Nama subjek minimal 2 karakter.' });
      return;
    }
    const info = db
      .prepare('UPDATE subjects SET name = ?, code = ?, description = ? WHERE id = ?')
      .run(
        name.trim().slice(0, 120),
        typeof code === 'string' ? code.trim().slice(0, 30) : '',
        typeof description === 'string' ? description.trim().slice(0, 400) : '',
        req.params.id
      );
    if (info.changes === 0) {
      res.status(404).json({ error: 'Subjek tidak ditemukan.' });
      return;
    }
    res.json({ subject: db.prepare('SELECT * FROM subjects WHERE id = ?').get(req.params.id) });
  });

  router.delete('/admin/subjects/:id', requireAdmin, (req: Request, res: Response) => {
    const info = db.prepare('DELETE FROM subjects WHERE id = ?').run(req.params.id);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Subjek tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  // Admin Users Management
  router.get('/admin/users', requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
    await hydrateUsersFromSupabase();
    const users = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.affiliation, u.department, u.member_number, u.status, u.created_at,
          (SELECT COUNT(*) FROM download_history dh WHERE dh.user_id = u.id) AS download_count,
          (SELECT COUNT(*) FROM favorites f WHERE f.user_id = u.id) AS favorite_count,
          (SELECT COUNT(*) FROM loans l WHERE l.user_id = u.id AND l.status IN ('Sedang Dipinjam', 'Disetujui', 'Terlambat')) AS active_loans_count
         FROM users u
         ORDER BY u.created_at DESC`
      )
      .all();
    res.json({ users });
  });

  router.patch('/admin/users/:id', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const targetId = req.params.id;
    const { role, status } = req.body ?? {};

    if (targetId === req.user!.id) {
      if (role && role !== 'admin') {
        res.status(400).json({ error: 'Anda tidak dapat menurunkan hak akses akun Anda sendiri.' });
        return;
      }
      if (status && status !== 'active') {
        res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.' });
        return;
      }
    }

    const existing = db.prepare('SELECT role, status FROM users WHERE id = ?').get(targetId) as
      | { role: string; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const nextRole = role === 'admin' || role === 'user' ? role : existing.role;
    const nextStatus = status === 'active' || status === 'suspended' ? status : existing.status;

    db.prepare('UPDATE users SET role = ?, status = ? WHERE id = ?').run(nextRole, nextStatus, targetId);
    const updated = db
      .prepare(
        'SELECT id, name, email, password_hash, role, affiliation, department, member_number, status, created_at FROM users WHERE id = ?'
      )
      .get(targetId) as {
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
      };

    recordLocalUserMutation(updated.email);
    await syncUserToSupabase(updated);
    syncAccountVaultCookie(req, res);

    const { password_hash: _hidden, ...publicUser } = updated;
    res.json({ user: publicUser });
  });

  // ─────────────────────────────────────────────────────────────
  // ADMIN LOAN SETTINGS & SITE SETTINGS
  // ─────────────────────────────────────────────────────────────
  router.put('/admin/loan-settings', requireAdmin, (req: Request, res: Response) => {
    const b = req.body ?? {};
    const maxBooks = Math.min(20, Math.max(1, Number(b.max_books_per_user) || 3));
    const loanDays = Math.min(90, Math.max(1, Number(b.loan_duration_days) || 7));
    const maxExt = Math.min(10, Math.max(0, Number(b.max_extensions ?? 2)));
    const extDays = Math.min(60, Math.max(1, Number(b.extension_duration_days) || 5));
    const graceDays = Math.min(30, Math.max(0, Number(b.late_grace_days ?? 1)));
    const fineEnabled = b.fine_enabled ? 1 : 0;
    const finePerDay = Math.max(0, Number(b.fine_per_day ?? 2000));
    const allowActive = b.allow_borrow_with_active_loan ? 1 : 0;
    const allowOverdue = b.allow_overdue_user_borrow ? 1 : 0;
    const requireApproval = b.require_admin_approval ? 1 : 0;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE loan_settings SET
        max_books_per_user = ?, loan_duration_days = ?, max_extensions = ?,
        extension_duration_days = ?, late_grace_days = ?, fine_enabled = ?,
        fine_per_day = ?, allow_borrow_with_active_loan = ?,
        allow_overdue_user_borrow = ?, require_admin_approval = ?, updated_at = ?
       WHERE id = 1`
    ).run(
      maxBooks,
      loanDays,
      maxExt,
      extDays,
      graceDays,
      fineEnabled,
      finePerDay,
      allowActive,
      allowOverdue,
      requireApproval,
      now
    );

    res.json({ policy: formatLoanSettingsForClient(getLoanSettings()) });
  });

  router.put('/admin/site-settings', requireAdmin, (req: Request, res: Response) => {
    const b = req.body ?? {};
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE site_settings SET
        site_name = ?, site_tagline = ?, library_address = ?, library_email = ?,
        library_phone = ?, operating_hours = ?, about_text = ?, updated_at = ?
       WHERE id = 1`
    ).run(
      typeof b.site_name === 'string' && b.site_name.trim() ? b.site_name.trim().slice(0, 80) : 'FikLib',
      typeof b.site_tagline === 'string' ? b.site_tagline.trim().slice(0, 200) : '',
      typeof b.library_address === 'string' ? b.library_address.trim().slice(0, 240) : '',
      typeof b.library_email === 'string' ? b.library_email.trim().slice(0, 120) : '',
      typeof b.library_phone === 'string' ? b.library_phone.trim().slice(0, 60) : '',
      typeof b.operating_hours === 'string' ? b.operating_hours.trim().slice(0, 120) : '',
      typeof b.about_text === 'string' ? b.about_text.trim().slice(0, 2000) : '',
      now
    );
    res.json({ settings: db.prepare('SELECT * FROM site_settings WHERE id = 1').get() });
  });

  // ─────────────────────────────────────────────────────────────
  // ADMIN LOANS & RETURNS MANAGEMENT
  // ─────────────────────────────────────────────────────────────
  router.get('/admin/loans', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    await hydrateUsersFromSupabase();
    await hydrateCirculationStateFromSupabase();
    syncOverdueAndLoanNotifications();

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (status) {
      conditions.push('l.status = ?');
      params.push(status);
    }
    if (date) {
      conditions.push('(l.loan_date LIKE ? OR l.request_date LIKE ? OR l.due_date LIKE ?)');
      const dPat = `${date}%`;
      params.push(dPat, dPat, dPat);
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        '(l.id LIKE ? OR COALESCE(u.name, \'\') LIKE ? OR COALESCE(u.email, \'\') LIKE ? OR COALESCE(c.dc_title, \'\') LIKE ?)'
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const baseSelect = `
      SELECT l.*,
        COALESCE(u.name, 'Anggota FikLib') AS borrower_name,
        COALESCE(u.email, '-') AS borrower_email,
        COALESCE(u.affiliation, '-') AS borrower_affiliation,
        COALESCE(u.department, '') AS borrower_department,
        COALESCE(u.member_number, l.user_id) AS borrower_member_number,
        COALESCE(c.dc_title, l.collection_id) AS dc_title,
        COALESCE(c.dc_type, 'Buku') AS dc_type,
        COALESCE(c.classification_number, '-') AS classification_number,
        COALESCE(c.shelf_location, '-') AS shelf_location,
        COALESCE(c.isbn, '') AS isbn,
        COALESCE(c.stock_available, 0) AS stock_available,
        COALESCE(c.stock_total, 0) AS stock_total
       FROM loans l
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN collections c ON c.id = l.collection_id
    `;

    const rows = db
      .prepare(`${baseSelect} WHERE ${conditions.join(' AND ')} ORDER BY l.created_at DESC`)
      .all(...params) as Array<Record<string, unknown>>;

    const actionableRows = db
      .prepare(
        `${baseSelect}
         WHERE l.status IN ('Menunggu Persetujuan', 'Menunggu Pengembalian', 'Terlambat', 'Sedang Dipinjam', 'Disetujui')
         ORDER BY
           CASE l.status
             WHEN 'Menunggu Pengembalian' THEN 0
             WHEN 'Menunggu Persetujuan' THEN 1
             WHEN 'Terlambat' THEN 2
             WHEN 'Sedang Dipinjam' THEN 3
             ELSE 4
           END,
           l.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    syncCirculationVaultCookie(req, res);
    res.json({
      loans: hydrateLoans(rows),
      actionableLoans: hydrateLoans(actionableRows),
      summary: getAdminLoanSummary(),
    });
  });

  router.post(
    '/admin/loans/:id/approve',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const loanId = decodeLoanId(req.params.id);
      const { loan_date, due_date, duration_days, status } = req.body ?? {};
      const settings = getLoanSettings();

      await hydrateUsersFromSupabase();
      await hydrateCirculationStateFromSupabase();
      const existsLocal = db.prepare('SELECT id FROM loans WHERE id = ?').get(loanId);
      if (!existsLocal) {
        await hydrateCirculationStateFromSupabase(true);
      }

      const approveTx = db.transaction(() => {
        const loan = db
          .prepare(
            `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title
             FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ?`
          )
          .get(loanId) as
          | { id: string; user_id: string; collection_id: string; status: string; dc_title: string }
          | undefined;

        if (!loan) throw new Error('Transaksi peminjaman tidak ditemukan.');
        if (loan.status !== 'Menunggu Persetujuan') {
          throw new Error('Hanya permohonan berstatus Menunggu Persetujuan yang dapat disetujui.');
        }

        const nowIso = new Date().toISOString();
        const dec = db
          .prepare(
            'UPDATE collections SET stock_available = stock_available - 1, loans_count = loans_count + 1, updated_at = ? WHERE id = ? AND stock_available > 0'
          )
          .run(nowIso, loan.collection_id);
        if (dec.changes === 0) {
          throw new Error('Stok koleksi fisik habis, tidak dapat menyetujui peminjaman.');
        }

        const parsedDur = Number(duration_days);
        const dur =
          Number.isFinite(parsedDur) && parsedDur >= 1
            ? Math.floor(parsedDur)
            : settings.loan_duration_days;

        const loanDateIso = parseSafeIsoDate(loan_date, nowIso);
        if (!loanDateIso) {
          throw new Error('Format tanggal pinjam tidak valid.');
        }

        const defaultDueIso = new Date(
          new Date(loanDateIso).getTime() + dur * 24 * 60 * 60 * 1000
        ).toISOString();
        const dueDateIso = parseSafeIsoDate(due_date, defaultDueIso);
        if (!dueDateIso) {
          throw new Error('Format tanggal jatuh tempo tidak valid.');
        }
        if (new Date(dueDateIso).getTime() < new Date(loanDateIso).getTime()) {
          throw new Error('Tanggal jatuh tempo tidak boleh lebih awal dari tanggal pinjam.');
        }

        const nextStatus = status === 'Disetujui' ? 'Disetujui' : 'Sedang Dipinjam';

        db.prepare(
          `UPDATE loans SET
            loan_date = ?, due_date = ?, duration_days = ?, status = ?, approved_by = ?, updated_at = ?
           WHERE id = ?`
        ).run(loanDateIso, dueDateIso, dur, nextStatus, req.user!.id, nowIso, loan.id);

        createNotification(
          loan.user_id,
          loan.id,
          'loan_approved',
          'Permohonan Peminjaman Disetujui',
          `Permohonan "${loan.dc_title}" (${loan.id}) disetujui. Jatuh tempo pada ${new Date(dueDateIso).toLocaleDateString('id-ID')}.`
        );
      });

      try {
        approveTx();
        syncCirculationVaultCookie(req, res);
        await pushCirculationStateToSupabase();
        const updatedRow = db
          .prepare(
            `SELECT l.*, COALESCE(u.name, 'Anggota FikLib') AS borrower_name,
              COALESCE(u.email, '-') AS borrower_email, COALESCE(c.dc_title, l.collection_id) AS dc_title,
              COALESCE(c.dc_type, 'Buku') AS dc_type, COALESCE(c.classification_number, '-') AS classification_number,
              COALESCE(c.shelf_location, '-') AS shelf_location, COALESCE(c.isbn, '') AS isbn,
              COALESCE(c.stock_available, 0) AS stock_available, COALESCE(c.stock_total, 0) AS stock_total
             FROM loans l
             LEFT JOIN users u ON u.id = l.user_id
             LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ?`
          )
          .get(loanId) as Record<string, unknown> | undefined;
        res.json({ ok: true, loan: updatedRow ? hydrateLoans([updatedRow])[0] : null });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menyetujui.';
        const statusCode = message.includes('tidak ditemukan') ? 404 : 400;
        res.status(statusCode).json({ error: message });
      }
    }
  );

  router.post(
    '/admin/loans/:id/reject',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const loanId = decodeLoanId(req.params.id);
      const { reason } = req.body ?? {};
      const findLoan = () =>
        db
          .prepare(
            `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title
             FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ?`
          )
          .get(loanId) as
          | { id: string; user_id: string; status: string; dc_title: string }
          | undefined;

      await hydrateCirculationStateFromSupabase();
      let loan = findLoan();
      if (!loan) {
        await hydrateCirculationStateFromSupabase(true);
        loan = findLoan();
      }

      if (!loan) {
        res.status(404).json({ error: 'Transaksi peminjaman tidak ditemukan.' });
        return;
      }
      if (loan.status !== 'Menunggu Persetujuan') {
        res.status(400).json({ error: 'Hanya permohonan menunggu yang dapat ditolak.' });
        return;
      }

      const cleanReason =
        typeof reason === 'string' && reason.trim()
          ? reason.trim().slice(0, 400)
          : 'Permohonan ditolak oleh petugas perpustakaan.';

      db.prepare(
        "UPDATE loans SET status = 'Ditolak', rejection_reason = ?, approved_by = ?, updated_at = ? WHERE id = ?"
      ).run(cleanReason, req.user!.id, new Date().toISOString(), loan.id);

      createNotification(
        loan.user_id,
        loan.id,
        'loan_rejected',
        'Permohonan Peminjaman Ditolak',
        `Permohonan "${loan.dc_title}" (${loan.id}) ditolak. Alasan: ${cleanReason}`
      );

      syncCirculationVaultCookie(req, res);
      await pushCirculationStateToSupabase();
      res.json({ ok: true });
    }
  );

  router.post(
    '/admin/loans/:id/extend',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const loanId = decodeLoanId(req.params.id);
      const { extra_days, new_due_date, admin_note } = req.body ?? {};
      const settings = getLoanSettings();

      await hydrateCirculationStateFromSupabase();
      if (!db.prepare('SELECT id FROM loans WHERE id = ?').get(loanId)) {
        await hydrateCirculationStateFromSupabase(true);
      }

      const extendTx = db.transaction(() => {
        const loan = db
          .prepare(
            `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title
             FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ?`
          )
          .get(loanId) as
          | {
              id: string;
              user_id: string;
              status: string;
              due_date: string | null;
              extensions_count: number;
              dc_title: string;
            }
          | undefined;

        if (!loan || !loan.due_date) throw new Error('Peminjaman tidak ditemukan.');
        if (!['Sedang Dipinjam', 'Disetujui', 'Terlambat'].includes(loan.status)) {
          throw new Error('Peminjaman ini tidak dalam status aktif untuk diperpanjang.');
        }

        const baseDueMs = new Date(loan.due_date).getTime();
        if (Number.isNaN(baseDueMs)) {
          throw new Error('Tanggal jatuh tempo sebelumnya tidak valid.');
        }

        const parsedDays = Number(extra_days);
        const days =
          Number.isFinite(parsedDays) && parsedDays >= 1
            ? Math.floor(parsedDays)
            : settings.extension_duration_days;

        const defaultNextDue = new Date(baseDueMs + days * 24 * 60 * 60 * 1000).toISOString();
        const nextDue = parseSafeIsoDate(new_due_date, defaultNextDue);
        if (!nextDue) {
          throw new Error('Format tanggal jatuh tempo baru tidak valid.');
        }

        const pendingExt = db
          .prepare("SELECT id FROM loan_extensions WHERE loan_id = ? AND status = 'Menunggu'")
          .get(loan.id) as { id: string } | undefined;

        const now = new Date().toISOString();
        if (pendingExt) {
          db.prepare(
            "UPDATE loan_extensions SET status = 'Disetujui', new_due_date = ?, admin_note = ?, reviewed_by = ? WHERE id = ?"
          ).run(
            nextDue,
            typeof admin_note === 'string' && admin_note.trim()
              ? admin_note.trim().slice(0, 300)
              : 'Disetujui admin',
            req.user!.id,
            pendingExt.id
          );
        } else {
          db.prepare(
            `INSERT INTO loan_extensions (id, loan_id, user_id, requested_days, previous_due_date, new_due_date, status, reason, admin_note, reviewed_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 'Disetujui', 'Perpanjangan langsung oleh admin', ?, ?, ?)`
          ).run(
            `ext-${crypto.randomUUID()}`,
            loan.id,
            loan.user_id,
            days,
            loan.due_date,
            nextDue,
            typeof admin_note === 'string' ? admin_note.trim().slice(0, 300) : '',
            req.user!.id,
            now
          );
        }

        db.prepare(
          "UPDATE loans SET due_date = ?, extensions_count = extensions_count + 1, status = 'Sedang Dipinjam', updated_at = ? WHERE id = ?"
        ).run(nextDue, now, loan.id);

        createNotification(
          loan.user_id,
          loan.id,
          'extension_approved',
          'Perpanjangan Peminjaman Disetujui',
          `Masa pinjam "${loan.dc_title}" (${loan.id}) diperpanjang hingga ${new Date(nextDue).toLocaleDateString('id-ID')}.`
        );
      });

      try {
        extendTx();
        syncCirculationVaultCookie(req, res);
        await pushCirculationStateToSupabase();
        res.json({ ok: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memperpanjang.';
        res.status(message.includes('tidak ditemukan') ? 404 : 400).json({ error: message });
      }
    }
  );

  router.post(
    '/admin/loans/:id/reject-extension',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const loanId = decodeLoanId(req.params.id);
      const { admin_note } = req.body ?? {};
      const findExt = () =>
        db
          .prepare("SELECT * FROM loan_extensions WHERE loan_id = ? AND status = 'Menunggu'")
          .get(loanId) as { id: string; user_id: string } | undefined;

      await hydrateCirculationStateFromSupabase();
      let pendingExt = findExt();
      if (!pendingExt) {
        await hydrateCirculationStateFromSupabase(true);
        pendingExt = findExt();
      }

      if (!pendingExt) {
        res.status(404).json({ error: 'Tidak ada permohonan perpanjangan yang menunggu.' });
        return;
      }

      db.prepare(
        "UPDATE loan_extensions SET status = 'Ditolak', admin_note = ?, reviewed_by = ? WHERE id = ?"
      ).run(
        typeof admin_note === 'string' ? admin_note.trim().slice(0, 300) : 'Ditolak petugas',
        req.user!.id,
        pendingExt.id
      );

      createNotification(
        pendingExt.user_id,
        loanId,
        'extension_rejected',
        'Permohonan Perpanjangan Ditolak',
        `Pengajuan perpanjangan untuk transaksi ${loanId} tidak disetujui. ${typeof admin_note === 'string' && admin_note.trim() ? `Catatan: ${admin_note.trim()}` : ''}`
      );
      syncCirculationVaultCookie(req, res);
      await pushCirculationStateToSupabase();
      res.json({ ok: true });
    }
  );

  router.post(
    '/admin/loans/:id/return',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const loanId = decodeLoanId(req.params.id);
      const { book_condition, condition_note, fine_override } = req.body ?? {};
      const validConditions = new Set(['Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang']);
      const condition = validConditions.has(book_condition) ? book_condition : 'Baik';
      const settings = getLoanSettings();

      await hydrateUsersFromSupabase();
      await hydrateCirculationStateFromSupabase();
      if (!db.prepare('SELECT id FROM loans WHERE id = ?').get(loanId)) {
        await hydrateCirculationStateFromSupabase(true);
      }

      let createdReturnId = '';
      let updatedStock = 0;

      const returnTx = db.transaction(() => {
        const loan = db
          .prepare(
            `SELECT l.*, COALESCE(c.dc_title, l.collection_id) AS dc_title
             FROM loans l LEFT JOIN collections c ON c.id = l.collection_id
             WHERE l.id = ?`
          )
          .get(loanId) as
          | {
              id: string;
              user_id: string;
              collection_id: string;
              due_date: string | null;
              status: string;
              dc_title: string;
            }
          | undefined;

        if (!loan) {
          throw new Error('Transaksi peminjaman tidak ditemukan.');
        }
        if (loan.status === 'Dikembalikan') {
          throw new Error('Peminjaman ini sudah diproses pengembalian sebelumnya.');
        }
        if (
          !['Sedang Dipinjam', 'Disetujui', 'Menunggu Pengembalian', 'Terlambat'].includes(
            loan.status
          )
        ) {
          throw new Error('Transaksi ini tidak dalam status dapat dikembalikan.');
        }

        const existingReturn = db
          .prepare('SELECT id FROM returns WHERE loan_id = ? LIMIT 1')
          .get(loan.id) as { id: string } | undefined;
        if (existingReturn) {
          throw new Error('Catatan pengembalian untuk transaksi ini sudah tersedia.');
        }

        const { lateDays, fineAmount } = computeLateFine(loan.due_date, settings);
        const hasValidOverride =
          fine_override !== undefined &&
          fine_override !== null &&
          String(fine_override).trim() !== '' &&
          Number.isFinite(Number(fine_override));
        const finalFine = hasValidOverride
          ? Math.max(0, Math.round(Number(fine_override)))
          : fineAmount;

        const now = new Date().toISOString();

        if (condition !== 'Hilang') {
          db.prepare(
            'UPDATE collections SET stock_available = CASE WHEN stock_total > 0 THEN MIN(stock_total, stock_available + 1) ELSE stock_available + 1 END, updated_at = ? WHERE id = ?'
          ).run(now, loan.collection_id);
        }

        const colAfter = db
          .prepare('SELECT stock_available FROM collections WHERE id = ?')
          .get(loan.collection_id) as { stock_available: number } | undefined;
        updatedStock = colAfter?.stock_available ?? 0;

        db.prepare(
          "UPDATE loans SET status = 'Dikembalikan', returned_date = ?, updated_at = ? WHERE id = ?"
        ).run(now, now, loan.id);

        db.prepare(
          "UPDATE loan_extensions SET status = 'Ditolak', admin_note = 'Peminjaman telah dikembalikan.', reviewed_by = ? WHERE loan_id = ? AND status = 'Menunggu'"
        ).run(req.user!.id, loan.id);

        createdReturnId = `ret-${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO returns (id, loan_id, collection_id, user_id, returned_at, book_condition, late_days, fine_amount, condition_note, processed_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          createdReturnId,
          loan.id,
          loan.collection_id,
          loan.user_id,
          now,
          condition,
          lateDays,
          finalFine,
          typeof condition_note === 'string' ? condition_note.trim().slice(0, 400) : '',
          req.user!.id,
          now
        );

        createNotification(
          loan.user_id,
          loan.id,
          'loan_returned',
          'Pengembalian Buku Diproses',
          `Buku "${loan.dc_title}" (${loan.id}) telah diterima dengan kondisi: ${condition}.${finalFine > 0 ? ` Denda keterlambatan: Rp ${finalFine.toLocaleString('id-ID')}.` : ''}`
        );
      });

      try {
        returnTx();
        syncCirculationVaultCookie(req, res);
        await pushCirculationStateToSupabase();
        const returnRecord = db
          .prepare('SELECT * FROM returns WHERE id = ?')
          .get(createdReturnId);
        res.json({
          ok: true,
          return_record: returnRecord || null,
          stock_available: updatedStock,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memproses pengembalian.';
        const statusCode = message.includes('tidak ditemukan')
          ? 404
          : message.includes('sudah')
            ? 409
            : 400;
        res.status(statusCode).json({ error: message });
      }
    }
  );

  router.delete('/admin/loans/:id', requireAdmin, async (req: Request, res: Response) => {
    const loanId = decodeLoanId(req.params.id);
    await hydrateCirculationStateFromSupabase();
    let loan = db.prepare('SELECT id, status FROM loans WHERE id = ?').get(loanId) as
      | { id: string; status: string }
      | undefined;
    if (!loan) {
      await hydrateCirculationStateFromSupabase(true);
      loan = db.prepare('SELECT id, status FROM loans WHERE id = ?').get(loanId) as
        | { id: string; status: string }
        | undefined;
    }
    if (!loan) {
      res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
      return;
    }
    if (['Disetujui', 'Sedang Dipinjam', 'Menunggu Pengembalian', 'Terlambat'].includes(loan.status)) {
      res.status(409).json({
        error: 'Transaksi peminjaman aktif harus diproses pengembalian terlebih dahulu sebelum dihapus.',
      });
      return;
    }
    const delTx = db.transaction(() => {
      db.prepare('DELETE FROM returns WHERE loan_id = ?').run(loan.id);
      db.prepare('DELETE FROM loan_extensions WHERE loan_id = ?').run(loan.id);
      db.prepare('DELETE FROM loan_items WHERE loan_id = ?').run(loan.id);
      db.prepare('DELETE FROM notifications WHERE loan_id = ?').run(loan.id);
      db.prepare('DELETE FROM loans WHERE id = ?').run(loan.id);
    });
    delTx();
    recordDeletedLoanId(loan.id);
    syncCirculationVaultCookie(req, res);
    await pushCirculationStateToSupabase();
    res.json({ ok: true });
  });

  router.get('/admin/returns', requireAdmin, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    await hydrateUsersFromSupabase();
    await hydrateCirculationStateFromSupabase();
    const returns = db
      .prepare(
        `SELECT r.*,
          COALESCE(u.name, 'Anggota FikLib') AS borrower_name,
          COALESCE(u.email, '-') AS borrower_email,
          COALESCE(c.dc_title, r.collection_id) AS dc_title,
          COALESCE(c.classification_number, '-') AS classification_number
         FROM returns r
         LEFT JOIN users u ON u.id = r.user_id
         LEFT JOIN collections c ON c.id = r.collection_id
         ORDER BY r.returned_at DESC`
      )
      .all();
    syncCirculationVaultCookie(req, res);
    res.json({ returns });
  });

  router.get('/admin/loans/export', requireAdmin, async (_req: Request, res: Response) => {
    await hydrateUsersFromSupabase();
    await hydrateCirculationStateFromSupabase();
    const rows = db
      .prepare(
        `SELECT l.id,
          COALESCE(u.name, 'Anggota FikLib') AS borrower_name,
          COALESCE(u.email, '-') AS borrower_email,
          COALESCE(c.dc_title, l.collection_id) AS dc_title,
          l.request_date, l.loan_date, l.due_date, l.returned_date, l.status, l.extensions_count
         FROM loans l
         LEFT JOIN users u ON u.id = l.user_id
         LEFT JOIN collections c ON c.id = l.collection_id
         ORDER BY l.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'ID Transaksi',
      'Nama Peminjam',
      'Email',
      'Judul Buku',
      'Tanggal Pengajuan',
      'Tanggal Pinjam',
      'Jatuh Tempo',
      'Tanggal Kembali',
      'Status',
      'Jumlah Perpanjangan',
    ];
    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.borrower_name,
          r.borrower_email,
          r.dc_title,
          r.request_date,
          r.loan_date,
          r.due_date,
          r.returned_date,
          r.status,
          r.extensions_count,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="laporan-peminjaman-fiklib.csv"');
    res.send('\uFEFF' + csvLines.join('\n'));
  });

  router.get('/admin/notifications', requireAdmin, async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    await hydrateUsersFromSupabase();
    await hydrateCirculationStateFromSupabase();
    syncOverdueAndLoanNotifications();
    const notifications = db
      .prepare(
        `SELECT n.*,
          COALESCE(u.name, 'Pengguna FikLib') AS user_name,
          COALESCE(u.email, '-') AS user_email
         FROM notifications n
         LEFT JOIN users u ON u.id = n.user_id
         ORDER BY n.created_at DESC
         LIMIT 80`
      )
      .all();
    res.json({ notifications });
  });

  router.post('/admin/notifications/broadcast', requireAdmin, async (req: Request, res: Response) => {
    const { user_id, title, message } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim() || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Judul dan pesan notifikasi wajib diisi.' });
      return;
    }

    if (user_id && user_id !== 'all') {
      const target = db.prepare('SELECT id FROM users WHERE id = ?').get(user_id);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tujuan tidak ditemukan.' });
        return;
      }
      createNotification(String(user_id), null, 'admin_message', title.trim(), message.trim());
    } else {
      const users = db.prepare("SELECT id FROM users WHERE role = 'user' AND status = 'active'").all() as {
        id: string;
      }[];
      for (const u of users) {
        createNotification(u.id, null, 'admin_message', title.trim(), message.trim());
      }
    }
    await pushCirculationStateToSupabase();
    res.status(201).json({ ok: true });
  });

  // Admin Reports & CSV Export
  router.get('/admin/reports', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const year = Number(req.query.year) || 0;
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (year > 1900 && year < 2100) {
      conditions.push('dc_date = ?');
      params.push(year);
    }
    if (type) {
      conditions.push('dc_type = ?');
      params.push(type);
    }

    const byType = db
      .prepare(
        `SELECT dc_type AS type, COUNT(*) AS total_docs,
          SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_docs,
          COALESCE(SUM(downloads_count), 0) AS total_downloads,
          COALESCE(SUM(loans_count), 0) AS total_loans,
          COALESCE(SUM(views_count), 0) AS total_views
         FROM collections
         WHERE ${conditions.join(' AND ')}
         GROUP BY dc_type
         ORDER BY (total_downloads + total_loans) DESC`
      )
      .all(...params);

    const byYear = db
      .prepare(
        `SELECT dc_date AS year, COUNT(*) AS total_docs,
          COALESCE(SUM(downloads_count), 0) AS total_downloads,
          COALESCE(SUM(loans_count), 0) AS total_loans,
          COALESCE(SUM(views_count), 0) AS total_views
         FROM collections
         WHERE ${conditions.join(' AND ')}
         GROUP BY dc_date
         ORDER BY dc_date DESC`
      )
      .all(...params);

    const items = db
      .prepare(
        `SELECT id, dc_title, dc_type, dc_date, dc_identifier, collection_mode, status, downloads_count, loans_count, views_count, pdf_size
         FROM collections
         WHERE ${conditions.join(' AND ')}
         ORDER BY (downloads_count + loans_count) DESC, dc_date DESC`
      )
      .all(...params);

    res.json({ byType, byYear, items });
  });

  router.get('/admin/reports/export', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, dc_identifier, collection_mode, dc_title, dc_type, dc_date, dc_publisher, status, downloads_count, loans_count, views_count, created_at
         FROM collections
         ORDER BY dc_date DESC, downloads_count DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const headers = [
      'ID',
      'Identifier',
      'Mode',
      'Judul',
      'Jenis Dokumen',
      'Tahun',
      'Penerbit',
      'Status',
      'Jumlah Unduhan',
      'Jumlah Dipinjam',
      'Jumlah Kunjungan',
      'Tanggal Dibuat',
    ];

    const csvLines = [
      headers.map(escapeCsv).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.dc_identifier,
          r.collection_mode,
          r.dc_title,
          r.dc_type,
          r.dc_date,
          r.dc_publisher,
          r.status,
          r.downloads_count,
          r.loans_count,
          r.views_count,
          r.created_at,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="laporan-koleksi-fiklib.csv"');
    res.send('\uFEFF' + csvLines.join('\n'));
  });

  // =========================================================================
  // ACCESSIBILITY SETTINGS & USER DISPLAY PREFERENCES
  // =========================================================================

  const VALID_THEMES = new Set([
    'default',
    'light',
    'dark',
    'warm-beige',
    'forest-green',
    'high-contrast',
    'system',
  ]);
  const VALID_CB_MODES = new Set([
    'none',
    'protanopia',
    'deuteranopia',
    'tritanopia',
    'grayscale',
    'high-contrast',
    'color-friendly',
  ]);
  const VALID_FONT_SIZES = new Set(['small', 'normal', 'large', 'extra-large']);
  const VALID_FONT_FAMILIES = new Set(['poppins', 'inter', 'atkinson', 'arial']);
  const VALID_LINE_SPACING = new Set(['normal', 'relaxed', 'loose']);
  const VALID_LETTER_SPACING = new Set(['normal', 'wide', 'extra-wide']);
  const VALID_ZOOM_LEVELS = new Set([90, 100, 110, 125, 140]);
  const VALID_CONTRAST_MODES = new Set(['normal', 'high']);

  function getGlobalAccessibilitySettings() {
    const row = db
      .prepare('SELECT * FROM accessibility_settings WHERE id = 1')
      .get() as {
      default_theme: string;
      default_font_size: string;
      default_contrast: string;
      available_features_json: string;
      updated_at: string;
    } | undefined;

    let availableFeatures = {
      multi_theme: true,
      color_blind_modes: true,
      display_customization: true,
      screen_reader_support: true,
      read_aloud_tts: true,
      audio_library: true,
      keyboard_navigation: true,
      reading_mode: true,
      typing_echo: true,
    };

    if (row?.available_features_json) {
      try {
        availableFeatures = { ...availableFeatures, ...JSON.parse(row.available_features_json) };
      } catch {
        // fallback to defaults
      }
    }

    return {
      default_theme: row?.default_theme || 'default',
      default_font_size: row?.default_font_size || 'normal',
      default_contrast: row?.default_contrast || 'normal',
      available_features: availableFeatures,
      updated_at: row?.updated_at || new Date().toISOString(),
    };
  }

  router.get('/accessibility/settings', (_req: Request, res: Response) => {
    res.json({ settings: getGlobalAccessibilitySettings() });
  });

  router.get('/user/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = db
      .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
      .get(req.user!.id) as Record<string, unknown> | undefined;

    if (!row) {
      res.json({ preferences: null });
      return;
    }

    res.json({
      preferences: {
        theme: row.theme,
        color_blind_mode: row.color_blind_mode,
        font_size: row.font_size,
        font_family: row.font_family,
        line_spacing: row.line_spacing,
        letter_spacing: row.letter_spacing,
        zoom_level: row.zoom_level,
        contrast_mode: row.contrast_mode,
        reduce_motion: Boolean(row.reduce_motion),
        reading_mode: Boolean(row.reading_mode),
        screen_reader_hints: Boolean(row.screen_reader_hints),
        typing_echo: Boolean(row.typing_echo),
        updated_at: row.updated_at,
      },
    });
  });

  router.put('/user/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    const existing = db
      .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
      .get(req.user!.id) as Record<string, unknown> | undefined;
    const globalDefaults = getGlobalAccessibilitySettings();

    const theme = VALID_THEMES.has(body.theme)
      ? body.theme
      : String(existing?.theme || globalDefaults.default_theme);
    const color_blind_mode = VALID_CB_MODES.has(body.color_blind_mode)
      ? body.color_blind_mode
      : String(existing?.color_blind_mode || 'none');
    const font_size = VALID_FONT_SIZES.has(body.font_size)
      ? body.font_size
      : String(existing?.font_size || globalDefaults.default_font_size);
    const font_family = VALID_FONT_FAMILIES.has(body.font_family)
      ? body.font_family
      : String(existing?.font_family || 'poppins');
    const line_spacing = VALID_LINE_SPACING.has(body.line_spacing)
      ? body.line_spacing
      : String(existing?.line_spacing || 'normal');
    const letter_spacing = VALID_LETTER_SPACING.has(body.letter_spacing)
      ? body.letter_spacing
      : String(existing?.letter_spacing || 'normal');
    const zoomNum = Number(body.zoom_level);
    const zoom_level = VALID_ZOOM_LEVELS.has(zoomNum)
      ? zoomNum
      : Number(existing?.zoom_level || 100);
    const contrast_mode = VALID_CONTRAST_MODES.has(body.contrast_mode)
      ? body.contrast_mode
      : String(existing?.contrast_mode || globalDefaults.default_contrast);
    const reduce_motion =
      typeof body.reduce_motion === 'boolean'
        ? body.reduce_motion ? 1 : 0
        : Number(existing?.reduce_motion || 0);
    const reading_mode =
      typeof body.reading_mode === 'boolean'
        ? body.reading_mode ? 1 : 0
        : Number(existing?.reading_mode || 0);
    const screen_reader_hints =
      typeof body.screen_reader_hints === 'boolean'
        ? body.screen_reader_hints ? 1 : 0
        : existing
          ? Number(existing.screen_reader_hints)
          : 1;
    const typing_echo =
      typeof body.typing_echo === 'boolean'
        ? body.typing_echo ? 1 : 0
        : Number(existing?.typing_echo || 0);

    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO user_preferences (
        user_id, theme, color_blind_mode, font_size, font_family,
        line_spacing, letter_spacing, zoom_level, contrast_mode,
        reduce_motion, reading_mode, screen_reader_hints, typing_echo, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        theme = excluded.theme,
        color_blind_mode = excluded.color_blind_mode,
        font_size = excluded.font_size,
        font_family = excluded.font_family,
        line_spacing = excluded.line_spacing,
        letter_spacing = excluded.letter_spacing,
        zoom_level = excluded.zoom_level,
        contrast_mode = excluded.contrast_mode,
        reduce_motion = excluded.reduce_motion,
        reading_mode = excluded.reading_mode,
        screen_reader_hints = excluded.screen_reader_hints,
        typing_echo = excluded.typing_echo,
        updated_at = excluded.updated_at
    `).run(
      req.user!.id,
      theme,
      color_blind_mode,
      font_size,
      font_family,
      line_spacing,
      letter_spacing,
      zoom_level,
      contrast_mode,
      reduce_motion,
      reading_mode,
      screen_reader_hints,
      typing_echo,
      now
    );

    res.json({
      preferences: {
        theme,
        color_blind_mode,
        font_size,
        font_family,
        line_spacing,
        letter_spacing,
        zoom_level,
        contrast_mode,
        reduce_motion: Boolean(reduce_motion),
        reading_mode: Boolean(reading_mode),
        screen_reader_hints: Boolean(screen_reader_hints),
        typing_echo: Boolean(typing_echo),
        updated_at: now,
      },
    });
  });

  router.delete('/user/preferences', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM user_preferences WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // AUDIO LIBRARY & AUDIOBOOK STREAMING
  // =========================================================================

  interface AudiobookRow {
    id: string;
    collection_id: string | null;
    title: string;
    author_name: string;
    narrator: string;
    category: string;
    description: string;
    audio_filename: string;
    audio_mime: string;
    audio_size: number;
    cover_filename: string;
    cover_url: string;
    duration_seconds: number;
    publication_status: 'published' | 'draft';
    plays_count: number;
    tts_generated?: number;
    created_at: string;
    updated_at: string;
    collection_title?: string | null;
  }

  const SEEDED_VOICE_BY_ID: Record<string, TtsVoiceName> = {
    'ab-001': 'Charon',
    'ab-002': 'Kore',
    'ab-003': 'Fenrir',
  };
  const speechGenerationLocks = new Map<string, Promise<void>>();

  async function regenerateAudiobookNarrationFile(
    row: AudiobookRow,
    preferredVoice?: TtsVoiceName
  ): Promise<void> {
    let collectionTitle: string | null = null;
    let collectionAbstract: string | null = null;
    if (row.collection_id) {
      const col = db
        .prepare('SELECT dc_title, dc_description FROM collections WHERE id = ?')
        .get(row.collection_id) as { dc_title: string; dc_description: string } | undefined;
      if (col) {
        collectionTitle = col.dc_title;
        collectionAbstract = col.dc_description;
      }
    }

    const scriptText = buildSummaryNarrationScript({
      title: row.title,
      authorName: row.author_name,
      narrator: row.narrator,
      category: row.category,
      description: row.description,
      collectionId: row.collection_id,
      collectionTitle,
      collectionAbstract,
    });

    const keepWavName =
      row.audio_filename && path.extname(row.audio_filename).toLowerCase() === '.wav'
        ? row.audio_filename
        : `${row.id}-${crypto.randomUUID().slice(0, 8)}.wav`;
    const destPath = resolveSafeAudioPath(keepWavName);
    if (!destPath) {
      throw new Error('Lokasi penyimpanan audio tidak valid.');
    }

    const chosenVoice =
      preferredVoice && VALID_TTS_VOICES.has(preferredVoice)
        ? preferredVoice
        : SEEDED_VOICE_BY_ID[row.id] || 'Charon';

    const { size, durationSeconds } = await generateSummaryNarrationWav({
      destPath,
      scriptText,
      voice: chosenVoice,
    });

    if (row.audio_filename && row.audio_filename !== keepWavName) {
      removeAudioFileQuietly(row.audio_filename);
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE audiobooks
       SET audio_filename = ?, audio_mime = 'audio/wav', audio_size = ?, duration_seconds = ?, tts_generated = 1, updated_at = ?
       WHERE id = ?`
    ).run(keepWavName, size, durationSeconds, now, row.id);
  }

  async function ensureAudiobookSpeechReady(row: AudiobookRow): Promise<void> {
    if (!process.env.GEMINI_API_KEY) return;
    const isSeeded = Boolean(SEEDED_VOICE_BY_ID[row.id]);
    const safePath = resolveSafeAudioPath(row.audio_filename);
    const needsUpgrade =
      (isSeeded && !row.tts_generated) ||
      (safePath ? isPlaceholderToneWav(safePath) : false);

    if (!needsUpgrade) return;

    const existingLock = speechGenerationLocks.get(row.id);
    if (existingLock) {
      await existingLock;
      return;
    }

    const job = regenerateAudiobookNarrationFile(row, SEEDED_VOICE_BY_ID[row.id])
      .finally(() => {
        speechGenerationLocks.delete(row.id);
      });
    speechGenerationLocks.set(row.id, job);
    await job;
  }

  // Background upgrade for seeded audiobooks so placeholder sine tones become real Indonesian spoken narration
  if (!IS_SERVERLESS) {
    setTimeout(() => {
      void (async () => {
        if (!process.env.GEMINI_API_KEY) return;
        const seededRows = db
          .prepare("SELECT * FROM audiobooks WHERE id IN ('ab-001', 'ab-002', 'ab-003')")
          .all() as AudiobookRow[];
        for (const item of seededRows) {
          try {
            await ensureAudiobookSpeechReady(item);
          } catch (err) {
            console.error(`Gagal meningkatkan narasi audio ${item.id}:`, err);
          }
        }
      })();
    }, 350);
  }

  function hydrateAudiobooks(rows: AudiobookRow[], userId?: string) {
    const getHistory = userId
      ? db.prepare(
          'SELECT playback_position, duration_seconds, completed, last_played_at FROM audiobook_history WHERE user_id = ? AND audiobook_id = ?'
        )
      : null;
    const getFav = userId
      ? db.prepare('SELECT 1 FROM audiobook_favorites WHERE user_id = ? AND audiobook_id = ?')
      : null;

    return rows.map((row) => {
      const history = getHistory
        ? (getHistory.get(userId, row.id) as
            | {
                playback_position: number;
                duration_seconds: number;
                completed: number;
                last_played_at: string;
              }
            | undefined)
        : undefined;
      const isFavorite = getFav ? Boolean(getFav.get(userId, row.id)) : false;
      const safeCover = row.cover_filename
        ? `/api/audiobooks/${encodeURIComponent(row.id)}/cover`
        : row.cover_url || '';

      return {
        id: row.id,
        collection_id: row.collection_id,
        collection_title: row.collection_title || null,
        title: row.title,
        author_name: row.author_name,
        narrator: row.narrator,
        category: row.category,
        description: row.description,
        audio_url: `/api/audiobooks/${encodeURIComponent(row.id)}/stream?v=${encodeURIComponent(row.updated_at)}`,
        audio_mime: row.audio_mime,
        audio_size: row.audio_size,
        cover_url: safeCover,
        duration_seconds: row.duration_seconds,
        publication_status: row.publication_status,
        plays_count: row.plays_count,
        tts_generated: Boolean(row.tts_generated),
        is_favorite: isFavorite,
        playback_position: history?.playback_position ?? 0,
        completed: history ? Boolean(history.completed) : false,
        last_played_at: history?.last_played_at ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  }

  router.get('/audiobooks', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const collectionId =
      typeof req.query.collection_id === 'string' ? req.query.collection_id.trim() : '';

    const conditions: string[] = ["a.publication_status = 'published'"];
    const params: unknown[] = [];

    if (q) {
      const like = `%${q}%`;
      conditions.push('(a.title LIKE ? OR a.author_name LIKE ? OR a.narrator LIKE ? OR a.description LIKE ?)');
      params.push(like, like, like, like);
    }
    if (category && category !== 'Semua') {
      conditions.push('a.category = ?');
      params.push(category);
    }
    if (collectionId) {
      conditions.push('a.collection_id = ?');
      params.push(collectionId);
    }

    const rows = db
      .prepare(
        `SELECT a.*, c.dc_title AS collection_title
         FROM audiobooks a
         LEFT JOIN collections c ON c.id = a.collection_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY a.created_at DESC`
      )
      .all(...params) as AudiobookRow[];

    res.json({ audiobooks: hydrateAudiobooks(rows, req.user?.id) });
  });

  router.get('/audiobooks/:id/stream', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    let row = db.prepare('SELECT * FROM audiobooks WHERE id = ?').get(req.params.id) as
      | AudiobookRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }
    if (row.publication_status !== 'published' && req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Audiobook belum dipublikasikan.' });
      return;
    }

    try {
      await ensureAudiobookSpeechReady(row);
      row = (db.prepare('SELECT * FROM audiobooks WHERE id = ?').get(req.params.id) as AudiobookRow) || row;
    } catch (err) {
      console.error(`Gagal menyiapkan narasi ucapan audiobook ${row.id}:`, err);
    }

    const safePath = resolveSafeAudioPath(row.audio_filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Berkas audio tidak ditemukan di penyimpanan.' });
      return;
    }

    const stat = fs.statSync(safePath);
    const totalSize = stat.size;
    const contentType = getAudioMimeType(row.audio_filename, row.audio_mime);
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;

      if (Number.isNaN(start) || start < 0 || start >= totalSize || end >= totalSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(safePath, { start, end }).pipe(res);
    } else {
      res.status(200);
      res.setHeader('Content-Length', String(totalSize));
      fs.createReadStream(safePath).pipe(res);
    }
  });

  router.post('/audiobooks/:id/play', (req: Request, res: Response) => {
    const row = db
      .prepare("SELECT id FROM audiobooks WHERE id = ? AND publication_status = 'published'")
      .get(req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }
    db.prepare('UPDATE audiobooks SET plays_count = plays_count + 1 WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  router.get('/audiobooks/:id/cover', (req: Request, res: Response) => {
    const row = db.prepare('SELECT cover_filename FROM audiobooks WHERE id = ?').get(req.params.id) as
      | { cover_filename: string }
      | undefined;
    if (!row || !row.cover_filename) {
      res.status(404).end();
      return;
    }
    const safePath = resolveSafeCoverPath(row.cover_filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', getCoverMimeType(row.cover_filename));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    fs.createReadStream(safePath).pipe(res);
  });

  router.post('/audiobooks/:id/progress', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const row = db.prepare('SELECT id, duration_seconds FROM audiobooks WHERE id = ?').get(req.params.id) as
      | { id: string; duration_seconds: number }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }

    const pos = Math.max(0, Math.floor(Number(req.body?.playback_position) || 0));
    const dur = Math.max(0, Math.floor(Number(req.body?.duration_seconds) || row.duration_seconds || 0));
    const completed = Boolean(req.body?.completed) || (dur > 0 && pos >= dur - 2) ? 1 : 0;
    const now = new Date().toISOString();

    if (dur > 0 && row.duration_seconds === 0) {
      db.prepare('UPDATE audiobooks SET duration_seconds = ? WHERE id = ?').run(dur, row.id);
    }

    db.prepare(`
      INSERT INTO audiobook_history (id, user_id, audiobook_id, playback_position, duration_seconds, completed, last_played_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, audiobook_id) DO UPDATE SET
        playback_position = excluded.playback_position,
        duration_seconds = MAX(audiobook_history.duration_seconds, excluded.duration_seconds),
        completed = excluded.completed,
        last_played_at = excluded.last_played_at
    `).run(`abh-${crypto.randomUUID()}`, req.user!.id, row.id, pos, dur, completed, now);

    res.json({ playback_position: pos, duration_seconds: dur, completed: Boolean(completed), last_played_at: now });
  });

  router.get('/user/audiobook-history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT a.*, c.dc_title AS collection_title, h.playback_position, h.duration_seconds AS tracked_duration, h.completed, h.last_played_at
         FROM audiobook_history h
         JOIN audiobooks a ON a.id = h.audiobook_id
         LEFT JOIN collections c ON c.id = a.collection_id
         WHERE h.user_id = ? AND a.publication_status = 'published'
         ORDER BY h.last_played_at DESC`
      )
      .all(req.user!.id) as AudiobookRow[];

    res.json({ history: hydrateAudiobooks(rows, req.user!.id) });
  });

  router.post('/user/audiobook-favorites/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const exists = db.prepare('SELECT id FROM audiobooks WHERE id = ?').get(req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }
    db.prepare(
      'INSERT OR IGNORE INTO audiobook_favorites (id, user_id, audiobook_id, created_at) VALUES (?, ?, ?, ?)'
    ).run(`abf-${crypto.randomUUID()}`, req.user!.id, req.params.id, new Date().toISOString());
    res.json({ is_favorite: true });
  });

  router.delete('/user/audiobook-favorites/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM audiobook_favorites WHERE user_id = ? AND audiobook_id = ?').run(
      req.user!.id,
      req.params.id
    );
    res.json({ is_favorite: false });
  });

  // =========================================================================
  // ADMIN: AUDIOBOOK MANAGEMENT & ACCESSIBILITY SETTINGS
  // =========================================================================

  router.get('/admin/audiobooks', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT a.*, c.dc_title AS collection_title
         FROM audiobooks a
         LEFT JOIN collections c ON c.id = a.collection_id
         ORDER BY a.created_at DESC`
      )
      .all() as AudiobookRow[];
    res.json({ audiobooks: hydrateAudiobooks(rows) });
  });

  router.post(
    '/admin/audiobooks',
    requireAdmin,
    uploadAudiobookMedia.fields([
      { name: 'audio', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const audioFile = files?.audio?.[0];
      const coverFile = files?.cover?.[0];

      const cleanupUploaded = () => {
        if (audioFile) removeAudioFileQuietly(audioFile.filename);
        if (coverFile) removeCoverFileQuietly(coverFile.filename);
      };

      const {
        title,
        author_name,
        narrator,
        category,
        description,
        collection_id,
        duration_seconds,
        publication_status,
        auto_generate_tts,
        tts_voice,
      } = req.body ?? {};

      const wantsAutoTts =
        !audioFile && (auto_generate_tts === 'true' || auto_generate_tts === true);

      if (!audioFile && !wantsAutoTts) {
        cleanupUploaded();
        res.status(400).json({
          error:
            'Unggah berkas audio (.mp3, .m4a, .ogg, atau .wav) atau aktifkan pembuat suara ringkasan AI.',
        });
        return;
      }

      if (typeof title !== 'string' || !title.trim()) {
        cleanupUploaded();
        res.status(400).json({ error: 'Judul audiobook wajib diisi.' });
        return;
      }

      let validCollectionId: string | null = null;
      let linkedCollection: { id: string; dc_title: string; dc_description: string } | undefined;
      if (typeof collection_id === 'string' && collection_id.trim()) {
        linkedCollection = db
          .prepare('SELECT id, dc_title, dc_description FROM collections WHERE id = ?')
          .get(collection_id.trim()) as
          | { id: string; dc_title: string; dc_description: string }
          | undefined;
        if (!linkedCollection) {
          cleanupUploaded();
          res.status(400).json({ error: 'Koleksi tertaut tidak ditemukan.' });
          return;
        }
        validCollectionId = linkedCollection.id;
      }

      const id = `ab-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const status = publication_status === 'draft' ? 'draft' : 'published';
      const cleanTitle = title.trim();
      const cleanAuthor = typeof author_name === 'string' ? author_name.trim() : '';
      const cleanNarrator =
        typeof narrator === 'string' && narrator.trim() ? narrator.trim() : 'Tim Narator FikLib';
      const cleanCategory =
        typeof category === 'string' && category.trim() ? category.trim() : 'Buku';
      const cleanDesc = typeof description === 'string' ? description.trim() : '';

      let finalAudioFilename = audioFile ? audioFile.filename : '';
      let finalAudioMime = audioFile
        ? getAudioMimeType(audioFile.filename, audioFile.mimetype)
        : 'audio/wav';
      let finalAudioSize = audioFile ? audioFile.size : 0;
      let finalDuration = Math.max(0, Math.floor(Number(duration_seconds) || 0));
      let ttsGeneratedFlag = 0;

      if (wantsAutoTts) {
        try {
          const generatedFilename = `${id}-narration.wav`;
          const destPath = resolveSafeAudioPath(generatedFilename);
          if (!destPath) {
            throw new Error('Lokasi penyimpanan audio tidak valid.');
          }
          const scriptText = buildSummaryNarrationScript({
            title: cleanTitle,
            authorName: cleanAuthor,
            narrator: cleanNarrator,
            category: cleanCategory,
            description: cleanDesc,
            collectionTitle: linkedCollection?.dc_title,
            collectionAbstract: linkedCollection?.dc_description,
          });
          const chosenVoice = VALID_TTS_VOICES.has(tts_voice) ? tts_voice : 'Charon';
          const result = await generateSummaryNarrationWav({
            destPath,
            scriptText,
            voice: chosenVoice,
          });
          finalAudioFilename = generatedFilename;
          finalAudioMime = 'audio/wav';
          finalAudioSize = result.size;
          finalDuration = result.durationSeconds;
          ttsGeneratedFlag = 1;
        } catch (err) {
          cleanupUploaded();
          const msg =
            err instanceof Error ? err.message : 'Gagal membuat suara ringkasan audiobook.';
          res.status(502).json({ error: msg });
          return;
        }
      }

      db.prepare(`
        INSERT INTO audiobooks (
          id, collection_id, title, author_name, narrator, category, description,
          audio_filename, audio_mime, audio_size, cover_filename, cover_url,
          duration_seconds, publication_status, plays_count, tts_generated, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 0, ?, ?, ?, ?)
      `).run(
        id,
        validCollectionId,
        cleanTitle,
        cleanAuthor,
        cleanNarrator,
        cleanCategory,
        cleanDesc,
        finalAudioFilename,
        finalAudioMime,
        finalAudioSize,
        coverFile ? coverFile.filename : '',
        finalDuration,
        status,
        ttsGeneratedFlag,
        req.user!.id,
        now,
        now
      );

      const created = db
        .prepare(
          `SELECT a.*, c.dc_title AS collection_title
           FROM audiobooks a
           LEFT JOIN collections c ON c.id = a.collection_id
           WHERE a.id = ?`
        )
        .get(id) as AudiobookRow;

      res.status(201).json({ audiobook: hydrateAudiobooks([created])[0] });
    }
  );

  router.put(
    '/admin/audiobooks/:id',
    requireAdmin,
    uploadAudiobookMedia.fields([
      { name: 'audio', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    async (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM audiobooks WHERE id = ?').get(req.params.id) as
        | AudiobookRow
        | undefined;

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const newAudio = files?.audio?.[0];
      const newCover = files?.cover?.[0];

      const cleanupUploaded = () => {
        if (newAudio) removeAudioFileQuietly(newAudio.filename);
        if (newCover) removeCoverFileQuietly(newCover.filename);
      };

      if (!existing) {
        cleanupUploaded();
        res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
        return;
      }

      const {
        title,
        author_name,
        narrator,
        category,
        description,
        collection_id,
        duration_seconds,
        publication_status,
        auto_generate_tts,
        tts_voice,
      } = req.body ?? {};

      const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : existing.title;
      const nextAuthor = typeof author_name === 'string' ? author_name.trim() : existing.author_name;
      const nextNarrator =
        typeof narrator === 'string' && narrator.trim() ? narrator.trim() : existing.narrator;
      const nextCategory =
        typeof category === 'string' && category.trim() ? category.trim() : existing.category;
      const nextDesc = typeof description === 'string' ? description.trim() : existing.description;
      const nextStatus =
        publication_status === 'draft' || publication_status === 'published'
          ? publication_status
          : existing.publication_status;
      let nextDur =
        duration_seconds !== undefined && duration_seconds !== ''
          ? Math.max(0, Math.floor(Number(duration_seconds) || 0))
          : existing.duration_seconds;

      let nextCollectionId = existing.collection_id;
      let linkedCollection: { id: string; dc_title: string; dc_description: string } | undefined;
      if (collection_id !== undefined) {
        if (!collection_id || String(collection_id).trim() === '') {
          nextCollectionId = null;
        } else {
          linkedCollection = db
            .prepare('SELECT id, dc_title, dc_description FROM collections WHERE id = ?')
            .get(String(collection_id).trim()) as
            | { id: string; dc_title: string; dc_description: string }
            | undefined;
          if (!linkedCollection) {
            cleanupUploaded();
            res.status(400).json({ error: 'Koleksi tertaut tidak ditemukan.' });
            return;
          }
          nextCollectionId = linkedCollection.id;
        }
      } else if (nextCollectionId) {
        linkedCollection = db
          .prepare('SELECT id, dc_title, dc_description FROM collections WHERE id = ?')
          .get(nextCollectionId) as
          | { id: string; dc_title: string; dc_description: string }
          | undefined;
      }

      let audioFilename = newAudio ? newAudio.filename : existing.audio_filename;
      let audioMime = newAudio
        ? getAudioMimeType(newAudio.filename, newAudio.mimetype)
        : existing.audio_mime;
      let audioSize = newAudio ? newAudio.size : existing.audio_size;
      let ttsGeneratedFlag = newAudio ? 0 : Number(existing.tts_generated || 0);
      const coverFilename = newCover ? newCover.filename : existing.cover_filename;

      const wantsAutoRegen =
        !newAudio && (auto_generate_tts === 'true' || auto_generate_tts === true);

      if (wantsAutoRegen) {
        try {
          const targetFilename =
            existing.audio_filename &&
            path.extname(existing.audio_filename).toLowerCase() === '.wav'
              ? existing.audio_filename
              : `${existing.id}-${crypto.randomUUID().slice(0, 8)}.wav`;
          const destPath = resolveSafeAudioPath(targetFilename);
          if (!destPath) {
            throw new Error('Lokasi penyimpanan audio tidak valid.');
          }
          const scriptText = buildSummaryNarrationScript({
            title: nextTitle,
            authorName: nextAuthor,
            narrator: nextNarrator,
            category: nextCategory,
            description: nextDesc,
            collectionTitle: linkedCollection?.dc_title,
            collectionAbstract: linkedCollection?.dc_description,
          });
          const chosenVoice = VALID_TTS_VOICES.has(tts_voice)
            ? tts_voice
            : SEEDED_VOICE_BY_ID[existing.id] || 'Charon';
          const result = await generateSummaryNarrationWav({
            destPath,
            scriptText,
            voice: chosenVoice,
          });
          if (existing.audio_filename && existing.audio_filename !== targetFilename) {
            removeAudioFileQuietly(existing.audio_filename);
          }
          audioFilename = targetFilename;
          audioMime = 'audio/wav';
          audioSize = result.size;
          nextDur = result.durationSeconds;
          ttsGeneratedFlag = 1;
        } catch (err) {
          cleanupUploaded();
          const msg =
            err instanceof Error ? err.message : 'Gagal memperbarui suara ringkasan audiobook.';
          res.status(502).json({ error: msg });
          return;
        }
      }

      db.prepare(`
        UPDATE audiobooks
        SET collection_id = ?, title = ?, author_name = ?, narrator = ?, category = ?,
            description = ?, audio_filename = ?, audio_mime = ?, audio_size = ?,
            cover_filename = ?, duration_seconds = ?, publication_status = ?, tts_generated = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextCollectionId,
        nextTitle,
        nextAuthor,
        nextNarrator,
        nextCategory,
        nextDesc,
        audioFilename,
        audioMime,
        audioSize,
        coverFilename,
        nextDur,
        nextStatus,
        ttsGeneratedFlag,
        new Date().toISOString(),
        existing.id
      );

      if (newAudio && existing.audio_filename) {
        removeAudioFileQuietly(existing.audio_filename);
      }
      if (newCover && existing.cover_filename) {
        removeCoverFileQuietly(existing.cover_filename);
      }

      const updated = db
        .prepare(
          `SELECT a.*, c.dc_title AS collection_title
           FROM audiobooks a
           LEFT JOIN collections c ON c.id = a.collection_id
           WHERE a.id = ?`
        )
        .get(existing.id) as AudiobookRow;

      res.json({ audiobook: hydrateAudiobooks([updated])[0] });
    }
  );

  router.post(
    '/admin/audiobooks/:id/regenerate-tts',
    requireAdmin,
    async (req: AuthenticatedRequest, res: Response) => {
      const existing = db.prepare('SELECT * FROM audiobooks WHERE id = ?').get(req.params.id) as
        | AudiobookRow
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
        return;
      }

      const requestedVoice = req.body?.voice;
      const chosenVoice: TtsVoiceName = VALID_TTS_VOICES.has(requestedVoice)
        ? requestedVoice
        : SEEDED_VOICE_BY_ID[existing.id] || 'Charon';

      try {
        await regenerateAudiobookNarrationFile(existing, chosenVoice);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Gagal membuat ulang suara ringkasan audiobook.';
        res.status(502).json({ error: msg });
        return;
      }

      const updated = db
        .prepare(
          `SELECT a.*, c.dc_title AS collection_title
           FROM audiobooks a
           LEFT JOIN collections c ON c.id = a.collection_id
           WHERE a.id = ?`
        )
        .get(existing.id) as AudiobookRow;

      res.json({ audiobook: hydrateAudiobooks([updated])[0] });
    }
  );

  router.patch('/admin/audiobooks/:id/status', requireAdmin, (req: Request, res: Response) => {
    const existing = db.prepare('SELECT id, publication_status FROM audiobooks WHERE id = ?').get(req.params.id) as
      | { id: string; publication_status: 'published' | 'draft' }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }
    const nextStatus =
      req.body?.publication_status === 'draft' || req.body?.publication_status === 'published'
        ? req.body.publication_status
        : existing.publication_status === 'published'
          ? 'draft'
          : 'published';

    db.prepare('UPDATE audiobooks SET publication_status = ?, updated_at = ? WHERE id = ?').run(
      nextStatus,
      new Date().toISOString(),
      existing.id
    );
    res.json({ id: existing.id, publication_status: nextStatus });
  });

  router.delete('/admin/audiobooks/:id', requireAdmin, (req: Request, res: Response) => {
    const existing = db.prepare('SELECT * FROM audiobooks WHERE id = ?').get(req.params.id) as
      | AudiobookRow
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Audiobook tidak ditemukan.' });
      return;
    }
    db.prepare('DELETE FROM audiobooks WHERE id = ?').run(existing.id);
    removeAudioFileQuietly(existing.audio_filename);
    removeCoverFileQuietly(existing.cover_filename);
    res.json({ ok: true });
  });

  router.get('/admin/accessibility', requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
    const settings = getGlobalAccessibilitySettings();

    const byTheme = db
      .prepare('SELECT theme AS key, COUNT(*) AS count FROM user_preferences GROUP BY theme')
      .all() as Array<{ key: string; count: number }>;
    const byColorBlind = db
      .prepare('SELECT color_blind_mode AS key, COUNT(*) AS count FROM user_preferences GROUP BY color_blind_mode')
      .all() as Array<{ key: string; count: number }>;
    const byFontSize = db
      .prepare('SELECT font_size AS key, COUNT(*) AS count FROM user_preferences GROUP BY font_size')
      .all() as Array<{ key: string; count: number }>;

    const totals = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM user_preferences) AS customized_users,
          (SELECT COUNT(*) FROM user_preferences WHERE reduce_motion = 1) AS reduce_motion_users,
          (SELECT COUNT(*) FROM user_preferences WHERE reading_mode = 1) AS reading_mode_users,
          (SELECT COUNT(*) FROM audiobooks WHERE publication_status = 'published') AS published_audiobooks,
          (SELECT COALESCE(SUM(plays_count), 0) FROM audiobooks) AS total_audio_plays`
      )
      .get() as {
      customized_users: number;
      reduce_motion_users: number;
      reading_mode_users: number;
      published_audiobooks: number;
      total_audio_plays: number;
    };

    res.json({
      settings,
      stats: {
        ...totals,
        byTheme,
        byColorBlind,
        byFontSize,
      },
    });
  });

  router.put('/admin/accessibility', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const current = getGlobalAccessibilitySettings();
    const body = req.body ?? {};

    const default_theme = VALID_THEMES.has(body.default_theme)
      ? body.default_theme
      : current.default_theme;
    const default_font_size = VALID_FONT_SIZES.has(body.default_font_size)
      ? body.default_font_size
      : current.default_font_size;
    const default_contrast = VALID_CONTRAST_MODES.has(body.default_contrast)
      ? body.default_contrast
      : current.default_contrast;

    const incomingFeatures =
      body.available_features && typeof body.available_features === 'object'
        ? body.available_features
        : {};
    const available_features = {
      multi_theme:
        typeof incomingFeatures.multi_theme === 'boolean'
          ? incomingFeatures.multi_theme
          : current.available_features.multi_theme,
      color_blind_modes:
        typeof incomingFeatures.color_blind_modes === 'boolean'
          ? incomingFeatures.color_blind_modes
          : current.available_features.color_blind_modes,
      display_customization:
        typeof incomingFeatures.display_customization === 'boolean'
          ? incomingFeatures.display_customization
          : current.available_features.display_customization,
      screen_reader_support:
        typeof incomingFeatures.screen_reader_support === 'boolean'
          ? incomingFeatures.screen_reader_support
          : current.available_features.screen_reader_support,
      read_aloud_tts:
        typeof incomingFeatures.read_aloud_tts === 'boolean'
          ? incomingFeatures.read_aloud_tts
          : current.available_features.read_aloud_tts,
      audio_library:
        typeof incomingFeatures.audio_library === 'boolean'
          ? incomingFeatures.audio_library
          : current.available_features.audio_library,
      keyboard_navigation:
        typeof incomingFeatures.keyboard_navigation === 'boolean'
          ? incomingFeatures.keyboard_navigation
          : current.available_features.keyboard_navigation,
      reading_mode:
        typeof incomingFeatures.reading_mode === 'boolean'
          ? incomingFeatures.reading_mode
          : current.available_features.reading_mode,
      typing_echo:
        typeof incomingFeatures.typing_echo === 'boolean'
          ? incomingFeatures.typing_echo
          : current.available_features.typing_echo,
    };

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE accessibility_settings
      SET default_theme = ?, default_font_size = ?, default_contrast = ?, available_features_json = ?, updated_at = ?
      WHERE id = 1
    `).run(
      default_theme,
      default_font_size,
      default_contrast,
      JSON.stringify(available_features),
      now
    );

    res.json({
      settings: {
        default_theme,
        default_font_size,
        default_contrast,
        available_features,
        updated_at: now,
      },
    });
  });

  // =========================================================================
  // VICCBOT — AI PUSTAKAWAN MULTIBAHASA & BAHASA GAUL
  // =========================================================================
  router.post('/viccbot/chat', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Pesan pertanyaan untuk ViccBot tidak boleh kosong.' });
      return;
    }
    if (message.length > 2000) {
      res.status(400).json({ error: 'Pesan maksimal 2000 karakter.' });
      return;
    }

    const history = Array.isArray(req.body?.history) ? req.body.history : [];

    try {
      const result = await runViccBotChat({
        message,
        history,
        user: req.user
          ? {
              id: req.user.id,
              name: req.user.name,
              role: req.user.role,
              email: req.user.email,
            }
          : null,
      });
      res.json(result);
    } catch (err) {
      console.error('ViccBot chat error:', err);
      const rawStatus =
        (err as { status?: number; code?: number })?.status ??
        (err as { code?: number })?.code ??
        0;
      const rawMsg = err instanceof Error ? err.message : '';
      const lower = rawMsg.toLowerCase();

      if (lower.includes('gemini_api_key belum tersedia')) {
        res.status(500).json({ error: 'Konfigurasi layanan AI belum tersedia di server.' });
        return;
      }
      if (rawStatus === 429 || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
        res.status(429).json({
          error:
            'Layanan ViccBot sedang menerima banyak permintaan. Mohon tunggu sebentar lalu kirim ulang ya.',
        });
        return;
      }
      if (
        rawStatus === 403 ||
        rawStatus === 401 ||
        lower.includes('api_key_invalid') ||
        lower.includes('permission_denied')
      ) {
        res.status(502).json({
          error: 'Akses layanan AI sedang tidak dapat digunakan. Silakan periksa konfigurasi API key.',
        });
        return;
      }
      if (lower.includes('timeout') || lower.includes('timed out') || rawStatus === 504) {
        res.status(504).json({
          error: 'Waktu tunggu balasan ViccBot habis. Silakan kirim ulang pertanyaan Anda.',
        });
        return;
      }
      res.status(502).json({
        error: 'Maaf, ViccBot sedang mengalami kendala sebentar. Silakan kirim ulang pertanyaan Anda.',
      });
    }
  });

  // =========================================================================
  // POP-UP UNIVERSAL APP & YOUTUBE BROWSER HELPERS
  // =========================================================================
  router.get('/popup/youtube', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 160) : '';
    try {
      const result = await searchYouTubeVideos(q);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat daftar video YouTube.';
      res.status(502).json({ error: msg, videos: [] });
    }
  });

  router.get('/popup/inspect', async (req: Request, res: Response) => {
    const url = typeof req.query.url === 'string' ? req.query.url.trim().slice(0, 1000) : '';
    if (!url) {
      res.status(400).json({ error: 'Parameter url wajib diisi.' });
      return;
    }
    try {
      const info = await inspectPopupUrl(url);
      res.json(info);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Alamat web tidak valid atau tidak dapat dijangkau.';
      res.status(400).json({ error: msg });
    }
  });

  app.use('/api', router);
}
