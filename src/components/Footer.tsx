import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import type { AppView, SiteSettings } from '../types/repository';

interface FooterProps {
  siteSettings: SiteSettings | null;
  onNavigate: (view: AppView) => void;
  onSelectType: (type: string) => void;
}

export function Footer({ siteSettings, onNavigate, onSelectType }: FooterProps) {
  const siteName = siteSettings?.site_name || 'FikLib';
  const address =
    siteSettings?.library_address ||
    'Gedung Perpustakaan Pusat Lt. 2, Jl. Akademika Raya No. 14, Bandung';
  const email = siteSettings?.library_email || 'perpustakaan@fiklib.ac.id';
  const phone = siteSettings?.library_phone || '(022) 8841-2900';
  const hours = siteSettings?.operating_hours || 'Senin – Jumat, 08.00 – 16.30 WIB';
  const about =
    siteSettings?.about_text ||
    'Repositori institusional dan layanan sirkulasi perpustakaan modern untuk pelestarian karya ilmiah dan akses koleksi akademik.';

  return (
    <footer className="bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] border-t border-[var(--fl-border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[var(--fl-border)]">
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <svg
                width="26"
                height="26"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="32" height="32" rx="7" fill="var(--fl-accent-dark)" />
                <path d="M8 9.5H16.5V22.5H8V9.5Z" fill="var(--fl-btn-fg)" />
                <path d="M18.5 9.5H24V14.5H18.5V9.5Z" fill="var(--fl-accent)" />
                <path d="M18.5 16.5H24V22.5H18.5V16.5Z" fill="var(--fl-btn-fg)" fillOpacity="0.7" />
              </svg>
              <span className="text-lg font-bold text-[var(--fl-ink)] tracking-tight">
                {siteName} — Fikri Library Repository
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--fl-ink-muted)] max-w-md">{about}</p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--fl-ink)]">Kategori Koleksi</h3>
            <ul className="space-y-2 text-sm">
              {['Buku', 'E-book', 'Skripsi', 'Tesis', 'Disertasi', 'Jurnal'].map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    onClick={() => onSelectType(t)}
                    className="text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] transition-colors"
                  >
                    {t}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--fl-ink)]">Kontak Perpustakaan</h3>
            <ul className="space-y-2.5 text-sm text-[var(--fl-ink-muted)]">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0 mt-0.5" />
                <span>{address}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0" />
                <span>{email}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0" />
                <span className="tabular-nums">{phone}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0" />
                <span>{hours}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--fl-ink-muted)]">
          <p>© {new Date().getFullYear()} UPT Perpustakaan {siteName}. Seluruh hak cipta dilindungi.</p>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="hover:text-[var(--fl-ink)] transition-colors"
            >
              Telusuri Katalog
            </button>
            <button
              type="button"
              onClick={() => onNavigate('audio')}
              className="hover:text-[var(--fl-ink)] transition-colors"
            >
              Audio Library
            </button>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="hover:text-[var(--fl-ink)] transition-colors"
            >
              Layanan Peminjaman
            </button>
            <button
              type="button"
              onClick={() => onNavigate('about')}
              className="hover:text-[var(--fl-ink)] transition-colors"
            >
              Tentang Perpustakaan
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
