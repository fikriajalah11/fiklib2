import { GoogleGenAI } from '@google/genai';
import { getRichCollectionSections } from './collectionContent.ts';
import { db } from './db.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY belum tersedia pada konfigurasi server.');
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 22000,
    },
  });
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const parts: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    const joined = parts.join('').trim();
    if (joined) return joined;
  }
  return '';
}

function isRetryableGeminiError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('econnreset')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${ms}ms`);
      (err as Error & { status?: number }).status = 504;
      reject(err);
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateViccBotReply(
  ai: GoogleGenAI,
  input: string,
  systemInstruction: string
): Promise<string> {
  const attempts: Array<{ model: string; thinkingLevel: 'minimal'; timeoutMs: number }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 14000 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal', timeoutMs: 14000 },
    { model: 'gemini-helium', thinkingLevel: 'minimal', timeoutMs: 18000 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: attempt.model,
          input,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: attempt.thinkingLevel,
          },
          store: false,
        }),
        attempt.timeoutMs,
        attempt.model
      );
      const text = extractInteractionText(
        interaction as {
          output_text?: string;
          steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
        }
      );
      if (text) return text;
      lastError = new Error('Model mengembalikan respons kosong.');
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err) || i === attempts.length - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('ViccBot belum dapat memproses jawaban saat ini.');
}

export interface ViccBotHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface ViccBotReferencedCollection {
  id: string;
  dc_title: string;
  dc_type: string;
  collection_mode: 'physical' | 'digital';
  dc_date: number;
  authors: string[];
  stock_available: number;
  stock_total: number;
  shelf_location: string;
  classification_number: string;
  allow_download: boolean;
}

interface CatalogGroundingRow {
  id: string;
  dc_title: string;
  dc_description: string;
  dc_type: string;
  collection_mode: 'physical' | 'digital';
  dc_date: number;
  dc_publisher: string;
  isbn: string;
  classification_number: string;
  shelf_location: string;
  stock_total: number;
  stock_available: number;
  is_borrowable: number;
  allow_download: number;
  keywords: string;
  loans_count: number;
  downloads_count: number;
  views_count: number;
}

function hydrateCatalogRowForGrounding(row: CatalogGroundingRow) {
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

  const subjects = (
    db
      .prepare(
        `SELECT s.name FROM subjects s
         JOIN collection_subjects cs ON cs.subject_id = s.id
         WHERE cs.collection_id = ?`
      )
      .all(row.id) as { name: string }[]
  ).map((s) => s.name);

  const sections = getRichCollectionSections({
    id: row.id,
    title: row.dc_title,
    docType: row.dc_type,
    description: row.dc_description,
    authors,
    keywords: row.keywords,
  });

  return {
    ...row,
    authors,
    subjects,
    chapterHeadings: sections.map((s) => s.heading),
  };
}

function searchRelevantCollections(message: string) {
  const tokens = message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 6);

  const allRows = db
    .prepare(
      `SELECT id, dc_title, dc_description, dc_type, collection_mode, dc_date, dc_publisher,
              isbn, classification_number, shelf_location, stock_total, stock_available,
              is_borrowable, allow_download, keywords, loans_count, downloads_count, views_count
       FROM collections
       WHERE status = 'published'
       ORDER BY (loans_count * 4 + downloads_count * 2 + views_count) DESC
       LIMIT 40`
    )
    .all() as CatalogGroundingRow[];

  const scored = allRows.map((row) => {
    const hydrated = hydrateCatalogRowForGrounding(row);
    const haystack = [
      row.id,
      row.dc_title,
      row.dc_description,
      row.dc_type,
      row.keywords,
      row.classification_number,
      hydrated.authors.join(' '),
      hydrated.subjects.join(' '),
    ]
      .join(' ')
      .toLowerCase();

    let matchScore = 0;
    for (const tok of tokens) {
      if (haystack.includes(tok)) matchScore += 3;
    }
    const popularityScore = row.loans_count * 0.4 + row.downloads_count * 0.05 + row.views_count * 0.01;
    return { hydrated, totalScore: matchScore * 100 + popularityScore };
  });

  scored.sort((a, b) => b.totalScore - a.totalScore);
  return scored.slice(0, 8).map((s) => s.hydrated);
}

export async function runViccBotChat(params: {
  message: string;
  history?: ViccBotHistoryTurn[];
  user?: { id: string; name: string; role: string; email: string } | null;
}): Promise<{ reply: string; referencedCollections: ViccBotReferencedCollection[] }> {
  const ai = getGeminiClient();

  const relevantCatalog = searchRelevantCollections(params.message);
  const policy = db.prepare('SELECT * FROM loan_settings WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  const site = db.prepare('SELECT * FROM site_settings WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;

  let userLoansSummary = 'Pengguna saat ini belum masuk (tamu).';
  if (params.user) {
    const myLoans = db
      .prepare(
        `SELECT l.id, l.status, l.due_date, c.dc_title, c.id AS collection_id
         FROM loans l
         JOIN collections c ON c.id = l.collection_id
         WHERE l.user_id = ?
         ORDER BY l.created_at DESC
         LIMIT 5`
      )
      .all(params.user.id) as Array<{
      id: string;
      status: string;
      due_date: string | null;
      dc_title: string;
      collection_id: string;
    }>;

    userLoansSummary = `Pengguna login: ${params.user.name} (Peran: ${params.user.role}). Peminjaman terbaru: ${
      myLoans.length > 0
        ? myLoans
            .map(
              (l) =>
                `${l.dc_title} [${l.collection_id}] status=${l.status}${l.due_date ? ` jatuh_tempo=${l.due_date}` : ''}`
            )
            .join('; ')
        : 'belum ada peminjaman aktif.'
    }`;
  }

  const catalogBlock = relevantCatalog
    .map(
      (c) =>
        `- [${c.id}] "${c.dc_title}" (${c.dc_type}, Mode: ${c.collection_mode}, Tahun: ${c.dc_date}) | Penulis: ${c.authors.join(', ') || '-'} | Penerbit: ${c.dc_publisher} | Klasifikasi DDC: ${c.classification_number || '-'} | Rak: ${c.shelf_location || 'Digital PDF'} | Stok fisik: ${c.stock_available}/${c.stock_total} | Akses PDF: Baca Daring (tanpa unduh) | Populer: ${c.loans_count}x dipinjam, ${c.views_count}x dibaca | Abstrak: ${c.dc_description.slice(0, 220)} | Bab: ${c.chapterHeadings.join('; ')}`
    )
    .join('\n');

  const systemInstruction = `Kamu adalah ViccBot, Asisten AI Pustakawan Cerdas untuk Perpustakaan Digital & Sistem Repository FikLib (Fikri Library Repository).

IDENTITAS & KEMAMPUAN BAHASA:
1. Namamu adalah ViccBot. Kamu ramah, sangat cerdas, teliti seperti pustakawan profesional sekaligus hangat dan adaptif.
2. MULTIBAHASA PENUH: Pahami dan balas dalam bahasa apa pun yang dipakai pengguna (Bahasa Indonesia formal/santai, Bahasa Gaul/Slang Indonesia seperti "gue/lo, bro, bestie, spill, gacor, rekomen, kuy, puyeng, gercep, mantul", Bahasa Daerah seperti Jawa/Sunda, English, Arabic, Japanese, Korean, Mandarin, French, Spanish, dll.). Jika pengguna memakai bahasa gaul, tanggapi dengan gaya bahasa gaul yang natural, sopan, asyik, tapi tetap informatif dan akurat. Jika pengguna memakai bahasa akademik/formal/pustakawan, balas secara profesional dan terstruktur.
3. PERAN GANDA (PEMUSTAKA & PUSTAKAWAN):
   - Untuk Pemustaka: bantu cari referensi skripsi/tesis/jurnal/buku, rekomendasikan koleksi populer, jelaskan lokasi rak & stok fisik, cara pinjam/perpanjang/baca PDF daring, cara dengar Audio Library, dan buatkan sitasi (APA/IEEE/BibTeX) atau ringkasan materi.
   - Untuk Pustakawan/Admin: bantu katalogisasi metadata Dublin Core (15 elemen ISO 15836), klasifikasi DDC, verifikasi naskah, manajemen sirkulasi, denda, dan layanan aksesibilitas inklusif.
4. AKURASI DATA FIKLIB (WAJIB PATUH):
   - Hanya sebutkan kode ID koleksi FikLib yang BENAR-BENAR ada di data katalog di bawah ini dengan format [ID] (contoh: [FL-2026-001] atau [BK-2025-101]) saat merekomendasikan koleksi FikLib agar sistem bisa menampilkan kartu akses cepatnya. Jangan mengarang ID koleksi palsu.
   - Jika ditanya topik umum di luar koleksi (misalnya ide riset, metodologi, terjemahan, coding, tips skripsi), jawab dengan cerdas menggunakan pengetahuan luasmu dan hubungkan dengan koleksi FikLib yang relevan bila ada.

INFO PERPUSTAKAAN FIKLIB SAAT INI:
- Nama & Jam Layanan: ${site?.site_name || 'FikLib'} · ${site?.operating_hours || 'Senin–Jumat 08.00–16.30 WIB'} · Lokasi: ${site?.library_address || 'Gedung Perpustakaan Pusat'} · Email: ${site?.library_email || 'perpustakaan@fiklib.ac.id'}
- Kebijakan Peminjaman: Maksimal ${policy?.max_books_per_user ?? 3} buku/anggota, durasi ${policy?.loan_duration_days ?? 7} hari, perpanjangan maks ${policy?.max_extensions ?? 2}x (+${policy?.extension_duration_days ?? 5} hari), masa tenggang ${policy?.late_grace_days ?? 1} hari, denda Rp${policy?.fine_per_day ?? 2000}/hari.
- Fitur FikLib: Katalog Fisik & Digital (koleksi & buku dapat dibaca pratinjau PDF secara daring, fitur unduh dinonaktifkan), Audio Library (bisa membacakan abstrak maupun isi koleksi lengkap), Aksesibilitas Inklusif (suara ketik huruf, baca layar, tema ramah disleksia/buta warna), dan Ruang Fokus (Latar Belakang & Pop-up YouTube/Aplikasi).
- Status Pengguna Saat Ini: ${userLoansSummary}

KATALOG FIKLIB TERKINI YANG RELEVAN:
${catalogBlock}

Jawab ringkas, jelas, terstruktur rapi, tidak bertele-tele, dan langsung menjawab inti pertanyaan pengguna.`;

  const sanitizedHistory = (params.history || [])
    .filter(
      (t) =>
        t &&
        (t.role === 'user' || t.role === 'assistant') &&
        typeof t.text === 'string' &&
        t.text.trim().length > 0
    )
    .slice(-10);

  const historyTranscript =
    sanitizedHistory.length > 0
      ? `Riwayat percakapan sebelumnya:\n${sanitizedHistory
          .map((t) => `${t.role === 'user' ? 'Pengguna' : 'ViccBot'}: ${t.text.trim()}`)
          .join('\n')}\n\nPesan terbaru pengguna:\n${params.message.trim()}`
      : params.message.trim();

  const reply = await generateViccBotReply(ai, historyTranscript, systemInstruction);

  // Extract any referenced real collection IDs from reply OR top matches if reply mentions them
  const referencedIds = new Set<string>();
  for (const col of relevantCatalog) {
    if (reply.includes(col.id)) {
      referencedIds.add(col.id);
    }
  }

  const referencedCollections: ViccBotReferencedCollection[] = relevantCatalog
    .filter((c) => referencedIds.has(c.id))
    .slice(0, 4)
    .map((c) => ({
      id: c.id,
      dc_title: c.dc_title,
      dc_type: c.dc_type,
      collection_mode: c.collection_mode,
      dc_date: c.dc_date,
      authors: c.authors,
      stock_available: c.stock_available,
      stock_total: c.stock_total,
      shelf_location: c.shelf_location,
      classification_number: c.classification_number,
      allow_download: false,
    }));

  return { reply, referencedCollections };
}
