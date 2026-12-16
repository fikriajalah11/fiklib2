import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Headphones,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';
import type { AudiobookItem, CollectionItem } from '../types/repository';
import { formatBytes } from './CatalogPage';
import { formatAudioTime } from './GlobalAudioBar';

type TtsVoiceOption = 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr' | 'Puck';

const TTS_VOICE_CHOICES: { id: TtsVoiceOption; label: string }[] = [
  { id: 'Charon', label: 'Charon — Narator Pria Tenang & Jelas' },
  { id: 'Kore', label: 'Kore — Narator Wanita Hangat & Artikulasi Jelas' },
  { id: 'Fenrir', label: 'Fenrir — Narator Pria Tegas & Berwibawa' },
  { id: 'Zephyr', label: 'Zephyr — Narator Wanita Lembut & Ramah' },
  { id: 'Puck', label: 'Puck — Narator Pria Ekspresif' },
];

interface AdminAudiobooksTabProps {
  collections: CollectionItem[];
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

export function AdminAudiobooksTab({ collections, onFeedback }: AdminAudiobooksTabProps) {
  const { apiFetch } = useAuth();
  const { activeAudiobook, isPlayingAudio, playAudiobook } = useAccessibility();

  const [audiobooks, setAudiobooks] = useState<AudiobookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AudiobookItem | null>(null);

  const [title, setTitle] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [narrator, setNarrator] = useState('Tim Audio FikLib');
  const [category, setCategory] = useState('Audiobook Akademik');
  const [collectionId, setCollectionId] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(30);
  const [description, setDescription] = useState('');
  const [publicationStatus, setPublicationStatus] = useState<'published' | 'draft'>('published');
  const [audioSourceMode, setAudioSourceMode] = useState<'keep' | 'tts' | 'upload'>('tts');
  const [ttsVoice, setTtsVoice] = useState<TtsVoiceOption>('Charon');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadAudiobooks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/audiobooks');
      if (res.ok) {
        const data = await res.json();
        setAudiobooks(data.audiobooks || []);
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAudiobooks();
  }, [loadAudiobooks]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setAuthorName('');
    setNarrator('Tim Audio FikLib');
    setCategory('Audiobook Akademik');
    setCollectionId('');
    setDurationSeconds(30);
    setDescription('');
    setPublicationStatus('published');
    setAudioSourceMode('tts');
    setTtsVoice('Charon');
    setAudioFile(null);
    setCoverFile(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: AudiobookItem) => {
    setEditing(item);
    setTitle(item.title);
    setAuthorName(item.author_name);
    setNarrator(item.narrator);
    setCategory(item.category);
    setCollectionId(item.collection_id || '');
    setDurationSeconds(item.duration_seconds || 30);
    setDescription(item.description);
    setPublicationStatus(item.publication_status);
    setAudioSourceMode('keep');
    setTtsVoice('Charon');
    setAudioFile(null);
    setCoverFile(null);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (audioSourceMode === 'upload' && !audioFile) {
      setFormError('Berkas audio (.mp3, .m4a, .ogg, atau .wav) wajib diunggah.');
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('author_name', authorName);
      formData.append('narrator', narrator);
      formData.append('category', category);
      formData.append('collection_id', collectionId);
      formData.append('duration_seconds', String(durationSeconds));
      formData.append('description', description);
      formData.append('publication_status', publicationStatus);
      if (audioSourceMode === 'tts') {
        formData.append('auto_generate_tts', 'true');
        formData.append('tts_voice', ttsVoice);
      } else if (audioSourceMode === 'upload' && audioFile) {
        formData.append('audio', audioFile);
      }
      if (coverFile) formData.append('cover', coverFile);

      const url = editing
        ? `/api/admin/audiobooks/${encodeURIComponent(editing.id)}`
        : '/api/admin/audiobooks';
      const method = editing ? 'PUT' : 'POST';
      const res = await apiFetch(url, { method, body: formData });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Gagal menyimpan audiobook.');
      } else {
        setModalOpen(false);
        onFeedback({
          type: 'ok',
          text: editing
            ? `Audiobook "${title}" berhasil diperbarui.`
            : `Audiobook "${title}" berhasil ditambahkan ke Audio Library.`,
        });
        void loadAudiobooks();
      }
    } catch {
      setFormError('Terjadi gangguan jaringan saat menyimpan audiobook.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateTts = async (item: AudiobookItem) => {
    setRegeneratingId(item.id);
    onFeedback(null);
    try {
      const res = await apiFetch(`/api/admin/audiobooks/${encodeURIComponent(item.id)}/regenerate-tts`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onFeedback({
          type: 'err',
          text: data.error || `Gagal membuat ulang suara ringkasan "${item.title}".`,
        });
      } else {
        onFeedback({
          type: 'ok',
          text: `Suara narasi ringkasan untuk "${item.title}" berhasil diperbarui.`,
        });
        void loadAudiobooks();
      }
    } catch {
      onFeedback({
        type: 'err',
        text: 'Terjadi gangguan jaringan saat membuat ulang suara ringkasan.',
      });
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleToggleStatus = async (item: AudiobookItem) => {
    const nextStatus = item.publication_status === 'published' ? 'draft' : 'published';
    const res = await apiFetch(`/api/admin/audiobooks/${encodeURIComponent(item.id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ publication_status: nextStatus }),
    });
    if (res.ok) {
      onFeedback({
        type: 'ok',
        text: `Status audiobook "${item.title}" diubah menjadi ${
          nextStatus === 'published' ? 'Diterbitkan' : 'Draf'
        }.`,
      });
      void loadAudiobooks();
    }
  };

  const handleDelete = async (item: AudiobookItem) => {
    const res = await apiFetch(`/api/admin/audiobooks/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      onFeedback({ type: 'ok', text: `Audiobook "${item.title}" berhasil dihapus.` });
      void loadAudiobooks();
    } else {
      const data = await res.json().catch(() => ({}));
      onFeedback({ type: 'err', text: data.error || 'Gagal menghapus audiobook.' });
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--fl-ink)]">
            Manajemen Koleksi Audio Library ({audiobooks.length})
          </h2>
          <p className="text-xs text-[var(--fl-ink-muted)] mt-0.5">
            Buat suara narasi ringkasan berbahasa Indonesia secara otomatis atau unggah berkas audio
            (.mp3, .m4a, .ogg, .wav) serta tautkan ke koleksi katalog.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] rounded-lg shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Tambah Audiobook Baru
        </button>
      </div>

      <div className="bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--fl-border)] bg-[var(--fl-surface-alt)] font-semibold text-[var(--fl-ink-muted)]">
              <th className="py-3 px-4">Judul &amp; Penulis</th>
              <th className="py-3 px-4">Narator &amp; Kategori</th>
              <th className="py-3 px-4">Durasi / Ukuran</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Diputar</th>
              <th className="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--fl-border)]">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                  Memuat daftar audiobook...
                </td>
              </tr>
            ) : audiobooks.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-sm text-[var(--fl-ink-subtle)]">
                  Belum ada audiobook terdaftar.
                </td>
              </tr>
            ) : (
              audiobooks.map((ab) => {
                const isPlayingThis = activeAudiobook?.id === ab.id && isPlayingAudio;
                const isRegen = regeneratingId === ab.id;
                return (
                  <tr key={ab.id} className="hover:bg-[var(--fl-bg)]">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] shrink-0 overflow-hidden flex items-center justify-center">
                          {ab.cover_url ? (
                            <img
                              src={ab.cover_url}
                              alt={`Sampul ${ab.title}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Headphones
                              className="w-4 h-4 text-[var(--fl-accent-text)]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--fl-ink)] line-clamp-1">
                            {ab.title}
                          </p>
                          <p className="text-[11px] text-[var(--fl-ink-subtle)] truncate">
                            {ab.author_name || '—'}
                            {ab.collection_title ? ` · Terhubung: ${ab.collection_title}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[var(--fl-ink)]">{ab.narrator}</p>
                      <p className="text-[11px] text-[var(--fl-ink-subtle)]">{ab.category}</p>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-[var(--fl-ink-muted)] whitespace-nowrap">
                      {formatAudioTime(ab.duration_seconds)} · {formatBytes(ab.audio_size)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(ab)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold ${
                          ab.publication_status === 'published'
                            ? 'bg-[var(--fl-ok-bg)] text-[var(--fl-ok-fg)] border-[var(--fl-ok-border)]'
                            : 'bg-[var(--fl-warn-bg)] text-[var(--fl-warn-fg)] border-[var(--fl-warn-border)]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        {ab.publication_status === 'published' ? 'Diterbitkan' : 'Draf'}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[var(--fl-ink)]">
                      {ab.plays_count}x
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => playAudiobook(ab)}
                          title={isPlayingThis ? 'Jeda Audio' : 'Putar Pratinjau'}
                          aria-label={isPlayingThis ? `Jeda ${ab.title}` : `Putar ${ab.title}`}
                          className="p-1.5 text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] rounded border border-[var(--fl-border)]"
                        >
                          {isPlayingThis ? (
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isRegen}
                          onClick={() => handleRegenerateTts(ab)}
                          title="Buat Ulang Suara Ringkasan (Narasi Indonesia)"
                          aria-label={`Buat ulang suara ringkasan ${ab.title}`}
                          className="p-1.5 text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)] disabled:opacity-50 rounded border border-[var(--fl-border)]"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${isRegen ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(ab)}
                          title="Edit Audiobook"
                          aria-label={`Edit ${ab.title}`}
                          className="p-1.5 text-[var(--fl-ink-subtle)] hover:text-[var(--fl-ink)] rounded border border-[var(--fl-border)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ab)}
                          title="Hapus Audiobook"
                          aria-label={`Hapus ${ab.title}`}
                          className="p-1.5 text-[var(--fl-ink-subtle)] hover:text-[var(--fl-err-fg)] rounded border border-[var(--fl-border)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Audiobook Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? 'Edit Audiobook' : 'Tambah Audiobook Baru'}
        >
          <div className="bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-[var(--fl-surface-alt)] border-b border-[var(--fl-border)] text-[var(--fl-ink)] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">
                  {editing ? 'Edit Data Audiobook' : 'Tambah Audiobook Baru'}
                </h3>
                <p className="text-xs text-[var(--fl-ink-muted)]">
                  Buat suara narasi ringkasan otomatis atau unggah berkas audio (.mp3, .m4a, .ogg,
                  .wav).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup dialog"
                className="p-1.5 text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)] rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
              {formError ? (
                <div
                  role="alert"
                  className="bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)] text-xs rounded-lg p-3"
                >
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Judul Audiobook *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Nama Penulis
                  </label>
                  <input
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Narator
                  </label>
                  <input
                    type="text"
                    value={narrator}
                    onChange={(e) => setNarrator(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Kategori Audio
                  </label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="cth. Ringkasan Riset, Buku"
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Estimasi Durasi (Detik)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={durationSeconds}
                    disabled={audioSourceMode === 'tts'}
                    onChange={(e) => setDurationSeconds(Math.max(1, Number(e.target.value)))}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] tabular-nums disabled:opacity-60"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Tautkan ke Koleksi Katalog (Opsional)
                  </label>
                  <select
                    value={collectionId}
                    onChange={(e) => setCollectionId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  >
                    <option value="">Tidak ditautkan</option>
                    {collections.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.dc_title} ({c.dc_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Deskripsi / Ringkasan Materi Audiobook
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tuliskan ringkasan yang akan dibacakan oleh narator suara..."
                    className="w-full px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Status Publikasi
                  </label>
                  <select
                    value={publicationStatus}
                    onChange={(e) => setPublicationStatus(e.target.value as 'published' | 'draft')}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-[var(--fl-surface)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                  >
                    <option value="published">Diterbitkan (Publik)</option>
                    <option value="draft">Draf (Tersembunyi)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--fl-ink)] mb-1">
                    Sampul Gambar (Opsional)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-[var(--fl-ink-muted)] file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[var(--fl-border)] file:bg-[var(--fl-surface-alt)] file:text-[var(--fl-ink)]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-3 pt-2 border-t border-[var(--fl-border)]">
                  <label className="block text-xs font-semibold text-[var(--fl-ink)]">
                    Sumber Audio Ringkasan
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {editing ? (
                      <button
                        type="button"
                        onClick={() => setAudioSourceMode('keep')}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          audioSourceMode === 'keep'
                            ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                            : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                        }`}
                      >
                        Pertahankan Audio Saat Ini
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setAudioSourceMode('tts')}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        audioSourceMode === 'tts'
                          ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                          : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      {editing ? 'Buat Ulang Suara Ringkasan AI' : 'Buat Suara Ringkasan AI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudioSourceMode('upload')}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        audioSourceMode === 'upload'
                          ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] border-[var(--fl-accent-dark)]'
                          : 'bg-[var(--fl-surface)] text-[var(--fl-ink)] border-[var(--fl-border)]'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      Unggah Berkas Audio Manual
                    </button>
                  </div>

                  {audioSourceMode === 'tts' ? (
                    <div className="p-3.5 rounded-lg bg-[var(--fl-surface)] border border-[var(--fl-border)] space-y-2.5">
                      <div>
                        <label className="block text-xs font-medium text-[var(--fl-ink-muted)] mb-1">
                          Pilihan Suara Narator Indonesia
                        </label>
                        <select
                          value={ttsVoice}
                          onChange={(e) => setTtsVoice(e.target.value as TtsVoiceOption)}
                          className="w-full min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)]"
                        >
                          {TTS_VOICE_CHOICES.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-[11px] text-[var(--fl-ink-muted)]">
                        Server akan otomatis membacakan judul, penulis, narator, ringkasan deskripsi,
                        serta abstrak koleksi tertaut ke dalam format audio WAV siap putar.
                      </p>
                    </div>
                  ) : audioSourceMode === 'upload' ? (
                    <label className="flex items-center gap-3 px-4 py-3 border border-dashed border-[var(--fl-border-strong)] hover:border-[var(--fl-accent)] rounded-lg bg-[var(--fl-surface)] cursor-pointer transition-colors">
                      <Upload className="w-5 h-5 text-[var(--fl-accent-text)] shrink-0" aria-hidden="true" />
                      <span className="text-xs text-[var(--fl-ink-muted)] truncate">
                        {audioFile
                          ? `Dipilih: ${audioFile.name} (${formatBytes(audioFile.size)})`
                          : 'Klik untuk memilih berkas audio (.mp3, .m4a, .ogg, .wav)'}
                      </span>
                      <input
                        type="file"
                        accept=".mp3,.m4a,.ogg,.wav,audio/*"
                        className="hidden"
                        onChange={(e) => setAudioFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[var(--fl-border)]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[var(--fl-ink-muted)] hover:text-[var(--fl-ink)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-5 py-2 text-xs font-semibold text-[var(--fl-btn-fg)] bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-60 rounded-lg"
                >
                  {saving
                    ? audioSourceMode === 'tts'
                      ? 'Membuat Audio Narasi...'
                      : 'Menyimpan...'
                    : editing
                      ? 'Simpan Perubahan'
                      : 'Simpan Audiobook'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
