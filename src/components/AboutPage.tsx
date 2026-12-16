import { useState } from 'react';
import { BookOpen, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';
import type { AppView, SiteSettings } from '../types/repository';

interface AboutPageProps {
  siteSettings: SiteSettings | null;
  onNavigate: (view: AppView) => void;
}

export function AboutPage({ siteSettings, onNavigate }: AboutPageProps) {
  const [coverError, setCoverError] = useState(false);

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        <div className="md:col-span-8 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
            Informasi Perpustakaan
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-[var(--fl-ink)] tracking-tight">
            Tentang {siteSettings?.site_name || 'FikLib'} (Fikri Library Repository)
          </h1>
          <p className="text-base text-[var(--fl-ink-muted)] leading-relaxed">
            {siteSettings?.about_text ||
              'FikLib adalah sistem perpustakaan digital dan repositori institusional yang dikelola oleh UPT Perpustakaan Pusat untuk menghimpun karya ilmiah digital sekaligus menyelenggarakan layanan peminjaman koleksi buku fisik.'}
          </p>
        </div>

        <div className="md:col-span-4 rounded-xl overflow-hidden border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] aspect-[3/4]">
          {!coverError ? (
            <img
              src="/src/assets/images/book_cover_minimal_1797382712059.jpg"
              alt="Monograf dan standar arsip FikLib"
              referrerPolicy="no-referrer"
              onError={() => setCoverError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-[var(--fl-ink)]">
              <BookOpen className="w-8 h-8 text-[var(--fl-accent-text)] mb-2" />
              <span className="text-sm font-semibold">FikLib Press</span>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-2">
          <FileCheck2 className="w-5 h-5 text-[var(--fl-accent-text)]" />
          <h2 className="text-base font-semibold text-[var(--fl-ink)]">Skema Dublin Core</h2>
          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
            Setiap entri menyimpan elemen standar seperti Title, Creator, Subject, Description,
            Publisher, Date, Type, Format, Identifier, Language, Coverage, dan Rights.
          </p>
        </div>

        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-2">
          <ShieldCheck className="w-5 h-5 text-[var(--fl-accent-text)]" />
          <h2 className="text-base font-semibold text-[var(--fl-ink)]">Kurasi & Sirkulasi</h2>
          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
            Dokumen digital diverifikasi administrator sebelum terbit, sedangkan buku fisik dikelola
            dengan kontrol stok otomatis dan pencatatan kondisi pengembalian.
          </p>
        </div>

        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-2">
          <CheckCircle2 className="w-5 h-5 text-[var(--fl-accent-text)]" />
          <h2 className="text-base font-semibold text-[var(--fl-ink)]">Akses Terbuka & Sitasi</h2>
          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed">
            Pengunjung dapat menelusuri katalog, membaca pratinjau PDF, mengunduh dokumen yang
            diizinkan, serta menyalin sitasi APA, IEEE, maupun BibTeX.
          </p>
        </div>
      </div>

      <div className="bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] text-[var(--fl-ink)] rounded-xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold">Jelajahi Katalog & Layanan Peminjaman</h2>
          <p className="text-sm text-[var(--fl-ink-muted)]">
            Temukan buku fisik di rak maupun karya ilmiah digital terverifikasi.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('catalog')}
          className="px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          Buka Katalog Koleksi
        </button>
      </div>
    </section>
  );
}
