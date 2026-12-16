import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarClock,
  Download,
  FileText,
  Headphones,
  Search,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type {
  AppView,
  Category,
  CollectionItem,
  LoanPolicy,
  RepositoryStats,
  SiteSettings,
} from '../types/repository';
import { formatBytes } from './CatalogPage';

interface HomePageProps {
  siteSettings: SiteSettings | null;
  onSearch: (query: string, type?: string, mode?: '' | 'physical' | 'digital') => void;
  onSelectType: (type: string) => void;
  onOpenDetail: (id: string) => void;
  onNavigate: (view: AppView) => void;
}

export function HomePage({
  siteSettings,
  onSearch,
  onSelectType,
  onOpenDetail,
  onNavigate,
}: HomePageProps) {
  const { apiFetch } = useAuth();
  const { globalSettings } = useAccessibility();
  const [searchInput, setSearchInput] = useState('');
  const [searchType, setSearchType] = useState('');
  const [stats, setStats] = useState<RepositoryStats | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [policy, setPolicy] = useState<LoanPolicy | null>(null);
  const [latestCollections, setLatestCollections] = useState<CollectionItem[]>([]);
  const [popularCollections, setPopularCollections] = useState<CollectionItem[]>([]);
  const [heroImgError, setHeroImgError] = useState(false);
  const [aboutImgError, setAboutImgError] = useState(false);

  useEffect(() => {
    let active = true;
    const loadHomeData = async () => {
      try {
        const [statsRes, catRes, polRes, latestRes, popularRes] = await Promise.all([
          fetch('/api/stats'),
          fetch('/api/categories'),
          fetch('/api/loan-policy'),
          apiFetch('/api/collections?sort=latest&limit=5'),
          apiFetch('/api/collections?sort=popular&limit=5'),
        ]);
        if (!active) return;
        if (statsRes.ok) setStats(await statsRes.json());
        if (catRes.ok) {
          const cData = await catRes.json();
          setCategories(cData.categories || []);
        }
        if (polRes.ok) {
          const pData = await polRes.json();
          setPolicy(pData.policy || null);
        }
        if (latestRes.ok) {
          const lData = await latestRes.json();
          setLatestCollections(lData.collections || []);
        }
        if (popularRes.ok) {
          const popData = await popularRes.json();
          setPopularCollections(popData.collections || []);
        }
      } catch {
        // ignore
      }
    };
    void loadHomeData();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(searchInput.trim(), searchType, '');
  };

  return (
    <div className="bg-[var(--fl-bg)] text-[var(--fl-ink)]">
      {/* 1. HERO SECTION */}
      <section className="relative bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] overflow-hidden border-b border-[var(--fl-border)]">
        {!heroImgError ? (
          <img
            src="/src/assets/images/hero_warm_library_1797382708461.jpg"
            alt="Ruang baca modern Perpustakaan FikLib"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="fl-decorative absolute inset-0 w-full h-full object-cover opacity-15"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="fl-decorative absolute inset-0 bg-gradient-to-b from-[var(--fl-bg)]/80 via-[var(--fl-bg)]/70 to-[var(--fl-surface-alt)]/90"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-18 lg:pt-20 lg:pb-22">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold tracking-wide text-[var(--fl-accent-text)]">
              {siteSettings?.site_name || 'FikLib'} ·{' '}
              {siteSettings?.site_tagline ||
                'Digital Institutional Repository & Library Management'}
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[var(--fl-ink)] leading-tight">
              Digital Institutional Repository & Layanan Perpustakaan
            </h1>
            <p className="text-base sm:text-lg text-[var(--fl-ink-muted)] leading-relaxed max-w-2xl">
              Temukan karya ilmiah digital berstandar Dublin Core, dengarkan Audio Library inklusif,
              serta ajukan peminjaman koleksi buku fisik dalam satu platform terpadu.
            </p>
          </div>

          {/* 2. SEARCH BAR */}
          <form
            onSubmit={handleSubmitSearch}
            className="mt-9 max-w-4xl bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-2 flex flex-col md:flex-row items-stretch md:items-center gap-2"
          >
            <div className="flex-1 flex items-center gap-3 px-3">
              <Search className="w-5 h-5 text-[var(--fl-ink-muted)] shrink-0" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari judul, penulis, tahun, penerbit, subjek, atau ISBN..."
                aria-label="Cari koleksi perpustakaan"
                className="w-full py-2.5 text-sm bg-transparent text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-muted)] focus:outline-none min-h-[42px]"
              />
            </div>

            <div className="md:border-l border-[var(--fl-border)] md:pl-2">
              <select
                value={searchType}
                onChange={(e) => setSearchType(e.target.value)}
                aria-label="Pilih kategori koleksi"
                className="w-full md:w-44 px-3 py-2.5 text-sm text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] md:bg-[var(--fl-surface)] rounded-lg focus:outline-none min-h-[42px]"
              >
                <option value="">Semua Kategori</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="px-6 py-3 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Telusuri Katalog
            </button>
          </form>

          {/* 3. STATISTIK KOLEKSI & PEMINJAMAN */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl">
            <div className="bg-[var(--fl-surface)]/95 border border-[var(--fl-border)] rounded-xl px-5 py-4">
              <p className="text-xs font-medium text-[var(--fl-accent-text)]">Total Koleksi Terbit</p>
              <p className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] mt-1 tabular-nums">
                {stats ? stats.totalCollections.toLocaleString('id-ID') : '—'}
              </p>
            </div>
            <div className="bg-[var(--fl-surface)]/95 border border-[var(--fl-border)] rounded-xl px-5 py-4">
              <p className="text-xs font-medium text-[var(--fl-accent-text)]">Koleksi Buku Fisik</p>
              <p className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] mt-1 tabular-nums">
                {stats ? stats.totalPhysicalBooks.toLocaleString('id-ID') : '—'}
              </p>
            </div>
            <div className="bg-[var(--fl-surface)]/95 border border-[var(--fl-border)] rounded-xl px-5 py-4">
              <p className="text-xs font-medium text-[var(--fl-accent-text)]">Penulis & Peneliti</p>
              <p className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] mt-1 tabular-nums">
                {stats ? stats.totalAuthors.toLocaleString('id-ID') : '—'}
              </p>
            </div>
            <div className="bg-[var(--fl-surface)]/95 border border-[var(--fl-border)] rounded-xl px-5 py-4">
              <p className="text-xs font-medium text-[var(--fl-accent-text)]">Peminjaman & Unduhan</p>
              <p className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] mt-1 tabular-nums">
                {stats ? (stats.totalLoans + stats.totalDownloads).toLocaleString('id-ID') : '—'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. KATEGORI KOLEKSI */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold text-[var(--fl-ink)] tracking-tight">Kategori Koleksi</h2>
            <p className="text-sm text-[var(--fl-ink-muted)] mt-1">
              Jelajahi koleksi fisik perpustakaan maupun karya ilmiah digital berdasarkan jenisnya.
            </p>
          </div>
          <div className="flex items-center gap-4">
            {globalSettings.available_features.audio_library ? (
              <button
                type="button"
                onClick={() => onNavigate('audio')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] whitespace-nowrap"
              >
                <Headphones className="w-4 h-4" />
                Audio Library
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] whitespace-nowrap"
            >
              Lihat Semua Katalog
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectType(cat.name)}
              className="group text-left bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-xl p-5 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--fl-accent-text)] tabular-nums">
                  {cat.collection_count ?? 0} Koleksi ·{' '}
                  {cat.default_mode === 'physical' ? 'Fisik' : 'Digital'}
                </span>
                <ArrowRight className="w-4 h-4 text-[var(--fl-ink-subtle)] group-hover:text-[var(--fl-accent-text)] transition-colors" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--fl-ink)] group-hover:text-[var(--fl-accent-text)] transition-colors">
                  {cat.name}
                </h3>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-1 leading-relaxed">
                  {cat.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 5. KOLEKSI TERBARU & KOLEKSI POPULER */}
      <section className="bg-[var(--fl-surface-alt)] border-y border-[var(--fl-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            {/* Koleksi Terbaru */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-end justify-between border-b border-[var(--fl-border)] pb-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[var(--fl-ink)] tracking-tight">
                    Koleksi Terbaru
                  </h2>
                  <p className="text-sm text-[var(--fl-ink-muted)] mt-0.5">
                    Publikasi ilmiah dan buku terbaru yang tersedia di FikLib.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('catalog')}
                  className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] whitespace-nowrap"
                >
                  Selengkapnya
                </button>
              </div>

              <div className="divide-y divide-[var(--fl-border)] bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-xl px-6">
                {latestCollections.map((item) => (
                  <article
                    key={item.id}
                    onClick={() => onOpenDetail(item.id)}
                    className="py-5 cursor-pointer group space-y-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fl-ink-muted)]">
                      <span className="font-semibold text-[var(--fl-accent-text)]">{item.dc_type}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.collection_mode === 'physical' ? 'Koleksi Fisik' : 'Dokumen Digital'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.dc_date}</span>
                      {item.collection_mode === 'physical' ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Stok {item.stock_available}/{item.stock_total}
                          </span>
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(item.pdf_size)}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-[var(--fl-ink)] group-hover:text-[var(--fl-accent-text)] transition-colors leading-snug">
                      {item.dc_title}
                    </h3>
                    <p className="text-xs text-[var(--fl-ink-muted)]">
                      {item.authors.map((a) => a.name).join(', ') || 'Penulis Institusi'}
                    </p>
                    <p className="text-sm text-[var(--fl-ink-muted)] line-clamp-2 leading-relaxed">
                      {item.dc_description}
                    </p>
                  </article>
                ))}
              </div>
            </div>

            {/* Koleksi Populer */}
            <div className="lg:col-span-5 space-y-6">
              <div className="flex items-end justify-between border-b border-[var(--fl-border)] pb-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[var(--fl-ink)] tracking-tight">
                    Koleksi Populer
                  </h2>
                  <p className="text-sm text-[var(--fl-ink-muted)] mt-0.5">
                    Karya dengan tingkat peminjaman dan unduhan tertinggi.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {popularCollections.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenDetail(item.id)}
                    className="w-full text-left bg-[var(--fl-bg)] hover:bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-xl p-4 transition-colors flex items-start gap-4"
                  >
                    <span className="text-lg font-bold text-[var(--fl-ink-subtle)] tabular-nums shrink-0 w-6 pt-0.5">
                      0{idx + 1}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-[var(--fl-ink-muted)]">
                        <span className="font-medium text-[var(--fl-accent-text)]">{item.dc_type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{item.dc_date}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-[var(--fl-ink)] leading-snug line-clamp-2">
                        {item.dc_title}
                      </h3>
                      <div className="flex items-center justify-between pt-1 text-xs text-[var(--fl-ink-muted)]">
                        <span className="truncate pr-2">
                          {item.authors[0]?.name || 'Penulis Institusi'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--fl-ink)] tabular-nums shrink-0">
                          {item.collection_mode === 'physical' ? (
                            <>
                              <BookMarked className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" />
                              {item.loans_count}x dipinjam
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" />
                              {item.downloads_count} unduhan
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. LAYANAN PEMINJAMAN KOLEKSI */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
              Sirkulasi Perpustakaan
            </p>
            <h2 className="text-2xl font-bold text-[var(--fl-ink)] tracking-tight">
              Layanan Peminjaman Buku Fisik Terintegrasi
            </h2>
            <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
              Anggota terdaftar dapat meminjam koleksi buku cetak langsung melalui katalog, memantau
              sisa waktu peminjaman, mengajukan perpanjangan masa pinjam, dan menerima notifikasi
              status secara otomatis.
            </p>
            {policy ? (
              <div className="flex flex-wrap gap-6 pt-2 text-xs text-[var(--fl-ink)]">
                <div>
                  <span className="text-[var(--fl-ink-muted)] block">Maksimal Pinjaman</span>
                  <span className="font-semibold tabular-nums">
                    {policy.max_books_per_user} Buku / Pengguna
                  </span>
                </div>
                <div>
                  <span className="text-[var(--fl-ink-muted)] block">Durasi Peminjaman</span>
                  <span className="font-semibold tabular-nums">
                    {policy.loan_duration_days} Hari
                  </span>
                </div>
                <div>
                  <span className="text-[var(--fl-ink-muted)] block">Perpanjangan Maksimal</span>
                  <span className="font-semibold tabular-nums">
                    {policy.max_extensions}x ({policy.extension_duration_days} hari)
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onSearch('', '', 'physical')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
            >
              <BookMarked className="w-4 h-4" />
              Cari Buku Dapat Dipinjam
            </button>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] rounded-lg transition-colors whitespace-nowrap min-h-[44px]"
            >
              <CalendarClock className="w-4 h-4 text-[var(--fl-accent-text)]" />
              Aturan Layanan Peminjaman
            </button>
          </div>
        </div>
      </section>

      {/* 7. TENTANG PERPUSTAKAAN */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 rounded-xl overflow-hidden border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] min-h-[280px]">
            {!aboutImgError ? (
              <img
                src="/src/assets/images/about_warm_archive_1797382710901.jpg"
                alt="Meja studi dan arsip perpustakaan FikLib"
                referrerPolicy="no-referrer"
                onError={() => setAboutImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-[var(--fl-ink)]">
                <BookOpen className="w-10 h-10 text-[var(--fl-accent-text)] mb-3" />
                <p className="text-sm font-semibold">Arsip Digital & Cetak FikLib</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
              Tentang Perpustakaan
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] tracking-tight leading-snug">
              Preservasi Karya Ilmiah & Sirkulasi Koleksi Modern
            </h2>
            <p className="text-sm sm:text-base text-[var(--fl-ink-muted)] leading-relaxed">
              {siteSettings?.about_text ||
                'FikLib mengelola koleksi karya ilmiah digital berstandar Dublin Core sekaligus menyediakan layanan peminjaman buku cetak terintegrasi bagi mahasiswa, dosen, dan peneliti.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="border border-[var(--fl-border)] bg-[var(--fl-surface)] rounded-xl p-4 space-y-1">
                <FileText className="w-5 h-5 text-[var(--fl-accent-text)] mb-1" />
                <h3 className="text-sm font-semibold text-[var(--fl-ink)]">Standar Dublin Core</h3>
                <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                  Seluruh metadata karya digital mengikuti standar ISO 15836 untuk sitasi dan
                  penelusuran akurat.
                </p>
              </div>
              <div className="border border-[var(--fl-border)] bg-[var(--fl-surface)] rounded-xl p-4 space-y-1">
                <BookOpen className="w-5 h-5 text-[var(--fl-accent-text)] mb-1" />
                <h3 className="text-sm font-semibold text-[var(--fl-ink)]">Koleksi Fisik & Digital</h3>
                <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                  Pemisahan tegas antara buku fisik di rak yang dapat dipinjam dengan dokumen digital
                  untuk dibaca atau diunduh.
                </p>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors min-h-[44px]"
              >
                Profil Lengkap Perpustakaan
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
