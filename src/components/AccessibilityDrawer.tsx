import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Headphones,
  Keyboard,
  Monitor,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Square,
  Type,
  Volume2,
  X,
} from 'lucide-react';
import {
  COLOR_BLIND_OPTIONS,
  THEME_OPTIONS,
  useAccessibility,
} from '../context/AccessibilityContext';
import type {
  AppView,
  FontFamilyOption,
  FontSizeOption,
  LineHeightOption,
  SpacingOption,
  ZoomLevelOption,
} from '../types/repository';

interface AccessibilityDrawerProps {
  onNavigate: (view: AppView) => void;
}

type SectionTab =
  | 'tema'
  | 'warna'
  | 'huruf'
  | 'screen-reader'
  | 'audio'
  | 'keyboard'
  | 'reset';

export function AccessibilityDrawer({ onNavigate }: AccessibilityDrawerProps) {
  const {
    preferences,
    resolvedTheme,
    globalSettings,
    isPanelOpen,
    setIsPanelOpen,
    updatePreferences,
    resetPreferences,
    announce,
    ttsSupported,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    ttsRate,
    setTtsRate,
    ttsStatus,
    ttsLabel,
    ttsError,
    speakMainContent,
    speakSelection,
    pauseTts,
    resumeTts,
    stopTts,
  } = useAccessibility();

  const [activeSection, setActiveSection] = useState<SectionTab>('tema');
  const [typingTestText, setTypingTestText] = useState('');
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isPanelOpen) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      const timer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(timer);
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [isPanelOpen]);

  useEffect(() => {
    if (!isPanelOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsPanelOpen(false);
        announce('Panel aksesibilitas ditutup.');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPanelOpen, setIsPanelOpen, announce]);

  if (!isPanelOpen) return null;

  const features = globalSettings.available_features;

  const tabs: { id: SectionTab; label: string; icon: typeof Palette; enabled: boolean }[] = [
    { id: 'tema', label: 'Tampilan & Tema', icon: Palette, enabled: features.multi_theme },
    { id: 'warna', label: 'Warna & Kontras', icon: Eye, enabled: features.color_blind_modes },
    { id: 'huruf', label: 'Ukuran & Huruf', icon: Type, enabled: features.display_customization },
    {
      id: 'screen-reader',
      label: 'Screen Reader',
      icon: Monitor,
      enabled: features.screen_reader_support,
    },
    {
      id: 'audio',
      label: 'Audio & Pembacaan',
      icon: Volume2,
      enabled: features.read_aloud_tts || features.audio_library || features.typing_echo,
    },
    {
      id: 'keyboard',
      label: 'Navigasi Keyboard',
      icon: Keyboard,
      enabled: features.keyboard_navigation || features.reading_mode,
    },
    { id: 'reset', label: 'Reset Pengaturan', icon: RotateCcw, enabled: true },
  ];

  const handleJumpMain = () => {
    setIsPanelOpen(false);
    window.setTimeout(() => {
      const main = document.getElementById('main-content');
      main?.focus();
      main?.scrollIntoView({ behavior: preferences.reduce_motion ? 'auto' : 'smooth' });
      announce('Berpindah ke konten utama halaman.');
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setIsPanelOpen(false);
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="a11y-drawer-title"
        aria-describedby="a11y-drawer-desc"
        className="w-full max-w-2xl h-full bg-[var(--fl-bg)] text-[var(--fl-ink)] border-l border-[var(--fl-border)] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--fl-surface)] border-b border-[var(--fl-border)] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 id="a11y-drawer-title" className="text-lg font-bold text-[var(--fl-ink)]">
              Pengaturan Tema &amp; Aksesibilitas
            </h2>
            <p id="a11y-drawer-desc" className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
              Perubahan diterapkan seketika ke seluruh halaman. Pintasan keyboard: Alt + A.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => setIsPanelOpen(false)}
            aria-label="Tutup panel aksesibilitas"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)] transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body: 2-column responsive tabs + content */}
        <div className="flex-1 flex flex-col sm:flex-row overflow-hidden">
          <nav
            aria-label="Kategori pengaturan aksesibilitas"
            className="sm:w-52 shrink-0 bg-[var(--fl-surface-alt)] border-b sm:border-b-0 sm:border-r border-[var(--fl-border)] p-2.5 flex sm:flex-col gap-1.5 overflow-x-auto sm:overflow-y-auto"
          >
            {tabs
              .filter((t) => t.enabled)
              .map((tab) => {
                const Icon = tab.icon;
                const active = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSection(tab.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-left text-xs font-medium flex items-center gap-2.5 whitespace-nowrap sm:whitespace-normal shrink-0 transition-colors border ${
                      active
                        ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                        : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* 1. TAMPILAN DAN TEMA */}
            {activeSection === 'tema' && features.multi_theme ? (
              <section aria-labelledby="sec-tema-heading" className="space-y-4">
                <div>
                  <h3 id="sec-tema-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    1. Tampilan dan Tema
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Pilih tema visual favorit Anda. Tema aktif saat ini:{' '}
                    <strong className="text-[var(--fl-ink)]">{resolvedTheme}</strong>.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {THEME_OPTIONS.map((t) => {
                    const selected = preferences.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ theme: t.id });
                          announce(`Tema diubah menjadi ${t.name}.`);
                        }}
                        aria-pressed={selected}
                        className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-2.5 ${
                          selected
                            ? 'border-[var(--fl-accent-dark)] ring-2 ring-[var(--fl-accent-dark)] bg-[var(--fl-surface)]'
                            : 'border-[var(--fl-border)] bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-sm font-semibold text-[var(--fl-ink)]">
                            {t.name}
                          </span>
                          {selected ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]">
                              <Check className="w-3 h-3" aria-hidden="true" />
                              Aktif
                            </span>
                          ) : null}
                        </div>

                        {/* Live miniature theme preview card */}
                        <div
                          aria-hidden="true"
                          className="w-full rounded-lg p-2.5 border flex items-center justify-between gap-2"
                          style={{
                            backgroundColor: t.swatches.bg,
                            borderColor: t.swatches.accent,
                            color: t.swatches.ink,
                          }}
                        >
                          <div className="space-y-1 flex-1">
                            <div
                              className="h-2 w-3/4 rounded"
                              style={{ backgroundColor: t.swatches.ink }}
                            />
                            <div
                              className="h-2 w-1/2 rounded opacity-60"
                              style={{ backgroundColor: t.swatches.ink }}
                            />
                          </div>
                          <span
                            className="px-2 py-1 rounded text-[10px] font-semibold"
                            style={{
                              backgroundColor: t.swatches.accent,
                              color: '#FFFFFF',
                            }}
                          >
                            Contoh
                          </span>
                        </div>

                        <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                          {t.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* 2. WARNA DAN KONTRAS */}
            {activeSection === 'warna' && features.color_blind_modes ? (
              <section aria-labelledby="sec-warna-heading" className="space-y-4">
                <div>
                  <h3 id="sec-warna-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    2. Warna dan Kontras (Ramah Buta Warna)
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Menyesuaikan palet indikator status agar tetap jelas dibedakan melalui kombinasi
                    warna, batas tegas, ikon, dan label teks.
                  </p>
                </div>

                {/* Live status preview */}
                <div className="p-3.5 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-2">
                  <p className="text-xs font-semibold text-[var(--fl-ink-muted)]">
                    Pratinjau Status Koleksi &amp; Peminjaman Saat Ini:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Tersedia / Disetujui
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-dashed bg-[var(--fl-warn-bg)] text-[var(--fl-warn-fg)] border-[var(--fl-warn-border)]">
                      Menunggu Persetujuan
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border-2 bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]">
                      Terlambat / Tidak Tersedia
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {COLOR_BLIND_OPTIONS.map((opt) => {
                    const active = preferences.color_blind_mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          updatePreferences({ color_blind_mode: opt.id });
                          announce(`Mode warna diubah ke ${opt.name}.`);
                        }}
                        aria-pressed={active}
                        className={`w-full p-3.5 rounded-xl border text-left flex items-start justify-between gap-3 transition-colors ${
                          active
                            ? 'border-[var(--fl-accent-dark)] ring-2 ring-[var(--fl-accent-dark)] bg-[var(--fl-surface)]'
                            : 'border-[var(--fl-border)] bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--fl-ink)]">
                              {opt.name}
                            </span>
                            {active ? (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]">
                                Aktif
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-[var(--fl-ink-muted)]">{opt.description}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 pt-1" aria-hidden="true">
                          {opt.previewSwatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-4 h-4 rounded-sm border border-black/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[var(--fl-ink)]">
                      Perkuat Batas Elemen (Kontras Tinggi)
                    </p>
                    <p className="text-xs text-[var(--fl-ink-muted)]">
                      Menebalkan garis batas kartu, input formulir, dan tombol di seluruh tema.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.contrast_mode === 'high'}
                    onClick={() => {
                      const next = preferences.contrast_mode === 'high' ? 'normal' : 'high';
                      updatePreferences({ contrast_mode: next });
                      announce(
                        next === 'high'
                          ? 'Kontras batas elemen tinggi diaktifkan.'
                          : 'Kontras batas elemen dikembalikan normal.'
                      );
                    }}
                    className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border transition-colors shrink-0 ${
                      preferences.contrast_mode === 'high'
                        ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                        : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                    }`}
                  >
                    {preferences.contrast_mode === 'high' ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
              </section>
            ) : null}

            {/* 3. UKURAN DAN JENIS HURUF */}
            {activeSection === 'huruf' && features.display_customization ? (
              <section aria-labelledby="sec-huruf-heading" className="space-y-5">
                <div>
                  <h3 id="sec-huruf-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    3. Ukuran, Jenis Huruf, Spasi &amp; Zoom
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Atur keterbacaan teks sesuai kenyamanan mata Anda tanpa memuat ulang halaman.
                  </p>
                </div>

                {/* Ukuran Teks */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Ukuran Teks
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'small', label: 'Kecil' },
                        { id: 'normal', label: 'Normal' },
                        { id: 'large', label: 'Besar' },
                        { id: 'extra-large', label: 'Ekstra Besar' },
                      ] as { id: FontSizeOption; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={preferences.font_size === opt.id}
                        onClick={() => {
                          updatePreferences({ font_size: opt.id });
                          announce(`Ukuran teks diatur ke ${opt.label}.`);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                          preferences.font_size === opt.id
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Jenis Font */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Jenis Huruf Ramah Baca
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'poppins', label: 'Poppins (Default)' },
                        { id: 'inter', label: 'Inter (Modern Bersih)' },
                        { id: 'atkinson', label: 'Atkinson Hyperlegible (Low Vision)' },
                        { id: 'arial', label: 'Arial (Standar Sistem)' },
                      ] as { id: FontFamilyOption; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={preferences.font_family === opt.id}
                        onClick={() => {
                          updatePreferences({ font_family: opt.id });
                          announce(`Jenis huruf diubah ke ${opt.label}.`);
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-left text-xs font-medium transition-colors ${
                          preferences.font_family === opt.id
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Jarak Huruf & Kata */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Jarak Huruf dan Kata
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'normal', label: 'Normal' },
                        { id: 'wide', label: 'Lebar' },
                        { id: 'extra-wide', label: 'Ekstra Lebar' },
                      ] as { id: SpacingOption; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={preferences.letter_spacing === opt.id}
                        onClick={() => updatePreferences({ letter_spacing: opt.id })}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium ${
                          preferences.letter_spacing === opt.id
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tinggi Baris */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Tinggi Baris (Line Height)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'normal', label: 'Normal (1.6)' },
                        { id: 'relaxed', label: 'Renggang (1.85)' },
                        { id: 'loose', label: 'Lega (2.15)' },
                      ] as { id: LineHeightOption; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={preferences.line_spacing === opt.id}
                        onClick={() => updatePreferences({ line_spacing: opt.id })}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-medium ${
                          preferences.line_spacing === opt.id
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Zoom Tampilan */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Zoom Tampilan Halaman
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {([90, 100, 110, 125, 140] as ZoomLevelOption[]).map((zoom) => (
                      <button
                        key={zoom}
                        type="button"
                        aria-pressed={preferences.zoom_level === zoom}
                        onClick={() => {
                          updatePreferences({ zoom_level: zoom });
                          announce(`Zoom halaman diatur ke ${zoom} persen.`);
                        }}
                        className={`min-h-[44px] px-2 py-2 rounded-lg border text-xs font-semibold tabular-nums ${
                          preferences.zoom_level === zoom
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {zoom}%
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {/* 4. SCREEN READER & TALKBACK */}
            {activeSection === 'screen-reader' && features.screen_reader_support ? (
              <section aria-labelledby="sec-sr-heading" className="space-y-4">
                <div>
                  <h3 id="sec-sr-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    4. Dukungan Screen Reader (TalkBack, NVDA, VoiceOver)
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    FikLib menggunakan HTML semantik, landmark navigasi, label ARIA deskriptif, serta
                    ARIA Live Region untuk mengumumkan hasil pencarian, status peminjaman, dan pembaruan
                    halaman secara otomatis.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[var(--fl-ink)]">
                        Pengumuman Status Otomatis (ARIA Live)
                      </p>
                      <p className="text-xs text-[var(--fl-ink-muted)]">
                        Mengumumkan perubahan tema, hasil pencarian katalog, dan status peminjaman.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={preferences.screen_reader_hints}
                      onClick={() => {
                        const next = !preferences.screen_reader_hints;
                        updatePreferences({ screen_reader_hints: next });
                        announce(
                          next
                            ? 'Pengumuman ARIA Live diaktifkan.'
                            : 'Pengumuman ARIA Live dinonaktifkan.'
                        );
                      }}
                      className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border shrink-0 ${
                        preferences.screen_reader_hints
                          ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                          : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                      }`}
                    >
                      {preferences.screen_reader_hints ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      announce(
                        'Uji Screen Reader berhasil. Struktur halaman FikLib siap digunakan dengan TalkBack, NVDA, dan VoiceOver.'
                      )
                    }
                    className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-medium bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]"
                  >
                    Uji Pengumuman Screen Reader
                  </button>

                  {features.typing_echo ? (
                    <div className="pt-3 border-t border-[var(--fl-border)] flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--fl-ink)]">
                          Suara Ketik Huruf per Huruf
                        </p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          Membacakan setiap huruf, angka, spasi, tanda baca, dan hapus saat mengetik.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preferences.typing_echo}
                        onClick={() => {
                          const next = !preferences.typing_echo;
                          updatePreferences({ typing_echo: next });
                          announce(
                            next
                              ? 'Suara ketik huruf per huruf diaktifkan.'
                              : 'Suara ketik huruf per huruf dinonaktifkan.'
                          );
                        }}
                        className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border shrink-0 ${
                          preferences.typing_echo
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {preferences.typing_echo ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="p-4 rounded-xl bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] space-y-2 text-xs text-[var(--fl-ink-muted)]">
                  <p className="font-semibold text-[var(--fl-ink)]">
                    Kompatibilitas Pembaca Layar:
                  </p>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>Android TalkBack: Geser kanan/kiri untuk berpindah antar elemen &amp; tombol sentuh minimal 44px.</li>
                    <li>NVDA / JAWS (Windows): Gunakan tombol H untuk melompat antar heading koleksi &amp; D untuk landmark.</li>
                    <li>VoiceOver (macOS / iOS): Gunakan Rotor untuk memilih daftar Tautan, Heading, dan Kontrol Formulir.</li>
                  </ul>
                </div>
              </section>
            ) : null}

            {/* 5. AUDIO DAN PEMBACAAN (TTS & AUDIOBOOK) */}
            {activeSection === 'audio' ? (
              <section aria-labelledby="sec-audio-heading" className="space-y-4">
                <div>
                  <h3 id="sec-audio-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    5. Audio dan Pembacaan Suara (Text-to-Speech)
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Pembacaan teks otomatis menggunakan suara sintesis browser (berbeda dengan rekaman
                    audiobook kurasi di Audio Library).
                  </p>
                </div>

                {features.read_aloud_tts ? (
                  <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-4">
                    {!ttsSupported ? (
                      <div className="p-3 rounded-lg border bg-[var(--fl-warn-bg)] text-[var(--fl-warn-fg)] border-[var(--fl-warn-border)] text-xs">
                        Browser atau perangkat Anda saat ini tidak mendukung Web Speech API untuk
                        pembacaan suara otomatis.
                      </div>
                    ) : (
                      <>
                        {ttsError ? (
                          <div
                            role="alert"
                            className="p-3 rounded-lg border bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)] text-xs"
                          >
                            {ttsError}
                          </div>
                        ) : null}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={speakMainContent}
                            className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] inline-flex items-center gap-2 hover:bg-[var(--fl-accent-dark-hover)]"
                          >
                            <Play className="w-4 h-4" aria-hidden="true" />
                            Baca Halaman Ini
                          </button>

                          <button
                            type="button"
                            onClick={speakSelection}
                            className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)]"
                          >
                            Baca Teks Terpilih
                          </button>

                          {ttsStatus === 'speaking' ? (
                            <button
                              type="button"
                              onClick={pauseTts}
                              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border border-[var(--fl-border)] inline-flex items-center gap-1.5"
                            >
                              <Pause className="w-4 h-4" aria-hidden="true" />
                              Jeda
                            </button>
                          ) : null}

                          {ttsStatus === 'paused' ? (
                            <button
                              type="button"
                              onClick={resumeTts}
                              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] inline-flex items-center gap-1.5"
                            >
                              <Play className="w-4 h-4" aria-hidden="true" />
                              Lanjutkan
                            </button>
                          ) : null}

                          {ttsStatus !== 'idle' ? (
                            <button
                              type="button"
                              onClick={stopTts}
                              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border border-[var(--fl-err-border)] inline-flex items-center gap-1.5"
                            >
                              <Square className="w-3.5 h-3.5" aria-hidden="true" />
                              Hentikan
                            </button>
                          ) : null}
                        </div>

                        {ttsStatus !== 'idle' ? (
                          <p className="text-xs font-medium text-[var(--fl-accent-text)]">
                            Status: {ttsStatus === 'speaking' ? 'Sedang membacakan' : 'Dijeda'} — {ttsLabel}
                          </p>
                        ) : null}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label
                              htmlFor="tts-voice-select"
                              className="block text-xs font-medium text-[var(--fl-ink-muted)] mb-1"
                            >
                              Suara Perangkat
                            </label>
                            <select
                              id="tts-voice-select"
                              value={selectedVoiceURI}
                              onChange={(e) => setSelectedVoiceURI(e.target.value)}
                              className="w-full min-h-[44px] px-3 py-2 text-xs rounded-lg border border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-ink)]"
                            >
                              {voices.length === 0 ? (
                                <option value="">Suara Bawaan Sistem</option>
                              ) : (
                                voices.map((v) => (
                                  <option key={v.voiceURI} value={v.voiceURI}>
                                    {v.name} ({v.lang})
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor="tts-rate-select"
                              className="block text-xs font-medium text-[var(--fl-ink-muted)] mb-1"
                            >
                              Kecepatan Baca: {ttsRate}x
                            </label>
                            <select
                              id="tts-rate-select"
                              value={ttsRate}
                              onChange={(e) => setTtsRate(Number(e.target.value))}
                              className="w-full min-h-[44px] px-3 py-2 text-xs rounded-lg border border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-ink)]"
                            >
                              <option value={0.75}>0.75x (Lambat)</option>
                              <option value={1}>1.0x (Normal)</option>
                              <option value={1.25}>1.25x (Agak Cepat)</option>
                              <option value={1.5}>1.5x (Cepat)</option>
                              <option value={1.75}>1.75x (Sangat Cepat)</option>
                            </select>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--fl-ink-muted)]">
                    Pembacaan teks otomatis saat ini dinonaktifkan oleh administrator.
                  </p>
                )}

                {features.typing_echo ? (
                  <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--fl-ink)]">
                          Suara Ketik Huruf per Huruf
                        </p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          Menyebutkan tiap huruf, angka, spasi, tanda baca, serta tombol hapus secara
                          otomatis saat mengetik di seluruh formulir &amp; pencarian. Kolom kata sandi
                          tetap disamarkan demi privasi.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preferences.typing_echo}
                        onClick={() => {
                          const next = !preferences.typing_echo;
                          updatePreferences({ typing_echo: next });
                          announce(
                            next
                              ? 'Suara ketik huruf per huruf diaktifkan.'
                              : 'Suara ketik huruf per huruf dinonaktifkan.'
                          );
                        }}
                        className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border shrink-0 ${
                          preferences.typing_echo
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {preferences.typing_echo ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>

                    {!ttsSupported ? (
                      <p className="text-xs text-[var(--fl-warn-fg)]">
                        Perangkat atau browser ini belum mendukung sintesis suara untuk efek ketik.
                      </p>
                    ) : (
                      <div>
                        <label
                          htmlFor="typing-echo-test-input"
                          className="block text-xs font-medium text-[var(--fl-ink-muted)] mb-1"
                        >
                          Kotak Uji Ketik Bersuara
                        </label>
                        <input
                          id="typing-echo-test-input"
                          type="text"
                          value={typingTestText}
                          onChange={(e) => setTypingTestText(e.target.value)}
                          placeholder={
                            preferences.typing_echo
                              ? 'Ketik huruf atau angka di sini untuk mendengar suaranya...'
                              : 'Aktifkan sakelar di atas lalu ketik di sini untuk mencoba...'
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm rounded-lg border border-[var(--fl-border)] bg-[var(--fl-bg)] text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-subtle)]"
                        />
                      </div>
                    )}
                  </div>
                ) : null}

                {features.audio_library ? (
                  <div className="p-4 rounded-xl bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[var(--fl-ink)]">
                        Jelajahi Audio Library FikLib
                      </p>
                      <p className="text-xs text-[var(--fl-ink-muted)]">
                        Dengarkan koleksi rekaman audiobook asli dengan narator profesional dan simpan
                        posisi terakhir.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPanelOpen(false);
                        onNavigate('audio');
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] inline-flex items-center gap-2 shrink-0"
                    >
                      <Headphones className="w-4 h-4" aria-hidden="true" />
                      Buka Audio Library
                    </button>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* 6. NAVIGASI KEYBOARD & MODE BACA */}
            {activeSection === 'keyboard' ? (
              <section aria-labelledby="sec-kbd-heading" className="space-y-4">
                <div>
                  <h3 id="sec-kbd-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    6. Navigasi Keyboard, Mode Fokus &amp; Gerakan
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Seluruh halaman FikLib dapat dioperasikan penuh tanpa mouse dengan indikator fokus
                    yang jelas.
                  </p>
                </div>

                {features.reading_mode ? (
                  <div className="space-y-3">
                    <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--fl-ink)]">
                          Mode Fokus Membaca (Reading Mode)
                        </p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          Menyederhanakan elemen dekoratif dan memusatkan lebar area baca.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preferences.reading_mode}
                        onClick={() => {
                          const next = !preferences.reading_mode;
                          updatePreferences({ reading_mode: next });
                          announce(next ? 'Mode baca fokus diaktifkan.' : 'Mode baca fokus dimatikan.');
                        }}
                        className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border shrink-0 ${
                          preferences.reading_mode
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {preferences.reading_mode ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>

                    <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--fl-ink)]">
                          Kurangi Animasi (Reduce Motion)
                        </p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          Menonaktifkan transisi cepat dan gulir halus bagi pengguna sensitif gerak.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preferences.reduce_motion}
                        onClick={() => {
                          const next = !preferences.reduce_motion;
                          updatePreferences({ reduce_motion: next });
                          announce(next ? 'Pengurangan animasi diaktifkan.' : 'Animasi dikembalikan normal.');
                        }}
                        className={`min-h-[44px] px-4 rounded-lg text-xs font-semibold border shrink-0 ${
                          preferences.reduce_motion
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        {preferences.reduce_motion ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="p-4 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-ink-muted)]">
                      Pintasan Keyboard Utama
                    </h4>
                    <button
                      type="button"
                      onClick={handleJumpMain}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]"
                    >
                      Lompat ke Konten Utama
                    </button>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-[var(--fl-surface-alt)] flex items-center justify-between">
                      <dt className="text-[var(--fl-ink-muted)]">Berpindah elemen berikutnya</dt>
                      <dd className="font-mono font-semibold text-[var(--fl-ink)]">Tab</dd>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--fl-surface-alt)] flex items-center justify-between">
                      <dt className="text-[var(--fl-ink-muted)]">Kembali ke elemen sebelumnya</dt>
                      <dd className="font-mono font-semibold text-[var(--fl-ink)]">Shift + Tab</dd>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--fl-surface-alt)] flex items-center justify-between">
                      <dt className="text-[var(--fl-ink-muted)]">Buka / tutup panel aksesibilitas</dt>
                      <dd className="font-mono font-semibold text-[var(--fl-ink)]">Alt + A</dd>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[var(--fl-surface-alt)] flex items-center justify-between">
                      <dt className="text-[var(--fl-ink-muted)]">Tutup dialog atau modal</dt>
                      <dd className="font-mono font-semibold text-[var(--fl-ink)]">Esc</dd>
                    </div>
                  </dl>
                </div>
              </section>
            ) : null}

            {/* 7. RESET PENGATURAN */}
            {activeSection === 'reset' ? (
              <section aria-labelledby="sec-reset-heading" className="space-y-4">
                <div>
                  <h3 id="sec-reset-heading" className="text-base font-semibold text-[var(--fl-ink)]">
                    7. Reset Pengaturan Aksesibilitas
                  </h3>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-1">
                    Kembalikan tema, mode warna, ukuran teks, jarak huruf, dan opsi aksesibilitas pribadi
                    ke pengaturan bawaan perpustakaan ({globalSettings.default_theme}).
                  </p>
                </div>

                <div className="p-5 rounded-xl bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-4">
                  <div className="text-xs text-[var(--fl-ink-muted)] space-y-1">
                    <p>
                      Tema saat ini: <strong className="text-[var(--fl-ink)]">{preferences.theme}</strong>
                    </p>
                    <p>
                      Mode Warna:{' '}
                      <strong className="text-[var(--fl-ink)]">{preferences.color_blind_mode}</strong>
                    </p>
                    <p>
                      Ukuran &amp; Jenis Huruf:{' '}
                      <strong className="text-[var(--fl-ink)]">
                        {preferences.font_size} / {preferences.font_family} ({preferences.zoom_level}%)
                      </strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void resetPreferences()}
                    className="min-h-[44px] px-5 py-2.5 rounded-lg text-sm font-semibold bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] hover:bg-[var(--fl-accent-dark-hover)] inline-flex items-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    Reset Pengaturan Aksesibilitas
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
