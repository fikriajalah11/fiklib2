import React, { useEffect, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  type Author,
  type Category,
  type CollectionItem,
  type CollectionMode,
  DOCUMENT_TYPES,
  type Subject,
} from '../types/repository';

interface AdminCollectionModalProps {
  isOpen: boolean;
  editingItem: CollectionItem | null;
  categories: Category[];
  authors: Author[];
  subjects: Subject[];
  onClose: () => void;
  onSaved: () => void;
}

export function AdminCollectionModal({
  isOpen,
  editingItem,
  categories,
  authors,
  subjects,
  onClose,
  onSaved,
}: AdminCollectionModalProps) {
  const { apiFetch } = useAuth();

  const [collectionMode, setCollectionMode] = useState<CollectionMode>('digital');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [docType, setDocType] = useState('Skripsi');
  const [year, setYear] = useState(new Date().getFullYear());
  const [dateFull, setDateFull] = useState(new Date().toISOString().slice(0, 10));
  const [publisher, setPublisher] = useState('Fikri Library Press');
  const [identifier, setIdentifier] = useState('');
  const [isbn, setIsbn] = useState('');
  const [classificationNumber, setClassificationNumber] = useState('');
  const [shelfLocation, setShelfLocation] = useState('');
  const [stockTotal, setStockTotal] = useState(3);
  const [stockAvailable, setStockAvailable] = useState(3);
  const [isBorrowable, setIsBorrowable] = useState(true);
  const [allowDownload, setAllowDownload] = useState(true);
  const [coverUrl, setCoverUrl] = useState('');
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [rights, setRights] = useState('Open Access (CC BY-NC-SA 4.0)');
  const [source, setSource] = useState('');
  const [coverage, setCoverage] = useState('Indonesia');
  const [relation, setRelation] = useState('');
  const [keywords, setKeywords] = useState('');
  const [status, setStatus] = useState<'published' | 'pending' | 'rejected'>('published');
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPdfFile(null);
    if (editingItem) {
      setCollectionMode(editingItem.collection_mode || 'digital');
      setCategoryId(editingItem.category_id || '');
      setTitle(editingItem.dc_title);
      setDescription(editingItem.dc_description);
      setDocType(editingItem.dc_type);
      setYear(editingItem.dc_date);
      setDateFull(editingItem.dc_date_full);
      setPublisher(editingItem.dc_publisher);
      setIdentifier(editingItem.dc_identifier);
      setIsbn(editingItem.isbn || '');
      setClassificationNumber(editingItem.classification_number || '');
      setShelfLocation(editingItem.shelf_location || '');
      setStockTotal(editingItem.stock_total ?? 1);
      setStockAvailable(editingItem.stock_available ?? 1);
      setIsBorrowable(Boolean(editingItem.is_borrowable));
      setAllowDownload(Boolean(editingItem.allow_download));
      setCoverUrl(editingItem.cover_url || '');
      setLanguage(editingItem.dc_language);
      setRights(editingItem.dc_rights);
      setSource(editingItem.dc_source);
      setCoverage(editingItem.dc_coverage);
      setRelation(editingItem.dc_relation);
      setKeywords(editingItem.keywords);
      setStatus(editingItem.status);
      setSelectedAuthorIds(editingItem.authors.map((a) => a.id));
      setSelectedSubjectIds(editingItem.subjects.map((s) => s.id));
    } else {
      setCollectionMode('physical');
      const bukuCat = categories.find((c) => c.name === 'Buku') || categories[0];
      setCategoryId(bukuCat?.id || '');
      setDocType(bukuCat?.name || 'Buku');
      setTitle('');
      setDescription('');
      setYear(new Date().getFullYear());
      setDateFull(new Date().toISOString().slice(0, 10));
      setPublisher('Fikri Library Press');
      setIdentifier('');
      setIsbn('');
      setClassificationNumber('005.1');
      setShelfLocation('Rak A-01 (Lantai 2)');
      setStockTotal(3);
      setStockAvailable(3);
      setIsBorrowable(true);
      setAllowDownload(true);
      setCoverUrl('/src/assets/images/book_cover_minimal_1797382712059.jpg');
      setLanguage('id');
      setRights('Hak Cipta Terpelihara (Koleksi Perpustakaan)');
      setSource('');
      setCoverage('Indonesia');
      setRelation('');
      setKeywords('');
      setStatus('published');
      setSelectedAuthorIds(authors[0] ? [authors[0].id] : []);
      setSelectedSubjectIds(subjects[0] ? [subjects[0].id] : []);
    }
  }, [isOpen, editingItem, authors, subjects, categories]);

  if (!isOpen) return null;

  const typeOptions =
    categories.length > 0 ? categories.map((c) => c.name) : [...DOCUMENT_TYPES];

  const handleModeSwitch = (mode: CollectionMode) => {
    setCollectionMode(mode);
    if (!editingItem) {
      if (mode === 'physical') {
        const bukuCat = categories.find((c) => c.default_mode === 'physical');
        if (bukuCat) {
          setCategoryId(bukuCat.id);
          setDocType(bukuCat.name);
        }
        setRights('Hak Cipta Terpelihara (Koleksi Perpustakaan)');
        setIsBorrowable(true);
      } else {
        const digCat = categories.find((c) => c.default_mode === 'digital');
        if (digCat) {
          setCategoryId(digCat.id);
          setDocType(digCat.name);
        }
        setRights('Open Access (CC BY-NC-SA 4.0)');
        setAllowDownload(true);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!editingItem && collectionMode === 'digital' && !pdfFile) {
      setError('Berkas dokumen PDF wajib diunggah untuk koleksi digital baru.');
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('collection_mode', collectionMode);
      formData.append('category_id', categoryId);
      formData.append('dc_title', title);
      formData.append('dc_description', description);
      formData.append('dc_type', docType);
      formData.append('dc_date', String(year));
      formData.append('dc_date_full', dateFull);
      formData.append('dc_publisher', publisher);
      if (identifier.trim()) formData.append('dc_identifier', identifier.trim());
      formData.append('isbn', isbn);
      formData.append('classification_number', classificationNumber);
      formData.append('shelf_location', shelfLocation);
      formData.append('stock_total', String(stockTotal));
      formData.append('stock_available', String(stockAvailable));
      formData.append('is_borrowable', String(isBorrowable));
      formData.append('allow_download', String(allowDownload));
      formData.append('cover_url', coverUrl);
      formData.append('dc_language', language);
      formData.append('dc_rights', rights);
      formData.append('dc_source', source);
      formData.append('dc_coverage', coverage);
      formData.append('dc_relation', relation);
      formData.append('keywords', keywords);
      formData.append('status', status);
      formData.append('authorIds', JSON.stringify(selectedAuthorIds));
      formData.append('subjectIds', JSON.stringify(selectedSubjectIds));
      if (pdfFile) {
        formData.append('pdf', pdfFile);
      }

      const url = editingItem
        ? `/api/admin/collections/${encodeURIComponent(editingItem.id)}`
        : '/api/admin/collections';
      const method = editingItem ? 'PUT' : 'POST';

      const res = await apiFetch(url, { method, body: formData });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan koleksi.');
      } else {
        onSaved();
        onClose();
      }
    } catch {
      setError('Terjadi kesalahan saat menyimpan koleksi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingItem ? 'Edit Koleksi & Metadata' : 'Tambah Koleksi Baru'}
    >
      <div className="bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[var(--fl-surface-alt)] border-b border-[var(--fl-border)] text-[var(--fl-ink)] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-bold">
              {editingItem ? 'Edit Koleksi & Metadata' : 'Tambah Koleksi Baru'}
            </h2>
            <p className="text-xs text-[var(--fl-ink-muted)]">
              Kelola koleksi buku fisik (sirkulasi) atau dokumen digital (PDF & Dublin Core).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded-lg min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6 text-[var(--fl-ink)]">
          {error ? (
            <div
              role="alert"
              className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg p-3"
            >
              {error}
            </div>
          ) : null}

          {/* Mode selector */}
          <div className="bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[var(--fl-ink)]">Jenis Layanan Koleksi</p>
              <p className="text-xs text-[var(--fl-ink-muted)]">
                Pisahkan koleksi buku fisik (dapat dipinjam) dan dokumen digital (baca/unduh PDF).
              </p>
            </div>
            <div className="inline-flex bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg p-1 shrink-0">
              <button
                type="button"
                onClick={() => handleModeSwitch('physical')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  collectionMode === 'physical'
                    ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]'
                    : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                }`}
              >
                Koleksi Fisik
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('digital')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  collectionMode === 'digital'
                    ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]'
                    : 'text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]'
                }`}
              >
                Dokumen Digital
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Judul Koleksi (dc:title) *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Kategori Koleksi (dc:type) *
              </label>
              <select
                value={docType}
                onChange={(e) => {
                  const val = e.target.value;
                  setDocType(val);
                  const matched = categories.find((c) => c.name === val);
                  if (matched) setCategoryId(matched.id);
                }}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                  Tahun (dc:date) *
                </label>
                <input
                  type="number"
                  required
                  min={1950}
                  max={2100}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                  Tanggal Terbit
                </label>
                <input
                  type="date"
                  value={dateFull}
                  onChange={(e) => setDateFull(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)] tabular-nums"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Deskripsi / Abstrak (dc:description) *
              </label>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            {/* Physical Circulation Fields */}
            {collectionMode === 'physical' ? (
              <div className="md:col-span-2 bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">ISBN</label>
                  <input
                    type="text"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    placeholder="978-602-..."
                    className="w-full px-3 py-2 text-xs font-mono bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Nomor Klasifikasi
                  </label>
                  <input
                    type="text"
                    value={classificationNumber}
                    onChange={(e) => setClassificationNumber(e.target.value)}
                    placeholder="005.1"
                    className="w-full px-3 py-2 text-xs font-mono bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Lokasi Rak
                  </label>
                  <input
                    type="text"
                    value={shelfLocation}
                    onChange={(e) => setShelfLocation(e.target.value)}
                    placeholder="Rak A-01 (Lt. 2)"
                    className="w-full px-3 py-2 text-xs bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                      Stok Total
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={stockTotal}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value));
                        setStockTotal(val);
                        if (!editingItem) setStockAvailable(val);
                      }}
                      className="w-full px-2.5 py-2 text-xs bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                      Tersedia
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={stockTotal}
                      value={stockAvailable}
                      onChange={(e) =>
                        setStockAvailable(Math.min(stockTotal, Math.max(0, Number(e.target.value))))
                      }
                      className="w-full px-2.5 py-2 text-xs bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-4 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fl-ink)]">
                    <input
                      type="checkbox"
                      checked={isBorrowable}
                      onChange={(e) => setIsBorrowable(e.target.checked)}
                    />
                    <span>Koleksi dapat dipinjam oleh anggota perpustakaan (Sirkulasi aktif)</span>
                  </label>
                </div>
              </div>
            ) : (
              <div className="md:col-span-2 bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--fl-ink)]">
                  <input
                    type="checkbox"
                    checked={allowDownload}
                    onChange={(e) => setAllowDownload(e.target.checked)}
                  />
                  <span>Izinkan pengguna mengunduh berkas PDF (jika nonaktif, hanya baca daring)</span>
                </label>
                <input
                  type="text"
                  value={classificationNumber}
                  onChange={(e) => setClassificationNumber(e.target.value)}
                  placeholder="No. Klasifikasi (opsional)"
                  className="px-3 py-1.5 text-xs font-mono bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg"
                />
              </div>
            )}

            {/* Penulis & Subjek */}
            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1.5">
                Penulis / Creator (dc:creator)
              </label>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg p-3 max-h-36 overflow-y-auto space-y-1.5">
                {authors.map((a) => (
                  <label key={a.id} className="flex items-center gap-2 text-xs text-[var(--fl-ink)]">
                    <input
                      type="checkbox"
                      checked={selectedAuthorIds.includes(a.id)}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedAuthorIds([...selectedAuthorIds, a.id]);
                        else setSelectedAuthorIds(selectedAuthorIds.filter((id) => id !== a.id));
                      }}
                    />
                    <span className="truncate">{a.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1.5">
                Subjek / Klasifikasi (dc:subject)
              </label>
              <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg p-3 max-h-36 overflow-y-auto space-y-1.5">
                {subjects.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-xs text-[var(--fl-ink)]">
                    <input
                      type="checkbox"
                      checked={selectedSubjectIds.includes(s.id)}
                      onChange={(e) => {
                        if (e.target.checked)
                          setSelectedSubjectIds([...selectedSubjectIds, s.id]);
                        else setSelectedSubjectIds(selectedSubjectIds.filter((id) => id !== s.id));
                      }}
                    />
                    <span className="truncate">
                      {s.code ? `${s.code} — ` : ''}
                      {s.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Penerbit (dc:publisher)
              </label>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Sumber / Unit Akademik (dc:source)
              </label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="cth. Fakultas Ilmu Komputer"
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Identifier URI / DOI (dc:identifier)
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Otomatis jika dikosongkan"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                URL Cover Koleksi (Opsional)
              </label>
              <input
                type="text"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="/src/assets/images/book_cover_minimal_1797382712059.jpg"
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Bahasa (dc:language)
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="id">Indonesia (id)</option>
                <option value="en">Inggris (en)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Status Publikasi
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'published' | 'pending' | 'rejected')}
                className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              >
                <option value="published">Diterbitkan (Publik)</option>
                <option value="pending">Menunggu Verifikasi</option>
                <option value="rejected">Ditolak</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Hak Akses (dc:rights)
              </label>
              <input
                type="text"
                value={rights}
                onChange={(e) => setRights(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                Kata Kunci Pencarian
              </label>
              <input
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="Pisahkan dengan koma"
                className="w-full px-3.5 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg focus:outline-none focus:border-[var(--fl-accent)]"
              />
            </div>

            {collectionMode === 'digital' ? (
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1.5">
                  {editingItem && editingItem.pdf_original_name
                    ? `Ganti Berkas PDF (Saat ini: ${editingItem.pdf_original_name})`
                    : 'Unggah Berkas Dokumen PDF (Maks. 25 MB) *'}
                </label>
                <label className="flex items-center gap-3 px-4 py-3 border border-dashed border-[var(--fl-border-strong)] hover:border-[var(--fl-accent)] rounded-lg bg-[var(--fl-surface)] cursor-pointer transition-colors">
                  <Upload className="w-5 h-5 text-[var(--fl-accent-text)] shrink-0" />
                  <span className="text-xs text-[var(--fl-ink-muted)] truncate">
                    {pdfFile
                      ? `Dipilih: ${pdfFile.name} (${(pdfFile.size / 1024).toFixed(1)} KB)`
                      : 'Klik untuk memilih berkas .pdf dari komputer Anda'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--fl-border)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)] rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg transition-colors min-h-[42px]"
            >
              {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Koleksi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
