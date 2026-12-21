import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileAudio,
  FileText,
  Headphones,
  Heart,
  Pause,
  Play,
  Search,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { AudiobookItem, CollectionItem } from '../types/repository';
import { formatBytes } from './CatalogPage';
import { formatAudioTime } from './GlobalAudioBar';

interface AudioLibraryPageProps {
  onOpenDetail: (collectionId: string) => void;
  onOpenAuth: () => void;
}

type ReadingMode = 'abstract' | 'content' | 'both';

interface CollectionSection {
  heading: string;
  body: string;
}

interface ReadingContentPayload {
  id: string;
  title: string;
  docType: string;
  collection_mode: string;
  authors: string[];
  year: number;
  publisher: string;
  abstract: string;
  keywords: string;
  sections: CollectionSection[];
  abstractScript: string;
  contentScript: string;
  fullScript: string;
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
    ttsSupported,
    ttsStatus,
    speakText,
    pauseTts,
    resumeTts,
    stopTts,
    stopAudiobook,
    registerExternalAudioStop,
    closeAudioPlayer,
  } = useAccessibility();

  const [activeTab, setActiveTab] = useState<'collections' | 'audiobooks'>('collections');
  const [audiobooks, setAudiobooks] = useState<AudiobookItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Active collection reader state
  const [activeReader, setActiveReader] = useState<ReadingContentPayload | null>(null);
  const [readerMode, setReaderMode] = useState<ReadingMode>('both');
  const [readerLoadingId, setReaderLoadingId] = useState<string | null>(null);
  const [readerSource, setReaderSource] = useState<'server' | 'speech' | 'idle'>('idle');
  const [serverAudioPlaying, setServerAudioPlaying] = useState(false);
  const [serverAudioLoading, setServerAudioLoading] = useState(false);
  const [readerRate, setReaderRate] = useState<number>(1);
  const [readerNotice, setReaderNotice] = useState('');
  const [showScriptText, setShowScriptText] = useState(true);
  const readerAudioRef = useRef<HTMLAudioElement | null>(null);
  const readerSessionRef = useRef<number>(0);

  // Inline PDF Preview state
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; id: string; filename: string } | null>(
    null
  );
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const abParams = new URLSearchParams();
      if (query.trim()) abParams.set('q', query.trim());
      if (selectedCategory) abParams.set('category', selectedCategory);

      const colParams = new URLSearchParams({ limit: '40' });
      if (query.trim()) colParams.set('q', query.trim());
      if (selectedCategory) colParams.set('type', selectedCategory);

      const [abRes, colRes] = await Promise.all([
        apiFetch(`/api/audiobooks?${abParams.toString()}`),
        apiFetch(`/api/collections?${colParams.toString()}`),
      ]);

      if (!abRes.ok && !colRes.ok) {
        setError('Gagal memuat data Audio Library.');
        return;
      }

      if (abRes.ok) {
        const abData = await abRes.json();
        setAudiobooks(abData.audiobooks || []);
      }
      if (colRes.ok) {
        const colData = await colRes.json();
        setCollections(colData.collections || []);
      }
    } catch {
      setError('Terjadi gangguan jaringan saat memuat Audio Library.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, query, selectedCategory]);

  useEffect(() => {
    void loadData();
  }, [loadData, user?.id]);

  const stopLocalReaderAudio = useCallback(() => {
    readerSessionRef.current += 1;
    const audio = readerAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // ignore if media not ready
      }
      audio.removeAttribute('src');
      audio.load();
    }
    setServerAudioPlaying(false);
    setServerAudioLoading(false);
    setReaderLoadingId(null);
    setReaderSource((prev) => (prev === 'server' ? 'idle' : prev));
  }, []);

  const stopReaderPlayback = useCallback(() => {
    stopLocalReaderAudio();
    stopTts();
    setReaderSource('idle');
    setReaderNotice('');
  }, [stopLocalReaderAudio, stopTts]);

  // Register local reader stopper so starting global audiobook or TTS always stops this reader cleanly
  useEffect(() => {
    return registerExternalAudioStop(stopLocalReaderAudio);
  }, [registerExternalAudioStop, stopLocalReaderAudio]);

  // Clean up local reader audio only when leaving AudioLibraryPage (never when toggling PDF preview!)
  useEffect(() => {
    return () => {
      stopLocalReaderAudio();
      stopTts();
    };
  }, [stopLocalReaderAudio, stopTts]);

  // Clean up PDF object URL separately when previewDoc changes or unmounts
  useEffect(() => {
    const currentUrl = previewDoc?.url;
    return () => {
      if (currentUrl) {
        URL.revokeObjectURL(currentUrl);
      }
    };
  }, [previewDoc?.url]);

  const getScriptByMode = (payload: ReadingContentPayload, mode: ReadingMode): string => {
    if (mode === 'abstract') return payload.abstractScript;
    if (mode === 'content') return payload.contentScript;
    return payload.fullScript;
  };

  const handleReadCollection = async (collection: CollectionItem, mode: ReadingMode) => {
    // Stop everything currently playing first (local reader, TTS, and global audiobook)
    stopReaderPlayback();
    closeAudioPlayer();

    const mySession = ++readerSessionRef.current;
    setReaderLoadingId(collection.id);
    setReaderNotice('');
    setReaderMode(mode);

    try {
      const res = await apiFetch(
        `/api/collections/${encodeURIComponent(collection.id)}/reading-content`
      );
      if (mySession !== readerSessionRef.current) return;
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setReaderNotice(err.error || 'Gagal memuat naskah koleksi.');
        return;
      }
      const data: ReadingContentPayload = await res.json();
      if (mySession !== readerSessionRef.current) return;
      setActiveReader(data);

      const script = getScriptByMode(data, mode);
      const modeLabel =
        mode === 'abstract'
          ? 'Abstrak'
          : mode === 'content'
            ? 'Isi Koleksi'
            : 'Abstrak dan Isi Lengkap';

      // Coba streaming suara AI server terlebih dahulu; fallback mulus ke Web Speech API bila unavailable
      setServerAudioLoading(true);
      const ttsUrl = `/api/collections/${encodeURIComponent(collection.id)}/tts?mode=${mode}`;
      try {
        const audio = readerAudioRef.current || new Audio();
        readerAudioRef.current = audio;
        audio.onended = null;
        audio.onerror = null;
        audio.onpause = null;
        audio.pause();
        audio.src = ttsUrl;
        audio.playbackRate = readerRate;

        audio.onended = () => {
          if (mySession !== readerSessionRef.current) return;
          setServerAudioPlaying(false);
          setReaderSource('idle');
        };
        audio.onerror = () => {
          if (mySession !== readerSessionRef.current || !audio.getAttribute('src')) return;
          setServerAudioPlaying(false);
          setServerAudioLoading(false);
          if (ttsSupported) {
            setReaderSource('speech');
            setReaderNotice(
              `Membacakan ${modeLabel} menggunakan suara perangkat (${data.title}).`
            );
            speakText(script, `${modeLabel} — ${data.title}`);
          } else {
            setReaderNotice('Browser tidak mendukung pembacaan suara otomatis.');
          }
        };

        await audio.play();
        if (mySession !== readerSessionRef.current) {
          audio.pause();
          return;
        }
        setServerAudioLoading(false);
        setServerAudioPlaying(true);
        setReaderSource('server');
        setReaderNotice(`Memutar audio narasi AI (${modeLabel}) — ${data.title}.`);
        announce(`Memutar ${modeLabel} untuk ${data.title}.`);
      } catch (err: unknown) {
        if (mySession !== readerSessionRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          setServerAudioLoading(false);
          return;
        }
        setServerAudioLoading(false);
        if (ttsSupported) {
          setReaderSource('speech');
          setReaderNotice(
            `Membacakan ${modeLabel} menggunakan pembaca suara perangkat (${data.title}).`
          );
          speakText(script, `${modeLabel} — ${data.title}`);
          announce(`Membacakan ${modeLabel} untuk ${data.title}.`);
        } else {
          setReaderNotice('Audio narasi belum tersedia di perangkat ini.');
        }
      }
    } finally {
      if (mySession === readerSessionRef.current) {
        setReaderLoadingId(null);
      }
    }
  };

  const handleToggleReaderPlayPause = () => {
    if (!activeReader) return;
    if (readerSource === 'server' && readerAudioRef.current) {
      if (serverAudioPlaying) {
        readerAudioRef.current.pause();
        setServerAudioPlaying(false);
      } else {
        stopAudiobook();
        stopTts();
        const currentSession = readerSessionRef.current;
        void readerAudioRef.current
          .play()
          .then(() => {
            if (currentSession !== readerSessionRef.current) {
              readerAudioRef.current?.pause();
              return;
            }
            setServerAudioPlaying(true);
          })
          .catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            setServerAudioPlaying(false);
            setReaderNotice('Gagal melanjutkan pemutaran audio narasi.');
          });
      }
      return;
    }
    if (readerSource === 'speech') {
      if (ttsStatus === 'speaking') pauseTts();
      else if (ttsStatus === 'paused') {
        stopAudiobook();
        resumeTts();
      } else {
        stopAudiobook();
        speakText(
          getScriptByMode(activeReader, readerMode),
          activeReader.title
        );
      }
      return;
    }
    // Replay current mode
    const matchedCol = collections.find((c) => c.id === activeReader.id);
    if (matchedCol) {
      void handleReadCollection(matchedCol, readerMode);
    } else if (ttsSupported) {
      stopAudiobook();
      setReaderSource('speech');
      speakText(getScriptByMode(activeReader, readerMode), activeReader.title);
    }
  };

  const handleChangeReaderRate = (rate: number) => {
    setReaderRate(rate);
    if (readerAudioRef.current) {
      readerAudioRef.current.playbackRate = rate;
    }
  };

  const handlePreviewPdf = async (col: CollectionItem) => {
    setPreviewLoadingId(col.id);
    try {
      const res = await apiFetch(`/api/collections/${encodeURIComponent(col.id)}/pdf`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.error || 'Gagal membuka PDF.');
        return;
      }
      const blob = await res.blob();
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
      setPreviewDoc({
        id: col.id,
        title: col.dc_title,
        filename: col.pdf_original_name || `${col.id}.pdf`,
        url: URL.createObjectURL(blob),
      });
    } catch {
      setError('Gagal memuat berkas PDF.');
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleDownloadPdf = async (col: CollectionItem) => {
    const res = await apiFetch(`/api/collections/${encodeURIComponent(col.id)}/pdf?download=1`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = col.pdf_original_name || `${col.id}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    announce(`Mengunduh berkas PDF ${col.dc_title}.`);
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    audiobooks.forEach((item) => {
      if (item.category) set.add(item.category);
    });
    collections.forEach((col) => {
      if (col.dc_type) set.add(col.dc_type);
    });
    return Array.from(set);
  }, [audiobooks, collections]);

  const visibleAudiobooks = useMemo(() => {
    if (!onlyFavorites) return audiobooks;
    return audiobooks.filter((item) => item.is_favorite);
  }, [audiobooks, onlyFavorites]);

  const visibleCollections = useMemo(() => {
    if (!onlyFavorites) return collections;
    return collections.filter((item) => item.is_favorite);
  }, [collections, onlyFavorites]);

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

  const isReaderCurrentlyActive =
    (readerSource === 'server' && serverAudioPlaying) ||
    (readerSource === 'speech' && ttsStatus === 'speaking');

  return (
    <section
      aria-labelledby="audio-library-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
            Koleksi Audio &amp; Pembaca Inklusif
          </p>
          <h1
            id="audio-library-heading"
            className="text-2xl sm:text-3xl font-bold text-[var(--fl-ink)] tracking-tight"
          >
            Audio Library &amp; Pembaca Koleksi Lengkap
          </h1>
          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
            Dengarkan bagian abstrak maupun isi lengkap setiap buku, skripsi, tesis, dan jurnal
            di FikLib, sekaligus buka atau unduh berkas PDF aslinya secara langsung.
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

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 bg-[var(--fl-surface-alt)] p-1.5 rounded-xl border border-[var(--fl-border)] w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('collections')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'collections'
              ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)]'
              : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
          }`}
        >
          <BookOpen className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
          Pembaca Koleksi ({collections.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audiobooks')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'audiobooks'
              ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)]'
              : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
          }`}
        >
          <Headphones className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
          Studio Audiobook ({audiobooks.length})
        </button>
      </div>

      {/* Active Collection Audio Reader Panel */}
      {activeReader ? (
        <div className="bg-[var(--fl-surface)] border-2 border-[var(--fl-accent-dark)] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-[var(--fl-accent-tint)] text-[var(--fl-accent-text)] font-semibold">
                  Sedang Dibacakan · {activeReader.docType}
                </span>
                <span className="font-mono text-[var(--fl-ink-subtle)]">{activeReader.id}</span>
                {serverAudioLoading ? (
                  <span className="text-[var(--fl-warn-fg)] font-medium">
                    Menyiapkan audio narasi...
                  </span>
                ) : null}
              </div>
              <h2 className="text-lg font-bold text-[var(--fl-ink)] leading-snug">
                {activeReader.title}
              </h2>
              <p className="text-xs text-[var(--fl-ink-muted)]">
                {activeReader.authors.join(', ')} · {activeReader.publisher} ({activeReader.year})
              </p>
              {readerNotice ? (
                <p className="text-xs text-[var(--fl-accent-text)] font-medium pt-0.5">
                  {readerNotice}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleReaderPlayPause}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)]"
              >
                {isReaderCurrentlyActive ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    Jeda
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    Putar
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={stopReaderPlayback}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)]"
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                Stop
              </button>

              <select
                value={readerRate}
                onChange={(e) => handleChangeReaderRate(Number(e.target.value))}
                aria-label="Kecepatan baca audio koleksi"
                className="min-h-[40px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-ink)]"
              >
                {[0.85, 1, 1.15, 1.35, 1.5].map((r) => (
                  <option key={r} value={r}>
                    {r}x
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  stopReaderPlayback();
                  setActiveReader(null);
                }}
                aria-label="Tutup panel pembaca koleksi"
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Segment Switcher + Script Preview */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--fl-border)]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'abstract', label: 'Bagian Abstrak' },
                  { id: 'content', label: 'Isi Koleksi & Bab' },
                  { id: 'both', label: 'Abstrak & Isi Lengkap' },
                ] as const
              ).map((opt) => {
                const matchedCol = collections.find((c) => c.id === activeReader.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (matchedCol) {
                        void handleReadCollection(matchedCol, opt.id);
                      } else {
                        setReaderMode(opt.id);
                      }
                    }}
                    className={`min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border transition-colors ${
                      readerMode === opt.id
                        ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                        : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowScriptText((prev) => !prev)}
              className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
            >
              {showScriptText ? 'Sembunyikan Teks Naskah' : 'Tampilkan Teks Naskah'}
            </button>
          </div>

          {showScriptText ? (
            <div className="bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-xl p-4 max-h-72 overflow-y-auto space-y-4">
              {readerMode !== 'content' ? (
                <div className="space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--fl-accent-text)]">
                    Abstrak Koleksi
                  </p>
                  <p className="text-xs sm:text-sm text-[var(--fl-ink)] leading-relaxed">
                    {activeReader.abstract}
                  </p>
                </div>
              ) : null}

              {readerMode !== 'abstract' ? (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--fl-accent-text)]">
                    Isi Pokok &amp; Pembahasan Koleksi
                  </p>
                  {activeReader.sections.map((sec, idx) => (
                    <div key={idx} className="space-y-1">
                      <h3 className="text-xs font-bold text-[var(--fl-ink)]">{sec.heading}</h3>
                      <p className="text-xs sm:text-sm text-[var(--fl-ink-muted)] leading-relaxed">
                        {sec.body}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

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
              placeholder="Cari judul buku, karya ilmiah, penulis, atau kata kunci..."
              aria-label="Cari koleksi audio"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-subtle)]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter kategori audio"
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
                aria-label="Reset filter audio"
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

      {/* TAB 1: ALL COLLECTIONS READER (ABSTRAK & ISI KOLEKSI + PDF ASLI) */}
      {activeTab === 'collections' ? (
        loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 animate-pulse space-y-4"
              >
                <div className="h-5 w-1/3 bg-[var(--fl-surface-alt)] rounded" />
                <div className="h-6 w-5/6 bg-[var(--fl-surface-alt)] rounded" />
                <div className="h-16 w-full bg-[var(--fl-surface-alt)] rounded" />
              </div>
            ))}
          </div>
        ) : visibleCollections.length === 0 ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-12 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-[var(--fl-ink-subtle)] mx-auto" aria-hidden="true" />
            <p className="text-base font-semibold text-[var(--fl-ink)]">
              Tidak ada koleksi yang sesuai pencarian
            </p>
            <p className="text-sm text-[var(--fl-ink-muted)] max-w-md mx-auto">
              Ubah kata kunci pencarian atau pilih kategori lain untuk membacakan koleksi.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {visibleCollections.map((col) => {
              const isReadingThis = activeReader?.id === col.id;
              const isLoadingThis = readerLoadingId === col.id;
              const authorNames = col.authors.map((a) => a.name).join(', ') || 'Tim Penulis FikLib';

              return (
                <article
                  key={col.id}
                  className={`bg-[var(--fl-surface)] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isReadingThis
                      ? 'border-[var(--fl-accent-dark)] ring-1 ring-[var(--fl-accent-dark)]'
                      : 'border-[var(--fl-border)] hover:border-[var(--fl-border-strong)]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--fl-accent-text)]">
                        {col.dc_type} · {col.collection_mode === 'physical' ? 'Buku / Fisik' : 'Digital'}
                      </span>
                      <span className="font-mono text-[var(--fl-ink-subtle)]">
                        {col.id} · {col.dc_date}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-[var(--fl-ink)] leading-snug">
                      {col.dc_title}
                    </h2>

                    <p className="text-xs font-medium text-[var(--fl-ink-muted)]">
                      {authorNames} · {col.dc_publisher}
                    </p>

                    <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed line-clamp-3">
                      {col.dc_description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--fl-border)] space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={isLoadingThis}
                        onClick={() => handleReadCollection(col, 'abstract')}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                          isReadingThis && readerMode === 'abstract'
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Bacakan Abstrak
                      </button>

                      <button
                        type="button"
                        disabled={isLoadingThis}
                        onClick={() => handleReadCollection(col, 'content')}
                        className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                          isReadingThis && readerMode === 'content'
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        <FileAudio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Bacakan Isi Koleksi
                      </button>

                      <button
                        type="button"
                        disabled={isLoadingThis}
                        onClick={() => handleReadCollection(col, 'both')}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {isLoadingThis ? 'Memuat...' : 'Abstrak & Isi'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handlePreviewPdf(col)}
                          disabled={previewLoadingId === col.id}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border border-[var(--fl-ok-border)] bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] hover:opacity-90"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          {previewLoadingId === col.id ? 'Membuka...' : 'Buka PDF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(col)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 font-medium rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)]"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Unduh PDF ({formatBytes(col.pdf_size || 4500)})
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenDetail(col.id)}
                        className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        Detail
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : null}

      {/* TAB 2: STUDIO AUDIOBOOKS */}
      {activeTab === 'audiobooks' ? (
        loading ? (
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
        ) : visibleAudiobooks.length === 0 ? (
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
            {visibleAudiobooks.map((item) => {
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
                        onClick={() => {
                          stopReaderPlayback();
                          playAudiobook(item);
                        }}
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

                      {isCurrent && (isPlayingThis || currentPos > 0) ? (
                        <button
                          type="button"
                          onClick={stopAudiobook}
                          aria-label={`Hentikan audiobook ${item.title}`}
                          title="Hentikan"
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] hover:opacity-90 transition-colors"
                        >
                          <Square className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : null}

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
        )
      ) : null}

      {/* Inline PDF Preview Modal */}
      {previewDoc ? (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Dokumen PDF"
        >
          <div className="bg-[var(--fl-bg)] rounded-xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden border border-[var(--fl-border)]">
            <div className="px-5 py-3.5 border-b border-[var(--fl-border)] flex items-center justify-between gap-4 bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{previewDoc.title}</p>
                <p className="text-xs text-[var(--fl-ink-muted)] truncate">{previewDoc.filename}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/collections/${encodeURIComponent(previewDoc.id)}/pdf?download=1`}
                  download={previewDoc.filename}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Unduh PDF
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewDoc.url);
                    setPreviewDoc(null);
                  }}
                  aria-label="Tutup pratinjau PDF"
                  className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)] rounded-lg"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <iframe
              src={previewDoc.url}
              title={`Pratinjau ${previewDoc.title}`}
              className="w-full flex-1 bg-[var(--fl-surface-alt)]"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
