import { useState } from 'react';
import { Accessibility, Headphones, LogOut, Menu, X } from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { AppView } from '../types/repository';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenAuth: (tab?: 'login' | 'register' | 'claim') => void;
}

export function Header({ currentView, onNavigate, onOpenAuth }: HeaderProps) {
  const { user, setupStatus, logout } = useAuth();
  const { globalSettings, isPanelOpen, setIsPanelOpen } = useAccessibility();
  const [mobileOpen, setMobileOpen] = useState(false);

  const showAudioNav = globalSettings.available_features.audio_library;

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-1 border-b-2 ${
      active
        ? 'text-[var(--fl-ink)] border-[var(--fl-accent)]'
        : 'text-[var(--fl-ink-subtle)] border-transparent hover:text-[var(--fl-ink)] hover:border-[var(--fl-border)]'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[var(--fl-bg)]/95 backdrop-blur border-b border-[var(--fl-border)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="32" height="32" rx="7" fill="var(--fl-accent-dark)" />
            <path d="M8 9.5H16.5V22.5H8V9.5Z" fill="var(--fl-accent)" />
            <path d="M18.5 9.5H24V14.5H18.5V9.5Z" fill="#FAF9F6" />
            <path d="M18.5 16.5H24V22.5H18.5V16.5Z" fill="#E6E3DC" />
          </svg>
          <span className="text-xl font-bold tracking-tight text-[var(--fl-ink)]">FikLib</span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-6 lg:gap-7">
          <button
            type="button"
            onClick={() => handleNav('home')}
            aria-current={currentView === 'home' ? 'page' : undefined}
            className={navLinkClass(currentView === 'home')}
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => handleNav('catalog')}
            aria-current={
              currentView === 'catalog' || currentView === 'detail' ? 'page' : undefined
            }
            className={navLinkClass(currentView === 'catalog' || currentView === 'detail')}
          >
            Katalog
          </button>
          {showAudioNav ? (
            <button
              type="button"
              onClick={() => handleNav('audio')}
              aria-current={currentView === 'audio' ? 'page' : undefined}
              className={navLinkClass(currentView === 'audio')}
            >
              Audio Library
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => handleNav('services')}
            aria-current={currentView === 'services' ? 'page' : undefined}
            className={navLinkClass(currentView === 'services')}
          >
            Layanan Peminjaman
          </button>
          <button
            type="button"
            onClick={() => handleNav('about')}
            aria-current={currentView === 'about' ? 'page' : undefined}
            className={navLinkClass(currentView === 'about')}
          >
            Tentang
          </button>
        </nav>

        {/* Zone 3: Accessibility quick trigger + Account action */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPanelOpen(true)}
            aria-expanded={isPanelOpen}
            aria-label="Buka pengaturan tema dan aksesibilitas (Alt + A)"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Accessibility className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
            <span>Aksesibilitas</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleNav(user.role === 'admin' ? 'admin' : 'workspace')}
                className="min-h-[40px] px-4 py-2 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {user.role === 'admin' ? 'Dashboard Admin' : 'Dashboard Saya'}
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  handleNav('home');
                }}
                aria-label="Keluar dari akun"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] hover:opacity-90 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth(!setupStatus.adminClaimed ? 'claim' : 'login')}
              className="min-h-[40px] px-4 py-2 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Masuk / Daftar
            </button>
          )}
        </div>

        {/* Mobile triggers */}
        <div className="md:hidden flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsPanelOpen(true)}
            aria-label="Pengaturan tema dan aksesibilitas"
            aria-expanded={isPanelOpen}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg transition-colors"
          >
            <Accessibility className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileOpen}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg transition-colors"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="md:hidden border-t border-[var(--fl-border)] bg-[var(--fl-bg)] px-4 py-4 space-y-1.5">
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg"
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => handleNav('catalog')}
            className="w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg"
          >
            Katalog Koleksi
          </button>
          {showAudioNav ? (
            <button
              type="button"
              onClick={() => handleNav('audio')}
              className="w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg flex items-center gap-2"
            >
              <Headphones className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
              Audio Library
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => handleNav('services')}
            className="w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg"
          >
            Layanan Peminjaman
          </button>
          <button
            type="button"
            onClick={() => handleNav('about')}
            className="w-full min-h-[44px] text-left px-3 py-2.5 text-sm font-medium text-[var(--fl-ink)] hover:bg-[var(--fl-surface-alt)] rounded-lg"
          >
            Tentang Perpustakaan
          </button>
          {user ? (
            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => handleNav(user.role === 'admin' ? 'admin' : 'workspace')}
                className="w-full min-h-[44px] px-4 py-2.5 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] rounded-lg"
              >
                {user.role === 'admin' ? 'Dashboard Admin' : 'Dashboard Saya'}
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  handleNav('home');
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded-lg"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Keluar Akun
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAuth(!setupStatus.adminClaimed ? 'claim' : 'login');
              }}
              className="w-full min-h-[44px] mt-2 px-4 py-2.5 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] rounded-lg"
            >
              Masuk / Daftar
            </button>
          )}
        </div>
      ) : null}
    </header>
  );
}
