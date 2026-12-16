import { useEffect, useState } from 'react';
import { ArrowRight, BookMarked, CalendarClock, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppView, CollectionItem, LoanPolicy, SiteSettings } from '../types/repository';

interface ServicesPageProps {
  siteSettings: SiteSettings | null;
  onOpenDetail: (id: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenBorrowCatalog: () => void;
}

export function ServicesPage({
  siteSettings,
  onOpenDetail,
  onNavigate,
  onOpenBorrowCatalog,
}: ServicesPageProps) {
  const { user, apiFetch } = useAuth();
  const [policy, setPolicy] = useState<LoanPolicy | null>(null);
  const [borrowableBooks, setBorrowableBooks] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [polRes, colRes] = await Promise.all([
          fetch('/api/loan-policy'),
          apiFetch('/api/collections?mode=physical&borrowable=1&limit=6'),
        ]);
        if (!active) return;
        if (polRes.ok) {
          const pData = await polRes.json();
          setPolicy(pData.policy || null);
        }
        if (colRes.ok) {
          const cData = await colRes.json();
          setBorrowableBooks(cData.collections || []);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
          Layanan Sirkulasi Perpustakaan
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold text-[var(--fl-ink)] tracking-tight">
          Layanan Peminjaman & Pengembalian Koleksi
        </h1>
        <p className="text-base text-[var(--fl-ink-muted)] leading-relaxed">
          Panduan lengkap peminjaman buku fisik di {siteSettings?.site_name || 'FikLib'}. Seluruh
          ketentuan durasi, batas kuota, perpanjangan, dan keterlambatan diterapkan secara otomatis
          sesuai kebijakan aktif perpustakaan.
        </p>
      </div>

      {/* Live Policy Grid */}
      {policy ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-1">
            <p className="text-xs text-[var(--fl-ink-muted)]">Batas Kuota Peminjaman</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums">
              {policy.max_books_per_user} Buku
            </p>
            <p className="text-xs text-[var(--fl-ink-muted)]">Maksimal pinjaman aktif per anggota</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-1">
            <p className="text-xs text-[var(--fl-ink-muted)]">Durasi Peminjaman</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums">
              {policy.loan_duration_days} Hari
            </p>
            <p className="text-xs text-[var(--fl-ink-muted)]">Masa pinjam standar sejak disetujui</p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-1">
            <p className="text-xs text-[var(--fl-ink-muted)]">Perpanjangan Masa Pinjam</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums">
              Maks. {policy.max_extensions} Kali
            </p>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              Tambah {policy.extension_duration_days} hari per perpanjangan
            </p>
          </div>
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 space-y-1">
            <p className="text-xs text-[var(--fl-ink-muted)]">Kebijakan Keterlambatan</p>
            <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums">
              {policy.fine_enabled
                ? `Rp ${policy.fine_per_day.toLocaleString('id-ID')}/hari`
                : 'Tanpa Denda'}
            </p>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              Masa tenggang {policy.late_grace_days} hari setelah jatuh tempo
            </p>
          </div>
        </div>
      ) : null}

      {/* Policy Details & Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 sm:p-8 space-y-5">
          <h2 className="text-lg font-bold text-[var(--fl-ink)]">Alur Peminjaman Koleksi Fisik</h2>
          <ol className="space-y-4 text-sm text-[var(--fl-ink-muted)]">
            <li className="flex gap-3">
              <span className="font-mono text-xs font-bold text-[var(--fl-accent-text)] bg-[var(--fl-accent-tint)] w-6 h-6 rounded-md flex items-center justify-center shrink-0">
                01
              </span>
              <div>
                <p className="font-semibold text-[var(--fl-ink)]">Masuk ke Akun Anggota</p>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  Peminjaman buku fisik hanya tersedia bagi pengguna terdaftar yang sudah masuk.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-bold text-[var(--fl-accent-text)] bg-[var(--fl-accent-tint)] w-6 h-6 rounded-md flex items-center justify-center shrink-0">
                02
              </span>
              <div>
                <p className="font-semibold text-[var(--fl-ink)]">Pilih Koleksi Fisik Tersedia</p>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  Periksa lokasi rak, nomor klasifikasi, dan stok tersedia pada halaman detail buku.
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-bold text-[var(--fl-accent-text)] bg-[var(--fl-accent-tint)] w-6 h-6 rounded-md flex items-center justify-center shrink-0">
                03
              </span>
              <div>
                <p className="font-semibold text-[var(--fl-ink)]">
                  {policy?.require_admin_approval
                    ? 'Verifikasi & Persetujuan Petugas'
                    : 'Aktivasi Peminjaman Otomatis'}
                </p>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  {policy?.require_admin_approval
                    ? 'Permohonan Anda akan diperiksa oleh petugas perpustakaan sebelum buku diambil di loket sirkulasi.'
                    : 'Peminjaman langsung aktif dan stok buku langsung diperbarui.'}
                </p>
              </div>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-xs font-bold text-[var(--fl-accent-text)] bg-[var(--fl-accent-tint)] w-6 h-6 rounded-md flex items-center justify-center shrink-0">
                04
              </span>
              <div>
                <p className="font-semibold text-[var(--fl-ink)]">Pantau, Perpanjang, atau Kembalikan</p>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  Kelola buku yang dipinjam lewat menu Peminjaman Saya dan ajukan perpanjangan
                  sebelum jatuh tempo.
                </p>
              </div>
            </li>
          </ol>
        </div>

        <div className="lg:col-span-5 bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[var(--fl-ink)]">Ketentuan Tambahan</h2>
          <ul className="space-y-3 text-xs text-[var(--fl-ink)]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--fl-ok-fg)] shrink-0 mt-0.5" />
              <span>
                Pinjaman saat masih memiliki buku aktif:{' '}
                <strong>
                  {policy?.allow_borrow_with_active_loan ? 'Diizinkan sesuai kuota' : 'Tidak diizinkan'}
                </strong>
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[var(--fl-warn-fg)] shrink-0 mt-0.5" />
              <span>
                Pinjaman saat memiliki keterlambatan:{' '}
                <strong>
                  {policy?.allow_overdue_user_borrow
                    ? 'Diizinkan'
                    : 'Ditangguhkan hingga buku dikembalikan'}
                </strong>
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CalendarClock className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0 mt-0.5" />
              <span>
                Jam layanan loket sirkulasi: <strong>{siteSettings?.operating_hours || 'Senin – Jumat'}</strong>
              </span>
            </li>
          </ul>

          <div className="pt-4 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onOpenBorrowCatalog}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors min-h-[44px]"
            >
              <BookMarked className="w-4 h-4" />
              Jelajahi Buku Dapat Dipinjam
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate(user.role === 'admin' ? 'admin' : 'workspace')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg transition-colors min-h-[44px]"
              >
                Buka Peminjaman Saya
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Borrowable Books Preview */}
      <div className="space-y-5">
        <div className="flex items-end justify-between border-b border-[var(--fl-border)] pb-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--fl-ink)]">Buku Fisik Tersedia Saat Ini</h2>
            <p className="text-xs text-[var(--fl-ink-muted)]">Klik judul buku untuk melihat lokasi rak dan mengajukan peminjaman.</p>
          </div>
          <button
            type="button"
            onClick={onOpenBorrowCatalog}
            className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
          >
            Semua Buku Fisik
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--fl-ink-muted)]">Memuat daftar buku tersedia...</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {borrowableBooks.map((book) => (
              <button
                key={book.id}
                type="button"
                onClick={() => onOpenDetail(book.id)}
                className="text-left bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-xl p-5 space-y-2 transition-colors"
              >
                <div className="flex items-center justify-between text-xs text-[var(--fl-accent-text)] font-semibold">
                  <span>{book.dc_type}</span>
                  <span className="tabular-nums">
                    Tersedia {book.stock_available}/{book.stock_total}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[var(--fl-ink)] line-clamp-2 leading-snug">
                  {book.dc_title}
                </h3>
                <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                  {book.authors.map((a) => a.name).join(', ')}
                </p>
                <p className="text-xs font-mono text-[var(--fl-ink-muted)] pt-1">
                  {book.classification_number} · {book.shelf_location}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
