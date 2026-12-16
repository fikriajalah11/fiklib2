import React, { useEffect, useState } from 'react';
import { BookMarked, Download, Eye, Heart, Search, SlidersHorizontal, X } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { Category, CollectionItem, Subject } from '../types/repository';

interface CatalogPageProps {
  initialQuery?: string;
  initialType?: string;
  initialMode?: '' | 'physical' | 'digital';
  initialYear?: string;
  initialSubject?: string;
  onOpenDetail: (id: string) => void;
  onOpenAuth: () => void;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CatalogPage({
  initialQuery = '',
  initialType = '',
  initialMode = '',
  initialYear = '',
  initialSubject = '',
  onOpenDetail,
  onOpenAuth,
}: CatalogPageProps) {
  const { user, apiFetch } = useAuth();
  const { announce } = useAccessibility();
  const [query, setQuery] = useState(initialQuery);
  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [selectedMode, setSelectedMode] = useState<'' | 'physical' | 'digital'>(initialMode);
  const [selectedYear, setSelectedYear] = useState<string>(initialYear);
  const [selectedSubject, setSelectedSubject] = useState<string>(initialSubject);
  const [sortBy, setSortBy] = useState<'latest' | 'popular' | 'title'>('latest');

  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setSelectedType(initialType);
  }, [initialType]);

  useEffect(() => {
    setSelectedMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setSelectedYear(initialYear);
  }, [initialYear]);

  useEffect(() => {
    setSelectedSubject(initialSubject);
  }, [initialSubject]);

  useEffect(() => {
    const loadFilters = async () => {
      try {
        const [catRes, subRes, statsRes] = await Promise.all([
          fetch('/api/categories'),
          fetch('/api/subjects'),
          fetch('/api/stats'),
        ]);
        if (catRes.ok) {
          const cData = await catRes.json();
          setCategories(cData.categories || []);
        }
        if (subRes.ok) {
          const sData = await subRes.json();
          setSubjects(sData.subjects || []);
        }
        if (statsRes.ok) {
          const stData = await statsRes.json();
          setAvailableYears(stData.years || []);
        }
      } catch {
        // ignore
      }
    };
    void loadFilters();
  }, []);

  useEffect(() => {
    let active = true;
    const fetchCatalog = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (selectedType) params.set('type', selectedType);
        if (selectedMode) params.set('mode', selectedMode);
        if (selectedYear) params.set('year', selectedYear);
        if (selectedSubject) params.set('subject', selectedSubject);
        params.set('sort', sortBy);

        const res = await apiFetch(`/api/collections?${params.toString()}`);
        if (res.ok && active) {
          const data = await res.json();
          const list = data.collections || [];
          setCollections(list);
          announce(`Menampilkan ${list.length} koleksi katalog.`);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchCatalog();
    return () => {
      active = false;
    };
  }, [query, selectedType, selectedMode, selectedYear, selectedSubject, sortBy, apiFetch, user?.id, announce]);

  const handleToggleFavorite = async (item: CollectionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      onOpenAuth();
      return;
    }
    const method = item.is_favorite ? 'DELETE' : 'POST';
    const res = await apiFetch(`/api/user/favorites/${encodeURIComponent(item.id)}`, { method });
    if (res.ok) {
      setCollections((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, is_favorite: !c.is_favorite } : c))
      );
      announce(
        item.is_favorite
          ? `${item.dc_title} dihapus dari favorit.`
          : `${item.dc_title} disimpan ke favorit.`
      );
    }
  };

  const handleDownloadPdf = async (item: CollectionItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const res = await apiFetch(`/api/collections/${encodeURIComponent(item.id)}/pdf?download=1`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.pdf_original_name || `${item.id}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setCollections((prev) =>
      prev.map((c) => (c.id === item.id ? { ...c, downloads_count: c.downloads_count + 1 } : c))
    );
    announce(`Mengunduh berkas PDF ${item.dc_title}.`);
  };

  const resetFilters = () => {
    setQuery('');
    setSelectedType('');
    setSelectedMode('');
    setSelectedYear('');
    setSelectedSubject('');
    setSortBy('latest');
    announce('Filter katalog direset.');
  };

  const hasActiveFilter = Boolean(
    query || selectedType || selectedMode || selectedYear || selectedSubject
  );

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] tracking-tight">
            Katalog Koleksi Perpustakaan
          </h1>
          <p className="text-sm text-[var(--fl-ink-muted)] mt-1">
            Cari berdasarkan judul, penulis, tahun terbit, penerbit, subjek, ISBN, atau kategori.
          </p>
        </div>

        {/* Format Mode Segmented Filter */}
        <div className="inline-flex items-center gap-1 p-1 bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-lg self-start">
          {(
            [
              { id: '', label: 'Semua' },
              { id: 'physical', label: 'Koleksi Fisik' },
              { id: 'digital', label: 'Dokumen Digital' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedMode(tab.id)}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap min-h-[38px] ${
                selectedMode === tab.id
                  ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)] font-semibold'
                  : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Multi-Facet Filter Bar */}
      <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 sm:p-5 mb-8 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 relative">
            <Search className="w-4 h-4 text-[var(--fl-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Judul, penulis, tahun, penerbit, subjek, ISBN..."
              aria-label="Cari koleksi"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-muted)] focus:outline-none focus:border-[var(--fl-accent)] focus:bg-[var(--fl-surface)] transition-colors min-h-[42px]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              aria-label="Filter kategori"
              className="w-full px-3 py-2.5 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] focus:outline-none focus:border-[var(--fl-accent)] min-h-[42px]"
            >
              <option value="">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Filter tahun terbit"
              className="w-full px-3 py-2.5 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] focus:outline-none focus:border-[var(--fl-accent)] min-h-[42px]"
            >
              <option value="">Semua Tahun</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              aria-label="Filter subjek"
              className="w-full px-3 py-2.5 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] focus:outline-none focus:border-[var(--fl-accent)] min-h-[42px]"
            >
              <option value="">Semua Subjek</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[var(--fl-border)]">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setSelectedType('')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                selectedType === ''
                  ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]'
                  : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
              }`}
            >
              Semua
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedType(cat.name)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  selectedType === cat.name
                    ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]'
                    : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 text-xs text-[var(--fl-ink-muted)]">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'latest' | 'popular' | 'title')}
                aria-label="Urutkan hasil"
                className="bg-transparent font-medium text-[var(--fl-ink)] focus:outline-none cursor-pointer"
              >
                <option value="latest">Terbaru</option>
                <option value="popular">Terpopuler</option>
                <option value="title">Judul A–Z</option>
              </select>
            </div>
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                Reset
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-[var(--fl-ink-muted)]">
          Menampilkan{' '}
          <span className="font-semibold text-[var(--fl-ink)] tabular-nums">{collections.length}</span>{' '}
          koleksi
        </p>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 animate-pulse space-y-3"
            >
              <div className="h-4 w-48 bg-[var(--fl-surface-alt)] rounded" />
              <div className="h-6 w-3/4 bg-[var(--fl-surface-alt)] rounded" />
              <div className="h-4 w-full bg-[var(--fl-bg)] rounded" />
            </div>
          ))}
        </div>
      ) : collections.length === 0 ? (
        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-semibold text-[var(--fl-ink)]">
            Tidak ada koleksi yang cocok dengan pencarian Anda
          </p>
          <p className="text-sm text-[var(--fl-ink-muted)] max-w-md mx-auto">
            Coba gunakan kata kunci yang lebih umum atau hapus sebagian filter kategori dan tahun.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-2 px-4 py-2.5 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors"
          >
            Tampilkan Semua Koleksi
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {collections.map((item) => {
            const isPhysical = item.collection_mode === 'physical';
            const available = isPhysical && item.is_borrowable && item.stock_available > 0;

            return (
              <article
                key={item.id}
                onClick={() => onOpenDetail(item.id)}
                className="group bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-xl p-5 sm:p-6 transition-colors cursor-pointer"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fl-ink-muted)]">
                      <span className="font-semibold text-[var(--fl-accent-text)]">{item.dc_type}</span>
                      <span aria-hidden="true">·</span>
                      <span>{isPhysical ? 'Koleksi Fisik' : 'Dokumen Digital'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.dc_date}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.isbn || item.dc_identifier}</span>
                    </div>

                    <h2 className="text-lg font-semibold text-[var(--fl-ink)] group-hover:text-[var(--fl-accent-text)] transition-colors leading-snug">
                      {item.dc_title}
                    </h2>

                    <p className="text-xs font-medium text-[var(--fl-ink)]">
                      {item.authors.map((a) => a.name).join(', ') || 'Penulis Institusi'}
                      <span className="text-[var(--fl-ink-subtle)] mx-2">/</span>
                      <span className="text-[var(--fl-ink-muted)] font-normal">{item.dc_publisher}</span>
                    </p>

                    <p className="text-sm text-[var(--fl-ink-muted)] line-clamp-2 leading-relaxed max-w-4xl">
                      {item.dc_description}
                    </p>

                    {isPhysical ? (
                      <p className="text-xs text-[var(--fl-ink-muted)] pt-0.5">
                        Klasifikasi: <span className="font-mono">{item.classification_number || '—'}</span>
                        <span aria-hidden="true"> · </span>
                        Lokasi: {item.shelf_location || 'Rak Perpustakaan Pusat'}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex lg:flex-col items-center lg:items-end justify-between gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[var(--fl-border)]">
                    <div className="flex items-center gap-4 text-xs text-[var(--fl-ink-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1" title="Kunjungan">
                        <Eye className="w-3.5 h-3.5" />
                        {item.views_count}
                      </span>
                      {isPhysical ? (
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${
                            available
                              ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                              : 'bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]'
                          }`}
                        >
                          {!item.is_borrowable
                            ? 'Baca di Tempat'
                            : item.stock_available > 0
                              ? `Tersedia (${item.stock_available}/${item.stock_total})`
                              : 'Stok Dipinjam'}
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-1" title="Unduhan">
                            <Download className="w-3.5 h-3.5" />
                            {item.downloads_count}
                          </span>
                          <span>{formatBytes(item.pdf_size)}</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => handleToggleFavorite(item, e)}
                        aria-label={item.is_favorite ? 'Hapus dari favorit' : 'Simpan ke favorit'}
                        aria-pressed={Boolean(item.is_favorite)}
                        className={`p-2.5 rounded-lg border transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center ${
                          item.is_favorite
                            ? 'border-[var(--fl-accent)] bg-[var(--fl-accent-tint)] text-[var(--fl-accent-text)]'
                            : 'border-[var(--fl-border)] text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                        }`}
                      >
                        <Heart
                          className="w-4 h-4"
                          fill={item.is_favorite ? 'currentColor' : 'none'}
                        />
                      </button>

                      {isPhysical ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDetail(item.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
                        >
                          <BookMarked className="w-3.5 h-3.5" />
                          {available ? 'Pinjam Koleksi' : 'Detail Stok'}
                        </button>
                      ) : item.allow_download ? (
                        <button
                          type="button"
                          onClick={(e) => handleDownloadPdf(item, e)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Unduh PDF
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDetail(item.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Baca Dokumen
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
