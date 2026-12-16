import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Headphones,
  Heart,
  Pause,
  Play,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { AudiobookItem } from '../types/repository';
import { formatBytes } from './CatalogPage';
import { formatAudioTime } from './GlobalAudioBar';

interface AudioLibraryPageProps {
  onOpenDetail: (collectionId: string) => void;
  onOpenAuth: () => void;
}

export function AudioLibraryPage({ onOpenDetail, onOpenAuth }: AudioLibraryPageProps) {
  const { user, apiFetch } = useAuth();
  const {
    globalSettings,
    activeAudiobook,
    isPlayingAudio,
    audioCurrentTime,
    playAudiobook,
    announce,
    setIsPanelOpen,
  } = useAccessibility();

  const [audiobooks, setAudiobooks] = useState<AudiobookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const loadAudiobooks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (selectedCategory) params.set('category', selectedCategory);
      const res = await apiFetch(`/api/audiobooks?${params.toString()}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Gagal memuat daftar audiobook.');
        return;
      }
      const data = await res.json();
      const list: AudiobookItem[] = data.audiobooks || [];
      setAudiobooks(list);
      announce(`Menampilkan ${list.length} koleksi audiobook.`);
    } catch {
      setError('Terjadi gangguan jaringan saat memuat Audio Library.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, query, selectedCategory, announce]);

  useEffect(() => {
    void loadAudiobooks();
  }, [loadAudiobooks, user?.id]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    audiobooks.forEach((item) => {
      if (item.category) set.add(item.category);
    });
    return Array.from(set);
  }, [audiobooks]);

  const visibleItems = useMemo(() => {
    if (!onlyFavorites) return audiobooks;
    return audiobooks.filter((item) => item.is_favorite);
  }, [audiobooks, onlyFavorites]);

  const handleToggleFavorite = async (item: AudiobookItem) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const method = item.is_favorite ? 'DELETE' : 'POST';
    const res = await apiFetch(`/api/user/audiobook-favorites/${encodeURIComponent(item.id)}`, {
      method,
    });
    if (res.ok) {
      const nextFav = !item.is_favorite;
      setAudiobooks((prev) =>
        prev.map((ab) => (ab.id === item.id ? { ...ab, is_favorite: nextFav } : ab))
      );
      announce(
        nextFav
          ? `${item.title} ditambahkan ke audiobook favorit.`
          : `${item.title} dihapus dari audiobook favorit.`
      );
    }
  };

  if (!globalSettings.available_features.audio_library) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] flex items-center justify-center mx-auto">
          <Headphones className="w-6 h-6 text-[var(--fl-ink-muted)]" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-[var(--fl-ink)]">
          Audio Library Sedang Dinonaktifkan
        </h1>
        <p className="text-sm text-[var(--fl-ink-muted)] max-w-md mx-auto">
          Administrator perpustakaan saat ini menonaktifkan layanan Audio Library. Silakan hubungi
          petugas atau gunakan fitur Read Aloud pada panel Aksesibilitas.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="audio-library-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
            Koleksi Audio Inklusif
          </p>
          <h1
            id="audio-library-heading"
            className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] tracking-tight"
          >
            Audio Library &amp; Audiobook FikLib
          </h1>
          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
            Dengarkan rekaman audiobook ringkasan karya ilmiah dan buku akademik yang dapat diputar
            lintas halaman, dilengkapi kecepatan putar yang dapat diatur dan penyimpanan posisi
            terakhir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsPanelOpen(true)}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)] transition-colors"
          >
            <Volume2 className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
            Atur Pembacaan &amp; Tema
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search
              className="w-4 h-4 text-[var(--fl-ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul audiobook, penulis, narator, atau deskripsi..."
              aria-label="Cari audiobook"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-subtle)]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter kategori audiobook"
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
            >
              <option value="">Semua Kategori</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyFavorites((prev) => !prev)}
              aria-pressed={onlyFavorites}
              className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                onlyFavorites
                  ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                  : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
              }`}
            >
              <Heart className="w-4 h-4" fill={onlyFavorites ? 'currentColor' : 'none'} aria-hidden="true" />
              Favorit Saya
            </button>

            {(query || selectedCategory || onlyFavorites) ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('');
                  setOnlyFavorites(false);
                }}
                aria-label="Reset filter audiobook"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="p-4 rounded-xl border bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)] text-sm"
        >
          {error}
        </div>
      ) : null}

      {/* List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 animate-pulse space-y-4"
            >
              <div className="h-40 bg-[var(--fl-surface-alt)] rounded-lg" />
              <div className="h-5 w-3/4 bg-[var(--fl-surface-alt)] rounded" />
              <div className="h-4 w-1/2 bg-[var(--fl-surface-alt)] rounded" />
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-12 text-center space-y-3">
          <Headphones className="w-8 h-8 text-[var(--fl-ink-subtle)] mx-auto" aria-hidden="true" />
          <p className="text-base font-semibold text-[var(--fl-ink)]">
            {onlyFavorites
              ? 'Belum ada audiobook di daftar favorit Anda'
              : 'Tidak ada audiobook yang cocok dengan pencarian'}
          </p>
          <p className="text-sm text-[var(--fl-ink-muted)] max-w-md mx-auto">
            Coba ubah kata kunci pencarian atau tampilkan seluruh koleksi audiobook.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {visibleItems.map((item) => {
            const isCurrent = activeAudiobook?.id === item.id;
            const isPlayingThis = isCurrent && isPlayingAudio;
            const currentPos = isCurrent ? audioCurrentTime : item.playback_position || 0;
            const duration = item.duration_seconds || 1;
            const progressPct = Math.min(100, Math.round((currentPos / duration) * 100));

            return (
              <article
                key={item.id}
                className={`bg-[var(--fl-surface)] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isCurrent
                    ? 'border-[var(--fl-accent-dark)] ring-1 ring-[var(--fl-accent-dark)]'
                    : 'border-[var(--fl-border)] hover:border-[var(--fl-border-strong)]'
                }`}
              >
                <div className="space-y-4">
                  {/* Cover & Meta */}
                  <div className="flex items-start gap-4">
                    <div className="w-20 h-24 rounded-lg bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] shrink-0 overflow-hidden flex items-center justify-center">
                      {item.cover_url ? (
                        <img
                          src={item.cover_url}
                          alt={`Sampul audiobook ${item.title}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Headphones
                          className="w-7 h-7 text-[var(--fl-accent-text)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-[var(--fl-accent-text)]">
                        {item.category}
                      </p>
                      <h2 className="text-base font-bold text-[var(--fl-ink)] leading-snug line-clamp-2">
                        {item.title}
                      </h2>
                      <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                        Penulis: {item.author_name || '—'}
                      </p>
                      <p className="text-xs text-[var(--fl-ink-subtle)] truncate">
                        Narator: {item.narrator || 'Tim Audio FikLib'}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed line-clamp-3">
                    {item.description}
                  </p>

                  {/* Duration & Progress */}
                  <div className="space-y-1.5 text-xs text-[var(--fl-ink-subtle)]">
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        {formatAudioTime(item.duration_seconds)} · {formatBytes(item.audio_size)}
                      </span>
                      <span>{item.plays_count}x diputar</span>
                    </div>

                    {(currentPos > 0 || item.completed) ? (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--fl-accent-text)]">
                            {item.completed ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Selesai didengarkan
                              </>
                            ) : (
                              <>Lanjutkan dari {formatAudioTime(currentPos)}</>
                            )}
                          </span>
                          <span className="tabular-nums">{progressPct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--fl-surface-alt)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--fl-accent-dark)] rounded-full"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-3 border-t border-[var(--fl-border)] space-y-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => playAudiobook(item)}
                      aria-label={
                        isPlayingThis
                          ? `Jeda audiobook ${item.title}`
                          : `Putar audiobook ${item.title}`
                      }
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] transition-colors"
                    >
                      {isPlayingThis ? (
                        <>
                          <Pause className="w-4 h-4" aria-hidden="true" />
                          Jeda Audio
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" aria-hidden="true" />
                          {currentPos > 0 && !item.completed ? 'Lanjutkan Audio' : 'Putar Audiobook'}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(item)}
                      aria-label={
                        item.is_favorite
                          ? `Hapus ${item.title} dari favorit`
                          : `Simpan ${item.title} ke favorit`
                      }
                      aria-pressed={item.is_favorite}
                      className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border transition-colors ${
                        item.is_favorite
                          ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                          : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                      }`}
                    >
                      <Heart
                        className="w-4 h-4"
                        fill={item.is_favorite ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {item.collection_id ? (
                    <button
                      type="button"
                      onClick={() => onOpenDetail(item.collection_id!)}
                      className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--fl-accent-text)] bg-[var(--fl-surface-alt)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] rounded-lg transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Lihat Koleksi Terkait{item.collection_title ? `: ${item.collection_title}` : ''}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
