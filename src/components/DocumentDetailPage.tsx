import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileAudio,
  FileText,
  Headphones,
  Heart,
  MapPin,
  Pause,
  Play,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { AudiobookItem, CollectionItem, LoanPolicy } from '../types/repository';
import { formatBytes } from './CatalogPage';
import { formatAudioTime } from './GlobalAudioBar';

interface ReadingSection {
  heading: string;
  body: string;
}

interface ReadingContentData {
  sections: ReadingSection[];
  abstractScript: string;
  contentScript: string;
  fullScript: string;
}

interface DocumentDetailPageProps {
  collectionId: string;
  onBack: () => void;
  onOpenAuth: () => void;
  onSelectSubject: (subjectId: string) => void;
  onGoToLoans: () => void;
}

export function DocumentDetailPage({
  collectionId,
  onBack,
  onOpenAuth,
  onSelectSubject,
  onGoToLoans,
}: DocumentDetailPageProps) {
  const { user, apiFetch } = useAuth();
  const {
    globalSettings,
    announce,
    ttsSupported,
    ttsStatus,
    ttsError,
    speakText,
    pauseTts,
    resumeTts,
    stopTts,
    activeAudiobook,
    isPlayingAudio,
    playAudiobook,
    stopAudiobook,
    registerExternalAudioStop,
  } = useAccessibility();

  const [item, setItem] = useState<CollectionItem | null>(null);
  const [policy, setPolicy] = useState<LoanPolicy | null>(null);
  const [linkedAudiobooks, setLinkedAudiobooks] = useState<AudiobookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [citationFormat, setCitationFormat] = useState<'apa' | 'ieee' | 'bibtex'>('apa');
  const [copiedCitation, setCopiedCitation] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [readingContent, setReadingContent] = useState<ReadingContentData | null>(null);
  const [serverTtsPlaying, setServerTtsPlaying] = useState(false);
  const [serverTtsLoading, setServerTtsLoading] = useState(false);
  const [serverTtsMode, setServerTtsMode] = useState<'abstract' | 'content' | 'both' | null>(null);
  const detailAudioRef = useRef<HTMLAudioElement | null>(null);
  const detailSessionRef = useRef<number>(0);

  // Physical borrowing state
  const [loanNotes, setLoanNotes] = useState('');
  const [borrowing, setBorrowing] = useState(false);
  const [borrowSuccess, setBorrowSuccess] = useState('');
  const [borrowError, setBorrowError] = useState('');
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      setLoading(true);
      setError('');
      setBorrowSuccess('');
      setBorrowError('');
      setCoverImgFailed(false);
      try {
        const [colRes, polRes, abRes, rcRes] = await Promise.all([
          apiFetch(`/api/collections/${encodeURIComponent(collectionId)}`),
          fetch('/api/loan-policy'),
          apiFetch(`/api/audiobooks?collection_id=${encodeURIComponent(collectionId)}`),
          apiFetch(`/api/collections/${encodeURIComponent(collectionId)}/reading-content`),
        ]);
        const data = await colRes.json();
        if (!active) return;
        if (!colRes.ok) {
          setError(data.error || 'Koleksi tidak ditemukan.');
        } else {
          setItem(data.collection);
        }
        if (polRes.ok) {
          const pData = await polRes.json();
          setPolicy(pData.policy || null);
        }
        if (abRes.ok) {
          const aData = await abRes.json();
          setLinkedAudiobooks(aData.audiobooks || []);
        } else {
          setLinkedAudiobooks([]);
        }
        if (rcRes.ok) {
          const rData = await rcRes.json();
          setReadingContent({
            sections: rData.sections || [],
            abstractScript: rData.abstractScript || '',
            contentScript: rData.contentScript || '',
            fullScript: rData.fullScript || '',
          });
        } else {
          setReadingContent(null);
        }
      } catch {
        if (active) setError('Gagal memuat detail koleksi.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [collectionId, apiFetch]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (detailAudioRef.current) {
        detailAudioRef.current.pause();
        detailAudioRef.current.src = '';
      }
    };
  }, [previewUrl]);

  const handleToggleFavorite = async () => {
    if (!item) return;
    if (!user) {
      onOpenAuth();
      return;
    }
    const method = item.is_favorite ? 'DELETE' : 'POST';
    const res = await apiFetch(`/api/user/favorites/${encodeURIComponent(item.id)}`, { method });
    if (res.ok) {
      const nextFav = !item.is_favorite;
      setItem({ ...item, is_favorite: nextFav });
      announce(
        nextFav
          ? `${item.dc_title} disimpan ke koleksi favorit.`
          : `${item.dc_title} dihapus dari koleksi favorit.`
      );
    }
  };

  const handleDownloadPdf = async () => {
    if (!item) return;
    const res = await apiFetch(`/api/collections/${encodeURIComponent(item.id)}/pdf?download=1`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = item.pdf_original_name || `${item.id}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setItem({ ...item, downloads_count: item.downloads_count + 1 });
    announce(`Mengunduh berkas PDF ${item.dc_title}.`);
  };

  const handleOpenPreview = async () => {
    if (!item) return;
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const res = await apiFetch(`/api/collections/${encodeURIComponent(item.id)}/pdf`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setPreviewError(errData.error || 'Gagal memuat pratinjau PDF.');
        return;
      }
      const blob = await res.blob();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      setPreviewError('Gagal membuka berkas PDF.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRequestLoan = async () => {
    if (!item) return;
    if (!user) {
      onOpenAuth();
      return;
    }
    setBorrowing(true);
    setBorrowError('');
    setBorrowSuccess('');
    try {
      const res = await apiFetch('/api/loans', {
        method: 'POST',
        body: JSON.stringify({ collection_id: item.id, notes: loanNotes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Gagal mengajukan peminjaman.';
        setBorrowError(errMsg);
        announce(errMsg, 'assertive');
      } else {
        const createdLoan = data.loan;
        const okMsg =
          createdLoan.status === 'Menunggu Persetujuan'
            ? `Permohonan peminjaman (${createdLoan.id}) berhasil dikirim dan menunggu persetujuan admin.`
            : `Peminjaman (${createdLoan.id}) disetujui otomatis dan aktif hingga ${new Date(createdLoan.due_date).toLocaleDateString('id-ID')}.`;
        setBorrowSuccess(okMsg);
        announce(okMsg);
        setLoanNotes('');
        if (createdLoan.status === 'Sedang Dipinjam') {
          setItem({
            ...item,
            stock_available: Math.max(0, item.stock_available - 1),
            loans_count: item.loans_count + 1,
          });
        }
      }
    } catch {
      setBorrowError('Terjadi gangguan jaringan saat mengirim permohonan.');
    } finally {
      setBorrowing(false);
    }
  };

  const buildCitation = (doc: CollectionItem, format: 'apa' | 'ieee' | 'bibtex'): string => {
    const authorsList = doc.authors.map((a) => a.name).join(', ') || 'Anonim';
    if (format === 'apa') {
      return `${authorsList} (${doc.dc_date}). ${doc.dc_title}. [${doc.dc_type}]. ${doc.dc_publisher}. ${doc.dc_identifier}`;
    }
    if (format === 'ieee') {
      return `${authorsList}, "${doc.dc_title}," ${doc.dc_type}, ${doc.dc_publisher}, ${doc.dc_date}. [${doc.dc_identifier}]`;
    }
    const bibKey = doc.id.replace(/[^a-zA-Z0-9]/g, '');
    return `@misc{${bibKey},\n  author = {${authorsList}},\n  title = {${doc.dc_title}},\n  year = {${doc.dc_date}},\n  publisher = {${doc.dc_publisher}},\n  note = {${doc.dc_type}, ${doc.dc_identifier}}\n}`;
  };

  const handleCopyCitation = async () => {
    if (!item) return;
    await navigator.clipboard.writeText(buildCitation(item, citationFormat));
    setCopiedCitation(true);
    announce(`Sitasi format ${citationFormat.toUpperCase()} disalin ke papan klip.`);
    setTimeout(() => setCopiedCitation(false), 2000);
  };

  const stopLocalDetailAudio = useCallback(() => {
    detailSessionRef.current += 1;
    const audio = detailAudioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // ignore if media not seekable
      }
      audio.removeAttribute('src');
      audio.load();
    }
    setServerTtsPlaying(false);
    setServerTtsLoading(false);
    setServerTtsMode(null);
  }, []);

  const stopDetailAudio = useCallback(() => {
    stopLocalDetailAudio();
    stopTts();
  }, [stopLocalDetailAudio, stopTts]);

  // Register local stopper so starting global audiobook or TTS always stops this detail reader
  useEffect(() => {
    return registerExternalAudioStop(stopLocalDetailAudio);
  }, [registerExternalAudioStop, stopLocalDetailAudio]);

  // Clean up detail audio when navigating away
  useEffect(() => {
    return () => {
      stopLocalDetailAudio();
      stopTts();
    };
  }, [stopLocalDetailAudio, stopTts]);

  const handleSpeakDocument = async (mode: 'abstract' | 'content' | 'both' = 'abstract') => {
    if (!item) return;
    stopAudiobook();
    stopDetailAudio();

    const mySession = ++detailSessionRef.current;
    const authorsList = item.authors.map((a) => a.name).join(', ') || 'Penulis Institusi';
    const fallbackAbstract = `${item.dc_type}. Judul: ${item.dc_title}. Penulis: ${authorsList}. Tahun terbit: ${item.dc_date}. Deskripsi dan abstrak: ${item.dc_description}`;
    const script =
      mode === 'abstract'
        ? readingContent?.abstractScript || fallbackAbstract
        : mode === 'content'
          ? readingContent?.contentScript || fallbackAbstract
          : readingContent?.fullScript || fallbackAbstract;

    setServerTtsLoading(true);
    setServerTtsMode(mode);
    const ttsUrl = `/api/collections/${encodeURIComponent(item.id)}/tts?mode=${mode}`;
    try {
      const audio = detailAudioRef.current || new Audio();
      detailAudioRef.current = audio;
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      audio.pause();
      audio.src = ttsUrl;
      audio.onended = () => {
        if (mySession !== detailSessionRef.current) return;
        setServerTtsPlaying(false);
        setServerTtsMode(null);
      };
      audio.onerror = () => {
        if (mySession !== detailSessionRef.current || !audio.getAttribute('src')) return;
        setServerTtsPlaying(false);
        setServerTtsLoading(false);
        if (ttsSupported) {
          speakText(script, item.dc_title);
        }
      };
      await audio.play();
      if (mySession !== detailSessionRef.current) {
        audio.pause();
        return;
      }
      setServerTtsLoading(false);
      setServerTtsPlaying(true);
    } catch (err: unknown) {
      if (mySession !== detailSessionRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        setServerTtsLoading(false);
        return;
      }
      setServerTtsLoading(false);
      if (ttsSupported) {
        speakText(script, item.dc_title);
      }
    }
  };

  if (loading) {
    return (
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-8 animate-pulse space-y-4">
          <div className="h-4 w-40 bg-[var(--fl-surface-alt)] rounded" />
          <div className="h-8 w-3/4 bg-[var(--fl-surface-alt)] rounded" />
          <div className="h-24 w-full bg-[var(--fl-bg)] rounded" />
        </div>
      </section>
    );
  }

  if (error || !item) {
    return (
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <p className="text-lg font-semibold text-[var(--fl-ink)]">
          {error || 'Koleksi tidak ditemukan'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Kembali ke Katalog
        </button>
      </section>
    );
  }

  const isPhysical = item.collection_mode === 'physical';
  const canBorrow = isPhysical && item.is_borrowable && item.stock_available > 0;
  const projectedDue = policy
    ? new Date(Date.now() + policy.loan_duration_days * 24 * 60 * 60 * 1000).toLocaleDateString(
        'id-ID',
        { day: 'numeric', month: 'long', year: 'numeric' }
      )
    : '—';

  const dublinCoreRows = [
    { key: 'dc:title', label: 'Judul', value: item.dc_title },
    {
      key: 'dc:creator',
      label: 'Penulis',
      value:
        item.authors.map((a) => `${a.name}${a.affiliation ? ` (${a.affiliation})` : ''}`).join('; ') ||
        '—',
    },
    {
      key: 'dc:subject',
      label: 'Subjek',
      value: item.subjects.map((s) => `${s.code ? `${s.code} — ` : ''}${s.name}`).join('; ') || '—',
    },
    { key: 'dc:type', label: 'Kategori Koleksi', value: item.dc_type },
    { key: 'dc:date', label: 'Tahun / Tanggal Terbit', value: `${item.dc_date_full} (${item.dc_date})` },
    { key: 'dc:publisher', label: 'Penerbit', value: item.dc_publisher || '—' },
    { key: 'dc:source', label: 'Sumber / Unit', value: item.dc_source || '—' },
    { key: 'dc:identifier', label: 'ISBN / Identifier', value: item.isbn || item.dc_identifier },
    { key: 'classification', label: 'Nomor Klasifikasi', value: item.classification_number || '—' },
    ...(isPhysical
      ? [{ key: 'shelf', label: 'Lokasi Rak', value: item.shelf_location || 'Rak Perpustakaan Pusat' }]
      : []),
    {
      key: 'dc:language',
      label: 'Bahasa',
      value: item.dc_language === 'en' ? 'Inggris (en)' : 'Indonesia (id)',
    },
    {
      key: 'dc:format',
      label: 'Format',
      value: isPhysical ? item.dc_format : `${item.dc_format} · ${formatBytes(item.pdf_size)}`,
    },
    { key: 'dc:rights', label: 'Hak Akses', value: item.dc_rights },
  ];

  const coverSrc =
    item.cover_url ||
    (isPhysical ? '/src/assets/images/book_cover_minimal_1797382712059.jpg' : '');

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[var(--fl-ink-subtle)] hover:text-[var(--fl-ink)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Kembali ke Katalog
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Record Column */}
        <div className="lg:col-span-8 space-y-8">
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row gap-6">
              {/* Cover Koleksi */}
              <div className="w-36 sm:w-40 aspect-[3/4] rounded-lg overflow-hidden border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] shrink-0">
                {coverSrc && !coverImgFailed ? (
                  <img
                    src={coverSrc}
                    alt={`Sampul ${item.dc_title}`}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full p-4 flex flex-col justify-between bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--fl-accent-text)]">
                      {item.dc_type}
                    </span>
                    <p className="text-xs font-bold leading-snug line-clamp-4">{item.dc_title}</p>
                    <span className="text-[10px] font-mono text-[var(--fl-ink-subtle)]">
                      {item.dc_date}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--fl-ink-subtle)]">
                  <span className="font-semibold text-[var(--fl-accent-text)]">{item.dc_type}</span>
                  <span aria-hidden="true">·</span>
                  <span>{isPhysical ? 'Koleksi Fisik' : 'Dokumen Digital'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Tahun {item.dc_date}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{item.isbn || item.dc_identifier}</span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-[var(--fl-ink)] leading-snug">
                  {item.dc_title}
                </h1>

                <div className="space-y-1">
                  {item.authors.map((a) => (
                    <p key={a.id} className="text-sm text-[var(--fl-ink)] font-medium">
                      {a.name}
                      {a.affiliation ? (
                        <span className="text-[var(--fl-ink-subtle)] font-normal">
                          {' '}
                          — {a.affiliation}
                        </span>
                      ) : null}
                      {a.orcid ? (
                        <span className="font-mono text-xs text-[var(--fl-accent-text)] ml-2">
                          ORCID: {a.orcid}
                        </span>
                      ) : null}
                    </p>
                  ))}
                </div>

                <p className="text-xs text-[var(--fl-ink-subtle)]">
                  Penerbit: <strong className="text-[var(--fl-ink)]">{item.dc_publisher}</strong>
                  {item.classification_number ? (
                    <>
                      <span className="mx-2">·</span>
                      Klasifikasi:{' '}
                      <span className="font-mono text-[var(--fl-ink)]">
                        {item.classification_number}
                      </span>
                    </>
                  ) : null}
                </p>

                {isPhysical ? (
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--fl-ink)]">
                      <MapPin
                        className="w-3.5 h-3.5 text-[var(--fl-accent-text)]"
                        aria-hidden="true"
                      />
                      {item.shelf_location || 'Rak Perpustakaan Pusat'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold px-2 py-0.5 rounded border ${
                        canBorrow
                          ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                          : 'bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] border-[var(--fl-err-border)]'
                      }`}
                    >
                      {!item.is_borrowable
                        ? 'Tidak Dapat Dipinjam (Baca di Tempat)'
                        : item.stock_available > 0
                          ? `Tersedia ${item.stock_available} dari ${item.stock_total} eksemplar`
                          : 'Sedang Dipinjam Semua (Stok 0)'}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Read-Aloud TTS Controls */}
            {globalSettings.available_features.read_aloud_tts ? (
              <div className="p-3.5 rounded-xl bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Volume2
                    className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-semibold text-[var(--fl-ink)]">
                      Bacakan Abstrak &amp; Isi Koleksi (Audio Inklusif)
                    </p>
                    <p className="text-[11px] text-[var(--fl-ink-muted)]">
                      {serverTtsLoading
                        ? 'Menyiapkan narasi suara AI...'
                        : serverTtsPlaying
                          ? `Sedang memutar narasi AI (${serverTtsMode === 'content' ? 'Isi Koleksi' : serverTtsMode === 'both' ? 'Lengkap' : 'Abstrak'}).`
                          : 'Dengarkan abstrak maupun isi pembahasan koleksi secara langsung.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={serverTtsLoading}
                    onClick={() => handleSpeakDocument('abstract')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)] transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" aria-hidden="true" />
                    Bacakan Abstrak
                  </button>

                  <button
                    type="button"
                    disabled={serverTtsLoading}
                    onClick={() => handleSpeakDocument('content')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)] transition-colors"
                  >
                    <FileAudio className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" aria-hidden="true" />
                    Bacakan Isi Koleksi
                  </button>

                  <button
                    type="button"
                    disabled={serverTtsLoading}
                    onClick={() => handleSpeakDocument('both')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] transition-colors"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Bacakan Lengkap
                  </button>

                  {ttsStatus === 'speaking' ? (
                    <button
                      type="button"
                      onClick={pauseTts}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface)] text-[var(--fl-ink)]"
                    >
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      Jeda
                    </button>
                  ) : null}

                  {ttsStatus === 'paused' ? (
                    <button
                      type="button"
                      onClick={resumeTts}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      Lanjut
                    </button>
                  ) : null}

                  {(ttsStatus !== 'idle' || serverTtsPlaying || serverTtsLoading) ? (
                    <button
                      type="button"
                      onClick={stopDetailAudio}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)]"
                    >
                      <Square className="w-3.5 h-3.5" aria-hidden="true" />
                      Stop
                    </button>
                  ) : null}
                </div>

                {ttsError ? (
                  <p role="alert" className="w-full text-xs text-[var(--fl-err-fg)]">
                    {ttsError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="border-t border-[var(--fl-border)] pt-5 space-y-2">
              <h2 className="text-sm font-semibold text-[var(--fl-ink)]">Deskripsi / Abstrak</h2>
              <p className="text-sm sm:text-base text-[var(--fl-ink-muted)] leading-relaxed whitespace-pre-line">
                {item.dc_description}
              </p>
            </div>

            {readingContent && readingContent.sections.length > 0 ? (
              <div className="border-t border-[var(--fl-border)] pt-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--fl-ink)] inline-flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[var(--fl-accent-text)]" aria-hidden="true" />
                    Isi Pokok &amp; Bab Koleksi
                  </h2>
                  <span className="text-[11px] font-medium text-[var(--fl-ink-subtle)]">
                    {readingContent.sections.length} Bagian Pembahasan
                  </span>
                </div>
                <div className="space-y-3">
                  {readingContent.sections.map((sec, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-[var(--fl-bg)] border border-[var(--fl-border)] p-4 space-y-1.5"
                    >
                      <h3 className="text-xs sm:text-sm font-bold text-[var(--fl-ink)]">
                        {sec.heading}
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--fl-ink-muted)] leading-relaxed">
                        {sec.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {item.keywords ? (
              <div className="border-t border-[var(--fl-border)] pt-4 space-y-1">
                <p className="text-xs font-medium text-[var(--fl-ink-subtle)]">Kata Kunci</p>
                <p className="text-sm text-[var(--fl-ink)]">{item.keywords}</p>
              </div>
            ) : null}

            {item.subjects.length > 0 ? (
              <div className="border-t border-[var(--fl-border)] pt-4 space-y-1.5">
                <p className="text-xs font-medium text-[var(--fl-ink-subtle)]">Subjek</p>
                <div className="flex flex-wrap gap-3">
                  {item.subjects.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onSelectSubject(sub.id)}
                      className="text-sm font-medium text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] underline underline-offset-4"
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Dublin Core Metadata Table */}
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)]">
              <h2 className="text-base font-semibold text-[var(--fl-ink)]">
                Detail Bibliografi &amp; Metadata Dublin Core
              </h2>
            </div>
            <dl className="divide-y divide-[var(--fl-border)]">
              {dublinCoreRows.map((row) => (
                <div
                  key={row.key}
                  className="px-6 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 text-sm"
                >
                  <dt className="sm:col-span-4 font-mono text-xs text-[var(--fl-accent-text)] pt-0.5">
                    {row.key}
                    <span className="block font-sans text-[var(--fl-ink-subtle)] mt-0.5">
                      {row.label}
                    </span>
                  </dt>
                  <dd className="sm:col-span-8 text-[var(--fl-ink)] break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Action Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          {isPhysical ? (
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <BookMarked
                  className="w-6 h-6 text-[var(--fl-accent-text)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--fl-ink)]">
                    Peminjaman Koleksi Fisik
                  </h2>
                  <p className="text-xs text-[var(--fl-ink-subtle)] mt-0.5">
                    {canBorrow
                      ? `Tersedia ${item.stock_available} dari ${item.stock_total} eksemplar`
                      : item.is_borrowable
                        ? 'Stok sedang dipinjam semua'
                        : 'Koleksi khusus baca di tempat'}
                  </p>
                </div>
              </div>

              {policy ? (
                <div className="bg-[var(--fl-surface-alt)] rounded-lg p-3.5 space-y-1.5 text-xs text-[var(--fl-ink)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--fl-ink-subtle)]">Durasi Peminjaman</span>
                    <span className="font-semibold tabular-nums">
                      {policy.loan_duration_days} Hari
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--fl-ink-subtle)]">Estimasi Jatuh Tempo</span>
                    <span className="font-semibold tabular-nums">{projectedDue}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--fl-ink-subtle)]">Persetujuan</span>
                    <span className="font-semibold">
                      {policy.require_admin_approval ? 'Verifikasi Petugas' : 'Otomatis Aktif'}
                    </span>
                  </div>
                </div>
              ) : null}

              {canBorrow ? (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="loan-notes-input"
                      className="block text-xs font-medium text-[var(--fl-ink)] mb-1"
                    >
                      Catatan Peminjaman (Opsional)
                    </label>
                    <input
                      id="loan-notes-input"
                      type="text"
                      value={loanNotes}
                      onChange={(e) => setLoanNotes(e.target.value)}
                      placeholder="cth. Untuk referensi bab 2 skripsi"
                      className="w-full min-h-[44px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleRequestLoan}
                    disabled={borrowing}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <CalendarClock className="w-4 h-4" aria-hidden="true" />
                    {borrowing
                      ? 'Mengirim Permohonan...'
                      : user
                        ? 'Ajukan Peminjaman Buku'
                        : 'Masuk untuk Meminjam'}
                  </button>
                </div>
              ) : (
                <div className="bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg p-3 text-xs text-[var(--fl-ink-subtle)]">
                  {!item.is_borrowable
                    ? 'Koleksi ini ditetapkan sebagai koleksi referensi dan hanya dapat dibaca di perpustakaan.'
                    : 'Seluruh eksemplar sedang dipinjam. Silakan periksa kembali secara berkala.'}
                </div>
              )}

              {borrowSuccess ? (
                <div
                  role="status"
                  className="bg-[var(--fl-ok-bg)] border border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)] text-xs rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <p>{borrowSuccess}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onGoToLoans}
                    className="font-semibold underline underline-offset-2"
                  >
                    Lihat di Peminjaman Saya
                  </button>
                </div>
              ) : null}

              {borrowError ? (
                <div
                  role="alert"
                  className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg p-3"
                >
                  {borrowError}
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleToggleFavorite}
                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                  item.is_favorite
                    ? 'bg-[var(--fl-ok-bg)] border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)]'
                    : 'bg-[var(--fl-surface)] border-[var(--fl-border)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)]'
                }`}
              >
                <Heart
                  className="w-4 h-4"
                  fill={item.is_favorite ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
                {item.is_favorite ? 'Tersimpan di Favorit' : 'Simpan ke Favorit'}
              </button>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--fl-border)] text-center">
                <div>
                  <p className="text-xs text-[var(--fl-ink-subtle)]">Kunjungan</p>
                  <p className="text-lg font-bold text-[var(--fl-ink)] tabular-nums">
                    {item.views_count}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--fl-ink-subtle)]">Dipinjam</p>
                  <p className="text-lg font-bold text-[var(--fl-ink)] tabular-nums">
                    {item.loans_count}
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          {(!isPhysical || Boolean(item.pdf_filename) || Boolean(item.allow_download)) ? (
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <FileText
                  className="w-6 h-6 text-[var(--fl-accent-text)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[var(--fl-ink)]">
                    {isPhysical ? 'Edisi PDF & Pratinjau Buku' : 'Dokumen Digital PDF'}
                  </h2>
                  <p className="text-xs text-[var(--fl-ink-subtle)] truncate mt-0.5">
                    {item.pdf_original_name || `${item.id}.pdf`}
                  </p>
                  <p className="text-xs text-[var(--fl-ink-subtle)] tabular-nums mt-0.5">
                    Ukuran: {formatBytes(item.pdf_size || 4500)}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Unduh Dokumen PDF
                </button>

                <button
                  type="button"
                  onClick={handleOpenPreview}
                  disabled={previewLoading}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[var(--fl-ok-fg)] bg-[var(--fl-ok-bg)] hover:opacity-90 border border-[var(--fl-ok-border)] rounded-lg transition-colors"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                  {previewLoading ? 'Membuka Pratinjau...' : 'Baca / Pratinjau PDF'}
                </button>

                {!isPhysical ? (
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                      item.is_favorite
                        ? 'bg-[var(--fl-ok-bg)] border-[var(--fl-ok-border)] text-[var(--fl-ok-fg)]'
                        : 'bg-[var(--fl-surface)] border-[var(--fl-border)] text-[var(--fl-ink)] hover:border-[var(--fl-accent)]'
                    }`}
                  >
                    <Heart
                      className="w-4 h-4"
                      fill={item.is_favorite ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                    {item.is_favorite ? 'Tersimpan di Favorit' : 'Simpan ke Favorit'}
                  </button>
                ) : null}
              </div>

              {previewError ? (
                <p role="alert" className="text-xs text-[var(--fl-err-fg)]">
                  {previewError}
                </p>
              ) : null}

              {!isPhysical ? (
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[var(--fl-border)] text-center">
                  <div>
                    <p className="text-xs text-[var(--fl-ink-subtle)]">Kunjungan</p>
                    <p className="text-lg font-bold text-[var(--fl-ink)] tabular-nums">
                      {item.views_count}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[var(--fl-ink-subtle)]">Unduhan</p>
                    <p className="text-lg font-bold text-[var(--fl-ink)] tabular-nums">
                      {item.downloads_count}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Linked Audiobooks Card */}
          {linkedAudiobooks.length > 0 && globalSettings.available_features.audio_library ? (
            <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4">
              <div className="flex items-start gap-3">
                <Headphones
                  className="w-5 h-5 text-[var(--fl-accent-text)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--fl-ink)]">
                    Audiobook Terkait Tersedia
                  </h2>
                  <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
                    Dengarkan versi audio narasi langsung dari Audio Library.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {linkedAudiobooks.map((ab) => {
                  const isPlayingThis = activeAudiobook?.id === ab.id && isPlayingAudio;
                  return (
                    <div
                      key={ab.id}
                      className="p-3.5 rounded-lg bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] space-y-2.5"
                    >
                      <div>
                        <p className="text-xs font-bold text-[var(--fl-ink)]">{ab.title}</p>
                        <p className="text-[11px] text-[var(--fl-ink-muted)] mt-0.5">
                          Narator: {ab.narrator} · {formatAudioTime(ab.duration_seconds)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            stopDetailAudio();
                            playAudiobook(ab);
                          }}
                          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] transition-colors"
                        >
                          {isPlayingThis ? (
                            <>
                              <Pause className="w-4 h-4" aria-hidden="true" />
                              Jeda Audiobook
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4" aria-hidden="true" />
                              Putar Audiobook
                            </>
                          )}
                        </button>
                        {isPlayingThis ? (
                          <button
                            type="button"
                            onClick={stopAudiobook}
                            aria-label={`Hentikan audiobook ${ab.title}`}
                            title="Hentikan"
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] hover:opacity-90 transition-colors"
                          >
                            <Square className="w-4 h-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Citation Card */}
          <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--fl-ink)]">Format Sitasi</h2>
              <div className="flex items-center gap-1 bg-[var(--fl-surface-alt)] p-0.5 rounded-lg">
                {(['apa', 'ieee', 'bibtex'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCitationFormat(fmt)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md uppercase transition-colors ${
                      citationFormat === fmt
                        ? 'bg-[var(--fl-surface)] text-[var(--fl-ink)]'
                        : 'text-[var(--fl-ink-subtle)] hover:text-[var(--fl-ink)]'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <pre className="text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg p-3 text-[var(--fl-ink)] whitespace-pre-wrap break-words font-mono leading-relaxed">
              {buildCitation(item, citationFormat)}
            </pre>

            <button
              type="button"
              onClick={handleCopyCitation}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[var(--fl-ink)] border border-[var(--fl-border)] hover:border-[var(--fl-accent)] rounded-lg transition-colors"
            >
              {copiedCitation ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--fl-accent-text)]" aria-hidden="true" />
                  Sitasi Disalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[var(--fl-ink-subtle)]" aria-hidden="true" />
                  Salin Sitasi
                </>
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Embedded PDF Reader Modal */}
      {previewUrl ? (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Dokumen PDF"
        >
          <div className="bg-[var(--fl-bg)] rounded-xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden border border-[var(--fl-border)]">
            <div className="px-5 py-3.5 border-b border-[var(--fl-border)] flex items-center justify-between gap-4 bg-[var(--fl-surface-alt)] text-[var(--fl-ink)]">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{item.dc_title}</p>
                <p className="text-xs text-[var(--fl-ink-muted)] truncate">
                  {item.pdf_original_name}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.allow_download ? (
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Unduh
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  aria-label="Tutup pratinjau"
                  className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)] rounded-lg"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <iframe
              src={previewUrl}
              title={`Pratinjau ${item.dc_title}`}
              className="w-full flex-1 bg-[var(--fl-surface-alt)]"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
