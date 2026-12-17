import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { AUDIO_STORAGE_DIR, DB_PATH, STORAGE_DIR, ensureStorageDirectories } from './config.ts';
import { ensurePdfExistsCheck } from './collectionContent.ts';
import { writeSampleAudioWavFile } from './audioGenerator.ts';
import { writeSamplePdfFile } from './pdfGenerator.ts';

ensureStorageDirectories();

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'user')) DEFAULT 'user',
      affiliation TEXT DEFAULT 'Universitas FikLib',
      department TEXT DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('active', 'suspended')) DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      default_mode TEXT NOT NULL CHECK(default_mode IN ('physical', 'digital')) DEFAULT 'digital',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS authors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT DEFAULT '',
      affiliation TEXT NOT NULL DEFAULT 'Universitas FikLib',
      orcid TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      dc_title TEXT NOT NULL,
      dc_description TEXT NOT NULL,
      dc_type TEXT NOT NULL,
      dc_date INTEGER NOT NULL,
      dc_date_full TEXT NOT NULL,
      dc_publisher TEXT NOT NULL DEFAULT 'Fikri Library Press',
      dc_identifier TEXT NOT NULL,
      dc_language TEXT NOT NULL DEFAULT 'id',
      dc_rights TEXT NOT NULL DEFAULT 'Open Access (CC BY-NC-SA 4.0)',
      dc_format TEXT NOT NULL DEFAULT 'application/pdf',
      dc_source TEXT DEFAULT '',
      dc_coverage TEXT DEFAULT 'Indonesia',
      dc_relation TEXT DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('pending', 'published', 'rejected')) DEFAULT 'pending',
      verification_note TEXT DEFAULT '',
      pdf_filename TEXT DEFAULT '',
      pdf_original_name TEXT DEFAULT '',
      pdf_size INTEGER NOT NULL DEFAULT 0,
      downloads_count INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      submitted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS collection_authors (
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
      author_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (collection_id, author_id)
    );

    CREATE TABLE IF NOT EXISTS collection_subjects (
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      PRIMARY KEY (collection_id, subject_id)
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, collection_id)
    );

    CREATE TABLE IF NOT EXISTS download_history (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      downloaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loan_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      max_books_per_user INTEGER NOT NULL DEFAULT 3,
      loan_duration_days INTEGER NOT NULL DEFAULT 7,
      max_extensions INTEGER NOT NULL DEFAULT 2,
      extension_duration_days INTEGER NOT NULL DEFAULT 5,
      late_grace_days INTEGER NOT NULL DEFAULT 1,
      fine_enabled INTEGER NOT NULL DEFAULT 1,
      fine_per_day INTEGER NOT NULL DEFAULT 2000,
      allow_borrow_with_active_loan INTEGER NOT NULL DEFAULT 1,
      allow_overdue_user_borrow INTEGER NOT NULL DEFAULT 0,
      require_admin_approval INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE RESTRICT,
      request_date TEXT NOT NULL,
      loan_date TEXT,
      due_date TEXT,
      returned_date TEXT,
      duration_days INTEGER NOT NULL DEFAULT 7,
      extensions_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN (
        'Menunggu Persetujuan',
        'Disetujui',
        'Ditolak',
        'Sedang Dipinjam',
        'Menunggu Pengembalian',
        'Dikembalikan',
        'Terlambat',
        'Dibatalkan'
      )) DEFAULT 'Menunggu Persetujuan',
      notes TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loan_items (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS loan_extensions (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_days INTEGER NOT NULL,
      previous_due_date TEXT NOT NULL,
      new_due_date TEXT,
      status TEXT NOT NULL CHECK(status IN ('Menunggu', 'Disetujui', 'Ditolak')) DEFAULT 'Menunggu',
      reason TEXT DEFAULT '',
      admin_note TEXT DEFAULT '',
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS returns (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL UNIQUE REFERENCES loans(id) ON DELETE CASCADE,
      collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE RESTRICT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      returned_at TEXT NOT NULL,
      book_condition TEXT NOT NULL CHECK(book_condition IN ('Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang')) DEFAULT 'Baik',
      late_days INTEGER NOT NULL DEFAULT 0,
      fine_amount INTEGER NOT NULL DEFAULT 0,
      condition_note TEXT DEFAULT '',
      processed_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      loan_id TEXT REFERENCES loans(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      site_name TEXT NOT NULL DEFAULT 'FikLib',
      site_tagline TEXT NOT NULL DEFAULT 'Digital Institutional Repository & Library System',
      library_address TEXT NOT NULL DEFAULT 'Gedung Perpustakaan Pusat Lt. 2, Jl. Akademika Raya No. 14, Bandung',
      library_email TEXT NOT NULL DEFAULT 'perpustakaan@fiklib.ac.id',
      library_phone TEXT NOT NULL DEFAULT '(022) 8841-2900',
      operating_hours TEXT NOT NULL DEFAULT 'Senin – Jumat, 08.00 – 16.30 WIB',
      about_text TEXT NOT NULL DEFAULT 'FikLib (Fikri Library Repository) mengelola koleksi karya ilmiah digital dan layanan sirkulasi buku fisik sivitas akademika dengan standar metadata Dublin Core.',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      theme TEXT NOT NULL DEFAULT 'default',
      color_blind_mode TEXT NOT NULL DEFAULT 'none',
      font_size TEXT NOT NULL DEFAULT 'normal',
      font_family TEXT NOT NULL DEFAULT 'poppins',
      line_spacing TEXT NOT NULL DEFAULT 'normal',
      letter_spacing TEXT NOT NULL DEFAULT 'normal',
      zoom_level INTEGER NOT NULL DEFAULT 100,
      contrast_mode TEXT NOT NULL DEFAULT 'normal',
      reduce_motion INTEGER NOT NULL DEFAULT 0,
      reading_mode INTEGER NOT NULL DEFAULT 0,
      screen_reader_hints INTEGER NOT NULL DEFAULT 1,
      typing_echo INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accessibility_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      default_theme TEXT NOT NULL DEFAULT 'default',
      default_font_size TEXT NOT NULL DEFAULT 'normal',
      default_contrast TEXT NOT NULL DEFAULT 'normal',
      available_features_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audiobooks (
      id TEXT PRIMARY KEY,
      collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      narrator TEXT NOT NULL DEFAULT 'Tim Narator FikLib',
      category TEXT NOT NULL DEFAULT 'Buku',
      description TEXT NOT NULL DEFAULT '',
      audio_filename TEXT NOT NULL DEFAULT '',
      audio_mime TEXT NOT NULL DEFAULT 'audio/mpeg',
      audio_size INTEGER NOT NULL DEFAULT 0,
      cover_filename TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      publication_status TEXT NOT NULL CHECK(publication_status IN ('published', 'draft')) DEFAULT 'published',
      plays_count INTEGER NOT NULL DEFAULT 0,
      tts_generated INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audiobook_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      audiobook_id TEXT NOT NULL REFERENCES audiobooks(id) ON DELETE CASCADE,
      playback_position INTEGER NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      last_played_at TEXT NOT NULL,
      UNIQUE (user_id, audiobook_id)
    );

    CREATE TABLE IF NOT EXISTS audiobook_favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      audiobook_id TEXT NOT NULL REFERENCES audiobooks(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, audiobook_id)
    );
  `);

  // Safe non-destructive migrations for existing collections & users tables
  addColumnIfMissing('users', 'member_number', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'collection_mode', "TEXT NOT NULL DEFAULT 'digital'");
  addColumnIfMissing('collections', 'category_id', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'isbn', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'classification_number', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'shelf_location', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'stock_total', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('collections', 'stock_available', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('collections', 'is_borrowable', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('collections', 'allow_download', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('collections', 'cover_url', "TEXT DEFAULT ''");
  addColumnIfMissing('collections', 'loans_count', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('user_preferences', 'typing_echo', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('audiobooks', 'tts_generated', 'INTEGER NOT NULL DEFAULT 0');

  // Drop legacy CHECK(dc_type IN (...)) constraint if present on an existing SQLite DB
  const colTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'collections'")
    .get() as { sql?: string } | undefined;
  if (colTableRow?.sql && colTableRow.sql.includes('CHECK(dc_type IN')) {
    db.pragma('foreign_keys = OFF');
    const rebuildTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE collections_new (
          id TEXT PRIMARY KEY,
          category_id TEXT DEFAULT '',
          collection_mode TEXT NOT NULL DEFAULT 'digital',
          dc_title TEXT NOT NULL,
          dc_description TEXT NOT NULL,
          dc_type TEXT NOT NULL,
          dc_date INTEGER NOT NULL,
          dc_date_full TEXT NOT NULL,
          dc_publisher TEXT NOT NULL DEFAULT 'Fikri Library Press',
          dc_identifier TEXT NOT NULL,
          dc_language TEXT NOT NULL DEFAULT 'id',
          dc_rights TEXT NOT NULL DEFAULT 'Open Access (CC BY-NC-SA 4.0)',
          dc_format TEXT NOT NULL DEFAULT 'application/pdf',
          dc_source TEXT DEFAULT '',
          dc_coverage TEXT DEFAULT 'Indonesia',
          dc_relation TEXT DEFAULT '',
          isbn TEXT DEFAULT '',
          classification_number TEXT DEFAULT '',
          shelf_location TEXT DEFAULT '',
          stock_total INTEGER NOT NULL DEFAULT 0,
          stock_available INTEGER NOT NULL DEFAULT 0,
          is_borrowable INTEGER NOT NULL DEFAULT 0,
          allow_download INTEGER NOT NULL DEFAULT 1,
          cover_url TEXT DEFAULT '',
          keywords TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL CHECK(status IN ('pending', 'published', 'rejected')) DEFAULT 'pending',
          verification_note TEXT DEFAULT '',
          pdf_filename TEXT DEFAULT '',
          pdf_original_name TEXT DEFAULT '',
          pdf_size INTEGER NOT NULL DEFAULT 0,
          downloads_count INTEGER NOT NULL DEFAULT 0,
          views_count INTEGER NOT NULL DEFAULT 0,
          loans_count INTEGER NOT NULL DEFAULT 0,
          submitted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        INSERT INTO collections_new (
          id, category_id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
          dc_publisher, dc_identifier, dc_language, dc_rights, dc_format, dc_source, dc_coverage, dc_relation,
          isbn, classification_number, shelf_location, stock_total, stock_available, is_borrowable, allow_download,
          cover_url, keywords, status, verification_note, pdf_filename, pdf_original_name, pdf_size,
          downloads_count, views_count, loans_count, submitted_by, verified_by, created_at, updated_at
        )
        SELECT
          id, category_id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
          dc_publisher, dc_identifier, dc_language, dc_rights, dc_format, dc_source, dc_coverage, dc_relation,
          isbn, classification_number, shelf_location, stock_total, stock_available, is_borrowable, allow_download,
          cover_url, keywords, status, verification_note, pdf_filename, pdf_original_name, pdf_size,
          downloads_count, views_count, loans_count, submitted_by, verified_by, created_at, updated_at
        FROM collections;

        DROP TABLE collections;
        ALTER TABLE collections_new RENAME TO collections;
      `);
    });
    rebuildTx();
    db.pragma('foreign_keys = ON');
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_collections_status_date ON collections(status, dc_date DESC);
    CREATE INDEX IF NOT EXISTS idx_collections_type ON collections(dc_type);
    CREATE INDEX IF NOT EXISTS idx_collections_mode ON collections(collection_mode);
    CREATE INDEX IF NOT EXISTS idx_collections_downloads ON collections(downloads_count DESC);
    CREATE INDEX IF NOT EXISTS idx_loans_user ON loans(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_download_history_user ON download_history(user_id, downloaded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audiobooks_status ON audiobooks(publication_status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audiobook_history_user ON audiobook_history(user_id, last_played_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audiobook_favorites_user ON audiobook_favorites(user_id, created_at DESC);
  `);

  seedDefaultsAndSamples();
}

function seedDefaultsAndSamples(): void {
  const now = new Date().toISOString();

  // Seed default loan settings if absent
  db.prepare(`
    INSERT OR IGNORE INTO loan_settings (
      id, max_books_per_user, loan_duration_days, max_extensions,
      extension_duration_days, late_grace_days, fine_enabled, fine_per_day,
      allow_borrow_with_active_loan, allow_overdue_user_borrow, require_admin_approval, updated_at
    ) VALUES (1, 3, 7, 2, 5, 1, 1, 2000, 1, 0, 1, ?)
  `).run(now);

  // Seed default site settings if absent
  db.prepare(`
    INSERT OR IGNORE INTO site_settings (
      id, site_name, site_tagline, library_address, library_email, library_phone, operating_hours, about_text, updated_at
    ) VALUES (
      1,
      'FikLib',
      'Digital Institutional Repository & Modern Library System',
      'Gedung Perpustakaan Pusat Lt. 2, Jl. Akademika Raya No. 14, Bandung',
      'perpustakaan@fiklib.ac.id',
      '(022) 8841-2900',
      'Senin – Jumat, 08.00 – 16.30 WIB',
      'FikLib (Fikri Library Repository) memadukan repositori karya ilmiah digital berstandar Dublin Core dengan sistem sirkulasi peminjaman buku fisik perpustakaan modern.',
      ?
    )
  `).run(now);

  // Seed categories (all 8 requested categories + Dokumen Akademik)
  const categories = [
    { id: 'cat-skripsi', name: 'Skripsi', slug: 'skripsi', default_mode: 'digital', description: 'Tugas akhir program sarjana dari seluruh fakultas.' },
    { id: 'cat-tesis', name: 'Tesis', slug: 'tesis', default_mode: 'digital', description: 'Karya penelitian program magister dan pascasarjana.' },
    { id: 'cat-disertasi', name: 'Disertasi', slug: 'disertasi', default_mode: 'digital', description: 'Riset doktoral orisinal dan kontribusi keilmuan.' },
    { id: 'cat-jurnal', name: 'Jurnal', slug: 'jurnal', default_mode: 'digital', description: 'Terbitan berkala ilmiah terakreditasi institusional.' },
    { id: 'cat-buku', name: 'Buku', slug: 'buku', default_mode: 'physical', description: 'Koleksi buku teks dan monograf cetak yang tersedia untuk peminjaman fisik.' },
    { id: 'cat-ebook', name: 'E-book', slug: 'ebook', default_mode: 'digital', description: 'Buku elektronik akademik yang dapat dibaca dan diunduh langsung.' },
    { id: 'cat-artikel', name: 'Artikel Ilmiah', slug: 'artikel-ilmiah', default_mode: 'digital', description: 'Makalah konferensi, prosiding, dan kajian ilmiah.' },
    { id: 'cat-laporan', name: 'Laporan Penelitian', slug: 'laporan-penelitian', default_mode: 'digital', description: 'Luaran hibah riset dosen dan pusat studi.' },
    { id: 'cat-dokumen', name: 'Dokumen Akademik', slug: 'dokumen-akademik', default_mode: 'digital', description: 'Pedoman kebijakan dan naskah resmi institusional.' },
  ];

  const insertCat = db.prepare(
    'INSERT OR IGNORE INTO categories (id, name, slug, description, default_mode, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const cat of categories) {
    insertCat.run(cat.id, cat.name, cat.slug, cat.description, cat.default_mode, now);
  }

  // Seed subjects & authors if empty
  const subjectCount = (db.prepare('SELECT COUNT(*) AS count FROM subjects').get() as { count: number }).count;
  if (subjectCount === 0) {
    const subjects = [
      { id: 'sub-ti', name: 'Teknik Informatika & Kecerdasan Buatan', code: 'DDC-004', description: 'Algoritma, pembelajaran mesin, sistem terdistribusi, dan keamanan siber.' },
      { id: 'sub-si', name: 'Sistem Informasi & Arsip Digital', code: 'DDC-025', description: 'Manajemen pengetahuan, preservasi digital, dan metadata institusional.' },
      { id: 'sub-ek', name: 'Ekonomi Pembangunan & Keuangan Syariah', code: 'DDC-330', description: 'Kebijakan fiskal, ekonomi digital, dan keuangan berkelanjutan.' },
      { id: 'sub-hk', name: 'Hukum Tata Negara & Kebijakan Publik', code: 'DDC-342', description: 'Regulasi digital, tata kelola pemerintahan, dan hukum konstitusi.' },
      { id: 'sub-ar', name: 'Arsitektur & Perencanaan Wilayah', code: 'DDC-720', description: 'Desain bangunan hijau, urbanisme berkelanjutan, dan arsitektur tropis.' },
      { id: 'sub-kd', name: 'Kesehatan Masyarakat & Epidemiologi', code: 'DDC-614', description: 'Informatika kesehatan, ketahanan pangan, dan studi epidemiologi.' },
    ];
    const insertSub = db.prepare('INSERT OR IGNORE INTO subjects (id, name, code, description, created_at) VALUES (?, ?, ?, ?, ?)');
    for (const s of subjects) insertSub.run(s.id, s.name, s.code, s.description, now);
  }

  const authorCount = (db.prepare('SELECT COUNT(*) AS count FROM authors').get() as { count: number }).count;
  if (authorCount === 0) {
    const authors = [
      { id: 'auth-1', name: 'Dr. Ahmad Fikri Pratama, M.Kom.', email: 'ahmad.fikri@fiklib.ac.id', affiliation: 'Fakultas Ilmu Komputer, Universitas FikLib', orcid: '0000-0002-1825-0097', bio: 'Peneliti utama di bidang pemrosesan bahasa alami dan preservasi arsip digital.' },
      { id: 'auth-2', name: 'Nadia Kusuma Wardani, S.T., M.Sc.', email: 'nadia.wardani@fiklib.ac.id', affiliation: 'Departemen Teknik Elektro & Informatika', orcid: '0000-0003-4412-8831', bio: 'Fokus riset pada jaringan sensor nirkabel dan komputasi tepi hemat energi.' },
      { id: 'auth-3', name: 'Prof. Dr. Hendra Wijaya, M.E.', email: 'hendra.wijaya@fiklib.ac.id', affiliation: 'Fakultas Ekonomi dan Bisnis', orcid: '0000-0001-7645-2219', bio: 'Guru besar ekonomi makro dan transformasi keuangan digital UMKM.' },
      { id: 'auth-4', name: 'Rizky Maulana Hidayat', email: 'rizky.maulana@student.fiklib.ac.id', affiliation: 'Program Studi Teknik Informatika', orcid: '', bio: 'Mahasiswa tingkat akhir dengan fokus penelitian visi komputer medis.' },
      { id: 'auth-5', name: 'Siti Rahmawati Putri, M.Ars.', email: 'siti.rahmawati@fiklib.ac.id', affiliation: 'Fakultas Teknik Sipil dan Perencanaan', orcid: '0000-0002-9104-5520', bio: 'Arsitek dan peneliti desain pasif bangunan kampus ramah iklim tropis.' },
      { id: 'auth-6', name: 'Dr. Bagus Santoso, S.H., M.H.', email: 'bagus.santoso@fiklib.ac.id', affiliation: 'Fakultas Hukum', orcid: '0000-0004-1102-3391', bio: 'Peneliti tata kelola perlindungan data pribadi dan kedaulatan digital.' },
      { id: 'auth-7', name: 'Alya Nabila Salsabila', email: 'alya.salsabila@student.fiklib.ac.id', affiliation: 'Program Studi Kesehatan Masyarakat', orcid: '', bio: 'Peneliti muda sistem surveilans penyakit berbasis geospasial.' },
    ];
    const insertAuth = db.prepare('INSERT OR IGNORE INTO authors (id, name, email, affiliation, orcid, bio, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const a of authors) insertAuth.run(a.id, a.name, a.email, a.affiliation, a.orcid, a.bio, now);
  }

  // Ensure existing collections get proper category_id / classification / cover_url defaults
  db.prepare(`
    UPDATE collections
    SET classification_number = COALESCE(NULLIF(classification_number, ''), '004.678 FIK')
    WHERE classification_number = ''
  `).run();

  const existingCount = (db.prepare('SELECT COUNT(*) AS count FROM collections').get() as { count: number }).count;
  if (existingCount === 0) {
    seedInitialDigitalCollections(now);
  }

  // Seed physical borrowable books + E-book if no physical books exist yet
  const physicalCount = (
    db.prepare("SELECT COUNT(*) AS count FROM collections WHERE collection_mode = 'physical'").get() as {
      count: number;
    }
  ).count;

  if (physicalCount === 0) {
    seedPhysicalBooksAndEbooks(now);
  }

  // Seed default global accessibility settings
  const defaultFeaturesJson = JSON.stringify({
    multi_theme: true,
    color_blind_modes: true,
    display_customization: true,
    screen_reader_support: true,
    read_aloud_tts: true,
    audio_library: true,
    keyboard_navigation: true,
    reading_mode: true,
    typing_echo: true,
  });
  db.prepare(`
    INSERT OR IGNORE INTO accessibility_settings (
      id, default_theme, default_font_size, default_contrast, available_features_json, updated_at
    ) VALUES (1, 'default', 'normal', 'normal', ?, ?)
  `).run(defaultFeaturesJson, now);

  // Seed initial real playable sample audiobooks linked to FikLib collections if empty
  const audiobookCount = (
    db.prepare('SELECT COUNT(*) AS count FROM audiobooks').get() as { count: number }
  ).count;

  if (audiobookCount === 0) {
    const sampleAudiobooks = [
      {
        id: 'ab-001',
        collection_id: 'FL-2026-001',
        title: 'Ringkasan Audio: Arsitektur Pencarian Semantik Berbasis Transformer',
        author_name: 'Dr. Ahmad Fikri Pratama, M.Kom.',
        narrator: 'Raka Mahendra (Studio Audio FikLib)',
        category: 'Disertasi',
        description:
          'Rekaman ringkasan bab pendahuluan dan metodologi temu balik informasi akademik berbasis model transformer untuk mempermudah akses auditori peneliti.',
        audio_filename: 'ab-001-pencarian-semantik.wav',
        duration_seconds: 22,
        baseFreq: 261.63,
        plays_count: 64,
      },
      {
        id: 'ab-002',
        collection_id: 'BK-2025-101',
        title: 'Pengantar Audio: Algoritma dan Struktur Data Modern Edisi Lengkap',
        author_name: 'Dr. Ahmad Fikri Pratama, M.Kom.',
        narrator: 'Nadia Kusuma (Tim Inklusi FikLib)',
        category: 'Buku',
        description:
          'Materi pengantar auditori mengenai kompleksitas asimtotik, pohon pencarian seimbang, dan representasi graf untuk mahasiswa tunanetra dan pembelajar auditori.',
        audio_filename: 'ab-002-algoritma-modern.wav',
        duration_seconds: 26,
        baseFreq: 293.66,
        plays_count: 92,
      },
      {
        id: 'ab-003',
        collection_id: 'EB-2026-201',
        title: 'Audiobook Bab 1: Metodologi Penelitian Hukum & Perlindungan Data Pribadi',
        author_name: 'Dr. Bagus Santoso, S.H., M.H.',
        narrator: 'Bagas Prakoso (Studio Audio FikLib)',
        category: 'E-book',
        description:
          'Narasi Bab 1 membahas kerangka regulasi pelindungan data pribadi, pendekatan normatif-empiris, serta etika pengelolaan data penelitian digital.',
        audio_filename: 'ab-003-hukum-data.wav',
        duration_seconds: 24,
        baseFreq: 329.63,
        plays_count: 47,
      },
    ];

    const insertAb = db.prepare(`
      INSERT OR IGNORE INTO audiobooks (
        id, collection_id, title, author_name, narrator, category, description,
        audio_filename, audio_mime, audio_size, cover_filename, cover_url,
        duration_seconds, publication_status, plays_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'audio/wav', ?, '', '', ?, 'published', ?, ?, ?)
    `);

    for (const item of sampleAudiobooks) {
      const colExists = db
        .prepare('SELECT id FROM collections WHERE id = ?')
        .get(item.collection_id) as { id: string } | undefined;
      const filePath = path.join(AUDIO_STORAGE_DIR, item.audio_filename);
      const { size, durationSeconds } = writeSampleAudioWavFile(
        filePath,
        item.duration_seconds,
        item.baseFreq
      );
      insertAb.run(
        item.id,
        colExists ? item.collection_id : null,
        item.title,
        item.author_name,
        item.narrator,
        item.category,
        item.description,
        item.audio_filename,
        size,
        durationSeconds,
        item.plays_count,
        now,
        now
      );
    }
  }

  ensureSeededCollectionPdfs(now);
}

const SEEDED_COLLECTION_IDS = new Set([
  'FL-2026-001',
  'FL-2026-002',
  'FL-2025-003',
  'FL-2025-004',
  'FL-2026-005',
  'FL-2024-006',
  'FL-2026-007',
  'BK-2025-101',
  'BK-2025-102',
  'BK-2024-103',
  'BK-2024-104',
  'EB-2026-201',
]);

function ensureSeededCollectionPdfs(now: string): void {
  const rows = db
    .prepare(
      `SELECT id, dc_title, dc_description, dc_type, dc_date, dc_publisher, dc_identifier,
              classification_number, shelf_location, keywords, pdf_filename, pdf_original_name, pdf_size, allow_download
       FROM collections`
    )
    .all() as Array<{
    id: string;
    dc_title: string;
    dc_description: string;
    dc_type: string;
    dc_date: number;
    dc_publisher: string;
    dc_identifier: string;
    classification_number: string;
    shelf_location: string;
    keywords: string;
    pdf_filename: string;
    pdf_original_name: string;
    pdf_size: number;
    allow_download: number;
  }>;

  const getAuthors = db.prepare(
    `SELECT a.name FROM authors a
     JOIN collection_authors ca ON ca.author_id = a.id
     WHERE ca.collection_id = ?
     ORDER BY ca.author_order ASC`
  );
  const updateCol = db.prepare(
    `UPDATE collections
     SET pdf_filename = ?, pdf_original_name = ?, pdf_size = ?, allow_download = 1, updated_at = ?
     WHERE id = ?`
  );

  for (const row of rows) {
    if (!SEEDED_COLLECTION_IDS.has(row.id)) continue;

    const targetFilename = row.pdf_filename || `${row.id.toLowerCase()}.pdf`;
    const targetPath = path.join(STORAGE_DIR, targetFilename);
    const currentSize = fs.existsSync(targetPath) ? fs.statSync(targetPath).size : 0;
    const isValid = ensurePdfExistsCheck(targetPath);

    // Upgrade legacy 1-page seeded PDFs (< 2300 bytes) or missing physical book PDFs to full multi-page PDFs
    if (!isValid || currentSize < 2300 || !row.pdf_filename || !row.allow_download) {
      const authors = (getAuthors.all(row.id) as { name: string }[]).map((a) => a.name);
      const newSize = writeSamplePdfFile(targetPath, {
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
      const origName =
        row.pdf_original_name ||
        `${row.id}_${row.dc_type.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`;
      updateCol.run(targetFilename, origName, newSize, now, row.id);
    }
  }
}

function seedInitialDigitalCollections(now: string): void {
  const digitalDemos = [
    {
      id: 'FL-2026-001',
      dc_title: 'Arsitektur Pencarian Semantik Berbasis Transformer untuk Repository Karya Ilmiah Perguruan Tinggi',
      dc_description: 'Penelitian ini merancang mesin temu balik informasi akademik berbahasa Indonesia menggunakan model embedding multibahasa dan pengindeksan hibrida BM25-vektor. Evaluasi pada 12.400 korpus abstrak skripsi dan tesis menunjukkan peningkatan Mean Reciprocal Rank sebesar 28,4%.',
      dc_type: 'Disertasi',
      category_id: 'cat-disertasi',
      dc_date: 2026,
      dc_date_full: '2026-10-14',
      dc_publisher: 'Pascasarjana Universitas FikLib',
      dc_identifier: 'oai:fiklib.ac.id:FL-2026-001',
      isbn: '978-623-8801-14-2',
      classification_number: '004.67 PRA a',
      dc_source: 'Program Doktor Ilmu Komputer',
      keywords: 'pencarian semantik, institutional repository, NLP Indonesia, Dublin Core',
      status: 'published',
      downloads_count: 428,
      views_count: 1340,
      authorIds: ['auth-1'],
      subjectIds: ['sub-ti', 'sub-si'],
      created_at: '2026-10-14T08:00:00.000Z',
    },
    {
      id: 'FL-2026-002',
      dc_title: 'Deteksi Dini Retinopati Diabetik Menggunakan Vision Transformer Ringan pada Citra Fundus Portabel',
      dc_description: 'Skripsi ini mengoptimalkan arsitektur MobileViT untuk klasifikasi lima tingkat keparahan retinopati diabetik pada perangkat klinis berdaya rendah dengan akurasi validasi silang 94,2%.',
      dc_type: 'Skripsi',
      category_id: 'cat-skripsi',
      dc_date: 2026,
      dc_date_full: '2026-09-21',
      dc_publisher: 'Fakultas Ilmu Komputer Universitas FikLib',
      dc_identifier: 'oai:fiklib.ac.id:FL-2026-002',
      isbn: '',
      classification_number: '006.37 HID d',
      dc_source: 'Program Sarjana Teknik Informatika',
      keywords: 'vision transformer, retinopati diabetik, deep learning, citra medis',
      status: 'published',
      downloads_count: 386,
      views_count: 1105,
      authorIds: ['auth-4', 'auth-1'],
      subjectIds: ['sub-ti', 'sub-kd'],
      created_at: '2026-09-21T09:30:00.000Z',
    },
    {
      id: 'FL-2025-003',
      dc_title: 'Transformasi Digital Pembiayaan Mikro Syariah dan Ketahanan Likuiditas UMKM Pasca-Pandemi',
      dc_description: 'Artikel jurnal ini menganalisis data panel 340 koperasi dan lembaga keuangan mikro syariah selama periode 2021–2025.',
      dc_type: 'Jurnal',
      category_id: 'cat-jurnal',
      dc_date: 2025,
      dc_date_full: '2025-11-08',
      dc_publisher: 'Jurnal Ekonomi & Kebijakan FikLib, Vol. 14 No. 2',
      dc_identifier: 'doi:10.5281/fiklib.2025.003',
      isbn: 'ISSN 2541-9920',
      classification_number: '332.1 WIJ t',
      dc_source: 'Jurnal Ekonomi & Kebijakan FikLib',
      keywords: 'keuangan syariah, UMKM, digitalisasi, pembiayaan mikro',
      status: 'published',
      downloads_count: 512,
      views_count: 1680,
      authorIds: ['auth-3'],
      subjectIds: ['sub-ek'],
      created_at: '2025-11-08T10:15:00.000Z',
    },
    {
      id: 'FL-2025-004',
      dc_title: 'Evaluasi Kinerja Termal Fasad Kisi Kayu dan Ventilasi Silang pada Gedung Perpustakaan Tropis Lembap',
      dc_description: 'Tesis ini mengevaluasi simulasi dinamika fluida komputasional (CFD) dan pengukuran lapangan suhu operatif di tiga gedung perpustakaan universitas.',
      dc_type: 'Tesis',
      category_id: 'cat-tesis',
      dc_date: 2025,
      dc_date_full: '2025-08-19',
      dc_publisher: 'Magister Arsitektur Universitas FikLib',
      dc_identifier: 'oai:fiklib.ac.id:FL-2025-004',
      isbn: '',
      classification_number: '727.8 PUT e',
      dc_source: 'Program Magister Arsitektur',
      keywords: 'arsitektur tropis, efisiensi energi, ventilasi silang',
      status: 'published',
      downloads_count: 274,
      views_count: 890,
      authorIds: ['auth-5'],
      subjectIds: ['sub-ar'],
      created_at: '2025-08-19T07:45:00.000Z',
    },
    {
      id: 'FL-2026-005',
      dc_title: 'Perlindungan Data Pribadi Akademik dan Kepatuhan OAI-PMH dalam Ekosistem Open Science Nasional',
      dc_description: 'Laporan penelitian hukum dan tata kelola informasi terkait anonimisasi data responden penelitian medis dan sosial di perguruan tinggi.',
      dc_type: 'Laporan Penelitian',
      category_id: 'cat-laporan',
      dc_date: 2026,
      dc_date_full: '2026-06-12',
      dc_publisher: 'Lembaga Penelitian & Pengabdian FikLib',
      dc_identifier: 'oai:fiklib.ac.id:FL-2026-005',
      isbn: '',
      classification_number: '342.08 SAN p',
      dc_source: 'Hibah Riset Fundamental LPPM',
      keywords: 'perlindungan data pribadi, open science, OAI-PMH',
      status: 'published',
      downloads_count: 319,
      views_count: 950,
      authorIds: ['auth-6', 'auth-1'],
      subjectIds: ['sub-hk', 'sub-si'],
      created_at: '2026-06-12T11:00:00.000Z',
    },
    {
      id: 'FL-2024-006',
      dc_title: 'Pedoman Standar Metadata Dublin Core dan Preservasi Digital Berjangka Panjang FikLib',
      dc_description: 'Dokumen akademik resmi yang memuat kebijakan kurasi koleksi, skema 15 elemen Dublin Core wajib, dan konvensi preservasi.',
      dc_type: 'Dokumen Akademik',
      category_id: 'cat-dokumen',
      dc_date: 2024,
      dc_date_full: '2024-03-04',
      dc_publisher: 'UPT Perpustakaan Pusat Universitas FikLib',
      dc_identifier: 'oai:fiklib.ac.id:FL-2024-006',
      isbn: '',
      classification_number: '025.3 FIK p',
      dc_source: 'SK Rektor No. 118/UN-FL/2024',
      keywords: 'kebijakan repository, Dublin Core, PDF/A, pedoman perpustakaan',
      status: 'published',
      downloads_count: 465,
      views_count: 1520,
      authorIds: ['auth-1', 'auth-2'],
      subjectIds: ['sub-si'],
      created_at: '2024-03-04T09:00:00.000Z',
    },
    {
      id: 'FL-2026-007',
      dc_title: 'Optimasi Penjadwalan Komputasi Tepi untuk Pemantauan Kualitas Udara Kampus Secara Real-Time',
      dc_description: 'Artikel ilmiah yang mengusulkan algoritma penjadwalan tugas adaptif pada node sensor LoRaWAN di lingkungan kampus.',
      dc_type: 'Artikel Ilmiah',
      category_id: 'cat-artikel',
      dc_date: 2026,
      dc_date_full: '2026-11-28',
      dc_publisher: 'Prosiding Seminar Nasional Teknologi Terapan',
      dc_identifier: 'oai:fiklib.ac.id:FL-2026-007',
      isbn: 'ISSN 2715-4402',
      classification_number: '004.6 WAR o',
      dc_source: 'Departemen Teknik Elektro & Informatika',
      keywords: 'edge computing, LoRaWAN, kualitas udara, IoT kampus',
      status: 'published',
      downloads_count: 142,
      views_count: 410,
      authorIds: ['auth-2'],
      subjectIds: ['sub-ti'],
      created_at: '2026-11-28T14:20:00.000Z',
    },
  ];

  const insertCol = db.prepare(`
    INSERT OR IGNORE INTO collections (
      id, category_id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
      dc_publisher, dc_identifier, dc_language, dc_rights, dc_format, dc_source, dc_coverage, dc_relation,
      isbn, classification_number, shelf_location, stock_total, stock_available, is_borrowable, allow_download,
      cover_url, keywords, status, verification_note, pdf_filename, pdf_original_name, pdf_size,
      downloads_count, views_count, loans_count, created_at, updated_at
    ) VALUES (?, ?, 'digital', ?, ?, ?, ?, ?, ?, ?, 'id', 'Open Access (CC BY-NC-SA 4.0)', 'application/pdf', ?, 'Indonesia', ?, ?, ?, '', 0, 0, 0, 1, '', ?, ?, 'Terverifikasi Kurator', ?, ?, ?, ?, ?, 0, ?, ?)
  `);
  const linkAuthor = db.prepare('INSERT OR IGNORE INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, ?)');
  const linkSubject = db.prepare('INSERT OR IGNORE INTO collection_subjects (collection_id, subject_id) VALUES (?, ?)');

  for (const item of digitalDemos) {
    const filename = `${item.id.toLowerCase()}.pdf`;
    const filePath = path.join(STORAGE_DIR, filename);
    const authorNames = item.authorIds.map((aid) => `Peneliti (${aid})`);
    const fileSize = writeSamplePdfFile(filePath, {
      id: item.id,
      title: item.dc_title,
      authors: authorNames,
      docType: item.dc_type,
      year: item.dc_date,
      publisher: item.dc_publisher,
      abstract: item.dc_description,
      identifier: item.dc_identifier,
    });

    insertCol.run(
      item.id,
      item.category_id,
      item.dc_title,
      item.dc_description,
      item.dc_type,
      item.dc_date,
      item.dc_date_full,
      item.dc_publisher,
      item.dc_identifier,
      item.dc_source,
      item.isbn,
      item.isbn,
      item.classification_number,
      item.keywords,
      item.status,
      filename,
      `${item.id}_${item.dc_type.replace(/\s+/g, '_')}.pdf`,
      fileSize,
      item.downloads_count,
      item.views_count,
      item.created_at,
      now
    );

    item.authorIds.forEach((aid, idx) => linkAuthor.run(item.id, aid, idx));
    item.subjectIds.forEach((sid) => linkSubject.run(item.id, sid));
  }
}

function seedPhysicalBooksAndEbooks(now: string): void {
  const books = [
    {
      id: 'BK-2025-101',
      category_id: 'cat-buku',
      collection_mode: 'physical',
      dc_title: 'Arsitektur Sistem Informasi Perpustakaan Modern & Standar Katalogisasi',
      dc_description: 'Buku referensi komprehensif mengenai perancangan katalog perpustakaan berbasis Dublin Core, MARC21, manajemen sirkulasi koleksi cetak, dan preservasi pengetahuan institusional.',
      dc_type: 'Buku',
      dc_date: 2025,
      dc_date_full: '2025-05-12',
      dc_publisher: 'Penerbit Akademika FikLib',
      dc_identifier: 'ISBN 978-623-5102-11-9',
      isbn: '978-623-5102-11-9',
      classification_number: '025.3 PRA a',
      shelf_location: 'Rak A-04 · Lantai 2 Sayap Timur',
      stock_total: 5,
      stock_available: 4,
      is_borrowable: 1,
      allow_download: 0,
      cover_url: '/src/assets/images/book_cover_minimal_1797382712059.jpg',
      keywords: 'perpustakaan modern, katalogisasi, manajemen koleksi, Dublin Core',
      loans_count: 19,
      views_count: 540,
      authorIds: ['auth-1'],
      subjectIds: ['sub-si'],
    },
    {
      id: 'BK-2025-102',
      category_id: 'cat-buku',
      collection_mode: 'physical',
      dc_title: 'Pengantar Pembelajaran Mesin Terapan dan Analisis Data Akademik',
      dc_description: 'Membahas konsep dasar regresi, klasifikasi, jaringan saraf tiruan, serta studi kasus implementasi Python untuk penelitian mahasiswa teknik informatika dan sains data.',
      dc_type: 'Buku',
      dc_date: 2025,
      dc_date_full: '2025-02-18',
      dc_publisher: 'Fikri Library Press',
      dc_identifier: 'ISBN 978-623-5102-34-8',
      isbn: '978-623-5102-34-8',
      classification_number: '006.31 WAR p',
      shelf_location: 'Rak B-12 · Lantai 2 Koleksi Sains & Teknologi',
      stock_total: 4,
      stock_available: 3,
      is_borrowable: 1,
      allow_download: 0,
      cover_url: '',
      keywords: 'machine learning, sains data, Python, algoritma',
      loans_count: 27,
      views_count: 720,
      authorIds: ['auth-2', 'auth-1'],
      subjectIds: ['sub-ti'],
    },
    {
      id: 'BK-2024-103',
      category_id: 'cat-buku',
      collection_mode: 'physical',
      dc_title: 'Ekonomi Kelembagaan dan Transformasi Keuangan Syariah di Asia Tenggara',
      dc_description: 'Kajian mendalam tentang tata kelola lembaga keuangan mikro, instrumen fiskal berkelanjutan, serta peran digitalisasi pembiayaan terhadap pertumbuhan UMKM.',
      dc_type: 'Buku',
      dc_date: 2024,
      dc_date_full: '2024-09-09',
      dc_publisher: 'Balai Pustaka Ekonomi Universitas',
      dc_identifier: 'ISBN 978-602-4419-88-1',
      isbn: '978-602-4419-88-1',
      classification_number: '330.95 WIJ e',
      shelf_location: 'Rak C-07 · Lantai 3 Koleksi Ekonomi & Sosial',
      stock_total: 3,
      stock_available: 3,
      is_borrowable: 1,
      allow_download: 0,
      cover_url: '',
      keywords: 'ekonomi kelembagaan, keuangan syariah, UMKM, kebijakan fiskal',
      loans_count: 14,
      views_count: 410,
      authorIds: ['auth-3'],
      subjectIds: ['sub-ek'],
    },
    {
      id: 'BK-2024-104',
      category_id: 'cat-buku',
      collection_mode: 'physical',
      dc_title: 'Desain Arsitektur Tropis Berkelanjutan: Prinsip Pencahayaan dan Penghawaan Alami',
      dc_description: 'Panduan praktis perencanaan bangunan publik dan perpustakaan kampus di wilayah beriklim tropis lembap dengan pendekatan efisiensi energi pasif.',
      dc_type: 'Buku',
      dc_date: 2024,
      dc_date_full: '2024-06-25',
      dc_publisher: 'Fikri Library Press',
      dc_identifier: 'ISBN 978-623-5102-09-6',
      isbn: '978-623-5102-09-6',
      classification_number: '720.47 PUT d',
      shelf_location: 'Rak D-02 · Lantai 3 Koleksi Arsitektur',
      stock_total: 2,
      stock_available: 0,
      is_borrowable: 1,
      allow_download: 0,
      cover_url: '',
      keywords: 'arsitektur tropis, desain pasif, bangunan hijau',
      loans_count: 11,
      views_count: 305,
      authorIds: ['auth-5'],
      subjectIds: ['sub-ar'],
    },
    {
      id: 'EB-2026-201',
      category_id: 'cat-ebook',
      collection_mode: 'digital',
      dc_title: 'Panduan Praktis Metodologi Penelitian Hukum dan Regulasi Perlindungan Data',
      dc_description: 'E-book akses terbuka untuk mahasiswa dan peneliti hukum mengenai teknik analisis normatif, studi kasus kepatuhan data pribadi, dan etika riset digital.',
      dc_type: 'E-book',
      dc_date: 2026,
      dc_date_full: '2026-04-15',
      dc_publisher: 'Fakultas Hukum Universitas FikLib',
      dc_identifier: 'ISBN 978-623-9910-05-4',
      isbn: '978-623-9910-05-4',
      classification_number: '340.07 SAN p',
      shelf_location: '',
      stock_total: 0,
      stock_available: 0,
      is_borrowable: 0,
      allow_download: 1,
      cover_url: '',
      keywords: 'e-book hukum, metodologi penelitian, perlindungan data',
      loans_count: 0,
      views_count: 680,
      authorIds: ['auth-6'],
      subjectIds: ['sub-hk'],
    },
  ];

  const insertBook = db.prepare(`
    INSERT OR IGNORE INTO collections (
      id, category_id, collection_mode, dc_title, dc_description, dc_type, dc_date, dc_date_full,
      dc_publisher, dc_identifier, dc_language, dc_rights, dc_format, dc_source, dc_coverage, dc_relation,
      isbn, classification_number, shelf_location, stock_total, stock_available, is_borrowable, allow_download,
      cover_url, keywords, status, verification_note, pdf_filename, pdf_original_name, pdf_size,
      downloads_count, views_count, loans_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'id', 'Hak Cipta Perpustakaan FikLib', ?, 'Koleksi Perpustakaan Pusat', 'Indonesia', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 'Koleksi Terverifikasi', ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const linkAuthor = db.prepare('INSERT OR IGNORE INTO collection_authors (collection_id, author_id, author_order) VALUES (?, ?, ?)');
  const linkSubject = db.prepare('INSERT OR IGNORE INTO collection_subjects (collection_id, subject_id) VALUES (?, ?)');

  for (const b of books) {
    let pdfFilename = `${b.id.toLowerCase()}.pdf`;
    let pdfOrig = `${b.id}_${b.dc_type.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`;
    const authorNames = b.authorIds.map((aid) => {
      const a = db.prepare('SELECT name FROM authors WHERE id = ?').get(aid) as
        | { name: string }
        | undefined;
      return a?.name || 'Tim Penulis FikLib';
    });
    const pdfSize = writeSamplePdfFile(path.join(STORAGE_DIR, pdfFilename), {
      id: b.id,
      title: b.dc_title,
      authors: authorNames,
      docType: b.dc_type,
      year: b.dc_date,
      publisher: b.dc_publisher,
      abstract: b.dc_description,
      identifier: b.dc_identifier,
      keywords: b.keywords,
      classificationNumber: b.classification_number,
      shelfLocation: b.shelf_location,
    });

    insertBook.run(
      b.id,
      b.category_id,
      b.collection_mode,
      b.dc_title,
      b.dc_description,
      b.dc_type,
      b.dc_date,
      b.dc_date_full,
      b.dc_publisher,
      b.dc_identifier,
      b.collection_mode === 'physical' ? 'Cetak / Hardcover + Edisi PDF' : 'application/pdf',
      b.isbn,
      b.isbn,
      b.classification_number,
      b.shelf_location,
      b.stock_total,
      b.stock_available,
      b.is_borrowable,
      1,
      b.cover_url,
      b.keywords,
      pdfFilename,
      pdfOrig,
      pdfSize,
      b.collection_mode === 'digital' ? 218 : 64,
      b.views_count,
      b.loans_count,
      b.dc_date_full + 'T08:00:00.000Z',
      now
    );

    b.authorIds.forEach((aid, idx) => linkAuthor.run(b.id, aid, idx));
    b.subjectIds.forEach((sid) => linkSubject.run(b.id, sid));
  }
}
