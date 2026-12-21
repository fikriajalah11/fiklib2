import React, { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  Bell,
  BookMarked,
  BookOpen,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FilePlus2,
  Headphones,
  Heart,
  History,
  LayoutDashboard,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  User as UserIcon,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import {
  type AppView,
  type AudiobookItem,
  type CollectionItem,
  DOCUMENT_TYPES,
  type DownloadHistoryItem,
  type LoanPolicy,
  type LoanRecord,
  type NotificationItem,
  type Subject,
} from '../types/repository';
import { formatBytes } from './CatalogPage';
import { formatAudioTime } from './GlobalAudioBar';

type UserMenu =
  | 'dashboard'
  | 'catalog'
  | 'loans'
  | 'requests'
  | 'history'
  | 'audio'
  | 'notifications'
  | 'profile';

interface UserDashboardSummary {
  activeLoans: number;
  returnedLoans: number;
  pendingLoans: number;
  dueSoonLoans: number;
  overdueLoans: number;
  unreadNotifications: number;
}

interface UserWorkspaceProps {
  onOpenDetail: (id: string) => void;
  onNavigate: (view: AppView) => void;
  onLoggedOut: () => void;
}

function getRemainingDaysLabel(
  dueDateIso: string | null
): { text: string; tone: 'ok' | 'warn' | 'err' } {
  if (!dueDateIso) return { text: 'Belum dijadwalkan', tone: 'ok' };
  const diffMs = new Date(dueDateIso).getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { text: `Terlambat ${Math.abs(diffDays)} hari`, tone: 'err' };
  }
  if (diffDays === 0) {
    return { text: 'Jatuh tempo hari ini', tone: 'warn' };
  }
  if (diffDays <= 2) {
    return { text: `Sisa ${diffDays} hari lagi`, tone: 'warn' };
  }
  return { text: `Sisa ${diffDays} hari lagi`, tone: 'ok' };
}

function loanStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Disetujui':
    case 'Sedang Dipinjam':
    case 'Dikembalikan':
      return 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]';
    case 'Menunggu Persetujuan':
    case 'Menunggu Pengembalian':
      return 'bg-[var(--fl-warn-bg)] text-[var(--fl-warn-fg)] border-[var(--fl-warn-border)]';
    case 'Terlambat':
    case 'Ditolak':
      return 'bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]';
    default:
      return 'bg-[var(--fl-neutral-bg)] text-[var(--fl-neutral-fg)] border-[var(--fl-neutral-border)]';
  }
}

export function UserWorkspace({ onOpenDetail, onNavigate, onLoggedOut }: UserWorkspaceProps) {
  const { user, apiFetch, updateProfile, logout } = useAuth();
  const {
    globalSettings,
    setIsPanelOpen,
    activeAudiobook,
    isPlayingAudio,
    playAudiobook,
    announce,
    speakText,
    ttsSupported,
  } = useAccessibility();

  const [activeMenu, setActiveMenu] = useState<UserMenu>('dashboard');
  const [profileSubTab, setProfileSubTab] = useState<'account' | 'favorites' | 'downloads' | 'submit'>('account');

  const [summary, setSummary] = useState<UserDashboardSummary>({
    activeLoans: 0,
    returnedLoans: 0,
    pendingLoans: 0,
    dueSoonLoans: 0,
    overdueLoans: 0,
    unreadNotifications: 0,
  });
  const [recentLoans, setRecentLoans] = useState<LoanRecord[]>([]);
  const [popularRecommendations, setPopularRecommendations] = useState<CollectionItem[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [policy, setPolicy] = useState<LoanPolicy | null>(null);
  const [catalogQuickItems, setCatalogQuickItems] = useState<CollectionItem[]>([]);
  const [catalogQuickQuery, setCatalogQuickQuery] = useState('');

  const [favorites, setFavorites] = useState<CollectionItem[]>([]);
  const [downloads, setDownloads] = useState<DownloadHistoryItem[]>([]);
  const [submissions, setSubmissions] = useState<CollectionItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [audioHistory, setAudioHistory] = useState<AudiobookItem[]>([]);
  const [audioFavorites, setAudioFavorites] = useState<AudiobookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Extension modal/inline reason
  const [extendingLoanId, setExtendingLoanId] = useState<string | null>(null);
  const [extensionReason, setExtensionReason] = useState('');

  // Profile form
  const [profName, setProfName] = useState(user?.name || '');
  const [profAff, setProfAff] = useState(user?.affiliation || '');
  const [profDept, setProfDept] = useState(user?.department || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profMessage, setProfMessage] = useState('');
  const [profError, setProfError] = useState('');

  // Self-submission form
  const [subTitle, setSubTitle] = useState('');
  const [subAbstract, setSubAbstract] = useState('');
  const [subType, setSubType] = useState<string>('Skripsi');
  const [subYear, setSubYear] = useState<number>(new Date().getFullYear());
  const [subAuthorName, setSubAuthorName] = useState(user?.name || '');
  const [subKeywords, setSubKeywords] = useState('');
  const [subSubjectIds, setSubSubjectIds] = useState<string[]>([]);
  const [subPdf, setSubPdf] = useState<File | null>(null);
  const [subMessage, setSubMessage] = useState('');
  const [subError, setSubError] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        dashRes,
        loansRes,
        ntfRes,
        polRes,
        favRes,
        dlRes,
        subRes,
        catSubRes,
        quickColRes,
        abHistRes,
        abAllRes,
      ] = await Promise.all([
        apiFetch('/api/user/dashboard'),
        apiFetch('/api/user/loans'),
        apiFetch('/api/user/notifications'),
        fetch('/api/loan-policy'),
        apiFetch('/api/user/favorites'),
        apiFetch('/api/user/downloads'),
        apiFetch('/api/user/submissions'),
        fetch('/api/subjects'),
        apiFetch(
          `/api/collections?limit=24${catalogQuickQuery.trim() ? `&q=${encodeURIComponent(catalogQuickQuery.trim())}` : ''}`
        ),
        apiFetch('/api/user/audiobook-history'),
        apiFetch('/api/audiobooks'),
      ]);

      if (dashRes.ok) {
        const d = await dashRes.json();
        if (d.summary) setSummary(d.summary);
        setRecentLoans(d.recentLoans || []);
        setPopularRecommendations(d.popularRecommendations || []);
      }
      if (loansRes.ok) {
        const l = await loansRes.json();
        setLoans(l.loans || []);
      }
      if (ntfRes.ok) {
        const n = await ntfRes.json();
        setNotifications(n.notifications || []);
      }
      if (polRes.ok) {
        const p = await polRes.json();
        setPolicy(p.policy || null);
      }
      if (favRes.ok) {
        const fData = await favRes.json();
        setFavorites(fData.favorites || []);
      }
      if (dlRes.ok) {
        const dData = await dlRes.json();
        setDownloads(dData.downloads || []);
      }
      if (subRes.ok) {
        const sData = await subRes.json();
        setSubmissions(sData.submissions || []);
      }
      if (catSubRes.ok) {
        const csData = await catSubRes.json();
        setSubjects(csData.subjects || []);
      }
      if (quickColRes.ok) {
        const qc = await quickColRes.json();
        setCatalogQuickItems(qc.collections || []);
      }
      if (abHistRes.ok) {
        const ah = await abHistRes.json();
        setAudioHistory(ah.history || []);
      }
      if (abAllRes.ok) {
        const aa = await abAllRes.json();
        const allAb: AudiobookItem[] = aa.audiobooks || [];
        setAudioFavorites(allAb.filter((a) => a.is_favorite));
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, catalogQuickQuery]);

  useEffect(() => {
    if (user) {
      setProfName(user.name);
      setProfAff(user.affiliation || '');
      setProfDept(user.department || '');
      setSubAuthorName(user.name);
      void loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  // Keep user loans and notifications in sync when admin approves or processes returns
  useEffect(() => {
    if (!user) return;
    const handleSync = () => {
      if (document.visibilityState === 'visible') {
        void loadWorkspaceData();
      }
    };
    window.addEventListener('focus', handleSync);
    document.addEventListener('visibilitychange', handleSync);
    return () => {
      window.removeEventListener('focus', handleSync);
      document.removeEventListener('visibilitychange', handleSync);
    };
  }, [user, loadWorkspaceData]);

  if (!user) return null;

  const activeLoansList = loans.filter((l) =>
    ['Sedang Dipinjam', 'Disetujui', 'Terlambat', 'Menunggu Pengembalian'].includes(l.status)
  );
  const requestLoansList = loans.filter((l) =>
    ['Menunggu Persetujuan', 'Ditolak'].includes(l.status)
  );
  const historyLoansList = loans.filter((l) =>
    ['Dikembalikan', 'Dibatalkan', 'Ditolak'].includes(l.status)
  );

  const handleQuickBorrow = async (collectionId: string) => {
    setActionFeedback(null);
    try {
      const res = await apiFetch('/api/loans', {
        method: 'POST',
        body: JSON.stringify({ collection_id: collectionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Gagal mengajukan peminjaman.';
        setActionFeedback({ type: 'err', text: msg });
        announce(msg, 'assertive');
      } else {
        const msg = `Permohonan peminjaman (${data.loan?.id || ''}) berhasil dicatat.`;
        setActionFeedback({ type: 'ok', text: msg });
        announce(msg);
        void loadWorkspaceData();
      }
    } catch {
      setActionFeedback({ type: 'err', text: 'Gangguan jaringan saat mengajukan peminjaman.' });
    }
  };

  const handleCancelRequest = async (loanId: string) => {
    setActionFeedback(null);
    try {
      const res = await apiFetch(`/api/loans/${encodeURIComponent(loanId)}/cancel`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionFeedback({ type: 'err', text: data.error || 'Gagal membatalkan permohonan.' });
      } else {
        setActionFeedback({ type: 'ok', text: 'Permohonan peminjaman berhasil dibatalkan.' });
        void loadWorkspaceData();
      }
    } catch {
      setActionFeedback({ type: 'err', text: 'Gangguan jaringan saat membatalkan permohonan.' });
    }
  };

  const handleRequestExtension = async (loanId: string) => {
    setActionFeedback(null);
    try {
      const res = await apiFetch(`/api/loans/${encodeURIComponent(loanId)}/extend`, {
        method: 'POST',
        body: JSON.stringify({ reason: extensionReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionFeedback({ type: 'err', text: data.error || 'Gagal mengajukan perpanjangan.' });
      } else {
        setExtendingLoanId(null);
        setExtensionReason('');
        setActionFeedback({
          type: 'ok',
          text: 'Permohonan perpanjangan telah dikirim ke petugas perpustakaan.',
        });
        void loadWorkspaceData();
      }
    } catch {
      setActionFeedback({ type: 'err', text: 'Gangguan jaringan saat mengajukan perpanjangan.' });
    }
  };

  const handleRequestReturn = async (loanId: string) => {
    setActionFeedback(null);
    try {
      const res = await apiFetch(`/api/loans/${encodeURIComponent(loanId)}/request-return`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionFeedback({ type: 'err', text: data.error || 'Gagal mengajukan pengembalian.' });
      } else {
        setActionFeedback({
          type: 'ok',
          text: 'Status diperbarui menjadi Menunggu Pengembalian. Silakan serahkan buku ke loket sirkulasi.',
        });
        void loadWorkspaceData();
      }
    } catch {
      setActionFeedback({ type: 'err', text: 'Gangguan jaringan saat mengajukan pengembalian.' });
    }
  };

  const handleMarkNotifRead = async (id: string) => {
    const res = await apiFetch(`/api/user/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
      setSummary((prev) => ({
        ...prev,
        unreadNotifications: Math.max(0, prev.unreadNotifications - 1),
      }));
    }
  };

  const handleMarkAllRead = async () => {
    const res = await apiFetch('/api/user/notifications/read-all', { method: 'POST' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setSummary((prev) => ({ ...prev, unreadNotifications: 0 }));
    }
  };

  const handleRemoveFavorite = async (id: string) => {
    const res = await apiFetch(`/api/user/favorites/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setFavorites((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleRemoveAudioFavorite = async (id: string) => {
    const res = await apiFetch(`/api/user/audiobook-favorites/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAudioFavorites((prev) => prev.filter((item) => item.id !== id));
      announce('Audiobook dihapus dari favorit.');
    }
  };

  const handleDownloadPdf = async (id: string, originalName: string) => {
    const res = await apiFetch(`/api/collections/${encodeURIComponent(id)}/pdf?download=1`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = originalName || `${id}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    void loadWorkspaceData();
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfMessage('');
    setProfError('');
    try {
      await updateProfile({
        name: profName,
        affiliation: profAff,
        department: profDept,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      setCurrentPassword('');
      setNewPassword('');
      setProfMessage('Profil berhasil diperbarui.');
    } catch (err) {
      setProfError(err instanceof Error ? err.message : 'Gagal memperbarui profil.');
    }
  };

  const handleDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubMessage('');
    setSubError('');
    if (!subPdf) {
      setSubError('Silakan pilih berkas PDF terlebih dahulu.');
      return;
    }

    setSubmittingDoc(true);
    try {
      const formData = new FormData();
      formData.append('dc_title', subTitle);
      formData.append('dc_description', subAbstract);
      formData.append('dc_type', subType);
      formData.append('dc_date', String(subYear));
      formData.append('authorName', subAuthorName);
      formData.append('keywords', subKeywords);
      formData.append('subjectIds', JSON.stringify(subSubjectIds));
      formData.append('pdf', subPdf);

      const res = await apiFetch('/api/collections/submit', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setSubError(data.error || 'Gagal mengunggah karya.');
      } else {
        setSubMessage(
          'Karya ilmiah berhasil dikirim dan sedang menunggu verifikasi kurator repository.'
        );
        setSubTitle('');
        setSubAbstract('');
        setSubKeywords('');
        setSubSubjectIds([]);
        setSubPdf(null);
        void loadWorkspaceData();
      }
    } catch {
      setSubError('Terjadi gangguan jaringan saat mengunggah berkas.');
    } finally {
      setSubmittingDoc(false);
    }
  };

  const navItems: { id: UserMenu; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'catalog', label: 'Katalog', icon: <BookOpen className="w-4 h-4" /> },
    {
      id: 'loans',
      label: 'Peminjaman Saya',
      icon: <BookMarked className="w-4 h-4" />,
      badge: activeLoansList.length,
    },
    {
      id: 'requests',
      label: 'Permohonan Peminjaman',
      icon: <Clock className="w-4 h-4" />,
      badge: summary.pendingLoans,
    },
    { id: 'history', label: 'Riwayat Peminjaman', icon: <History className="w-4 h-4" /> },
    ...(globalSettings.available_features.audio_library
      ? [
          {
            id: 'audio' as const,
            label: 'Audio Saya',
            icon: <Headphones className="w-4 h-4" />,
            badge: audioFavorites.length,
          },
        ]
      : []),
    {
      id: 'notifications',
      label: 'Notifikasi',
      icon: <Bell className="w-4 h-4" />,
      badge: summary.unreadNotifications,
    },
    { id: 'profile', label: 'Profil Saya', icon: <UserIcon className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-transparent text-[var(--fl-ink)]">
      {/* Minimalist Sidebar */}
      <aside className="w-full lg:w-64 bg-[var(--fl-surface-alt)] border-b lg:border-b-0 lg:border-r border-[var(--fl-border)] shrink-0 flex flex-col">
        <div className="p-4 space-y-5">
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
                Anggota Perpustakaan
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                  user.status === 'active'
                    ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                    : 'bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]'
                }`}
              >
                {user.status === 'active' ? 'Aktif' : 'Nonaktif'}
              </span>
            </div>
            <p className="text-sm font-bold text-[var(--fl-ink)] truncate">{user.name}</p>
            <p className="text-xs font-mono text-[var(--fl-ink-subtle)] truncate">
              {user.member_number || 'MBR-FIKLIB'}
            </p>
          </div>

          <nav aria-label="Menu anggota" className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((nav) => {
              const active = activeMenu === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setActionFeedback(null);
                    setActiveMenu(nav.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[40px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] font-semibold'
                      : 'text-[var(--fl-ink-muted)] hover:bg-[var(--fl-surface)] hover:text-[var(--fl-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {nav.icon}
                    {nav.label}
                  </span>
                  {typeof nav.badge === 'number' && nav.badge > 0 ? (
                    <span
                      className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded border ${
                        active
                          ? 'bg-[var(--fl-bg)] text-[var(--fl-ink)] border-[var(--fl-bg)]'
                          : 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                      }`}
                    >
                      {nav.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:block pt-4 border-t border-[var(--fl-border)] space-y-2">
            <button
              type="button"
              onClick={() => setIsPanelOpen(true)}
              className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-medium text-[var(--fl-ink)] bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] rounded-lg transition-colors"
            >
              <Accessibility className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
              Tema &amp; Aksesibilitas
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                onLoggedOut();
              }}
              className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-surface)] hover:bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Keluar Akun
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 p-4 sm:p-8 pb-24 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--fl-border)] pb-5">
          <div>
            <p className="text-xs text-[var(--fl-ink-subtle)]">
              Ruang Anggota / {navItems.find((n) => n.id === activeMenu)?.label}
            </p>
            <h1 className="text-2xl font-bold text-[var(--fl-ink)] tracking-tight mt-0.5">
              {activeMenu === 'dashboard'
                ? `Selamat Datang, ${user.name}`
                : navItems.find((n) => n.id === activeMenu)?.label}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setIsPanelOpen(true)}
              className="lg:hidden min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg"
            >
              <Accessibility className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" aria-hidden="true" />
              Tema
            </button>
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg transition-colors"
            >
              Buka Katalog Publik
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                onLoggedOut();
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-err-fg)] border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] hover:opacity-90 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Keluar Akun
            </button>
          </div>
        </div>

        {actionFeedback ? (
          <div
            role="status"
            className={`text-xs rounded-lg px-4 py-3 border ${
              actionFeedback.type === 'ok'
                ? 'bg-[var(--fl-ok-bg)] border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)]'
                : 'bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]'
            }`}
          >
            {actionFeedback.text}
          </div>
        ) : null}

        {loading ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
            Memuat data keanggotaan...
          </div>
        ) : null}

        {/* 1. DASHBOARD OVERVIEW */}
        {!loading && activeMenu === 'dashboard' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-subtle)]">Peminjaman Aktif</p>
                <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
                  {summary.activeLoans}
                </p>
                <p className="text-xs text-[var(--fl-accent-text)] mt-1">Sedang dipinjam</p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-subtle)]">Koleksi Dikembalikan</p>
                <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
                  {summary.returnedLoans}
                </p>
                <p className="text-xs text-[var(--fl-ink-subtle)] mt-1">Selesai diproses</p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-subtle)]">Menunggu Persetujuan</p>
                <p className="text-2xl font-bold text-[var(--fl-warn-fg)] tabular-nums mt-1">
                  {summary.pendingLoans}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveMenu('requests')}
                  className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] mt-1"
                >
                  Lihat permohonan
                </button>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-subtle)]">Mendekati Jatuh Tempo</p>
                <p className="text-2xl font-bold text-[var(--fl-warn-fg)] tabular-nums mt-1">
                  {summary.dueSoonLoans}
                </p>
                <p className="text-xs text-[var(--fl-ink-subtle)] mt-1">Dalam 2 hari ke depan</p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-subtle)]">Peminjaman Terlambat</p>
                <p className="text-2xl font-bold text-[var(--fl-err-fg)] tabular-nums mt-1">
                  {summary.overdueLoans}
                </p>
                <p className="text-xs text-[var(--fl-ink-subtle)] mt-1">Harap segera kembalikan</p>
              </div>
            </div>

            {policy ? (
              <div className="bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--fl-accent-text)]">
                    Ringkasan Kebijakan Peminjaman
                  </p>
                  <p className="text-xs text-[var(--fl-ink)]">
                    Maksimal <strong>{policy.max_books_per_user} buku</strong> · Durasi{' '}
                    <strong>{policy.loan_duration_days} hari</strong> · Perpanjangan maksimal{' '}
                    <strong>{policy.max_extensions}x</strong> (+{policy.extension_duration_days} hari)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMenu('catalog')}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors self-start sm:self-center shrink-0"
                >
                  Pinjam Buku Sekarang
                </button>
              </div>
            ) : null}

            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)] flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Aktivitas Peminjaman Terbaru
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveMenu('loans')}
                  className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
                >
                  Semua Peminjaman
                </button>
              </div>
              {recentLoans.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
                  Belum ada aktivitas peminjaman buku fisik.
                </div>
              ) : (
                <div className="divide-y divide-[var(--fl-border)]">
                  {recentLoans.map((loan) => (
                    <div
                      key={loan.id}
                      className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-[var(--fl-ink-subtle)]">{loan.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${loanStatusBadgeClass(loan.status)}`}
                          >
                            {loan.status}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDetail(loan.collection_id)}
                          className="text-left text-sm font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] truncate block max-w-xl"
                        >
                          {loan.dc_title}
                        </button>
                        <p className="text-xs text-[var(--fl-ink-subtle)] tabular-nums">
                          Diajukan {new Date(loan.request_date).toLocaleDateString('id-ID')}
                          {loan.due_date
                            ? ` · Jatuh tempo ${new Date(loan.due_date).toLocaleDateString('id-ID')}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(loan.collection_id)}
                        className="text-xs font-medium text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] shrink-0 self-start sm:self-center"
                      >
                        Detail Koleksi
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Popular Recommendations */}
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[var(--fl-ink)] inline-flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
                    Rekomendasi Koleksi Populer
                  </h2>
                  <p className="text-xs text-[var(--fl-ink-subtle)] mt-0.5">
                    Koleksi yang paling sering dipinjam, dibaca, dan diunduh oleh anggota FikLib.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMenu('catalog')}
                  className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] self-start sm:self-center"
                >
                  Jelajahi Semua Katalog
                </button>
              </div>

              {popularRecommendations.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
                  Belum ada data rekomendasi koleksi populer saat ini.
                </div>
              ) : (
                <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {popularRecommendations.map((col) => {
                    const isPhysical = col.collection_mode === 'physical';
                    const canBorrow = isPhysical && col.is_borrowable && col.stock_available > 0;
                    const authorLabel =
                      col.authors.map((a) => a.name).join(', ') || 'Tim Penulis FikLib';

                    return (
                      <article
                        key={col.id}
                        className="bg-[var(--fl-bg)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[var(--fl-accent-text)]">
                              {col.dc_type} · {isPhysical ? 'Fisik' : 'Digital'}
                            </span>
                            <span className="inline-flex items-center gap-2 text-[var(--fl-ink-subtle)] tabular-nums">
                              <span className="inline-flex items-center gap-1" title="Jumlah dibaca">
                                <Eye className="w-3 h-3" aria-hidden="true" />
                                {col.views_count}
                              </span>
                              <span className="inline-flex items-center gap-1" title="Dipinjam">
                                <BookMarked className="w-3 h-3" aria-hidden="true" />
                                {col.loans_count}
                              </span>
                              <span className="inline-flex items-center gap-1" title="Diunduh">
                                <Download className="w-3 h-3" aria-hidden="true" />
                                {col.downloads_count}
                              </span>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenDetail(col.id)}
                            className="text-left text-sm font-bold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] line-clamp-2 leading-snug"
                          >
                            {col.dc_title}
                          </button>

                          <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                            {authorLabel} · {col.dc_date}
                          </p>

                          <p className="text-xs text-[var(--fl-ink-subtle)] line-clamp-2 leading-relaxed">
                            {col.dc_description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[var(--fl-border)] flex flex-wrap items-center gap-2">
                          {isPhysical ? (
                            <button
                              type="button"
                              disabled={!canBorrow}
                              onClick={() => handleQuickBorrow(col.id)}
                              className="min-h-[34px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:bg-[var(--fl-neutral-bg)] disabled:text-[var(--fl-neutral-fg)] text-[var(--fl-btn-fg)] transition-colors"
                            >
                              {canBorrow ? 'Pinjam' : 'Stok Habis'}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadPdf(col.id, col.pdf_original_name || `${col.id}.pdf`)
                            }
                            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[var(--fl-ok-border)] bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] hover:opacity-90"
                          >
                            <Download className="w-3 h-3" aria-hidden="true" />
                            PDF
                          </button>

                          {ttsSupported ? (
                            <button
                              type="button"
                              onClick={() =>
                                speakText(
                                  `${col.dc_type}. ${col.dc_title}. Karya ${authorLabel}. ${col.dc_description}`,
                                  col.dc_title
                                )
                              }
                              aria-label={`Bacakan ringkasan ${col.dc_title}`}
                              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)]"
                            >
                              <Volume2 className="w-3 h-3 text-[var(--fl-accent-text)]" aria-hidden="true" />
                              Dengar
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => onOpenDetail(col.id)}
                            className="ml-auto text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
                          >
                            Detail
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* 2. EMBEDDED CATALOG & QUICK BORROW */}
        {!loading && activeMenu === 'catalog' ? (
          <div className="space-y-5">
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[var(--fl-ink-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={catalogQuickQuery}
                  onChange={(e) => setCatalogQuickQuery(e.target.value)}
                  placeholder="Cari judul buku, penulis, subjek, ISBN, atau nomor klasifikasi..."
                  aria-label="Cari katalog cepat"
                  className="w-full min-h-[40px] pl-10 pr-4 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('catalog')}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg whitespace-nowrap"
              >
                Tampilan Katalog Lengkap
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {catalogQuickItems.map((item) => {
                const isPhysical = item.collection_mode === 'physical';
                const canBorrow = isPhysical && item.is_borrowable && item.stock_available > 0;
                return (
                  <div
                    key={item.id}
                    className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--fl-accent-text)]">
                          {isPhysical ? 'Koleksi Fisik' : 'Dokumen Digital'} · {item.dc_type}
                        </span>
                        {isPhysical ? (
                          <span
                            className={`tabular-nums font-medium ${
                              canBorrow ? 'text-[var(--fl-ok-fg)]' : 'text-[var(--fl-err-fg)]'
                            }`}
                          >
                            {item.is_borrowable
                              ? `Stok ${item.stock_available}/${item.stock_total}`
                              : 'Baca di tempat'}
                          </span>
                        ) : (
                          <span className="text-[var(--fl-ink-subtle)] tabular-nums">
                            {item.dc_date}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item.id)}
                        className="text-left text-base font-bold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] line-clamp-2"
                      >
                        {item.dc_title}
                      </button>
                      <p className="text-xs text-[var(--fl-ink-muted)]">
                        {item.authors.map((a) => a.name).join(', ') || 'Tim Penulis'}
                      </p>
                      {isPhysical ? (
                        <p className="text-xs font-mono text-[var(--fl-ink-subtle)]">
                          {item.classification_number || '-'} · {item.shelf_location || '-'}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--fl-border)]">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item.id)}
                        className="text-xs font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                      >
                        Lihat Detail
                      </button>
                      {isPhysical ? (
                        <button
                          type="button"
                          disabled={!canBorrow}
                          onClick={() => handleQuickBorrow(item.id)}
                          className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:bg-[var(--fl-neutral-bg)] disabled:text-[var(--fl-neutral-fg)] rounded-lg transition-colors"
                        >
                          {canBorrow ? 'Ajukan Pinjam' : 'Tidak Tersedia'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(item.id, item.pdf_original_name)}
                          disabled={!item.allow_download}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--fl-ok-fg)] bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] disabled:opacity-50 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          {item.allow_download ? 'Unduh PDF' : 'Baca di Detail'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 3. ACTIVE LOANS ("Peminjaman Saya") */}
        {!loading && activeMenu === 'loans' ? (
          <div className="space-y-4">
            {activeLoansList.length === 0 ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-10 text-center space-y-3">
                <p className="text-sm text-[var(--fl-ink-subtle)]">
                  Saat ini Anda tidak memiliki buku fisik yang sedang dipinjam.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveMenu('catalog')}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] rounded-lg"
                >
                  Cari Buku untuk Dipinjam
                </button>
              </div>
            ) : (
              activeLoansList.map((loan) => {
                const rem = getRemainingDaysLabel(loan.due_date);
                const pendingExt = loan.extensions?.some((ex) => ex.status === 'Menunggu');
                const canExtend =
                  policy &&
                  policy.max_extensions > 0 &&
                  loan.extensions_count < policy.max_extensions &&
                  ['Sedang Dipinjam', 'Disetujui'].includes(loan.status) &&
                  !pendingExt;

                return (
                  <div
                    key={loan.id}
                    className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono text-[var(--fl-ink-subtle)]">{loan.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${loanStatusBadgeClass(loan.status)}`}
                          >
                            {loan.status}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${
                              rem.tone === 'err'
                                ? 'bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]'
                                : rem.tone === 'warn'
                                  ? 'bg-[var(--fl-warn-bg)] text-[var(--fl-warn-fg)] border-[var(--fl-warn-border)]'
                                  : 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                            }`}
                          >
                            {rem.text}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenDetail(loan.collection_id)}
                          className="text-left text-base font-bold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                        >
                          {loan.dc_title}
                        </button>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-[var(--fl-ink-muted)] pt-1">
                          <div>
                            <span className="text-[var(--fl-ink-subtle)]">Tanggal Pinjam: </span>
                            <span className="font-medium tabular-nums text-[var(--fl-ink)]">
                              {loan.loan_date
                                ? new Date(loan.loan_date).toLocaleDateString('id-ID')
                                : '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--fl-ink-subtle)]">Jatuh Tempo: </span>
                            <span className="font-medium tabular-nums text-[var(--fl-ink)]">
                              {loan.due_date
                                ? new Date(loan.due_date).toLocaleDateString('id-ID')
                                : '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--fl-ink-subtle)]">Perpanjangan: </span>
                            <span className="font-medium tabular-nums text-[var(--fl-ink)]">
                              {loan.extensions_count} / {policy?.max_extensions ?? 2} kali
                            </span>
                          </div>
                        </div>

                        {pendingExt ? (
                          <p className="text-xs text-[var(--fl-warn-fg)] bg-[var(--fl-warn-bg)] border border-[var(--fl-warn-border)] rounded-lg px-3 py-1.5 inline-block">
                            Permohonan perpanjangan sedang menunggu persetujuan admin.
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canExtend ? (
                          <button
                            type="button"
                            onClick={() => {
                              setExtendingLoanId(extendingLoanId === loan.id ? null : loan.id);
                              setExtensionReason('');
                            }}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg"
                          >
                            <CalendarClock
                              className="w-3.5 h-3.5 text-[var(--fl-accent-text)]"
                              aria-hidden="true"
                            />
                            Ajukan Perpanjangan
                          </button>
                        ) : null}

                        {loan.status !== 'Menunggu Pengembalian' ? (
                          <button
                            type="button"
                            onClick={() => handleRequestReturn(loan.id)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            Ajukan Pengembalian
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {extendingLoanId === loan.id ? (
                      <div className="pt-3 border-t border-[var(--fl-border)] flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          value={extensionReason}
                          onChange={(e) => setExtensionReason(e.target.value)}
                          placeholder={`Alasan perpanjangan (+${policy?.extension_duration_days ?? 5} hari)...`}
                          className="flex-1 min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRequestExtension(loan.id)}
                            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                          >
                            Kirim Permohonan
                          </button>
                          <button
                            type="button"
                            onClick={() => setExtendingLoanId(null)}
                            className="min-h-[40px] px-3 py-2 text-xs text-[var(--fl-ink-subtle)] hover:text-[var(--fl-ink)]"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        ) : null}

        {/* 4. LOAN REQUESTS ("Permohonan Peminjaman") */}
        {!loading && activeMenu === 'requests' ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--fl-border)]">
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                Daftar Permohonan Peminjaman
              </h2>
            </div>
            {requestLoansList.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                Tidak ada permohonan peminjaman yang menunggu persetujuan saat ini.
              </div>
            ) : (
              <div className="divide-y divide-[var(--fl-border)]">
                {requestLoansList.map((loan) => (
                  <div
                    key={loan.id}
                    className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-[var(--fl-ink-subtle)]">{loan.id}</span>
                        <span
                          className={`px-2 py-0.5 rounded border font-semibold ${loanStatusBadgeClass(loan.status)}`}
                        >
                          {loan.status}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(loan.collection_id)}
                        className="text-left text-sm font-bold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                      >
                        {loan.dc_title}
                      </button>
                      <p className="text-xs text-[var(--fl-ink-subtle)] tabular-nums">
                        Diajukan pada {new Date(loan.request_date).toLocaleString('id-ID')} · Durasi
                        usulan {loan.duration_days} hari
                      </p>
                      {loan.notes ? (
                        <p className="text-xs text-[var(--fl-ink-muted)]">Catatan: {loan.notes}</p>
                      ) : null}
                      {loan.rejection_reason ? (
                        <p className="text-xs text-[var(--fl-err-fg)]">
                          Alasan penolakan: {loan.rejection_reason}
                        </p>
                      ) : null}
                    </div>

                    {loan.status === 'Menunggu Persetujuan' ? (
                      <button
                        type="button"
                        onClick={() => handleCancelRequest(loan.id)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded-lg shrink-0 self-start sm:self-center"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Batalkan Permohonan
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* 5. LOAN HISTORY ("Riwayat Peminjaman") */}
        {!loading && activeMenu === 'history' ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--fl-border)]">
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                Riwayat Peminjaman &amp; Pengembalian
              </h2>
            </div>
            {historyLoansList.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                Belum ada riwayat peminjaman yang selesai.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] font-semibold text-[var(--fl-ink-muted)]">
                      <th className="py-3 px-4">ID Transaksi</th>
                      <th className="py-3 px-4">Judul Buku</th>
                      <th className="py-3 px-4">Tanggal Pinjam</th>
                      <th className="py-3 px-4">Tanggal Kembali</th>
                      <th className="py-3 px-4">Kondisi &amp; Denda</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fl-border)]">
                    {historyLoansList.map((loan) => (
                      <tr key={loan.id}>
                        <td className="py-3.5 px-4 font-mono text-[var(--fl-ink-subtle)] whitespace-nowrap">
                          {loan.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(loan.collection_id)}
                            className="font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] text-left"
                          >
                            {loan.dc_title}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.loan_date
                            ? new Date(loan.loan_date).toLocaleDateString('id-ID')
                            : '-'}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.returned_date
                            ? new Date(loan.returned_date).toLocaleDateString('id-ID')
                            : '-'}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.return_record ? (
                            <span>
                              {loan.return_record.book_condition}
                              {loan.return_record.fine_amount > 0
                                ? ` · Denda Rp ${loan.return_record.fine_amount.toLocaleString('id-ID')}`
                                : ''}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${loanStatusBadgeClass(loan.status)}`}
                          >
                            {loan.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}

        {/* 6. AUDIO SAYA (LISTENING HISTORY & FAVORITE AUDIOBOOKS) */}
        {!loading && activeMenu === 'audio' ? (
          <div className="space-y-6">
            <div className="bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--fl-ink)]">
                  Koleksi Audiobook &amp; Riwayat Pemutaran
                </h2>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  Posisi pemutaran tersimpan otomatis saat Anda mendengarkan audiobook di FikLib.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('audio')}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg shrink-0"
              >
                <Headphones className="w-4 h-4" aria-hidden="true" />
                Buka Audio Library
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Riwayat Dengarkan */}
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                  <h3 className="text-base font-bold text-[var(--fl-ink)]">
                    Riwayat Dengarkan ({audioHistory.length})
                  </h3>
                </div>
                {audioHistory.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
                    Anda belum mendengarkan audiobook apa pun.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--fl-border)]">
                    {audioHistory.map((item) => {
                      const isPlayingThis = activeAudiobook?.id === item.id && isPlayingAudio;
                      const pct = Math.min(
                        100,
                        Math.round(
                          ((item.playback_position || 0) / (item.duration_seconds || 1)) * 100
                        )
                      );
                      return (
                        <div key={item.id} className="p-5 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[var(--fl-accent-text)]">
                                {item.category}
                              </p>
                              <p className="text-sm font-bold text-[var(--fl-ink)] truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-[var(--fl-ink-subtle)]">
                                Narator: {item.narrator}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => playAudiobook(item)}
                              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] rounded-lg shrink-0"
                            >
                              {isPlayingThis ? (
                                <>
                                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                                  Jeda
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                  {item.completed ? 'Putar Ulang' : 'Lanjutkan'}
                                </>
                              )}
                            </button>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-[var(--fl-ink-muted)] tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                {item.completed ? (
                                  <>
                                    <CheckCircle2
                                      className="w-3.5 h-3.5 text-[var(--fl-ok-fg)]"
                                      aria-hidden="true"
                                    />
                                    Selesai didengarkan
                                  </>
                                ) : (
                                  <>
                                    Posisi: {formatAudioTime(item.playback_position)} /{' '}
                                    {formatAudioTime(item.duration_seconds)}
                                  </>
                                )}
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--fl-surface-alt)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--fl-accent-dark)] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Audiobook Favorit */}
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                  <h3 className="text-base font-bold text-[var(--fl-ink)]">
                    Audiobook Favorit ({audioFavorites.length})
                  </h3>
                </div>
                {audioFavorites.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
                    Belum ada audiobook yang disimpan ke favorit.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--fl-border)]">
                    {audioFavorites.map((item) => {
                      const isPlayingThis = activeAudiobook?.id === item.id && isPlayingAudio;
                      return (
                        <div
                          key={item.id}
                          className="p-5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs text-[var(--fl-accent-text)] font-semibold">
                              {item.category} · {formatAudioTime(item.duration_seconds)}
                            </p>
                            <p className="text-sm font-bold text-[var(--fl-ink)] truncate">
                              {item.title}
                            </p>
                            <p className="text-xs text-[var(--fl-ink-subtle)] truncate">
                              {item.author_name} · Narator: {item.narrator}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => playAudiobook(item)}
                              aria-label={isPlayingThis ? 'Jeda' : 'Putar'}
                              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]"
                            >
                              {isPlayingThis ? (
                                <Pause className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Play className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveAudioFavorite(item.id)}
                              aria-label={`Hapus ${item.title} dari favorit`}
                              className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] text-[var(--fl-ink-subtle)] hover:text-[var(--fl-err-fg)]"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* 7. NOTIFICATIONS */}
        {!loading && activeMenu === 'notifications' ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--fl-border)] flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                Notifikasi Sistem &amp; Sirkulasi
              </h2>
              {summary.unreadNotifications > 0 ? (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--fl-ok-fg)] bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] rounded-lg"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Tandai Semua Dibaca
                </button>
              ) : null}
            </div>
            {notifications.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                Belum ada notifikasi baru untuk akun Anda.
              </div>
            ) : (
              <div className="divide-y divide-[var(--fl-border)]">
                {notifications.map((ntf) => (
                  <div
                    key={ntf.id}
                    className={`p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      ntf.is_read ? 'bg-[var(--fl-surface)]' : 'bg-[var(--fl-bg)]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!ntf.is_read ? (
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]">
                            Belum dibaca
                          </span>
                        ) : null}
                        <p className="text-sm font-semibold text-[var(--fl-ink)]">{ntf.title}</p>
                      </div>
                      <p className="text-xs text-[var(--fl-ink-muted)] leading-relaxed">
                        {ntf.message}
                      </p>
                      <p className="text-[11px] text-[var(--fl-ink-subtle)] tabular-nums">
                        {new Date(ntf.created_at).toLocaleString('id-ID')}
                      </p>
                    </div>
                    {!ntf.is_read ? (
                      <button
                        type="button"
                        onClick={() => handleMarkNotifRead(ntf.id)}
                        className="text-xs font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] shrink-0 self-start sm:self-center"
                      >
                        Tandai Dibaca
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* 8. PROFILE + FAVORITES + DOWNLOAD HISTORY + SELF-SUBMISSION */}
        {!loading && activeMenu === 'profile' ? (
          <div className="space-y-6">
            <div className="flex items-center gap-4 border-b border-[var(--fl-border)] overflow-x-auto">
              {[
                {
                  id: 'account',
                  label: 'Data Akun & Keanggotaan',
                  icon: <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />,
                },
                {
                  id: 'favorites',
                  label: `Koleksi Favorit (${favorites.length})`,
                  icon: <Heart className="w-3.5 h-3.5" aria-hidden="true" />,
                },
                {
                  id: 'downloads',
                  label: `Riwayat Unduhan (${downloads.length})`,
                  icon: <Download className="w-3.5 h-3.5" aria-hidden="true" />,
                },
                {
                  id: 'submit',
                  label: `Unggah Karya (${submissions.length})`,
                  icon: <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProfileSubTab(tab.id as typeof profileSubTab)}
                  className={`inline-flex items-center gap-2 pb-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    profileSubTab === tab.id
                      ? 'border-[var(--fl-accent-dark)] text-[var(--fl-ink)]'
                      : 'border-transparent text-[var(--fl-ink-subtle)] hover:text-[var(--fl-ink)]'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>

            {profileSubTab === 'account' ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 max-w-2xl space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--fl-border)]">
                  <div>
                    <h2 className="text-base font-bold text-[var(--fl-ink)]">
                      Informasi Profil &amp; Anggota
                    </h2>
                    <p className="text-xs text-[var(--fl-ink-subtle)]">
                      Nomor Anggota:{' '}
                      <span className="font-mono text-[var(--fl-ink)]">{user.member_number}</span>
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded border bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]">
                    Keanggotaan {user.status === 'active' ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                {profMessage ? (
                  <div
                    role="status"
                    className="bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)] text-xs rounded-lg p-3"
                  >
                    {profMessage}
                  </div>
                ) : null}
                {profError ? (
                  <div
                    role="alert"
                    className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg p-3"
                  >
                    {profError}
                  </div>
                ) : null}

                <form onSubmit={handleProfileSave} className="space-y-4">
                  <div>
                    <label
                      htmlFor="prof-name"
                      className="block text-xs font-medium text-[var(--fl-ink)] mb-1"
                    >
                      Nama Lengkap
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      required
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="prof-aff"
                        className="block text-xs font-medium text-[var(--fl-ink)] mb-1"
                      >
                        Afiliasi / Institusi
                      </label>
                      <input
                        id="prof-aff"
                        type="text"
                        value={profAff}
                        onChange={(e) => setProfAff(e.target.value)}
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="prof-dept"
                        className="block text-xs font-medium text-[var(--fl-ink)] mb-1"
                      >
                        Fakultas / Program Studi
                      </label>
                      <input
                        id="prof-dept"
                        type="text"
                        value={profDept}
                        onChange={(e) => setProfDept(e.target.value)}
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>
                  </div>

                  <div className="border-t border-[var(--fl-border)] pt-4 space-y-3">
                    <p className="text-xs font-semibold text-[var(--fl-ink)]">
                      Ubah Kata Sandi (Opsional)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Kata sandi saat ini"
                        aria-label="Kata sandi saat ini"
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                      <input
                        type="password"
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Kata sandi baru (min. 8 karakter)"
                        aria-label="Kata sandi baru"
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors"
                    >
                      Simpan Perubahan
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPanelOpen(true)}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] hover:bg-[var(--fl-surface-hover)] rounded-lg"
                    >
                      <Accessibility className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
                      Preferensi Tema &amp; Aksesibilitas
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {profileSubTab === 'favorites' ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                  <h2 className="text-base font-bold text-[var(--fl-ink)]">
                    Koleksi Favorit Tersimpan
                  </h2>
                </div>
                {favorites.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                    Belum ada koleksi yang disimpan ke favorit.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--fl-border)]">
                    {favorites.map((item) => (
                      <div
                        key={item.id}
                        className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--fl-bg)]"
                      >
                        <div
                          onClick={() => onOpenDetail(item.id)}
                          className="cursor-pointer space-y-1 flex-1 min-w-0"
                        >
                          <p className="text-xs text-[var(--fl-ink-subtle)]">
                            <span className="font-semibold text-[var(--fl-accent-text)]">
                              {item.dc_type}
                            </span>{' '}
                            · {item.dc_date} · {item.authors.map((a) => a.name).join(', ')}
                          </p>
                          <h3 className="text-sm font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]">
                            {item.dc_title}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.collection_mode === 'digital' && item.allow_download ? (
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(item.id, item.pdf_original_name)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] rounded-lg"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              Unduh
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenDetail(item.id)}
                              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg"
                            >
                              Detail
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveFavorite(item.id)}
                            aria-label="Hapus dari favorit"
                            className="p-2 text-[var(--fl-ink-subtle)] hover:text-[var(--fl-err-fg)] rounded-lg border border-[var(--fl-border)]"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {profileSubTab === 'downloads' ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                  <h2 className="text-base font-bold text-[var(--fl-ink)]">
                    Riwayat Unduhan Dokumen Digital
                  </h2>
                </div>
                {downloads.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                    Anda belum mengunduh dokumen PDF apa pun.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--fl-border)]">
                    {downloads.map((dl) => (
                      <div
                        key={dl.history_id}
                        className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 flex-1 min-w-0">
                          <p className="text-xs text-[var(--fl-ink-subtle)] tabular-nums">
                            Diunduh pada {new Date(dl.downloaded_at).toLocaleString('id-ID')} ·{' '}
                            <span className="font-medium text-[var(--fl-accent-text)]">
                              {dl.dc_type}
                            </span>{' '}
                            · {formatBytes(dl.pdf_size)}
                          </p>
                          <button
                            type="button"
                            onClick={() => onOpenDetail(dl.id)}
                            className="text-left text-sm font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                          >
                            {dl.dc_title}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(dl.id, dl.pdf_original_name)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Unduh Ulang
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {profileSubTab === 'submit' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-bold text-[var(--fl-ink)]">
                      Kirim Karya Ilmiah ke Repository
                    </h2>
                    <p className="text-xs text-[var(--fl-ink-subtle)] mt-0.5">
                      Dokumen yang dikirim akan diverifikasi oleh administrator sebelum terbit ke
                      katalog publik.
                    </p>
                  </div>

                  {subMessage ? (
                    <div
                      role="status"
                      className="bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)] text-xs rounded-lg p-3"
                    >
                      {subMessage}
                    </div>
                  ) : null}
                  {subError ? (
                    <div
                      role="alert"
                      className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg p-3"
                    >
                      {subError}
                    </div>
                  ) : null}

                  <form onSubmit={handleDocSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Judul Karya Ilmiah (dc:title)
                      </label>
                      <input
                        type="text"
                        required
                        value={subTitle}
                        onChange={(e) => setSubTitle(e.target.value)}
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                          Jenis Dokumen (dc:type)
                        </label>
                        <select
                          value={subType}
                          onChange={(e) => setSubType(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                        >
                          {DOCUMENT_TYPES.filter((t) => t !== 'Buku').map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                          Tahun Terbit (dc:date)
                        </label>
                        <input
                          type="number"
                          min={1950}
                          max={2100}
                          value={subYear}
                          onChange={(e) => setSubYear(Number(e.target.value))}
                          className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Nama Penulis Utama (dc:creator)
                      </label>
                      <input
                        type="text"
                        required
                        value={subAuthorName}
                        onChange={(e) => setSubAuthorName(e.target.value)}
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Subjek Keilmuan
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-[var(--fl-border)] rounded-lg p-3 max-h-36 overflow-y-auto bg-[var(--fl-bg)]">
                        {subjects.map((s) => (
                          <label
                            key={s.id}
                            className="flex items-center gap-2 text-xs text-[var(--fl-ink)]"
                          >
                            <input
                              type="checkbox"
                              checked={subSubjectIds.includes(s.id)}
                              onChange={(e) => {
                                if (e.target.checked) setSubSubjectIds([...subSubjectIds, s.id]);
                                else setSubSubjectIds(subSubjectIds.filter((id) => id !== s.id));
                              }}
                            />
                            <span>{s.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Abstrak (dc:description)
                      </label>
                      <textarea
                        required
                        rows={4}
                        value={subAbstract}
                        onChange={(e) => setSubAbstract(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Kata Kunci (pisahkan dengan koma)
                      </label>
                      <input
                        type="text"
                        value={subKeywords}
                        onChange={(e) => setSubKeywords(e.target.value)}
                        placeholder="pembelajaran mesin, arsip digital, repository"
                        className="w-full min-h-[40px] px-3.5 py-2 text-sm bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                        Unggah Berkas PDF (Maks. 25 MB)
                      </label>
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        required
                        onChange={(e) => setSubPdf(e.target.files?.[0] || null)}
                        className="w-full text-xs text-[var(--fl-ink-muted)] file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border file:border-[var(--fl-ok-border)] file:text-xs file:font-semibold file:bg-[var(--fl-ok-bg)] file:text-[var(--fl-ok-fg)]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingDoc}
                      className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg transition-colors"
                    >
                      {submittingDoc ? 'Mengunggah PDF...' : 'Kirim untuk Verifikasi'}
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-5 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden self-start">
                  <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                    <h2 className="text-base font-bold text-[var(--fl-ink)]">
                      Status Pengiriman Saya
                    </h2>
                  </div>
                  {submissions.length === 0 ? (
                    <div className="p-8 text-center text-sm text-[var(--fl-ink-subtle)]">
                      Belum ada karya ilmiah yang Anda kirimkan.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--fl-border)]">
                      {submissions.map((sub) => (
                        <div key={sub.id} className="p-5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--fl-accent-text)]">
                              {sub.dc_type}
                            </span>
                            <span
                              className={`font-semibold ${
                                sub.status === 'published'
                                  ? 'text-[var(--fl-ok-fg)]'
                                  : sub.status === 'rejected'
                                    ? 'text-[var(--fl-err-fg)]'
                                    : 'text-[var(--fl-warn-fg)]'
                              }`}
                            >
                              {sub.status === 'published'
                                ? 'Diterbitkan'
                                : sub.status === 'rejected'
                                  ? 'Ditolak'
                                  : 'Menunggu Verifikasi'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenDetail(sub.id)}
                            className="text-left text-sm font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)]"
                          >
                            {sub.dc_title}
                          </button>
                          {sub.verification_note ? (
                            <p className="text-xs text-[var(--fl-ink-subtle)]">
                              Catatan: {sub.verification_note}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
