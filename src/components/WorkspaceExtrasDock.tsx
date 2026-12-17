import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  ArrowLeft,
  Check,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Move,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';

export type WorkspaceBackdropId = 'default' | 'paper' | 'grid' | 'sage-mist' | 'study-desk';

interface BackdropPreset {
  id: WorkspaceBackdropId;
  label: string;
  description: string;
  swatchClass: string;
}

export const BACKDROP_PRESETS: BackdropPreset[] = [
  {
    id: 'default',
    label: 'Polos Bersih',
    description: 'Latar belakang standar minimalis FikLib',
    swatchClass: 'bg-[var(--fl-bg)]',
  },
  {
    id: 'paper',
    label: 'Kertas Arsip',
    description: 'Nuansa kertas baca hangat yang nyaman di mata',
    swatchClass: 'bg-[#F3EFE4]',
  },
  {
    id: 'grid',
    label: 'Kisi Riset',
    description: 'Pola titik & garis halus untuk fokus menulis',
    swatchClass: 'fl-bg-swatch-grid bg-[var(--fl-bg)]',
  },
  {
    id: 'sage-mist',
    label: 'Sage Lembut',
    description: 'Sentuhan lembut hijau sage pada sudut halaman',
    swatchClass: 'bg-[#E9EFE6]',
  },
  {
    id: 'study-desk',
    label: 'Ruang Studi',
    description: 'Kedalaman bingkai krem klasik ala ruang baca',
    swatchClass: 'bg-[#EAE3D3]',
  },
];

interface YouTubeVideoItem {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  embedUrl: string;
  watchUrl: string;
}

type PopupMode =
  | { kind: 'empty' }
  | { kind: 'youtube-browse'; query: string }
  | { kind: 'youtube-watch'; videoId: string; title: string; watchUrl: string; query?: string }
  | {
      kind: 'webview';
      url: string;
      embedUrl: string;
      title: string;
      frameAllowed: boolean;
      blockReason: string;
      forceFrame: boolean;
    };

function parseUserAppInput(raw: string):
  | { type: 'empty' }
  | { type: 'youtube-browse'; query: string }
  | { type: 'youtube-watch'; videoId: string; watchUrl: string }
  | { type: 'web'; rawUrl: string; directEmbedUrl?: string; titleHint: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { type: 'empty' };

  const lower = trimmed.toLowerCase();
  if (lower === 'youtube' || lower === 'yt') {
    return { type: 'youtube-browse', query: '' };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      // Plain search keyword opens YouTube video search or Wikipedia if prefixed
      return { type: 'youtube-browse', query: trimmed };
    }
  }

  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { type: 'empty' };
    }
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    // Handle all YouTube URLs seamlessly without X-Frame-Options errors
    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = u.searchParams.get('v');
      if (vParam) {
        return {
          type: 'youtube-watch',
          videoId: vParam,
          watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(vParam)}`,
        };
      }
      if (
        u.pathname.startsWith('/shorts/') ||
        u.pathname.startsWith('/live/') ||
        u.pathname.startsWith('/embed/')
      ) {
        const seg = u.pathname.split('/').filter(Boolean)[1];
        if (seg) {
          return {
            type: 'youtube-watch',
            videoId: seg,
            watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(seg)}`,
          };
        }
      }
      const qParam = u.searchParams.get('search_query') || '';
      return { type: 'youtube-browse', query: qParam };
    }

    if (host === 'youtu.be') {
      const vid = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (vid) {
        return {
          type: 'youtube-watch',
          videoId: vid,
          watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`,
        };
      }
      return { type: 'youtube-browse', query: '' };
    }

    // Smart embed normalization for other common media/app links
    if (host === 'open.spotify.com' && !u.pathname.startsWith('/embed/')) {
      return {
        type: 'web',
        rawUrl: candidate,
        directEmbedUrl: `https://open.spotify.com/embed${u.pathname}`,
        titleHint: 'Spotify',
      };
    }

    if (host === 'vimeo.com') {
      const vid = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^\d+$/.test(vid)) {
        return {
          type: 'web',
          rawUrl: candidate,
          directEmbedUrl: `https://player.vimeo.com/video/${vid}?autoplay=1`,
          titleHint: 'Vimeo',
        };
      }
    }

    return {
      type: 'web',
      rawUrl: candidate,
      titleHint: host,
    };
  } catch {
    return { type: 'youtube-browse', query: trimmed };
  }
}

interface WorkspaceExtrasDockProps {
  backdrop: WorkspaceBackdropId;
  onChangeBackdrop: (id: WorkspaceBackdropId) => void;
  customBgUrl: string;
  onChangeCustomBgUrl: (url: string) => void;
}

export function WorkspaceExtrasDock({
  backdrop,
  onChangeBackdrop,
  customBgUrl,
  onChangeCustomBgUrl,
}: WorkspaceExtrasDockProps) {
  const { activeAudiobook, announce } = useAccessibility();

  const [bgMenuOpen, setBgMenuOpen] = useState(false);
  const [customInput, setCustomInput] = useState(customBgUrl);

  // Universal Floating Popup App State
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupMinimized, setPopupMinimized] = useState(false);
  const [popupSize, setPopupSize] = useState<'compact' | 'medium' | 'wide'>('medium');

  const [addressInput, setAddressInput] = useState('');
  const [popupMode, setPopupMode] = useState<PopupMode>({ kind: 'empty' });
  const [loadingApp, setLoadingApp] = useState(false);
  const [appError, setAppError] = useState('');

  // Integrated YouTube Explorer state
  const [ytQueryInput, setYtQueryInput] = useState('');
  const [ytVideos, setYtVideos] = useState<YouTubeVideoItem[]>([]);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytEmbedMode, setYtEmbedMode] = useState<'standard' | 'nocookie'>('standard');

  const [iframeKey, setIframeKey] = useState(0);
  const [userRecentApps, setUserRecentApps] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('fiklib_popup_recent_urls');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string').slice(0, 8);
      }
    } catch {
      // ignore
    }
    return [];
  });

  // Drag position
  const [pos, setPos] = useState<{ x: number; y: number }>(() => ({
    x: 20,
    y: typeof window !== 'undefined' ? Math.max(72, window.innerHeight - 500) : 100,
  }));
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    setCustomInput(customBgUrl);
  }, [customBgUrl]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragOffsetRef.current) return;
      const maxX = Math.max(16, window.innerWidth - 260);
      const maxY = Math.max(16, window.innerHeight - 80);
      const nextX = Math.min(maxX, Math.max(8, e.clientX - dragOffsetRef.current.dx));
      const nextY = Math.min(maxY, Math.max(8, e.clientY - dragOffsetRef.current.dy));
      setPos({ x: nextX, y: nextY });
    };
    const onPointerUp = () => {
      dragOffsetRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const recordRecentApp = useCallback((label: string) => {
    const clean = label.trim();
    if (!clean) return;
    setUserRecentApps((prev) => {
      const next = [clean, ...prev.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        8
      );
      try {
        localStorage.setItem('fiklib_popup_recent_urls', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchYouTubeList = useCallback(async (searchQuery: string) => {
    setYtLoading(true);
    setAppError('');
    try {
      const res = await fetch(`/api/popup/youtube?q=${encodeURIComponent(searchQuery)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAppError(data.error || 'Gagal memuat daftar video YouTube.');
        setYtVideos([]);
      } else {
        setYtVideos(Array.isArray(data.videos) ? data.videos : []);
      }
    } catch {
      setAppError('Gangguan jaringan saat menghubungi YouTube.');
      setYtVideos([]);
    } finally {
      setYtLoading(false);
    }
  }, []);

  const openAnyAddress = useCallback(
    async (rawInput: string) => {
      const parsed = parseUserAppInput(rawInput);
      setAppError('');
      setPopupOpen(true);
      setPopupMinimized(false);

      if (parsed.type === 'empty') {
        setPopupMode({ kind: 'empty' });
        return;
      }

      recordRecentApp(rawInput.trim());

      if (parsed.type === 'youtube-browse') {
        setAddressInput(parsed.query ? `youtube.com/results?search_query=${parsed.query}` : 'youtube.com');
        setYtQueryInput(parsed.query);
        setPopupMode({ kind: 'youtube-browse', query: parsed.query });
        void fetchYouTubeList(parsed.query);
        announce('Membuka YouTube di jendela pop-up.');
        return;
      }

      if (parsed.type === 'youtube-watch') {
        setAddressInput(parsed.watchUrl);
        setPopupMode({
          kind: 'youtube-watch',
          videoId: parsed.videoId,
          title: 'YouTube Player',
          watchUrl: parsed.watchUrl,
          query: ytQueryInput,
        });
        if (ytVideos.length === 0) {
          void fetchYouTubeList('');
        }
        announce('Memutar video YouTube di jendela pop-up.');
        return;
      }

      // Generic Web / App URL
      setAddressInput(parsed.rawUrl);
      if (parsed.directEmbedUrl) {
        setPopupMode({
          kind: 'webview',
          url: parsed.rawUrl,
          embedUrl: parsed.directEmbedUrl,
          title: parsed.titleHint,
          frameAllowed: true,
          blockReason: '',
          forceFrame: false,
        });
        setIframeKey((k) => k + 1);
        return;
      }

      setLoadingApp(true);
      try {
        const res = await fetch(`/api/popup/inspect?url=${encodeURIComponent(parsed.rawUrl)}`);
        const info = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAppError(info.error || 'Alamat situs tidak dapat dijangkau.');
          setPopupMode({
            kind: 'webview',
            url: parsed.rawUrl,
            embedUrl: parsed.rawUrl,
            title: parsed.titleHint,
            frameAllowed: true,
            blockReason: '',
            forceFrame: false,
          });
        } else {
          setPopupMode({
            kind: 'webview',
            url: info.url || parsed.rawUrl,
            embedUrl: info.url || parsed.rawUrl,
            title: info.title || parsed.titleHint,
            frameAllowed: Boolean(info.frameAllowed),
            blockReason: info.blockReason || '',
            forceFrame: false,
          });
          setIframeKey((k) => k + 1);
        }
      } catch {
        setPopupMode({
          kind: 'webview',
          url: parsed.rawUrl,
          embedUrl: parsed.rawUrl,
          title: parsed.titleHint,
          frameAllowed: true,
          blockReason: '',
          forceFrame: false,
        });
        setIframeKey((k) => k + 1);
      } finally {
        setLoadingApp(false);
      }
    },
    [announce, fetchYouTubeList, recordRecentApp, ytQueryInput, ytVideos.length]
  );

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void openAnyAddress(addressInput);
  };

  const handleYouTubeSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytQueryInput.trim();
    setPopupMode({ kind: 'youtube-browse', query: q });
    setAddressInput(q ? `youtube.com (${q})` : 'youtube.com');
    void fetchYouTubeList(q);
  };

  const handlePlayYouTubeVideo = (video: YouTubeVideoItem) => {
    setPopupMode({
      kind: 'youtube-watch',
      videoId: video.id,
      title: video.title,
      watchUrl: video.watchUrl,
      query: ytQueryInput,
    });
    setAddressInput(video.watchUrl);
    announce(`Memutar video ${video.title}`);
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, a, select')) return;
    dragOffsetRef.current = {
      dx: e.clientX - pos.x,
      dy: e.clientY - pos.y,
    };
  };

  const handleApplyCustomBg = (e: React.FormEvent) => {
    e.preventDefault();
    onChangeCustomBgUrl(customInput.trim());
    announce('Latar belakang kustom diperbarui.');
  };

  const getHeaderLabel = (): string => {
    if (popupMode.kind === 'empty') return 'Buka Aplikasi Apa Saja';
    if (popupMode.kind === 'youtube-browse') return 'YouTube';
    if (popupMode.kind === 'youtube-watch') return popupMode.title;
    return popupMode.title;
  };

  const getYouTubeEmbedSrc = (videoId: string): string => {
    const domain =
      ytEmbedMode === 'nocookie' ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
    return `${domain}/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&rel=0`;
  };

  const sizeClass =
    popupSize === 'compact'
      ? 'w-[min(94vw,380px)]'
      : popupSize === 'wide'
        ? 'w-[min(96vw,740px)]'
        : 'w-[min(94vw,520px)]';

  const bodyHeightClass =
    popupSize === 'compact' ? 'h-64' : popupSize === 'wide' ? 'h-[430px]' : 'h-[330px]';

  const bottomOffsetClass = activeAudiobook ? 'bottom-24' : 'bottom-5';

  return (
    <>
      {/* Bottom-Left Compact Dock */}
      <div
        className={`fixed ${bottomOffsetClass} left-4 sm:left-5 z-40 flex flex-wrap items-center gap-2`}
      >
        <button
          type="button"
          onClick={() => setBgMenuOpen((prev) => !prev)}
          aria-expanded={bgMenuOpen}
          className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border border-[var(--fl-border-strong)] shadow-md text-xs font-semibold transition-colors"
        >
          <Layers className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
          <span className="hidden sm:inline">Latar Belakang</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (!popupOpen) {
              setPopupOpen(true);
              setPopupMinimized(false);
            } else {
              setPopupMinimized((prev) => !prev);
            }
            setBgMenuOpen(false);
          }}
          className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border shadow-md text-xs font-semibold transition-colors ${
            popupOpen
              ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
              : 'bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border-strong)]'
          }`}
        >
          <MonitorPlay className="w-4 h-4" aria-hidden="true" />
          <span>
            {popupOpen
              ? popupMinimized
                ? `Lanjutkan: ${getHeaderLabel().slice(0, 22)}`
                : 'Pop-up Aktif'
              : 'Pop-up Aplikasi'}
          </span>
        </button>
      </div>

      {/* Background Customizer Popover */}
      {bgMenuOpen ? (
        <aside
          aria-label="Pengaturan Latar Belakang Ruang Baca"
          className={`fixed ${activeAudiobook ? 'bottom-40' : 'bottom-20'} left-4 sm:left-5 z-40 w-[min(92vw,340px)] bg-[var(--fl-surface)] border border-[var(--fl-border-strong)] rounded-2xl shadow-2xl p-4 space-y-4`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--fl-border)]">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[var(--fl-ink)]">Latar Belakang Halaman</h2>
            </div>
            <button
              type="button"
              onClick={() => setBgMenuOpen(false)}
              aria-label="Tutup pengaturan latar belakang"
              className="w-7 h-7 inline-flex items-center justify-center rounded-lg hover:bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2">
            {BACKDROP_PRESETS.map((preset) => {
              const selected = backdrop === preset.id && !customBgUrl;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onChangeCustomBgUrl('');
                    onChangeBackdrop(preset.id);
                    announce(`Latar belakang diubah ke ${preset.label}.`);
                  }}
                  className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-colors ${
                    selected
                      ? 'border-[var(--fl-accent-dark)] bg-[var(--fl-accent-tint)]'
                      : 'border-[var(--fl-border)] bg-[var(--fl-bg)] hover:border-[var(--fl-accent)]'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg border border-[var(--fl-border-strong)] shrink-0 ${preset.swatchClass}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[var(--fl-ink)]">{preset.label}</p>
                    <p className="text-[11px] text-[var(--fl-ink-muted)] truncate">
                      {preset.description}
                    </p>
                  </div>
                  {selected ? (
                    <Check
                      className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleApplyCustomBg}
            className="pt-2 border-t border-[var(--fl-border)] space-y-2"
          >
            <label
              htmlFor="custom-bg-url-input"
              className="block text-[11px] font-semibold text-[var(--fl-ink)]"
            >
              Atau Gambar Latar Kustom (URL HTTPS)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="custom-bg-url-input"
                type="url"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                className="flex-1 min-h-[36px] px-2.5 py-1 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
              />
              <button
                type="submit"
                className="min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]"
              >
                Pasang
              </button>
            </div>
            {customBgUrl ? (
              <button
                type="button"
                onClick={() => {
                  setCustomInput('');
                  onChangeCustomBgUrl('');
                }}
                className="text-[11px] font-medium text-[var(--fl-err-fg)] hover:underline"
              >
                Hapus gambar latar kustom
              </button>
            ) : null}
          </form>
        </aside>
      ) : null}

      {/* Floating Keep-Alive Universal App Pop-up */}
      {popupOpen ? (
        <section
          aria-label="Jendela Pop-up Aplikasi Bebas"
          style={
            popupMinimized
              ? undefined
              : {
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                }
          }
          className={
            popupMinimized
              ? 'fixed bottom-20 left-4 sm:left-5 z-40 w-0 h-0 overflow-hidden opacity-0 pointer-events-none'
              : `fixed z-50 ${sizeClass} bg-[var(--fl-surface)] border-2 border-[var(--fl-border-strong)] rounded-2xl shadow-2xl overflow-hidden flex flex-col`
          }
        >
          {/* Draggable Title Bar */}
          <div
            onPointerDown={startDrag}
            className="px-3.5 py-2.5 bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] flex items-center justify-between gap-2 cursor-move select-none"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Move className="w-3.5 h-3.5 opacity-80 shrink-0" aria-hidden="true" />
              {popupMode.kind === 'youtube-browse' || popupMode.kind === 'youtube-watch' ? (
                <Youtube className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AppWindow className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-bold truncate">{getHeaderLabel()}</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {popupMode.kind === 'youtube-watch' ? (
                <button
                  type="button"
                  onClick={() =>
                    setPopupMode({ kind: 'youtube-browse', query: ytQueryInput })
                  }
                  title="Kembali ke daftar video YouTube"
                  aria-label="Kembali ke daftar video YouTube"
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[var(--fl-bg)]/15"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  if (popupMode.kind === 'youtube-browse') {
                    void fetchYouTubeList(ytQueryInput);
                  } else {
                    setIframeKey((k) => k + 1);
                  }
                }}
                title="Muat ulang"
                aria-label="Muat ulang konten pop-up"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[var(--fl-bg)]/15"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() =>
                  setPopupSize((s) =>
                    s === 'compact' ? 'medium' : s === 'medium' ? 'wide' : 'compact'
                  )
                }
                title="Ubah ukuran pop-up"
                aria-label="Ubah ukuran jendela pop-up"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[var(--fl-bg)]/15"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setPopupMinimized(true)}
                title="Minimalkan (tetap berjalan di latar)"
                aria-label="Minimalkan jendela pop-up"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[var(--fl-bg)]/15"
              >
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPopupOpen(false);
                  setPopupMinimized(false);
                }}
                title="Tutup pop-up"
                aria-label="Tutup jendela pop-up"
                className="w-7 h-7 inline-flex items-center justify-center rounded-md hover:bg-[var(--fl-bg)]/15"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Universal Free-Form Address Bar */}
          <div className="p-2.5 bg-[var(--fl-surface-alt)] border-b border-[var(--fl-border)] space-y-2">
            <form onSubmit={handleAddressSubmit} className="flex items-center gap-1.5">
              <Globe
                className="w-3.5 h-3.5 text-[var(--fl-ink-subtle)] shrink-0 ml-1"
                aria-hidden="true"
              />
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Ketik alamat web/aplikasi bebas (cth: youtube.com, wikipedia.org...)"
                aria-label="Alamat web atau aplikasi apa saja"
                className="flex-1 min-h-[36px] px-2.5 py-1 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
              />
              <button
                type="submit"
                disabled={loadingApp}
                className="min-h-[36px] px-3 py-1 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] disabled:opacity-60"
              >
                {loadingApp ? 'Memuat...' : 'Buka'}
              </button>
            </form>

            {userRecentApps.length > 0 ? (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[10px] font-semibold text-[var(--fl-ink-subtle)] shrink-0">
                  Riwayat Anda:
                </span>
                {userRecentApps.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    onClick={() => void openAnyAddress(entry)}
                    className="px-2 py-0.5 rounded-md text-[11px] bg-[var(--fl-surface)] border border-[var(--fl-border)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)] whitespace-nowrap shrink-0"
                  >
                    {entry.replace(/^https?:\/\/(www\.)?/, '').slice(0, 28)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setUserRecentApps([]);
                    localStorage.removeItem('fiklib_popup_recent_urls');
                  }}
                  aria-label="Hapus riwayat alamat pop-up"
                  className="p-1 text-[var(--fl-ink-subtle)] hover:text-[var(--fl-err-fg)] shrink-0"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>

          {/* Main Pop-up Viewport */}
          <div className={`w-full ${bodyHeightClass} bg-[var(--fl-bg)] relative flex flex-col overflow-hidden`}>
            {appError ? (
              <div className="px-3 py-2 text-xs bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-b border-[var(--fl-err-border)]">
                {appError}
              </div>
            ) : null}

            {/* 1. Initial Empty Launcher State (no hardcoded presets) */}
            {popupMode.kind === 'empty' ? (
              <div className="flex-1 p-5 flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] flex items-center justify-center">
                  <AppWindow className="w-5 h-5 text-[var(--fl-accent-text)]" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-sm">
                  <p className="text-sm font-bold text-[var(--fl-ink)]">
                    Buka Aplikasi atau Website Bebas
                  </p>
                  <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                    Ketik alamat situs atau aplikasi apa pun pada kolom di atas — misalnya{' '}
                    <span className="font-mono font-semibold text-[var(--fl-ink)]">youtube.com</span>,{' '}
                    <span className="font-mono font-semibold text-[var(--fl-ink)]">wikipedia.org</span>,{' '}
                    <span className="font-mono font-semibold text-[var(--fl-ink)]">photopea.com</span>,{' '}
                    atau langsung ketik judul video yang ingin ditonton.
                  </p>
                </div>
              </div>
            ) : null}

            {/* 2. Interactive YouTube Browser Mode (triggered directly when user types youtube.com) */}
            {popupMode.kind === 'youtube-browse' ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                <form
                  onSubmit={handleYouTubeSearchSubmit}
                  className="px-3 py-2 border-b border-[var(--fl-border)] bg-[var(--fl-surface)] flex items-center gap-2 shrink-0"
                >
                  <Search className="w-3.5 h-3.5 text-[var(--fl-ink-subtle)] shrink-0" aria-hidden="true" />
                  <input
                    type="search"
                    value={ytQueryInput}
                    onChange={(e) => setYtQueryInput(e.target.value)}
                    placeholder="Cari video apa saja di YouTube..."
                    aria-label="Cari video di YouTube"
                    className="flex-1 min-h-[34px] px-2.5 py-1 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                  <button
                    type="submit"
                    disabled={ytLoading}
                    className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]"
                  >
                    Cari
                  </button>
                </form>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {ytLoading ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--fl-ink-muted)]">
                      <Loader2 className="w-5 h-5 animate-spin text-[var(--fl-accent-text)]" aria-hidden="true" />
                      Memuat daftar video YouTube...
                    </div>
                  ) : ytVideos.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[var(--fl-ink-muted)]">
                      Tidak ada hasil video ditemukan. Coba kata kunci lain di kolom pencarian YouTube.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {ytVideos.map((vid) => (
                        <button
                          key={vid.id}
                          type="button"
                          onClick={() => handlePlayYouTubeVideo(vid)}
                          className="text-left rounded-xl border border-[var(--fl-border)] bg-[var(--fl-surface)] hover:border-[var(--fl-accent)] overflow-hidden flex flex-col transition-colors group"
                        >
                          <div className="relative aspect-video bg-[var(--fl-surface-alt)] overflow-hidden">
                            <img
                              src={vid.thumbnail}
                              alt={vid.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono tabular-nums">
                              {vid.duration}
                            </span>
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity">
                              <span className="w-9 h-9 rounded-full bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] flex items-center justify-center">
                                <Play className="w-4 h-4" aria-hidden="true" />
                              </span>
                            </span>
                          </div>
                          <div className="p-2.5 space-y-1">
                            <p className="text-xs font-bold text-[var(--fl-ink)] line-clamp-2 leading-snug">
                              {vid.title}
                            </p>
                            <p className="text-[11px] text-[var(--fl-ink-muted)] truncate">
                              {vid.channel}
                              {vid.views ? ` · ${vid.views}` : ''}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {/* 3. Active YouTube Video Player (official embed + strict-origin-when-cross-origin to avoid playback errors) */}
            {popupMode.kind === 'youtube-watch' ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 bg-black relative min-h-[180px]">
                  <iframe
                    key={`${popupMode.videoId}-${ytEmbedMode}-${iframeKey}`}
                    src={getYouTubeEmbedSrc(popupMode.videoId)}
                    title={popupMode.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    className="w-full h-full border-0"
                  />
                </div>
                <div className="px-3 py-1.5 bg-[var(--fl-surface)] border-t border-[var(--fl-border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setPopupMode({ kind: 'youtube-browse', query: ytQueryInput })
                    }
                    className="inline-flex items-center gap-1 font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                    Cari Video Lain
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setYtEmbedMode((m) => (m === 'standard' ? 'nocookie' : 'standard'))
                      }
                      className="px-2 py-0.5 rounded border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]"
                    >
                      Pemutar: {ytEmbedMode === 'standard' ? 'Standar' : 'Privasi'}
                    </button>
                    <a
                      href={popupMode.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      YouTube Asli
                    </a>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 4. Generic Web / App View */}
            {popupMode.kind === 'webview' ? (
              popupMode.frameAllowed || popupMode.forceFrame ? (
                <iframe
                  key={`${popupMode.embedUrl}-${iframeKey}`}
                  src={popupMode.embedUrl}
                  title={`Pop-up ${popupMode.title}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full flex-1 border-0 bg-[var(--fl-surface)]"
                />
              ) : (
                <div className="flex-1 p-5 flex flex-col items-center justify-center text-center space-y-3 bg-[var(--fl-bg)]">
                  <div className="w-10 h-10 rounded-xl bg-[var(--fl-warn-bg)] border border-[var(--fl-warn-border)] flex items-center justify-center">
                    <ShieldAlert className="w-5 h-5 text-[var(--fl-warn-fg)]" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <p className="text-sm font-bold text-[var(--fl-ink)]">{popupMode.title}</p>
                    <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                      {popupMode.blockReason ||
                        'Situs ini membatasi penayangan langsung di dalam bingkai pop-up.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <a
                      href={popupMode.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      Buka di Tab Browser
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setPopupMode((prev) =>
                          prev.kind === 'webview' ? { ...prev, forceFrame: true } : prev
                        )
                      }
                      className="min-h-[38px] px-3 py-2 text-xs font-medium rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)]"
                    >
                      Coba Muat Paksa di Pop-up
                    </button>
                  </div>
                </div>
              )
            ) : null}
          </div>

          {/* Footer helper */}
          <div className="px-3 py-1.5 bg-[var(--fl-surface-alt)] border-t border-[var(--fl-border)] flex items-center justify-between gap-2 text-[11px] text-[var(--fl-ink-muted)]">
            <span className="truncate">
              Geser bilah atas untuk pindah · Minimalkan agar tetap aktif di latar.
            </span>
            {popupMode.kind === 'webview' ? (
              <a
                href={popupMode.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                Tab Penuh
              </a>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}
