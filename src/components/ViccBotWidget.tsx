import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import { useAuth } from '../context/AuthContext';

interface ReferencedCollection {
  id: string;
  dc_title: string;
  dc_type: string;
  collection_mode: string;
  stock_available: number;
  stock_total: number;
  classification_number: string;
  shelf_location: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  referencedCollections?: ReferencedCollection[];
  isError?: boolean;
  retryText?: string;
  createdAt: string;
}

interface ViccBotWidgetProps {
  onOpenDetail: (collectionId: string) => void;
}

const INITIAL_WELCOME: ChatMessage = {
  id: 'welcome-viccbot',
  role: 'assistant',
  text:
    'Halo! Saya ViccBot, AI Pustakawan FikLib. Saya siap membantu pemustaka maupun pustakawan dalam berbagai bahasa — termasuk bahasa santai/gaul — mulai dari cari buku & skripsi, cek stok pinjaman, hingga klasifikasi DDC & metadata Dublin Core. Mau cari atau bahas apa nih?',
  createdAt: new Date().toISOString(),
};

const QUICK_PROMPTS = [
  'Bro, spill rekomendasi buku atau skripsi AI yang paling gacor dong!',
  'What books are currently available to borrow in FikLib?',
  'Jelasin aturan durasi pinjam, perpanjangan, dan denda dong min',
  'Bantu klasifikasi DDC dan metadata Dublin Core untuk pustakawan',
];

export function ViccBotWidget({ onOpenDetail }: ViccBotWidgetProps) {
  const { apiFetch, user } = useAuth();
  const { activeAudiobook, speakText, ttsSupported, announce } = useAccessibility();

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem('fiklib_viccbot_messages');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.filter(
            (m: ChatMessage) =>
              m &&
              !m.isError &&
              typeof m.id === 'string' &&
              !m.id.startsWith('bot-err-') &&
              !m.id.startsWith('bot-net-')
          );
          if (cleaned.length > 0) return cleaned;
        }
      }
    } catch {
      // ignore storage errors
    }
    return [INITIAL_WELCOME];
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const persistable = messages.filter((m) => !m.isError).slice(-24);
      sessionStorage.setItem('fiklib_viccbot_messages', JSON.stringify(persistable));
    } catch {
      // ignore storage quota
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isOpen, sending]);

  useEffect(() => {
    if (isOpen) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  const sendMessage = async (rawText: string, options?: { skipUserAppend?: boolean }) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    const baseMessages = options?.skipUserAppend
      ? messages.filter((m) => !m.isError)
      : [
          ...messages.filter((m) => !m.isError),
          {
            id: `usr-${Date.now()}`,
            role: 'user' as const,
            text: trimmed,
            createdAt: new Date().toISOString(),
          },
        ];

    setMessages(baseMessages);
    if (!options?.skipUserAppend) {
      setInput('');
    }
    setSending(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const historyPayload = baseMessages
        .filter((m) => m.id !== 'welcome-viccbot' && !m.isError)
        .slice(-10)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      const res = await apiFetch('/api/viccbot/chat', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          history: options?.skipUserAppend ? historyPayload.slice(0, -1) : historyPayload.slice(0, -1),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg: ChatMessage = {
          id: `bot-err-${Date.now()}`,
          role: 'assistant',
          text: data.error || 'Maaf, ViccBot sedang mengalami kendala sebentar. Coba kirim ulang ya.',
          isError: true,
          retryText: trimmed,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, errMsg]);
        return;
      }

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: data.reply || 'Siap, ada lagi yang bisa ViccBot bantu?',
        referencedCollections: Array.isArray(data.referencedCollections)
          ? data.referencedCollections
          : [],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
      announce('ViccBot telah membalas pertanyaan Anda.');
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-net-${Date.now()}`,
          role: 'assistant',
          text: isAbort
            ? 'Waktu tunggu balasan ViccBot habis. Silakan tekan Coba Lagi.'
            : 'Koneksi ke layanan ViccBot sedang terganggu. Silakan tekan Coba Lagi beberapa saat lagi.',
          isError: true,
          retryText: trimmed,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      window.clearTimeout(timeoutId);
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleReset = () => {
    setMessages([INITIAL_WELCOME]);
    sessionStorage.removeItem('fiklib_viccbot_messages');
  };

  const bottomOffsetClass = activeAudiobook ? 'bottom-24' : 'bottom-5';

  return (
    <>
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Buka ViccBot, Asisten AI Pustakawan FikLib"
          className={`fixed ${bottomOffsetClass} right-5 z-40 min-h-[48px] inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] text-[var(--fl-btn-fg)] border border-[var(--fl-border)] shadow-lg transition-all`}
        >
          <span className="w-7 h-7 rounded-lg bg-[var(--fl-bg)]/15 flex items-center justify-center">
            <Bot className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="text-left leading-tight">
            <span className="block text-xs font-bold">ViccBot AI</span>
            <span className="block text-[10px] opacity-85">Pustakawan Cerdas</span>
          </span>
        </button>
      ) : (
        <section
          aria-label="ViccBot AI Pustakawan FikLib"
          className={`fixed ${bottomOffsetClass} right-4 sm:right-5 z-40 flex flex-col bg-[var(--fl-surface)] border border-[var(--fl-border-strong)] rounded-2xl shadow-2xl overflow-hidden transition-all ${
            isExpanded
              ? 'w-[calc(100vw-2rem)] sm:w-[34rem] h-[min(80vh,42rem)]'
              : 'w-[calc(100vw-2rem)] sm:w-[25rem] h-[min(74vh,34rem)]'
          }`}
        >
          {/* Header */}
          <header className="px-4 py-3 bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[var(--fl-bg)]/15 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-bold truncate">ViccBot</h2>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--fl-bg)]/20 font-medium">
                    AI Pustakawan
                  </span>
                </div>
                <p className="text-[11px] opacity-85 truncate">
                  {user?.role === 'admin'
                    ? 'Mode Pustakawan & Katalogisasi'
                    : 'Multibahasa · Paham Bahasa Gaul'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                title="Mulai percakapan baru"
                aria-label="Mulai percakapan baru"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg hover:bg-[var(--fl-bg)]/15 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                title={isExpanded ? 'Perkecil jendela chat' : 'Perbesar jendela chat'}
                aria-label={isExpanded ? 'Perkecil jendela chat' : 'Perbesar jendela chat'}
                className="hidden sm:inline-flex w-8 h-8 items-center justify-center rounded-lg hover:bg-[var(--fl-bg)]/15 transition-colors"
              >
                {isExpanded ? (
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup ViccBot"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg hover:bg-[var(--fl-bg)]/15 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[var(--fl-bg)]"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-1.5`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)]'
                        : msg.isError
                          ? 'bg-[var(--fl-err-bg)] border border-[var(--fl-err-border)] text-[var(--fl-err-fg)]'
                          : 'bg-[var(--fl-surface)] border border-[var(--fl-border)] text-[var(--fl-ink)]'
                    }`}
                  >
                    {msg.text}

                    {msg.isError && msg.retryText ? (
                      <div className="mt-2 pt-1.5 border-t border-[var(--fl-err-border)] flex justify-end">
                        <button
                          type="button"
                          onClick={() => void sendMessage(msg.retryText!, { skipUserAppend: true })}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold underline hover:opacity-80"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          Coba Lagi
                        </button>
                      </div>
                    ) : !isUser && ttsSupported ? (
                      <div className="mt-2 pt-1.5 border-t border-[var(--fl-border)] flex justify-end">
                        <button
                          type="button"
                          onClick={() => speakText(msg.text, 'Jawaban ViccBot')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fl-accent-text)] hover:text-[var(--fl-ink)]"
                        >
                          <Volume2 className="w-3 h-3" aria-hidden="true" />
                          Dengarkan
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {msg.referencedCollections && msg.referencedCollections.length > 0 ? (
                    <div className="w-[88%] space-y-1.5">
                      {msg.referencedCollections.map((col) => (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            onOpenDetail(col.id);
                            setIsExpanded(false);
                          }}
                          className="w-full text-left p-2.5 rounded-lg bg-[var(--fl-surface-alt)] hover:bg-[var(--fl-surface-hover)] border border-[var(--fl-border)] transition-colors flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-[var(--fl-accent-text)]">
                              {col.dc_type} · {col.id}
                            </p>
                            <p className="text-xs font-bold text-[var(--fl-ink)] line-clamp-2">
                              {col.dc_title}
                            </p>
                            <p className="text-[11px] text-[var(--fl-ink-muted)]">
                              {col.collection_mode === 'physical'
                                ? `Stok ${col.stock_available}/${col.stock_total} · ${col.shelf_location}`
                                : 'Dokumen Digital PDF (Baca Daring)'}
                            </p>
                          </div>
                          <BookOpen
                            className="w-4 h-4 text-[var(--fl-accent-text)] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {sending ? (
              <div className="flex items-start">
                <div className="rounded-xl px-3.5 py-2.5 bg-[var(--fl-surface)] border border-[var(--fl-border)] text-xs text-[var(--fl-ink-muted)] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fl-accent-text)]" aria-hidden="true" />
                  ViccBot sedang menelusuri katalog &amp; menyusun jawaban...
                </div>
              </div>
            ) : null}

            {/* Quick Prompt Suggestions on Initial State */}
            {messages.length <= 2 && !sending ? (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--fl-ink-subtle)] inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-[var(--fl-accent-text)]" aria-hidden="true" />
                  Contoh Pertanyaan Cepat
                </p>
                <div className="flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="text-left text-[11px] px-3 py-2 rounded-lg bg-[var(--fl-surface)] hover:bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] text-[var(--fl-ink)] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-[var(--fl-border)] bg-[var(--fl-surface)] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tanya ViccBot (bahasa apa saja / santai)..."
              aria-label="Ketik pertanyaan untuk ViccBot"
              className="flex-1 min-h-[40px] px-3 py-2 text-xs bg-[var(--fl-bg)] border border-[var(--fl-border)] rounded-lg text-[var(--fl-ink)] placeholder:text-[var(--fl-ink-subtle)]"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Kirim pesan ke ViccBot"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg bg-[var(--fl-accent-dark)] hover:bg-[var(--fl-accent-dark-hover)] disabled:opacity-50 text-[var(--fl-btn-fg)] transition-colors"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
