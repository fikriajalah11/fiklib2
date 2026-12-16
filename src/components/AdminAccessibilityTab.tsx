import React, { useCallback, useEffect, useState } from 'react';
import { THEME_OPTIONS, useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type {
  AvailableAccessibilityFeatures,
  FontSizeOption,
  GlobalAccessibilitySettings,
  ThemeId,
} from '../types/repository';

interface AccessibilityStats {
  customized_users: number;
  reduce_motion_users: number;
  reading_mode_users: number;
  published_audiobooks: number;
  total_audio_plays: number;
  byTheme: { theme: string; count: number }[];
  byColorBlind: { color_blind_mode: string; count: number }[];
  byFontSize: { font_size: string; count: number }[];
}

interface AdminAccessibilityTabProps {
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

const FEATURE_LABELS: { key: keyof AvailableAccessibilityFeatures; label: string; desc: string }[] = [
  {
    key: 'multi_theme',
    label: 'Multi-Tema (Light, Dark, Warm Beige, Forest Green, High Contrast)',
    desc: 'Mengizinkan pengunjung memilih tema visual antarmuka.',
  },
  {
    key: 'color_blind_modes',
    label: 'Mode Ramah Buta Warna (Protanopia, Deuteranopia, Tritanopia, Grayscale)',
    desc: 'Mengaktifkan penyesuaian palet status ramah buta warna.',
  },
  {
    key: 'display_customization',
    label: 'Kustomisasi Huruf, Spasi, Tinggi Baris & Zoom',
    desc: 'Mengizinkan pengguna mengatur ukuran teks, jenis huruf, dan zoom.',
  },
  {
    key: 'screen_reader_support',
    label: 'Dukungan Screen Reader & ARIA Live',
    desc: 'Menyediakan pengumuman status otomatis untuk TalkBack, NVDA, dan VoiceOver.',
  },
  {
    key: 'read_aloud_tts',
    label: 'Read Aloud / Text-to-Speech (Web Speech API)',
    desc: 'Menampilkan kontrol pembacaan suara di detail koleksi dan panel aksesibilitas.',
  },
  {
    key: 'audio_library',
    label: 'Audio Library & Pemutar Audiobook Global',
    desc: 'Mengaktifkan halaman Audio Library serta audio tertaut di detail koleksi.',
  },
  {
    key: 'keyboard_navigation',
    label: 'Pintasan Keyboard (Alt+A & Skip Link)',
    desc: 'Mengaktifkan dokumentasi pintasan keyboard dan navigasi fokus.',
  },
  {
    key: 'reading_mode',
    label: 'Mode Baca Fokus & Kurangi Animasi',
    desc: 'Menyediakan sakelar Reading Mode dan Reduce Motion.',
  },
  {
    key: 'typing_echo',
    label: 'Suara Ketik Huruf per Huruf (Typing Echo)',
    desc: 'Membacakan setiap huruf, angka, spasi, atau tanda baca saat pengguna mengetik di kolom input.',
  },
];

export function AdminAccessibilityTab({ onFeedback }: AdminAccessibilityTabProps) {
  const { apiFetch } = useAuth();
  const { refreshGlobalSettings } = useAccessibility();

  const [form, setForm] = useState<GlobalAccessibilitySettings>({
    default_theme: 'default',
    default_font_size: 'normal',
    default_contrast: 'normal',
    available_features: {
      multi_theme: true,
      color_blind_modes: true,
      display_customization: true,
      screen_reader_support: true,
      read_aloud_tts: true,
      audio_library: true,
      keyboard_navigation: true,
      reading_mode: true,
      typing_echo: true,
    },
  });
  const [stats, setStats] = useState<AccessibilityStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/accessibility');
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setForm(data.settings);
        if (data.stats) setStats(data.stats);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onFeedback(null);
    try {
      const res = await apiFetch('/api/admin/accessibility', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        onFeedback({ type: 'err', text: data.error || 'Gagal menyimpan pengaturan aksesibilitas.' });
      } else {
        if (data.settings) setForm(data.settings);
        await refreshGlobalSettings();
        onFeedback({
          type: 'ok',
          text: 'Pengaturan aksesibilitas global & fitur inklusif berhasil diperbarui.',
        });
      }
    } catch {
      onFeedback({ type: 'err', text: 'Terjadi kesalahan jaringan saat menyimpan pengaturan.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
        Memuat konfigurasi dan statistik aksesibilitas...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Usage Statistics */}
      {stats ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
            <p className="text-xs text-[var(--fl-ink-subtle)]">Pengguna Kustomisasi</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
              {stats.customized_users}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Menyimpan preferensi akun</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
            <p className="text-xs text-[var(--fl-ink-subtle)]">Mode Baca Fokus</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
              {stats.reading_mode_users}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Pengguna aktif</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
            <p className="text-xs text-[var(--fl-ink-subtle)]">Kurangi Animasi</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
              {stats.reduce_motion_users}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Reduce motion aktif</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
            <p className="text-xs text-[var(--fl-ink-subtle)]">Audiobook Terbit</p>
            <p className="text-2xl font-bold text-[var(--fl-accent-text)] tabular-nums mt-1">
              {stats.published_audiobooks}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Koleksi siap putar</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
            <p className="text-xs text-[var(--fl-ink-subtle)]">Total Putar Audio</p>
            <p className="text-2xl font-bold text-[var(--fl-accent-text)] tabular-nums mt-1">
              {stats.total_audio_plays}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Akumulasi pemutaran</p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-6"
        >
          <div>
            <h2 className="text-base font-bold text-[var(--fl-ink)]">
              Konfigurasi Default &amp; Fitur Aksesibilitas Global
            </h2>
            <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
              Mengatur nilai bawaan bagi pengunjung baru serta mengaktifkan atau menonaktifkan modul
              aksesibilitas di seluruh FikLib.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Tema Bawaan Pengunjung
              </label>
              <select
                value={form.default_theme}
                onChange={(e) => setForm({ ...form, default_theme: e.target.value as ThemeId })}
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
              >
                {THEME_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Ukuran Huruf Bawaan
              </label>
              <select
                value={form.default_font_size}
                onChange={(e) =>
                  setForm({ ...form, default_font_size: e.target.value as FontSizeOption })
                }
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
              >
                <option value="small">Kecil</option>
                <option value="normal">Normal</option>
                <option value="large">Besar</option>
                <option value="extra-large">Ekstra Besar</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Mode Kontras Bawaan
              </label>
              <select
                value={form.default_contrast}
                onChange={(e) =>
                  setForm({ ...form, default_contrast: e.target.value as 'normal' | 'high' })
                }
                className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
              >
                <option value="normal">Normal</option>
                <option value="high">Kontras Tinggi</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--fl-border)]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--fl-ink-muted)]">
              Kontrol Ketersediaan Fitur Inklusif
            </h3>
            <div className="divide-y divide-[var(--fl-border)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              {FEATURE_LABELS.map((item) => {
                const enabled = form.available_features[item.key];
                return (
                  <label
                    key={item.key}
                    className="p-3.5 bg-[var(--fl-bg)] flex items-start justify-between gap-4 cursor-pointer hover:bg-[var(--fl-surface-hover)]"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[var(--fl-ink)]">{item.label}</p>
                      <p className="text-[11px] text-[var(--fl-ink-muted)] mt-0.5">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          available_features: {
                            ...form.available_features,
                            [item.key]: e.target.checked,
                          },
                        })
                      }
                      className="mt-1 w-4 h-4 accent-[var(--fl-accent-dark)]"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-5 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg"
          >
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Aksesibilitas'}
          </button>
        </form>

        {/* Breakdown Stats */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--fl-ink)]">Preferensi Tema Pengguna</h3>
            {!stats || stats.byTheme.length === 0 ? (
              <p className="text-xs text-[var(--fl-ink-subtle)]">
                Belum ada data preferensi tersimpan dari akun pengguna.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {stats.byTheme.map((row) => (
                  <li key={row.theme} className="flex items-center justify-between">
                    <span className="text-[var(--fl-ink)] font-medium">{row.theme}</span>
                    <span className="font-mono tabular-nums text-[var(--fl-accent-text)] font-semibold">
                      {row.count} akun
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--fl-ink)]">Mode Warna &amp; Huruf</h3>
            {!stats || (stats.byColorBlind.length === 0 && stats.byFontSize.length === 0) ? (
              <p className="text-xs text-[var(--fl-ink-subtle)]">
                Belum ada statistik mode warna atau ukuran huruf.
              </p>
            ) : (
              <div className="space-y-3 text-xs">
                {stats.byColorBlind.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-[var(--fl-ink-subtle)] uppercase">
                      Mode Warna
                    </p>
                    {stats.byColorBlind.map((row) => (
                      <div key={row.color_blind_mode} className="flex justify-between">
                        <span className="text-[var(--fl-ink)]">{row.color_blind_mode}</span>
                        <span className="font-mono tabular-nums text-[var(--fl-ink-muted)]">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {stats.byFontSize.length > 0 ? (
                  <div className="space-y-1.5 pt-2 border-t border-[var(--fl-border)]">
                    <p className="text-[11px] font-semibold text-[var(--fl-ink-subtle)] uppercase">
                      Ukuran Teks
                    </p>
                    {stats.byFontSize.map((row) => (
                      <div key={row.font_size} className="flex justify-between">
                        <span className="text-[var(--fl-ink)]">{row.font_size}</span>
                        <span className="font-mono tabular-nums text-[var(--fl-ink-muted)]">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
