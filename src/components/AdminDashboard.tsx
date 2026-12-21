import React, { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  AlertCircle,
  BarChart3,
  Bell,
  BookMarked,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FolderKanban,
  FolderPlus,
  Globe,
  Headphones,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Sliders,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  type Author,
  type Category,
  type CollectionItem,
  type CollectionMode,
  type LoanPolicy,
  type LoanRecord,
  type NotificationItem,
  type ReturnRecord,
  type SiteSettings,
  type Subject,
  type User,
} from '../types/repository';
import { AdminAccessibilityTab } from './AdminAccessibilityTab';
import { AdminAudiobooksTab } from './AdminAudiobooksTab';
import { AdminCollectionModal } from './AdminCollectionModal';
import { formatBytes } from './CatalogPage';

type AdminTab =
  | 'overview'
  | 'collections'
  | 'audiobooks'
  | 'categories'
  | 'metadata'
  | 'users'
  | 'loans'
  | 'returns'
  | 'loan-settings'
  | 'notifications'
  | 'reports'
  | 'accessibility'
  | 'site-settings';

interface AdminOverviewData {
  totals: {
    totalCollections: number;
    publishedCollections: number;
    pendingCollections: number;
    rejectedCollections: number;
    physicalCollections: number;
    digitalCollections: number;
    totalDownloads: number;
    totalViews: number;
  };
  loanStats: {
    activeLoans: number;
    pendingLoans: number;
    returnRequestedLoans?: number;
    pendingExtensions?: number;
    totalReturns: number;
    overdueLoans: number;
  };
  totalUsers: number;
  totalAuthors: number;
  totalSubjects: number;
  byType: { type: string; count: number; downloads: number; loans: number }[];
  topDownloaded: {
    id: string;
    dc_title: string;
    dc_type: string;
    dc_date: number;
    collection_mode: CollectionMode;
    downloads_count: number;
    loans_count: number;
    views_count: number;
    status: string;
  }[];
}

interface ReportData {
  byType: {
    type: string;
    total_docs: number;
    published_docs: number;
    total_downloads: number;
    total_loans: number;
    total_views: number;
  }[];
  byYear: {
    year: number;
    total_docs: number;
    total_downloads: number;
    total_loans: number;
    total_views: number;
  }[];
  items: {
    id: string;
    dc_title: string;
    dc_type: string;
    dc_date: number;
    dc_identifier: string;
    collection_mode: CollectionMode;
    status: string;
    downloads_count: number;
    loans_count: number;
    views_count: number;
    pdf_size: number;
  }[];
}

interface AdminDashboardProps {
  onOpenDetail: (id: string) => void;
  onSiteSettingsUpdated: (settings: SiteSettings) => void;
  onLoggedOut: () => void;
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

export function AdminDashboard({
  onOpenDetail,
  onSiteSettingsUpdated,
  onLoggedOut,
}: AdminDashboardProps) {
  const { user, apiFetch, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [metadataSubTab, setMetadataSubTab] = useState<'verify' | 'authors' | 'subjects'>('verify');

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [actionableLoans, setActionableLoans] = useState<LoanRecord[]>([]);
  const [loanSummary, setLoanSummary] = useState<{
    total: number;
    pendingLoans: number;
    activeLoans: number;
    returnRequestedLoans: number;
    overdueLoans: number;
    returnedLoans: number;
    pendingExtensions: number;
  }>({
    total: 0,
    pendingLoans: 0,
    activeLoans: 0,
    returnRequestedLoans: 0,
    overdueLoans: 0,
    returnedLoans: 0,
    pendingExtensions: 0,
  });
  const [returnsList, setReturnsList] = useState<ReturnRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [reports, setReports] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [loanSubmitting, setLoanSubmitting] = useState(false);

  // Collection filters & modal
  const [collectionSearch, setCollectionSearch] = useState('');
  const [collectionStatusFilter, setCollectionStatusFilter] = useState('');
  const [collectionModeFilter, setCollectionModeFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CollectionItem | null>(null);

  // Verification modal/preview state
  const [rejectTarget, setRejectTarget] = useState<CollectionItem | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  // Categories CRUD
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catMode, setCatMode] = useState<CollectionMode>('digital');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  // Author & Subject CRUD
  const [authorName, setAuthorName] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [authorAff, setAuthorAff] = useState('Universitas FikLib');
  const [authorOrcid, setAuthorOrcid] = useState('');
  const [editingAuthorId, setEditingAuthorId] = useState<string | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [subjectDesc, setSubjectDesc] = useState('');
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);

  // Loan filters & action modals
  const [loanSearch, setLoanSearch] = useState('');
  const [loanStatusFilter, setLoanStatusFilter] = useState('');
  const [loanDateFilter, setLoanDateFilter] = useState('');

  const [detailLoan, setDetailLoan] = useState<LoanRecord | null>(null);
  const [approveLoanTarget, setApproveLoanTarget] = useState<LoanRecord | null>(null);
  const [approveDuration, setApproveDuration] = useState(7);
  const [approveLoanDate, setApproveLoanDate] = useState('');
  const [approveDueDate, setApproveDueDate] = useState('');
  const [approveStatus, setApproveStatus] = useState<'Sedang Dipinjam' | 'Disetujui'>(
    'Sedang Dipinjam'
  );

  const [rejectLoanTarget, setRejectLoanTarget] = useState<LoanRecord | null>(null);
  const [rejectLoanReason, setRejectLoanReason] = useState('');

  const [extendLoanTarget, setExtendLoanTarget] = useState<LoanRecord | null>(null);
  const [extendDays, setExtendDays] = useState(5);
  const [extendNote, setExtendNote] = useState('');

  const [returnLoanTarget, setReturnLoanTarget] = useState<LoanRecord | null>(null);
  const [returnCondition, setReturnCondition] = useState<
    'Baik' | 'Rusak Ringan' | 'Rusak Berat' | 'Hilang'
  >('Baik');
  const [returnNote, setReturnNote] = useState('');
  const [returnFineOverride, setReturnFineOverride] = useState('');

  // Loan policy form
  const [policyForm, setPolicyForm] = useState<LoanPolicy>({
    max_books_per_user: 3,
    loan_duration_days: 7,
    max_extensions: 2,
    extension_duration_days: 5,
    late_grace_days: 1,
    fine_enabled: true,
    fine_per_day: 2000,
    allow_borrow_with_active_loan: true,
    allow_overdue_user_borrow: false,
    require_admin_approval: true,
  });

  // Notifications broadcast form
  const [broadcastUserId, setBroadcastUserId] = useState('all');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');

  // Website settings form
  const [siteForm, setSiteForm] = useState<SiteSettings>({
    site_name: 'FikLib',
    site_tagline: '',
    library_address: '',
    library_email: '',
    library_phone: '',
    operating_hours: '',
    about_text: '',
  });

  // Report filters
  const [reportYear, setReportYear] = useState('');

  const loadAllAdminData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const colParams = new URLSearchParams();
      if (collectionSearch.trim()) colParams.set('q', collectionSearch.trim());
      if (collectionStatusFilter) colParams.set('status', collectionStatusFilter);
      if (collectionModeFilter) colParams.set('mode', collectionModeFilter);

      const loanParams = new URLSearchParams();
      if (loanSearch.trim()) loanParams.set('q', loanSearch.trim());
      if (loanStatusFilter) loanParams.set('status', loanStatusFilter);
      if (loanDateFilter) loanParams.set('date', loanDateFilter);

      const repParams = new URLSearchParams();
      if (reportYear) repParams.set('year', reportYear);

      const [
        ovRes,
        colRes,
        catRes,
        authRes,
        subRes,
        usrRes,
        loanRes,
        retRes,
        polRes,
        ntfRes,
        repRes,
        siteRes,
      ] = await Promise.all([
        apiFetch('/api/admin/overview', { cache: 'no-store' }),
        apiFetch(`/api/admin/collections?${colParams.toString()}`, { cache: 'no-store' }),
        fetch('/api/categories'),
        fetch('/api/authors'),
        fetch('/api/subjects'),
        apiFetch('/api/admin/users', { cache: 'no-store' }),
        apiFetch(`/api/admin/loans?${loanParams.toString()}`, { cache: 'no-store' }),
        apiFetch('/api/admin/returns', { cache: 'no-store' }),
        fetch('/api/loan-policy'),
        apiFetch('/api/admin/notifications', { cache: 'no-store' }),
        apiFetch(`/api/admin/reports?${repParams.toString()}`, { cache: 'no-store' }),
        fetch('/api/site-settings'),
      ]);

      if (ovRes.ok) {
        const ovData = await ovRes.json().catch(() => null);
        if (ovData) setOverview(ovData);
      }
      if (colRes.ok) {
        const cData = await colRes.json().catch(() => null);
        if (cData) setCollections(cData.collections || []);
      }
      if (catRes.ok) {
        const catData = await catRes.json().catch(() => null);
        if (catData) setCategories(catData.categories || []);
      }
      if (authRes.ok) {
        const aData = await authRes.json().catch(() => null);
        if (aData) setAuthors(aData.authors || []);
      }
      if (subRes.ok) {
        const subData = await subRes.json().catch(() => null);
        if (subData) setSubjects(subData.subjects || []);
      }
      if (usrRes.ok) {
        const uData = await usrRes.json().catch(() => null);
        if (uData) setUsersList(uData.users || []);
      }
      if (loanRes.ok) {
        const lData = await loanRes.json().catch(() => null);
        if (lData) {
          setLoans(lData.loans || []);
          setActionableLoans(lData.actionableLoans || lData.loans || []);
          if (lData.summary) setLoanSummary(lData.summary);
        }
      } else if (!silent) {
        const errData = await loanRes.json().catch(() => ({}));
        setFeedback({
          type: 'err',
          text: errData.error || 'Gagal memuat data peminjaman terbaru dari server.',
        });
      }
      if (retRes.ok) {
        const rData = await retRes.json().catch(() => null);
        if (rData) setReturnsList(rData.returns || []);
      } else if (!silent) {
        const errData = await retRes.json().catch(() => ({}));
        setFeedback({
          type: 'err',
          text: errData.error || 'Gagal memuat data pengembalian dari server.',
        });
      }
      if (polRes.ok) {
        const p = await polRes.json().catch(() => null);
        if (p?.policy) setPolicyForm(p.policy);
      }
      if (ntfRes.ok) {
        const nData = await ntfRes.json().catch(() => null);
        if (nData) setNotifications(nData.notifications || []);
      }
      if (repRes.ok) {
        const rpData = await repRes.json().catch(() => null);
        if (rpData) setReports(rpData);
      }
      if (siteRes.ok) {
        const s = await siteRes.json().catch(() => null);
        if (s?.settings) setSiteForm(s.settings);
      }
      setLastSyncedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch {
      if (!silent) {
        setFeedback({ type: 'err', text: 'Gagal terhubung ke server untuk memuat data admin.' });
      }
    } finally {
      if (silent) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, [
    apiFetch,
    collectionSearch,
    collectionStatusFilter,
    collectionModeFilter,
    loanSearch,
    loanStatusFilter,
    loanDateFilter,
    reportYear,
  ]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAllAdminData();
    }
  }, [user?.role, loadAllAdminData]);

  // Keep admin circulation data fresh when users borrow or request returns from another tab/device
  useEffect(() => {
    if (user?.role !== 'admin') return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadAllAdminData({ silent: true });
      }
    }, 10000);

    const handleFocus = () => {
      void loadAllAdminData({ silent: true });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadAllAdminData({ silent: true });
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user?.role, loadAllAdminData]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  if (!user || user.role !== 'admin') {
    return (
      <section className="max-w-3xl mx-auto px-4 py-16 text-center space-y-3">
        <h1 className="text-xl font-bold text-[var(--fl-ink)]">Akses Terbatas</h1>
        <p className="text-sm text-[var(--fl-ink-muted)]">
          Halaman Dashboard Admin hanya dapat diakses oleh pengguna dengan hak akses Administrator.
        </p>
      </section>
    );
  }

  const pendingQueue = collections.filter((c) => c.status === 'pending');
  const activeOrReturnLoans = actionableLoans.filter((l) =>
    ['Sedang Dipinjam', 'Disetujui', 'Menunggu Pengembalian', 'Terlambat'].includes(l.status)
  );
  const pendingApprovalCount = loanSummary.pendingLoans || overview?.loanStats?.pendingLoans || 0;
  const returnRequestedCount =
    loanSummary.returnRequestedLoans || overview?.loanStats?.returnRequestedLoans || 0;
  const pendingExtCount =
    loanSummary.pendingExtensions || overview?.loanStats?.pendingExtensions || 0;
  const overdueLoansCount = loanSummary.overdueLoans || overview?.loanStats?.overdueLoans || 0;
  const adminIncomingAlerts = notifications.filter(
    (n) => n.user_id === user.id && n.type.startsWith('admin_')
  );

  const computeEstimatedReturnFine = (dueDateIso: string | null) => {
    if (!dueDateIso) return { lateDays: 0, fineAmount: 0 };
    const dueMs = new Date(dueDateIso).getTime();
    if (Number.isNaN(dueMs)) return { lateDays: 0, fineAmount: 0 };
    const rawDaysLate = Math.floor((Date.now() - dueMs) / (1000 * 60 * 60 * 24));
    const lateDays = Math.max(0, rawDaysLate - (policyForm.late_grace_days || 0));
    const fineAmount =
      policyForm.fine_enabled && lateDays > 0 ? lateDays * (policyForm.fine_per_day || 0) : 0;
    return { lateDays, fineAmount };
  };

  // Handlers
  const handleDeleteCollection = async (item: CollectionItem) => {
    setFeedback(null);
    const res = await apiFetch(`/api/admin/collections/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Koleksi "${item.dc_title}" berhasil dihapus.` });
      void loadAllAdminData();
    } else {
      setFeedback({ type: 'err', text: data.error || 'Gagal menghapus koleksi.' });
    }
  };

  const handleVerifyCollection = async (
    id: string,
    status: 'published' | 'rejected',
    note = ''
  ) => {
    const res = await apiFetch(`/api/admin/collections/${encodeURIComponent(id)}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, verification_note: note }),
    });
    if (res.ok) {
      setRejectTarget(null);
      setRejectNote('');
      setFeedback({
        type: 'ok',
        text: status === 'published' ? 'Dokumen disetujui dan diterbitkan.' : 'Dokumen ditolak.',
      });
      void loadAllAdminData();
    }
  };

  const handlePreviewPdf = async (item: CollectionItem) => {
    const res = await apiFetch(`/api/collections/${encodeURIComponent(item.id)}/pdf`);
    if (!res.ok) return;
    const blob = await res.blob();
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    setPreviewPdfUrl(URL.createObjectURL(blob));
    setPreviewTitle(item.dc_title);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const url = editingCatId
      ? `/api/admin/categories/${encodeURIComponent(editingCatId)}`
      : '/api/admin/categories';
    const method = editingCatId ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      body: JSON.stringify({ name: catName, description: catDesc, default_mode: catMode }),
    });
    const data = await res.json();
    if (res.ok) {
      setCatName('');
      setCatDesc('');
      setCatMode('digital');
      setEditingCatId(null);
      setFeedback({ type: 'ok', text: 'Kategori koleksi berhasil disimpan.' });
      void loadAllAdminData();
    } else {
      setFeedback({ type: 'err', text: data.error || 'Gagal menyimpan kategori.' });
    }
  };

  const handleDeleteCategory = async (id: string) => {
    const res = await apiFetch(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) void loadAllAdminData();
  };

  const handleSaveAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const url = editingAuthorId
      ? `/api/admin/authors/${encodeURIComponent(editingAuthorId)}`
      : '/api/admin/authors';
    const method = editingAuthorId ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      body: JSON.stringify({
        name: authorName,
        email: authorEmail,
        affiliation: authorAff,
        orcid: authorOrcid,
      }),
    });
    if (res.ok) {
      setAuthorName('');
      setAuthorEmail('');
      setAuthorAff('Universitas FikLib');
      setAuthorOrcid('');
      setEditingAuthorId(null);
      setFeedback({ type: 'ok', text: 'Data penulis berhasil disimpan.' });
      void loadAllAdminData();
    }
  };

  const handleDeleteAuthor = async (id: string) => {
    const res = await apiFetch(`/api/admin/authors/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) void loadAllAdminData();
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const url = editingSubjectId
      ? `/api/admin/subjects/${encodeURIComponent(editingSubjectId)}`
      : '/api/admin/subjects';
    const method = editingSubjectId ? 'PUT' : 'POST';
    const res = await apiFetch(url, {
      method,
      body: JSON.stringify({
        name: subjectName,
        code: subjectCode,
        description: subjectDesc,
      }),
    });
    if (res.ok) {
      setSubjectName('');
      setSubjectCode('');
      setSubjectDesc('');
      setEditingSubjectId(null);
      setFeedback({ type: 'ok', text: 'Data subjek berhasil disimpan.' });
      void loadAllAdminData();
    }
  };

  const handleDeleteSubject = async (id: string) => {
    const res = await apiFetch(`/api/admin/subjects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) void loadAllAdminData();
  };

  const handleUpdateUser = async (
    targetUser: User,
    updates: { role?: 'admin' | 'user'; status?: 'active' | 'suspended' }
  ) => {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (res.ok) void loadAllAdminData();
  };

  // Loan approval / reject / extend / return / delete
  const addDaysToDateInput = (dateStr: string, days: number): string => {
    const base = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? new Date(`${dateStr}T00:00:00.000Z`)
      : new Date();
    const safeDays = Math.max(1, Number(days) || 1);
    return new Date(base.getTime() + safeDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  };

  const openApproveModal = (loan: LoanRecord) => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const dur = policyForm.loan_duration_days || 7;
    setModalError(null);
    setApproveLoanTarget(loan);
    setApproveDuration(dur);
    setApproveLoanDate(todayStr);
    setApproveDueDate(addDaysToDateInput(todayStr, dur));
    setApproveStatus('Sedang Dipinjam');
  };

  const handleApproveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveLoanTarget || loanSubmitting) return;
    setFeedback(null);
    setModalError(null);
    setLoanSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/admin/loans/${encodeURIComponent(approveLoanTarget.id)}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            loan_date: approveLoanDate,
            due_date: approveDueDate,
            duration_days: approveDuration,
            status: approveStatus,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setApproveLoanTarget(null);
        setFeedback({ type: 'ok', text: 'Permohonan peminjaman disetujui dan stok diperbarui.' });
        void loadAllAdminData({ silent: true });
      } else {
        const msg = data.error || 'Gagal menyetujui peminjaman.';
        setModalError(msg);
        setFeedback({ type: 'err', text: msg });
      }
    } catch {
      const msg = 'Gangguan jaringan saat menyetujui peminjaman.';
      setModalError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleRejectLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectLoanTarget || loanSubmitting) return;
    setFeedback(null);
    setModalError(null);
    setLoanSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/admin/loans/${encodeURIComponent(rejectLoanTarget.id)}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: rejectLoanReason }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setRejectLoanTarget(null);
        setRejectLoanReason('');
        setFeedback({ type: 'ok', text: 'Permohonan peminjaman ditolak.' });
        void loadAllAdminData({ silent: true });
      } else {
        const msg = data.error || 'Gagal menolak permohonan peminjaman.';
        setModalError(msg);
        setFeedback({ type: 'err', text: msg });
      }
    } catch {
      const msg = 'Gangguan jaringan saat menolak permohonan peminjaman.';
      setModalError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleExtendLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendLoanTarget || loanSubmitting) return;
    setFeedback(null);
    setModalError(null);
    setLoanSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/admin/loans/${encodeURIComponent(extendLoanTarget.id)}/extend`,
        {
          method: 'POST',
          body: JSON.stringify({ extra_days: extendDays, admin_note: extendNote }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setExtendLoanTarget(null);
        setExtendNote('');
        setFeedback({ type: 'ok', text: 'Masa peminjaman berhasil diperpanjang.' });
        void loadAllAdminData({ silent: true });
      } else {
        const msg = data.error || 'Gagal memperpanjang peminjaman.';
        setModalError(msg);
        setFeedback({ type: 'err', text: msg });
      }
    } catch {
      const msg = 'Gangguan jaringan saat memperpanjang peminjaman.';
      setModalError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleRejectExtension = async (loanId: string) => {
    if (loanSubmitting) return;
    setFeedback(null);
    setLoanSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/admin/loans/${encodeURIComponent(loanId)}/reject-extension`,
        {
          method: 'POST',
          body: JSON.stringify({ admin_note: 'Perpanjangan belum dapat disetujui.' }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'Permohonan perpanjangan ditolak.' });
        void loadAllAdminData({ silent: true });
      } else {
        setFeedback({ type: 'err', text: data.error || 'Gagal menolak permohonan perpanjangan.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gangguan jaringan saat menolak perpanjangan.' });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleProcessReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnLoanTarget || loanSubmitting) return;
    setFeedback(null);
    setModalError(null);
    setLoanSubmitting(true);
    try {
      const trimmedFine = returnFineOverride.trim();
      const parsedFine = trimmedFine === '' ? undefined : Number(trimmedFine);
      if (parsedFine !== undefined && (!Number.isFinite(parsedFine) || parsedFine < 0)) {
        const msg = 'Nominal denda penyesuaian harus berupa angka 0 atau lebih.';
        setModalError(msg);
        setLoanSubmitting(false);
        return;
      }

      const res = await apiFetch(
        `/api/admin/loans/${encodeURIComponent(returnLoanTarget.id)}/return`,
        {
          method: 'POST',
          body: JSON.stringify({
            book_condition: returnCondition,
            condition_note: returnNote,
            fine_override: parsedFine,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const stockText =
          typeof data.stock_available === 'number'
            ? ` Stok tersedia kini: ${data.stock_available}.`
            : '';
        setReturnLoanTarget(null);
        setReturnCondition('Baik');
        setReturnNote('');
        setReturnFineOverride('');
        setFeedback({
          type: 'ok',
          text: `Pengembalian buku berhasil diproses (${returnCondition}).${stockText}`,
        });
        void loadAllAdminData({ silent: true });
      } else {
        const msg = data.error || 'Gagal memproses pengembalian.';
        setModalError(msg);
        setFeedback({ type: 'err', text: msg });
      }
    } catch {
      const msg = 'Gangguan jaringan saat memproses pengembalian buku.';
      setModalError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleDeleteLoan = async (loanId: string) => {
    if (loanSubmitting) return;
    setFeedback(null);
    setLoanSubmitting(true);
    try {
      const res = await apiFetch(`/api/admin/loans/${encodeURIComponent(loanId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFeedback({ type: 'ok', text: 'Data transaksi peminjaman dihapus.' });
        void loadAllAdminData({ silent: true });
      } else {
        setFeedback({ type: 'err', text: data.error || 'Gagal menghapus transaksi.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gangguan jaringan saat menghapus transaksi.' });
    } finally {
      setLoanSubmitting(false);
    }
  };

  const handleSaveLoanSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await apiFetch('/api/admin/loan-settings', {
      method: 'PUT',
      body: JSON.stringify(policyForm),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.policy) setPolicyForm(data.policy);
      setFeedback({ type: 'ok', text: 'Kebijakan peminjaman berhasil diperbarui.' });
    }
  };

  const handleToggleCollectionBorrowable = async (col: CollectionItem) => {
    const formData = new FormData();
    formData.append('is_borrowable', String(!col.is_borrowable));
    const res = await apiFetch(`/api/admin/collections/${encodeURIComponent(col.id)}`, {
      method: 'PUT',
      body: formData,
    });
    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: `Status peminjaman "${col.dc_title}" diperbarui.`,
      });
      void loadAllAdminData();
    }
  };

  const handleBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await apiFetch('/api/admin/notifications/broadcast', {
      method: 'POST',
      body: JSON.stringify({
        user_id: broadcastUserId,
        title: broadcastTitle,
        message: broadcastMessage,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setBroadcastTitle('');
      setBroadcastMessage('');
      setFeedback({ type: 'ok', text: 'Notifikasi berhasil dikirim ke anggota.' });
      void loadAllAdminData();
    } else {
      setFeedback({ type: 'err', text: data.error || 'Gagal mengirim notifikasi.' });
    }
  };

  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await apiFetch('/api/admin/site-settings', {
      method: 'PUT',
      body: JSON.stringify(siteForm),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.settings) {
        setSiteForm(data.settings);
        onSiteSettingsUpdated(data.settings);
      }
      setFeedback({ type: 'ok', text: 'Pengaturan profil & kontak website berhasil disimpan.' });
    }
  };

  const handleExportCsv = async (endpoint: string, filename: string) => {
    const res = await apiFetch(endpoint);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'collections', label: 'Manajemen Koleksi', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'audiobooks', label: 'Audio Library', icon: <Headphones className="w-4 h-4" /> },
    { id: 'categories', label: 'Kategori Koleksi', icon: <FolderKanban className="w-4 h-4" /> },
    {
      id: 'metadata',
      label: 'Metadata',
      icon: <Sliders className="w-4 h-4" />,
      badge: overview?.totals.pendingCollections || pendingQueue.length,
    },
    { id: 'users', label: 'Manajemen Pengguna', icon: <Users className="w-4 h-4" /> },
    {
      id: 'loans',
      label: 'Manajemen Peminjaman',
      icon: <BookMarked className="w-4 h-4" />,
      badge: pendingApprovalCount + pendingExtCount,
    },
    {
      id: 'returns',
      label: 'Pengembalian',
      icon: <RotateCcw className="w-4 h-4" />,
      badge: returnRequestedCount > 0 ? returnRequestedCount : overdueLoansCount,
    },
    { id: 'loan-settings', label: 'Pengaturan Peminjaman', icon: <Settings className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: 'Notifikasi',
      icon: <Bell className="w-4 h-4" />,
      badge: adminIncomingAlerts.filter((n) => !n.is_read).length,
    },
    { id: 'reports', label: 'Laporan', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'accessibility', label: 'Aksesibilitas & Tema', icon: <Accessibility className="w-4 h-4" /> },
    { id: 'site-settings', label: 'Pengaturan Website', icon: <Globe className="w-4 h-4" /> },
  ];

  const maxTypeCount = Math.max(1, ...(overview?.byType.map((b) => b.count) || [1]));

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-transparent">
      {/* Minimalist Theme-Aware Sidebar */}
      <aside className="w-full lg:w-64 bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] shrink-0 flex flex-col border-b lg:border-b-0 lg:border-r border-[var(--fl-border)]">
        <div className="p-4 space-y-5">
          <div className="px-3 pt-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
              Administrator Console
            </p>
            <p className="text-sm font-bold text-[var(--fl-ink)] truncate mt-0.5">{user.name}</p>
            <p className="text-[11px] font-mono text-[var(--fl-ink-muted)] truncate">
              {user.member_number}
            </p>
          </div>

          <nav aria-label="Menu admin" className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setActiveTab(nav.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                    active
                      ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] font-semibold'
                      : 'text-[var(--fl-ink-muted)] hover:bg-[var(--fl-surface-hover)] hover:text-[var(--fl-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {nav.icon}
                    {nav.label}
                  </span>
                  {typeof nav.badge === 'number' && nav.badge > 0 ? (
                    <span
                      className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                        active
                          ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)]'
                          : 'bg-[var(--fl-surface)] text-[var(--fl-ink-muted)] border border-[var(--fl-border)]'
                      }`}
                    >
                      {nav.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:block pt-4 border-t border-[var(--fl-border)]">
            <button
              type="button"
              onClick={() => {
                logout();
                onLoggedOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-surface)] hover:bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded-lg transition-colors min-h-[40px]"
            >
              <LogOut className="w-4 h-4" />
              Keluar Sesi Admin
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 p-4 sm:p-8 pb-24 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--fl-border)] pb-5">
          <div>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              FikLib Admin / {navItems.find((n) => n.id === activeTab)?.label}
            </p>
            <h1 className="text-2xl font-bold text-[var(--fl-ink)] tracking-tight mt-0.5">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
            <button
              type="button"
              onClick={() => void loadAllAdminData({ silent: true })}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg transition-colors whitespace-nowrap min-h-[42px] disabled:opacity-60"
              title={lastSyncedAt ? `Terakhir diperbarui pukul ${lastSyncedAt}` : 'Muat ulang data dari server'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Memuat...' : 'Muat Ulang'}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
            >
              <FolderPlus className="w-4 h-4" />
              Tambah Koleksi Baru
            </button>

            <button
              type="button"
              onClick={() => {
                logout();
                onLoggedOut();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] hover:opacity-90 rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
            >
              <LogOut className="w-4 h-4" />
              Keluar Akun
            </button>
          </div>
        </div>

        {feedback ? (
          <div
            role="status"
            className={`text-xs rounded-lg px-4 py-3 border ${
              feedback.type === 'ok'
                ? 'bg-[var(--fl-ok-bg)] border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)]'
                : 'bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {/* 1. DASHBOARD OVERVIEW */}
        {activeTab === 'overview' && overview ? (
          <div className="space-y-6">
            {pendingApprovalCount > 0 || returnRequestedCount > 0 || overdueLoansCount > 0 || pendingExtCount > 0 ? (
              <div className="bg-[var(--fl-warn-bg)] border border-[var(--fl-warn-border)] text-[var(--fl-warn-fg)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Ada Aktivitas Sirkulasi yang Perlu Ditindaklanjuti</p>
                    <p>
                      {pendingApprovalCount > 0 ? `${pendingApprovalCount} permohonan pinjam baru` : ''}
                      {pendingApprovalCount > 0 && (returnRequestedCount > 0 || overdueLoansCount > 0 || pendingExtCount > 0) ? ' · ' : ''}
                      {returnRequestedCount > 0 ? `${returnRequestedCount} pengajuan pengembalian` : ''}
                      {returnRequestedCount > 0 && (overdueLoansCount > 0 || pendingExtCount > 0) ? ' · ' : ''}
                      {pendingExtCount > 0 ? `${pendingExtCount} permohonan perpanjangan` : ''}
                      {pendingExtCount > 0 && overdueLoansCount > 0 ? ' · ' : ''}
                      {overdueLoansCount > 0 ? `${overdueLoansCount} peminjaman terlambat` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {pendingApprovalCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLoanStatusFilter('Menunggu Persetujuan');
                        setActiveTab('loans');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                    >
                      Tinjau Peminjaman
                    </button>
                  ) : null}
                  {returnRequestedCount > 0 || overdueLoansCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('returns')}
                      className="px-3 py-1.5 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg"
                    >
                      Proses Pengembalian
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Total Koleksi</p>
                <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
                  {overview.totals.totalCollections}
                </p>
                <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1 tabular-nums">
                  {overview.totals.physicalCollections} fisik · {overview.totals.digitalCollections}{' '}
                  digital
                </p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Total Pengguna</p>
                <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
                  {overview.totalUsers}
                </p>
                <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1 tabular-nums">
                  {overview.totalAuthors} penulis tercatat
                </p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Peminjaman Aktif</p>
                <p className="text-2xl font-bold text-[var(--fl-accent-text)] tabular-nums mt-1">
                  {overview.loanStats?.activeLoans || 0}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('loans')}
                  className="text-[11px] font-semibold text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] mt-1"
                >
                  Kelola Sirkulasi
                </button>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Permohonan Menunggu</p>
                <p className="text-2xl font-bold text-[var(--fl-warn-fg)] tabular-nums mt-1">
                  {overview.loanStats?.pendingLoans || 0}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLoanStatusFilter('Menunggu Persetujuan');
                    setActiveTab('loans');
                  }}
                  className="text-[11px] font-semibold text-[var(--fl-warn-fg)] hover:text-[var(--fl-ink)] mt-1"
                >
                  Tinjau Antrean
                </button>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Total Pengembalian</p>
                <p className="text-2xl font-bold text-[var(--fl-ink)] tabular-nums mt-1">
                  {overview.loanStats?.totalReturns || 0}
                </p>
                <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Buku dikembalikan</p>
              </div>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5">
                <p className="text-xs text-[var(--fl-ink-muted)]">Total Keterlambatan</p>
                <p className="text-2xl font-bold text-[var(--fl-err-fg)] tabular-nums mt-1">
                  {overview.loanStats?.overdueLoans || 0}
                </p>
                <p className="text-[11px] text-[var(--fl-ink-muted)] mt-1">Melewati jatuh tempo</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4">
                <h2 className="text-sm font-bold text-[var(--fl-ink)]">
                  Distribusi Koleksi & Sirkulasi per Kategori
                </h2>
                <div className="space-y-3">
                  {overview.byType.map((entry) => (
                    <div key={entry.type} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--fl-ink)]">{entry.type}</span>
                        <span className="text-[var(--fl-ink-muted)] tabular-nums">
                          {entry.count} koleksi · {entry.downloads} unduhan · {entry.loans} pinjaman
                        </span>
                      </div>
                      <div className="h-2 bg-[var(--fl-surface-alt)] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[var(--fl-accent)] rounded-full"
                          style={{ width: `${Math.max(8, (entry.count / maxTypeCount) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[var(--fl-border)] flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[var(--fl-ink)]">
                    Koleksi Paling Banyak Diakses / Dipinjam
                  </h2>
                  <span className="text-xs text-[var(--fl-ink-muted)] tabular-nums">
                    {overview.totals.totalDownloads} total unduhan
                  </span>
                </div>
                <div className="divide-y divide-[var(--fl-border)]">
                  {overview.topDownloaded.map((doc) => (
                    <div
                      key={doc.id}
                      className="px-6 py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          {doc.collection_mode === 'physical' ? 'Buku Fisik' : 'Dokumen Digital'} ·{' '}
                          {doc.dc_type} · {doc.dc_date}
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenDetail(doc.id)}
                          className="text-left text-sm font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] truncate block max-w-md"
                        >
                          {doc.dc_title}
                        </button>
                      </div>
                      <span className="text-xs font-bold text-[var(--fl-accent-text)] tabular-nums shrink-0">
                        {doc.collection_mode === 'physical'
                          ? `${doc.loans_count} pinjam`
                          : `${doc.downloads_count} unduh`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* 2. MANAJEMEN KOLEKSI */}
        {activeTab === 'collections' ? (
          <div className="space-y-4">
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--fl-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={collectionSearch}
                  onChange={(e) => setCollectionSearch(e.target.value)}
                  placeholder="Cari judul, ISBN, identifier, atau kata kunci..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <select
                value={collectionModeFilter}
                onChange={(e) => setCollectionModeFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="">Semua Tipe (Fisik & Digital)</option>
                <option value="physical">Koleksi Fisik</option>
                <option value="digital">Dokumen Digital</option>
              </select>
              <select
                value={collectionStatusFilter}
                onChange={(e) => setCollectionStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="">Semua Status</option>
                <option value="published">Diterbitkan</option>
                <option value="pending">Menunggu Verifikasi</option>
                <option value="rejected">Ditolak</option>
              </select>
            </div>

            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-xs font-semibold text-[var(--fl-ink-muted)]">
                    <th className="py-3 px-4">Judul & Klasifikasi</th>
                    <th className="py-3 px-4">Tipe / Kategori</th>
                    <th className="py-3 px-4">Stok / Berkas</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Statistik</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fl-border)] text-sm">
                  {collections.map((item) => (
                    <tr key={item.id} className="hover:bg-[var(--fl-bg)]">
                      <td className="py-3.5 px-4 max-w-md">
                        <button
                          type="button"
                          onClick={() => onOpenDetail(item.id)}
                          className="text-left font-semibold text-[var(--fl-ink)] hover:text-[var(--fl-accent-text)] line-clamp-1"
                        >
                          {item.dc_title}
                        </button>
                        <p className="text-xs font-mono text-[var(--fl-ink-muted)] mt-0.5">
                          {item.collection_mode === 'physical'
                            ? `${item.classification_number || '-'} · ${item.shelf_location || '-'}`
                            : item.dc_identifier}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[var(--fl-ink-muted)]">
                        <span className="font-semibold text-[var(--fl-ink)]">
                          {item.collection_mode === 'physical' ? 'Fisik' : 'Digital'}
                        </span>{' '}
                        · {item.dc_type} ({item.dc_date})
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs text-[var(--fl-ink-muted)] tabular-nums">
                        {item.collection_mode === 'physical'
                          ? `Tersedia ${item.stock_available}/${item.stock_total}${item.is_borrowable ? '' : ' (Non-pinjam)'}`
                          : formatBytes(item.pdf_size)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold">
                        <span
                          className={
                            item.status === 'published'
                              ? 'text-[var(--fl-accent-text)]'
                              : item.status === 'pending'
                                ? 'text-[var(--fl-warn-fg)]'
                                : 'text-[var(--fl-err-fg)]'
                          }
                        >
                          {item.status === 'published'
                            ? 'Diterbitkan'
                            : item.status === 'pending'
                              ? 'Menunggu'
                              : 'Ditolak'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[var(--fl-ink)]">
                        {item.collection_mode === 'physical'
                          ? `${item.loans_count}x pinjam`
                          : `${item.downloads_count}x unduh`}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {item.collection_mode === 'digital' && item.pdf_filename ? (
                            <button
                              type="button"
                              onClick={() => handlePreviewPdf(item)}
                              title="Pratinjau PDF"
                              className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-accent-text)] rounded-md border border-[var(--fl-border)]"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setModalOpen(true);
                            }}
                            title="Edit Koleksi"
                            className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded-md border border-[var(--fl-border)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCollection(item)}
                            title="Hapus Koleksi"
                            className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-err-fg)] rounded-md border border-[var(--fl-border)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && collections.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-[var(--fl-ink-muted)]">
                        Tidak ada koleksi ditemukan.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* 2B. AUDIO LIBRARY ADMIN */}
        {activeTab === 'audiobooks' ? (
          <AdminAudiobooksTab collections={collections} onFeedback={setFeedback} />
        ) : null}

        {/* 3. KATEGORI KOLEKSI */}
        {activeTab === 'categories' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4 self-start">
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                {editingCatId ? 'Edit Kategori Koleksi' : 'Tambah Kategori Baru'}
              </h2>
              <form onSubmit={handleSaveCategory} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                    Nama Kategori *
                  </label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="cth. Majalah Ilmiah"
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                    Tipe Bawaan
                  </label>
                  <select
                    value={catMode}
                    onChange={(e) => setCatMode(e.target.value as CollectionMode)}
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  >
                    <option value="physical">Koleksi Fisik (Dapat Dipinjam)</option>
                    <option value="digital">Dokumen Digital (PDF)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                    Deskripsi Singkat
                  </label>
                  <textarea
                    rows={3}
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {editingCatId ? 'Simpan Perubahan' : 'Tambah Kategori'}
                  </button>
                  {editingCatId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(null);
                        setCatName('');
                        setCatDesc('');
                      }}
                      className="text-xs text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
                    >
                      Batal
                    </button>
                  ) : null}
                </div>
              </form>
            </div>

            <div className="lg:col-span-7 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Daftar Kategori ({categories.length})
                </h2>
              </div>
              <div className="divide-y divide-[var(--fl-border)]">
                {categories.map((cat) => (
                  <div key={cat.id} className="p-4 sm:px-6 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold text-[var(--fl-ink)]">{cat.name}</p>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--fl-surface-alt)] text-[var(--fl-ink-muted)] border border-[var(--fl-border)]">
                          {cat.default_mode === 'physical' ? 'Fisik' : 'Digital'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                        {cat.description || 'Tanpa deskripsi'} ·{' '}
                        <span className="tabular-nums">{cat.collection_count ?? 0} koleksi</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setCatName(cat.name);
                          setCatDesc(cat.description);
                          setCatMode(cat.default_mode);
                        }}
                        className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded border border-[var(--fl-border)]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat.id)}
                        className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-err-fg)] rounded border border-[var(--fl-border)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* 4. METADATA (VERIFIKASI, PENULIS, SUBJEK) */}
        {activeTab === 'metadata' ? (
          <div className="space-y-6">
            <div className="flex items-center gap-6 border-b border-[var(--fl-border)] overflow-x-auto">
              {[
                { id: 'verify', label: `Verifikasi Dokumen (${pendingQueue.length})` },
                { id: 'authors', label: `Kelola Penulis (${authors.length})` },
                { id: 'subjects', label: `Kelola Subjek (${subjects.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMetadataSubTab(t.id as typeof metadataSubTab)}
                  className={`pb-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    metadataSubTab === t.id
                      ? 'border-[var(--fl-ink)] text-[var(--fl-ink)]'
                      : 'border-transparent text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {metadataSubTab === 'verify' ? (
              <div className="space-y-4">
                {pendingQueue.length === 0 ? (
                  <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-12 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-[var(--fl-accent-text)] mx-auto" />
                    <p className="text-base font-bold text-[var(--fl-ink)]">
                      Seluruh Antrean Verifikasi Telah Diproses
                    </p>
                    <p className="text-sm text-[var(--fl-ink-muted)]">
                      Tidak ada karya digital yang menunggu verifikasi kurator saat ini.
                    </p>
                  </div>
                ) : (
                  pendingQueue.map((item) => (
                    <div
                      key={item.id}
                      className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-2">
                          <p className="text-xs text-[var(--fl-ink-muted)]">
                            <span className="font-semibold text-[var(--fl-warn-fg)]">Menunggu Verifikasi</span>{' '}
                            · {item.dc_type} · Tahun {item.dc_date} ·{' '}
                            <span className="font-mono">{item.dc_identifier}</span>
                          </p>
                          <h2 className="text-lg font-bold text-[var(--fl-ink)]">{item.dc_title}</h2>
                          <p className="text-xs text-[var(--fl-ink-muted)]">
                            Penulis: {item.authors.map((a) => a.name).join(', ') || '—'} · Berkas:{' '}
                            {item.pdf_original_name} ({formatBytes(item.pdf_size)})
                          </p>
                          <p className="text-sm text-[var(--fl-ink-muted)] leading-relaxed max-w-3xl">
                            {item.dc_description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {item.pdf_filename ? (
                            <button
                              type="button"
                              onClick={() => handlePreviewPdf(item)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Periksa PDF
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Sunting Metadata
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleVerifyCollection(
                                item.id,
                                'published',
                                'Lolos verifikasi kelengkapan metadata dan berkas.'
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Setujui & Terbitkan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectNote('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded-lg"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Tolak
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {metadataSubTab === 'authors' ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-5">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Pengelolaan Penulis ({authors.length})
                </h2>

                <form
                  onSubmit={handleSaveAuthor}
                  className="space-y-3 bg-[var(--fl-surface-alt)] p-4 rounded-xl border border-[var(--fl-border)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <input
                      type="text"
                      required
                      value={authorName}
                      onChange={(e) => setAuthorName(e.target.value)}
                      placeholder="Nama Penulis *"
                      className="px-3 py-2 text-xs bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                    <input
                      type="email"
                      value={authorEmail}
                      onChange={(e) => setAuthorEmail(e.target.value)}
                      placeholder="Email Penulis"
                      className="px-3 py-2 text-xs bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                    <input
                      type="text"
                      value={authorAff}
                      onChange={(e) => setAuthorAff(e.target.value)}
                      placeholder="Afiliasi / Fakultas"
                      className="px-3 py-2 text-xs bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                    <input
                      type="text"
                      value={authorOrcid}
                      onChange={(e) => setAuthorOrcid(e.target.value)}
                      placeholder="ORCID ID"
                      className="px-3 py-2 text-xs font-mono bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {editingAuthorId ? 'Perbarui Penulis' : 'Tambah Penulis'}
                    </button>
                    {editingAuthorId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAuthorId(null);
                          setAuthorName('');
                          setAuthorEmail('');
                          setAuthorAff('Universitas FikLib');
                          setAuthorOrcid('');
                        }}
                        className="text-xs text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
                      >
                        Batal
                      </button>
                    ) : null}
                  </div>
                </form>

                <div className="divide-y divide-[var(--fl-border)]">
                  {authors.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--fl-ink)] truncate">{a.name}</p>
                        <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                          {a.affiliation} {a.orcid ? `· ORCID ${a.orcid}` : ''} ·{' '}
                          <span className="tabular-nums">{a.collection_count ?? 0} karya</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAuthorId(a.id);
                            setAuthorName(a.name);
                            setAuthorEmail(a.email);
                            setAuthorAff(a.affiliation);
                            setAuthorOrcid(a.orcid);
                          }}
                          className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded border border-[var(--fl-border)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAuthor(a.id)}
                          className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-err-fg)] rounded border border-[var(--fl-border)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {metadataSubTab === 'subjects' ? (
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-5">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Pengelolaan Subjek ({subjects.length})
                </h2>

                <form
                  onSubmit={handleSaveSubject}
                  className="space-y-3 bg-[var(--fl-surface-alt)] p-4 rounded-xl border border-[var(--fl-border)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={subjectCode}
                      onChange={(e) => setSubjectCode(e.target.value)}
                      placeholder="Kode (DDC-004)"
                      className="px-3 py-2 text-xs font-mono bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                    <input
                      type="text"
                      required
                      value={subjectName}
                      onChange={(e) => setSubjectName(e.target.value)}
                      placeholder="Nama Subjek *"
                      className="sm:col-span-2 px-3 py-2 text-xs bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                    />
                  </div>
                  <input
                    type="text"
                    value={subjectDesc}
                    onChange={(e) => setSubjectDesc(e.target.value)}
                    placeholder="Deskripsi singkat cakupan subjek"
                    className="w-full px-3 py-2 text-xs bg-[var(--fl-surface)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {editingSubjectId ? 'Perbarui Subjek' : 'Tambah Subjek'}
                    </button>
                    {editingSubjectId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectId(null);
                          setSubjectName('');
                          setSubjectCode('');
                          setSubjectDesc('');
                        }}
                        className="text-xs text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
                      >
                        Batal
                      </button>
                    ) : null}
                  </div>
                </form>

                <div className="divide-y divide-[var(--fl-border)]">
                  {subjects.map((s) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--fl-ink)] truncate">
                          {s.code ? <span className="font-mono text-[var(--fl-accent-text)] mr-1.5">{s.code}</span> : null}
                          {s.name}
                        </p>
                        <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                          {s.description || 'Tanpa deskripsi'} ·{' '}
                          <span className="tabular-nums">{s.collection_count ?? 0} koleksi</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSubjectId(s.id);
                            setSubjectName(s.name);
                            setSubjectCode(s.code);
                            setSubjectDesc(s.description);
                          }}
                          className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded border border-[var(--fl-border)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubject(s.id)}
                          className="p-1.5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-err-fg)] rounded border border-[var(--fl-border)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* 5. MANAJEMEN PENGGUNA */}
        {activeTab === 'users' ? (
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-xs font-semibold text-[var(--fl-ink-muted)]">
                  <th className="py-3 px-4">Anggota & Email</th>
                  <th className="py-3 px-4">No. Anggota</th>
                  <th className="py-3 px-4">Afiliasi</th>
                  <th className="py-3 px-4">Hak Akses</th>
                  <th className="py-3 px-4">Status Akun</th>
                  <th className="py-3 px-4 text-right">Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fl-border)] text-sm">
                {usersList.map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[var(--fl-ink)]">{u.name}</p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">{u.email}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[var(--fl-ink-muted)]">
                        {u.member_number || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[var(--fl-ink-muted)]">
                        {u.affiliation || '—'}
                        {u.department ? ` · ${u.department}` : ''}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) =>
                            handleUpdateUser(u, { role: e.target.value as 'admin' | 'user' })
                          }
                          className="px-2.5 py-1 text-xs border border-[var(--fl-border)] rounded-md bg-[var(--fl-surface)] text-[var(--fl-ink)] disabled:opacity-60"
                        >
                          <option value="user">Anggota</option>
                          <option value="admin">Administrator</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() =>
                            handleUpdateUser(u, {
                              status: u.status === 'active' ? 'suspended' : 'active',
                            })
                          }
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md border disabled:opacity-50 ${
                            u.status === 'active'
                              ? 'border-[var(--fl-ok-border)] bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)]'
                              : 'border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)]'
                          }`}
                        >
                          {u.status === 'active' ? 'Aktif' : 'Dinonaktifkan'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs text-[var(--fl-ink-muted)] tabular-nums">
                        {u.active_loans_count ?? 0} pinjam · {u.download_count ?? 0} unduh
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* 6. MANAJEMEN PEMINJAMAN */}
        {activeTab === 'loans' ? (
          <div className="space-y-4">
            {pendingApprovalCount > 0 || returnRequestedCount > 0 || pendingExtCount > 0 ? (
              <div className="bg-[var(--fl-warn-bg)] border border-[var(--fl-warn-border)] text-[var(--fl-warn-fg)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold">Antrean Sirkulasi Aktif</p>
                  <p>
                    Menunggu Persetujuan: <strong>{pendingApprovalCount}</strong> · Menunggu Pengembalian:{' '}
                    <strong>{returnRequestedCount}</strong> · Perpanjangan Menunggu:{' '}
                    <strong>{pendingExtCount}</strong>
                    {lastSyncedAt ? ` · Sinkron ${lastSyncedAt}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {pendingApprovalCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setLoanStatusFilter('Menunggu Persetujuan')}
                      className="px-3 py-1.5 font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                    >
                      Lihat Menunggu Persetujuan
                    </button>
                  ) : null}
                  {returnRequestedCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setLoanStatusFilter('Menunggu Pengembalian')}
                      className="px-3 py-1.5 font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg"
                    >
                      Lihat Pengajuan Kembali
                    </button>
                  ) : null}
                  {(loanStatusFilter || loanSearch || loanDateFilter) ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLoanStatusFilter('');
                        setLoanSearch('');
                        setLoanDateFilter('');
                      }}
                      className="px-3 py-1.5 font-semibold text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
                    >
                      Reset Filter
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col lg:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--fl-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={loanSearch}
                  onChange={(e) => setLoanSearch(e.target.value)}
                  placeholder="Cari ID transaksi, nama peminjam, atau judul buku..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <input
                type="date"
                value={loanDateFilter}
                onChange={(e) => setLoanDateFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
              <select
                value={loanStatusFilter}
                onChange={(e) => setLoanStatusFilter(e.target.value)}
                className="px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="">Semua Status</option>
                <option value="Menunggu Persetujuan">Menunggu Persetujuan</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Sedang Dipinjam">Sedang Dipinjam</option>
                <option value="Menunggu Pengembalian">Menunggu Pengembalian</option>
                <option value="Terlambat">Terlambat</option>
                <option value="Dikembalikan">Dikembalikan</option>
                <option value="Ditolak">Ditolak</option>
                <option value="Dibatalkan">Dibatalkan</option>
              </select>
              <button
                type="button"
                onClick={() => void loadAllAdminData({ silent: true })}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-bg)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Segarkan
              </button>
              <button
                type="button"
                onClick={() =>
                  handleExportCsv('/api/admin/loans/export', 'laporan-peminjaman-fiklib.csv')
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Ekspor CSV
              </button>
            </div>

            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-xs font-semibold text-[var(--fl-ink-muted)]">
                    <th className="py-3 px-4">ID Transaksi</th>
                    <th className="py-3 px-4">Nama Peminjam</th>
                    <th className="py-3 px-4">Judul Buku</th>
                    <th className="py-3 px-4">Tanggal Pinjam</th>
                    <th className="py-3 px-4">Tanggal Jatuh Tempo</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fl-border)] text-xs">
                  {loans.map((loan) => {
                    const hasPendingExt = loan.extensions?.some((ex) => ex.status === 'Menunggu');
                    const isPending = loan.status === 'Menunggu Persetujuan';
                    const isActive = [
                      'Sedang Dipinjam',
                      'Disetujui',
                      'Menunggu Pengembalian',
                      'Terlambat',
                    ].includes(loan.status);

                    return (
                      <tr key={loan.id} className="hover:bg-[var(--fl-bg)]">
                        <td className="py-3.5 px-4 font-mono text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[var(--fl-ink)]">{loan.borrower_name}</p>
                          <p className="text-[11px] text-[var(--fl-ink-muted)]">{loan.borrower_member_number}</p>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <p className="font-semibold text-[var(--fl-ink)] line-clamp-1">
                            {loan.dc_title}
                          </p>
                          {hasPendingExt ? (
                            <span className="inline-block mt-0.5 text-[11px] font-semibold text-[var(--fl-warn-fg)]">
                              Ada permohonan perpanjangan
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.loan_date
                            ? new Date(loan.loan_date).toLocaleDateString('id-ID')
                            : '-'}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {loan.due_date
                            ? new Date(loan.due_date).toLocaleDateString('id-ID')
                            : '-'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${loanStatusBadgeClass(loan.status)}`}
                          >
                            {loan.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailLoan(loan)}
                              className="px-2.5 py-1 text-[11px] font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded"
                            >
                              Detail
                            </button>
                            {isPending ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openApproveModal(loan)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded"
                                >
                                  Setujui
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectLoanTarget(loan);
                                    setRejectLoanReason('');
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-err-fg)] bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] rounded"
                                >
                                  Tolak
                                </button>
                              </>
                            ) : null}
                            {isActive ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setReturnLoanTarget(loan);
                                    setReturnCondition('Baik');
                                    setReturnNote('');
                                    setReturnFineOverride('');
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded"
                                >
                                  Proses Pengembalian
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalError(null);
                                    setExtendLoanTarget(loan);
                                    setExtendDays(policyForm.extension_duration_days || 5);
                                    setExtendNote('');
                                  }}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-[var(--fl-ok-fg)] bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] rounded"
                                >
                                  Perpanjang
                                </button>
                              </>
                            ) : null}
                            {!isActive ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteLoan(loan.id)}
                                title="Hapus Transaksi"
                                className="p-1 text-[var(--fl-ink-muted)] hover:text-[var(--fl-err-fg)] border border-[var(--fl-border)] rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {loans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-sm text-[var(--fl-ink-muted)]">
                        Tidak ada transaksi peminjaman yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* 7. PENGEMBALIAN */}
        {activeTab === 'returns' ? (
          <div className="space-y-6">
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[var(--fl-ink)]">
                    Buku Aktif / Siap Diproses Pengembalian ({activeOrReturnLoans.length})
                  </h2>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                    Menampilkan seluruh buku aktif tanpa terpengaruh filter di tab Peminjaman.
                    {returnRequestedCount > 0 ? ` ${returnRequestedCount} buku diajukan kembali oleh peminjam.` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAllAdminData({ silent: true })}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-bg)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg shrink-0 self-start sm:self-center disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  Segarkan Antrean
                </button>
              </div>
              {activeOrReturnLoans.length === 0 ? (
                <div className="p-8 text-center text-sm text-[var(--fl-ink-muted)]">
                  Tidak ada buku yang sedang menunggu pengembalian.
                </div>
              ) : (
                <div className="divide-y divide-[var(--fl-border)]">
                  {activeOrReturnLoans.map((loan) => (
                    <div
                      key={loan.id}
                      className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-[var(--fl-ink-muted)]">{loan.id}</span>
                          <span
                            className={`px-2 py-0.5 rounded border font-semibold ${loanStatusBadgeClass(loan.status)}`}
                          >
                            {loan.status}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-[var(--fl-ink)]">{loan.dc_title}</p>
                        <p className="text-xs text-[var(--fl-ink-muted)]">
                          Peminjam: {loan.borrower_name} ({loan.borrower_email}) · Jatuh tempo:{' '}
                          {loan.due_date ? new Date(loan.due_date).toLocaleDateString('id-ID') : '-'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModalError(null);
                          setReturnLoanTarget(loan);
                          setReturnCondition('Baik');
                          setReturnNote('');
                          setReturnFineOverride('');
                        }}
                        className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg shrink-0 self-start sm:self-center"
                      >
                        Verifikasi & Terima Buku
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Riwayat Pengembalian Diproses ({returnsList.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] font-semibold text-[var(--fl-ink-muted)]">
                      <th className="py-3 px-4">Tanggal Kembali</th>
                      <th className="py-3 px-4">ID Transaksi</th>
                      <th className="py-3 px-4">Peminjam</th>
                      <th className="py-3 px-4">Judul Buku</th>
                      <th className="py-3 px-4">Kondisi</th>
                      <th className="py-3 px-4 text-right">Telat / Denda</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fl-border)]">
                    {returnsList.map((ret) => (
                      <tr key={ret.id}>
                        <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {new Date(ret.returned_at).toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[var(--fl-ink-muted)] whitespace-nowrap">
                          {ret.loan_id}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[var(--fl-ink)]">
                          {ret.borrower_name}
                        </td>
                        <td className="py-3.5 px-4 text-[var(--fl-ink)]">{ret.dc_title}</td>
                        <td className="py-3.5 px-4 font-semibold text-[var(--fl-accent-text)]">
                          {ret.book_condition}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[var(--fl-ink)] whitespace-nowrap">
                          {ret.late_days > 0 ? `${ret.late_days} hari · ` : ''}
                          {ret.fine_amount > 0
                            ? `Rp ${ret.fine_amount.toLocaleString('id-ID')}`
                            : 'Rp 0'}
                        </td>
                      </tr>
                    ))}
                    {returnsList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-sm text-[var(--fl-ink-muted)]">
                          Belum ada pengembalian yang dicatat.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}

        {/* 8. PENGATURAN PEMINJAMAN (DINAMIS) */}
        {activeTab === 'loan-settings' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveLoanSettings}
              className="lg:col-span-7 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Kebijakan Sirkulasi & Peminjaman Dinamis
                </h2>
                <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                  Perubahan di sini langsung berlaku pada halaman layanan, detail buku, dan validasi
                  permohonan peminjaman.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Maksimal Buku per Pengguna
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={policyForm.max_books_per_user}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, max_books_per_user: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Durasi Peminjaman Standar (Hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={policyForm.loan_duration_days}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, loan_duration_days: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Maksimal Perpanjangan (Kali)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={policyForm.max_extensions}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, max_extensions: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Tambahan Hari Perpanjangan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={policyForm.extension_duration_days}
                    onChange={(e) =>
                      setPolicyForm({
                        ...policyForm,
                        extension_duration_days: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Batas Toleransi Keterlambatan (Hari)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={policyForm.late_grace_days}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, late_grace_days: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Nominal Denda per Hari (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={policyForm.fine_per_day}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, fine_per_day: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-[var(--fl-border)] text-xs text-[var(--fl-ink)]">
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={policyForm.fine_enabled}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, fine_enabled: e.target.checked })
                    }
                  />
                  <span>Aktifkan perhitungan denda keterlambatan otomatis</span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={policyForm.require_admin_approval}
                    onChange={(e) =>
                      setPolicyForm({ ...policyForm, require_admin_approval: e.target.checked })
                    }
                  />
                  <span>Wajibkan persetujuan admin sebelum peminjaman aktif</span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={policyForm.allow_borrow_with_active_loan}
                    onChange={(e) =>
                      setPolicyForm({
                        ...policyForm,
                        allow_borrow_with_active_loan: e.target.checked,
                      })
                    }
                  />
                  <span>Izinkan anggota meminjam buku baru saat masih ada peminjaman aktif</span>
                </label>
                <label className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={policyForm.allow_overdue_user_borrow}
                    onChange={(e) =>
                      setPolicyForm({
                        ...policyForm,
                        allow_overdue_user_borrow: e.target.checked,
                      })
                    }
                  />
                  <span>Izinkan anggota meminjam saat memiliki transaksi terlambat</span>
                </label>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
              >
                Simpan Pengaturan Peminjaman
              </button>
            </form>

            <div className="lg:col-span-5 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4 self-start">
              <div>
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Status Sirkulasi Koleksi Fisik
                </h2>
                <p className="text-xs text-[var(--fl-ink-muted)]">
                  Tentukan buku fisik mana yang dapat dipinjam atau hanya dibaca di tempat.
                </p>
              </div>
              <div className="divide-y divide-[var(--fl-border)] max-h-[420px] overflow-y-auto">
                {collections
                  .filter((c) => c.collection_mode === 'physical')
                  .map((col) => (
                    <div key={col.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--fl-ink)] truncate">
                          {col.dc_title}
                        </p>
                        <p className="text-[11px] text-[var(--fl-ink-muted)] tabular-nums">
                          Stok {col.stock_available}/{col.stock_total} · {col.shelf_location}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleCollectionBorrowable(col)}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border shrink-0 ${
                          col.is_borrowable
                            ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                            : 'bg-[var(--fl-neutral-bg)] text-[var(--fl-neutral-fg)] border-[var(--fl-neutral-border)]'
                        }`}
                      >
                        {col.is_borrowable ? 'Bisa Dipinjam' : 'Baca di Tempat'}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* 9. NOTIFIKASI */}
        {activeTab === 'notifications' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleBroadcastNotification}
              className="lg:col-span-5 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4 self-start"
            >
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                Kirim Notifikasi / Pengingat Anggota
              </h2>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Penerima Notifikasi
                </label>
                <select
                  value={broadcastUserId}
                  onChange={(e) => setBroadcastUserId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                >
                  <option value="all">Semua Anggota Aktif</option>
                  {usersList
                    .filter((u) => u.role === 'user')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Judul Pemberitahuan *
                </label>
                <input
                  type="text"
                  required
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder="cth. Pengingat Pengembalian Buku Semester"
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Isi Pesan *
                </label>
                <textarea
                  rows={4}
                  required
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim Notifikasi
              </button>
            </form>

            <div className="lg:col-span-7 bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[var(--fl-border)]">
                <h2 className="text-base font-bold text-[var(--fl-ink)]">
                  Log Notifikasi Sistem ({notifications.length})
                </h2>
              </div>
              <div className="divide-y divide-[var(--fl-border)] max-h-[520px] overflow-y-auto">
                {notifications.map((ntf) => (
                  <div key={ntf.id} className="p-4 sm:px-6 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--fl-ink)]">{ntf.title}</span>
                      <span className="text-[var(--fl-ink-muted)] tabular-nums">
                        {new Date(ntf.created_at).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--fl-ink-muted)]">{ntf.message}</p>
                    <p className="text-[11px] text-[var(--fl-ink-muted)]">
                      Kepada: {ntf.user_name} ({ntf.user_email})
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* 10. LAPORAN */}
        {activeTab === 'reports' && reports ? (
          <div className="space-y-6">
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-[var(--fl-ink-muted)]">Filter Tahun:</label>
                <select
                  value={reportYear}
                  onChange={(e) => setReportYear(e.target.value)}
                  className="px-3 py-1.5 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                >
                  <option value="">Semua Tahun</option>
                  {[2026, 2025, 2024, 2023].map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleExportCsv('/api/admin/reports/export', 'laporan-koleksi-fiklib.csv')
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
                >
                  <Download className="w-4 h-4" />
                  Ekspor Koleksi CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleExportCsv('/api/admin/loans/export', 'laporan-peminjaman-fiklib.csv')
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-ink)] bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg"
                >
                  <ClipboardList className="w-4 h-4" />
                  Ekspor Peminjaman CSV
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)]">
                  <h2 className="text-sm font-bold text-[var(--fl-ink)]">
                    Rekapitulasi per Kategori Koleksi
                  </h2>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--fl-border)] text-[var(--fl-ink-muted)]">
                      <th className="py-2.5 px-4">Kategori</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">Unduhan</th>
                      <th className="py-2.5 px-4 text-right">Pinjaman</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fl-border)]">
                    {reports.byType.map((row) => (
                      <tr key={row.type}>
                        <td className="py-2.5 px-4 font-semibold text-[var(--fl-ink)]">{row.type}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-ink)]">{row.total_docs}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-accent-text)] font-semibold">
                          {row.total_downloads}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-ink)] font-semibold">
                          {row.total_loans}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)]">
                  <h2 className="text-sm font-bold text-[var(--fl-ink)]">Rekapitulasi per Tahun</h2>
                </div>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--fl-border)] text-[var(--fl-ink-muted)]">
                      <th className="py-2.5 px-4">Tahun</th>
                      <th className="py-2.5 px-4 text-right">Koleksi</th>
                      <th className="py-2.5 px-4 text-right">Unduhan</th>
                      <th className="py-2.5 px-4 text-right">Pinjaman</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fl-border)]">
                    {reports.byYear.map((row) => (
                      <tr key={row.year}>
                        <td className="py-2.5 px-4 font-semibold text-[var(--fl-ink)] tabular-nums">
                          {row.year}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-ink)]">{row.total_docs}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-accent-text)] font-semibold">
                          {row.total_downloads}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--fl-ink)] font-semibold">
                          {row.total_loans}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}

        {/* 10B. AKSESIBILITAS & TEMA */}
        {activeTab === 'accessibility' ? <AdminAccessibilityTab onFeedback={setFeedback} /> : null}

        {/* 11. PENGATURAN WEBSITE */}
        {activeTab === 'site-settings' ? (
          <form
            onSubmit={handleSaveSiteSettings}
            className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 max-w-3xl space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-[var(--fl-ink)]">
                Profil Perpustakaan & Informasi Footer
              </h2>
              <p className="text-xs text-[var(--fl-ink-muted)]">
                Informasi ini ditampilkan di halaman Tentang Perpustakaan dan bagian Footer.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Nama Perpustakaan
                </label>
                <input
                  type="text"
                  required
                  value={siteForm.site_name}
                  onChange={(e) => setSiteForm({ ...siteForm, site_name: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Tagline Singkat
                </label>
                <input
                  type="text"
                  value={siteForm.site_tagline}
                  onChange={(e) => setSiteForm({ ...siteForm, site_tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Email Resmi Perpustakaan
                </label>
                <input
                  type="email"
                  value={siteForm.library_email}
                  onChange={(e) => setSiteForm({ ...siteForm, library_email: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                  Nomor Telepon
                </label>
                <input
                  type="text"
                  value={siteForm.library_phone}
                  onChange={(e) => setSiteForm({ ...siteForm, library_phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                Jam Layanan Sirkulasi
              </label>
              <input
                type="text"
                value={siteForm.operating_hours}
                onChange={(e) => setSiteForm({ ...siteForm, operating_hours: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                Alamat Gedung Perpustakaan
              </label>
              <input
                type="text"
                value={siteForm.library_address}
                onChange={(e) => setSiteForm({ ...siteForm, library_address: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--fl-ink)] mb-1">
                Deskripsi Tentang Perpustakaan
              </label>
              <textarea
                rows={4}
                value={siteForm.about_text}
                onChange={(e) => setSiteForm({ ...siteForm, about_text: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg"
            >
              Simpan Pengaturan Website
            </button>
          </form>
        ) : null}
      </div>

      {/* Add / Edit Collection Modal */}
      <AdminCollectionModal
        isOpen={modalOpen}
        editingItem={editingItem}
        categories={categories}
        authors={authors}
        subjects={subjects}
        onClose={() => setModalOpen(false)}
        onSaved={() => void loadAllAdminData()}
      />

      {/* Reject Document Modal */}
      {rejectTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[var(--fl-ink)]">Tolak Dokumen</h3>
            <p className="text-xs text-[var(--fl-ink-muted)]">{rejectTarget.dc_title}</p>
            <textarea
              rows={3}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Tuliskan alasan penolakan atau revisi..."
              className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-err-fg)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() =>
                  handleVerifyCollection(
                    rejectTarget.id,
                    'rejected',
                    rejectNote || 'Metadata atau berkas PDF perlu diperbaiki.'
                  )
                }
                className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-err-fg)] hover:opacity-90 rounded-lg"
              >
                Konfirmasi Tolak
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Loan Detail Modal */}
      {detailLoan ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--fl-border)] pb-3">
              <div>
                <p className="text-xs font-mono text-[var(--fl-ink-muted)]">{detailLoan.id}</p>
                <h3 className="text-base font-bold text-[var(--fl-ink)]">Detail Transaksi Peminjaman</h3>
              </div>
              <button type="button" onClick={() => setDetailLoan(null)}>
                <X className="w-5 h-5 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-[var(--fl-ink)]">
              <p>
                <span className="text-[var(--fl-ink-muted)]">Peminjam:</span>{' '}
                <strong>{detailLoan.borrower_name}</strong> ({detailLoan.borrower_email})
              </p>
              <p>
                <span className="text-[var(--fl-ink-muted)]">No. Anggota:</span>{' '}
                <span className="font-mono">{detailLoan.borrower_member_number || '-'}</span>
              </p>
              <p>
                <span className="text-[var(--fl-ink-muted)]">Judul Buku:</span>{' '}
                <strong>{detailLoan.dc_title}</strong>
              </p>
              <p>
                <span className="text-[var(--fl-ink-muted)]">Lokasi Rak:</span>{' '}
                {detailLoan.classification_number} · {detailLoan.shelf_location}
              </p>
              <p>
                <span className="text-[var(--fl-ink-muted)]">Status:</span>{' '}
                <span
                  className={`px-2 py-0.5 rounded border font-semibold ${loanStatusBadgeClass(detailLoan.status)}`}
                >
                  {detailLoan.status}
                </span>
              </p>
              {detailLoan.notes ? (
                <p>
                  <span className="text-[var(--fl-ink-muted)]">Catatan Peminjam:</span> {detailLoan.notes}
                </p>
              ) : null}
              {detailLoan.return_record ? (
                <div className="pt-2 border-t border-[var(--fl-border)] space-y-1 bg-[var(--fl-ok-bg)]/50 rounded-lg p-3">
                  <p className="font-bold text-[var(--fl-ok-fg)]">Ringkasan Pengembalian:</p>
                  <p>
                    Tanggal Kembali: {new Date(detailLoan.return_record.returned_at).toLocaleString('id-ID')}
                  </p>
                  <p>Kondisi Buku: <strong>{detailLoan.return_record.book_condition}</strong></p>
                  <p>
                    Keterlambatan / Denda: {detailLoan.return_record.late_days} hari · Rp{' '}
                    {detailLoan.return_record.fine_amount.toLocaleString('id-ID')}
                  </p>
                  {detailLoan.return_record.condition_note ? (
                    <p>Catatan: {detailLoan.return_record.condition_note}</p>
                  ) : null}
                </div>
              ) : null}
              {detailLoan.extensions?.length > 0 ? (
                <div className="pt-2 border-t border-[var(--fl-border)] space-y-1.5">
                  <p className="font-bold text-[var(--fl-ink)]">Riwayat Perpanjangan:</p>
                  {detailLoan.extensions.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between gap-2 bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded p-2"
                    >
                      <span>
                        +{ex.requested_days} hari · {ex.status} ({ex.reason || 'Tanpa alasan'})
                      </span>
                      {ex.status === 'Menunggu' ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setModalError(null);
                              setExtendLoanTarget(detailLoan);
                              setExtendDays(ex.requested_days || policyForm.extension_duration_days || 5);
                              setExtendNote('Perpanjangan disetujui admin');
                              setDetailLoan(null);
                            }}
                            className="text-[var(--fl-ok-fg)] font-semibold"
                          >
                            Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void handleRejectExtension(detailLoan.id);
                              setDetailLoan(null);
                            }}
                            className="text-[var(--fl-err-fg)] font-semibold"
                          >
                            Tolak
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Approve Loan Modal (Editable Dates & Duration) */}
      {approveLoanTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleApproveLoan}
            className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--fl-ink)]">Setujui Permohonan Peminjaman</h3>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              <strong>{approveLoanTarget.dc_title}</strong> oleh {approveLoanTarget.borrower_name}
            </p>
            {modalError ? (
              <div
                role="alert"
                className="text-xs rounded-lg px-3 py-2 border bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]"
              >
                {modalError}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Tanggal Pinjam</label>
                <input
                  type="date"
                  required
                  value={approveLoanDate}
                  onChange={(e) => {
                    const nextLoanDate = e.target.value;
                    setApproveLoanDate(nextLoanDate);
                    if (nextLoanDate) {
                      setApproveDueDate(addDaysToDateInput(nextLoanDate, approveDuration));
                    }
                  }}
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Jatuh Tempo</label>
                <input
                  type="date"
                  required
                  value={approveDueDate}
                  onChange={(e) => setApproveDueDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Durasi (Hari)</label>
                <input
                  type="number"
                  min={1}
                  value={approveDuration}
                  onChange={(e) => {
                    const nextDur = Math.max(1, Number(e.target.value) || 1);
                    setApproveDuration(nextDur);
                    if (approveLoanDate) {
                      setApproveDueDate(addDaysToDateInput(approveLoanDate, nextDur));
                    }
                  }}
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Status Awal</label>
                <select
                  value={approveStatus}
                  onChange={(e) =>
                    setApproveStatus(e.target.value as 'Sedang Dipinjam' | 'Disetujui')
                  }
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                >
                  <option value="Sedang Dipinjam">Sedang Dipinjam</option>
                  <option value="Disetujui">Disetujui (Siap Diambil)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={loanSubmitting}
                onClick={() => {
                  setModalError(null);
                  setApproveLoanTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loanSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg disabled:opacity-60"
              >
                {loanSubmitting ? 'Memproses...' : 'Setujui Peminjaman'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Reject Loan Modal */}
      {rejectLoanTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRejectLoan}
            className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--fl-ink)]">Tolak Permohonan Peminjaman</h3>
            <p className="text-xs text-[var(--fl-ink-muted)]">{rejectLoanTarget.dc_title}</p>
            {modalError ? (
              <div
                role="alert"
                className="text-xs rounded-lg px-3 py-2 border bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]"
              >
                {modalError}
              </div>
            ) : null}
            <textarea
              rows={3}
              required
              value={rejectLoanReason}
              onChange={(e) => setRejectLoanReason(e.target.value)}
              placeholder="Tuliskan alasan penolakan..."
              className="w-full px-3 py-2 text-sm bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-err-fg)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={loanSubmitting}
                onClick={() => {
                  setModalError(null);
                  setRejectLoanTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loanSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-err-fg)] hover:opacity-90 rounded-lg disabled:opacity-60"
              >
                {loanSubmitting ? 'Memproses...' : 'Tolak Permohonan'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Extend Loan Modal */}
      {extendLoanTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleExtendLoan}
            className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--fl-ink)]">Perpanjang Masa Peminjaman</h3>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              <strong>{extendLoanTarget.dc_title}</strong> ({extendLoanTarget.borrower_name})
            </p>
            {modalError ? (
              <div
                role="alert"
                className="text-xs rounded-lg px-3 py-2 border bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]"
              >
                {modalError}
              </div>
            ) : null}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">
                  Tambahan Durasi (Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={extendDays}
                  onChange={(e) => setExtendDays(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Catatan Petugas</label>
                <input
                  type="text"
                  value={extendNote}
                  onChange={(e) => setExtendNote(e.target.value)}
                  placeholder="Catatan perpanjangan..."
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={loanSubmitting}
                onClick={() => {
                  setModalError(null);
                  setExtendLoanTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loanSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg disabled:opacity-60"
              >
                {loanSubmitting ? 'Memproses...' : 'Simpan Perpanjangan'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Process Book Return Modal */}
      {returnLoanTarget ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleProcessReturn}
            className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[var(--fl-ink)]">Proses Pengembalian Buku</h3>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              <strong>{returnLoanTarget.dc_title}</strong> ({returnLoanTarget.borrower_name})
            </p>
            {(() => {
              const est = computeEstimatedReturnFine(returnLoanTarget.due_date);
              return (
                <div className="text-xs rounded-lg px-3 py-2.5 bg-[var(--fl-bg)] border border-[var(--fl-border)] space-y-1">
                  <p>
                    Status saat ini: <strong>{returnLoanTarget.status}</strong> · Jatuh tempo:{' '}
                    {returnLoanTarget.due_date
                      ? new Date(returnLoanTarget.due_date).toLocaleDateString('id-ID')
                      : '-'}
                  </p>
                  <p className="tabular-nums">
                    Estimasi keterlambatan: <strong>{est.lateDays} hari</strong> · Denda otomatis:{' '}
                    <strong>Rp {est.fineAmount.toLocaleString('id-ID')}</strong>
                  </p>
                </div>
              );
            })()}
            {modalError ? (
              <div
                role="alert"
                className="text-xs rounded-lg px-3 py-2 border bg-[var(--fl-err-bg)] border-[var(--fl-err-border)] text-[var(--fl-err-fg)]"
              >
                {modalError}
              </div>
            ) : null}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Kondisi Buku</label>
                <select
                  value={returnCondition}
                  onChange={(e) =>
                    setReturnCondition(
                      e.target.value as 'Baik' | 'Rusak Ringan' | 'Rusak Berat' | 'Hilang'
                    )
                  }
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                >
                  <option value="Baik">Baik (Stok kembali +1)</option>
                  <option value="Rusak Ringan">Rusak Ringan (Stok kembali +1)</option>
                  <option value="Rusak Berat">Rusak Berat (Stok kembali +1)</option>
                  <option value="Hilang">Hilang (Stok tidak dikembalikan)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">
                  Penyesuaian Denda (Opsional, kosongkan untuk hitung otomatis)
                </label>
                <input
                  type="number"
                  min={0}
                  value={returnFineOverride}
                  onChange={(e) => setReturnFineOverride(e.target.value)}
                  placeholder="Otomatis sesuai kebijakan keterlambatan"
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg tabular-nums focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
              <div>
                <label className="block font-medium text-[var(--fl-ink)] mb-1">Catatan Kondisi</label>
                <textarea
                  rows={2}
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Catatan kondisi fisik buku saat diterima..."
                  className="w-full px-3 py-2 bg-[var(--fl-bg)] text-[var(--fl-ink)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={loanSubmitting}
                onClick={() => {
                  setModalError(null);
                  setReturnLoanTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loanSubmitting}
                className="px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg disabled:opacity-60"
              >
                {loanSubmitting ? 'Memproses...' : 'Selesaikan Pengembalian'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* PDF Preview Modal */}
      {previewPdfUrl ? (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[var(--fl-surface-alt)] border-b border-[var(--fl-border)] text-[var(--fl-ink)] flex items-center justify-between gap-4">
              <p className="text-sm font-semibold truncate">{previewTitle}</p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewPdfUrl);
                  setPreviewPdfUrl(null);
                }}
                className="p-1 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <iframe src={previewPdfUrl} title={previewTitle} className="w-full flex-1 bg-[var(--fl-surface-alt)]" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
