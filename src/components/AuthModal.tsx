import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: 'login' | 'register' | 'claim';
  onClose: () => void;
  onSuccess: (role: 'admin' | 'user') => void;
}

export function AuthModal({
  isOpen,
  initialTab = 'login',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { login, register, claimAdmin, setupStatus } = useAuth();
  const [tab, setTab] = useState<'login' | 'register' | 'claim'>(initialTab);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [affiliation, setAffiliation] = useState('Universitas FikLib');
  const [department, setDepartment] = useState('');
  const [passcode, setPasscode] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setError('');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const canShowClaimTab = !setupStatus.adminClaimed || setupStatus.hasEnvPasscode;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (tab === 'login') {
        const loggedUser = await login(email, password);
        onSuccess(loggedUser.role);
        onClose();
      } else if (tab === 'register') {
        const regUser = await register({ name, email, password, affiliation, department });
        onSuccess(regUser.role);
        onClose();
      } else {
        const adminUser = await claimAdmin({ name, email, password, passcode });
        onSuccess(adminUser.role);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Autentikasi Pengguna FikLib"
    >
      <div className="bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 bg-[var(--fl-surface-alt)] border-b border-[var(--fl-border)] text-[var(--fl-ink)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Akun Perpustakaan FikLib</h2>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              Masuk atau daftar untuk meminjam koleksi dan mengelola akun
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-2 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded-lg min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center gap-1 bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                tab === 'login'
                  ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)]'
                  : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                tab === 'register'
                  ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)]'
                  : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
              }`}
            >
              Daftar Akun
            </button>
            {canShowClaimTab ? (
              <button
                type="button"
                onClick={() => {
                  setTab('claim');
                  setError('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                  tab === 'claim'
                    ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)]'
                    : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                }`}
              >
                Aktivasi Admin
              </button>
            ) : null}
          </div>

          {tab === 'claim' ? (
            <div className="bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] rounded-lg p-3.5 text-xs text-[var(--fl-ok-fg)] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {setupStatus.hasEnvPasscode
                  ? 'Masukkan passcode administrator server untuk mendaftarkan akun admin terotorisasi.'
                  : 'Belum ada Administrator yang diaktifkan. Buat akun Administrator pertama Anda di bawah ini untuk mengakses Dashboard Admin.'}
              </p>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg px-3.5 py-2.5"
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab !== 'login' ? (
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="cth. Dr. Ahmad Fikri"
                  className="w-full px-3.5 py-2.5 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                Alamat Email Institusi / Pribadi
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@fiklib.ac.id"
                className="w-full px-3.5 py-2.5 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                Kata Sandi
              </label>
              <input
                type="password"
                required
                minLength={tab === 'login' ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === 'login' ? 'Masukkan kata sandi' : 'Minimal 8 karakter'}
                className="w-full px-3.5 py-2.5 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            {tab === 'register' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                    Afiliasi
                  </label>
                  <input
                    type="text"
                    value={affiliation}
                    onChange={(e) => setAffiliation(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                    Fakultas / Prodi
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="cth. Teknik Informatika"
                    className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
              </div>
            ) : null}

            {tab === 'claim' && setupStatus.hasEnvPasscode ? (
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Passcode Administrator Server
                </label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Masukkan ADMIN_PASSCODE"
                  className="w-full px-3.5 py-2.5 text-sm bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg transition-colors min-h-[44px]"
            >
              {submitting
                ? 'Memproses...'
                : tab === 'login'
                  ? 'Masuk Sekarang'
                  : tab === 'register'
                    ? 'Buat Akun Anggota'
                    : 'Aktifkan Administrator'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
