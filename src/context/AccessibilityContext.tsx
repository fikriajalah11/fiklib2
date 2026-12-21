import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import type {
  AudiobookItem,
  GlobalAccessibilitySettings,
  ThemeId,
  UserAccessibilityPreferences,
} from '../types/repository';

const LOCAL_PREFS_KEY = 'fiklib_a11y_prefs_v1';

const DEFAULT_GLOBAL_SETTINGS: GlobalAccessibilitySettings = {
  default_theme: 'default',
  default_font_size: 'normal',
  default_contrast: 'normal',
  available_features: {
    multi_theme: true,
    color_blind_modes: true,
    display_customization: true,
    screen_reader_support: true,
    read_aloud_tts: true,
    audio_library: true,
    keyboard_navigation: true,
    reading_mode: true,
    typing_echo: true,
  },
};

function buildDefaultPreferences(globalSettings: GlobalAccessibilitySettings): UserAccessibilityPreferences {
  return {
    theme: globalSettings.default_theme || 'default',
    color_blind_mode: 'none',
    font_size: globalSettings.default_font_size || 'normal',
    font_family: 'poppins',
    line_spacing: 'normal',
    letter_spacing: 'normal',
    zoom_level: 100,
    contrast_mode: globalSettings.default_contrast || 'normal',
    reduce_motion: false,
    reading_mode: false,
    screen_reader_hints: true,
    typing_echo: false,
  };
}

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  swatches: {
    bg: string;
    surface: string;
    ink: string;
    accent: string;
  };
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'default',
    name: 'Default Minimalist',
    description: 'Warm White, Cream, Charcoal, dan Sage Green yang tenang.',
    swatches: { bg: '#FAF9F6', surface: '#F1EEE7', ink: '#30302E', accent: '#4D5E47' },
  },
  {
    id: 'light',
    name: 'Light Theme',
    description: 'Latar putih bersih dengan teks abu-abu gelap kontras jelas.',
    swatches: { bg: '#FFFFFF', surface: '#F4F4F2', ink: '#222220', accent: '#44533F' },
  },
  {
    id: 'dark',
    name: 'Dark Theme',
    description: 'Charcoal gelap lembut dan teks putih nyaman di mata.',
    swatches: { bg: '#1E1F1D', surface: '#31332F', ink: '#F1F0EA', accent: '#8FA387' },
  },
  {
    id: 'warm-beige',
    name: 'Warm Beige',
    description: 'Nuansa beige dan cokelat lembut untuk membaca jangka panjang.',
    swatches: { bg: '#F3EAD6', surface: '#E9DEC4', ink: '#382E22', accent: '#634E36' },
  },
  {
    id: 'forest-green',
    name: 'Forest Green',
    description: 'Putih gading dengan aksen hijau hutan dan sage yang sejuk.',
    swatches: { bg: '#F6F8F3', surface: '#E7EEE3', ink: '#1D2E22', accent: '#2D4E37' },
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    description: 'Kontras tinggi dengan batas tegas untuk keterbacaan maksimal.',
    swatches: { bg: '#FFFFFF', surface: '#F2F2F0', ink: '#000000', accent: '#143A1F' },
  },
  {
    id: 'system',
    name: 'Ikuti Perangkat',
    description: 'Otomatis menyesuaikan mode terang atau gelap sistem Anda.',
    swatches: { bg: '#FAF9F6', surface: '#1E1F1D', ink: '#30302E', accent: '#4D5E47' },
  },
];

export interface ColorBlindOptionMeta {
  id: UserAccessibilityPreferences['color_blind_mode'];
  name: string;
  description: string;
  previewSwatches: [string, string, string];
}

export const COLOR_BLIND_OPTIONS: ColorBlindOptionMeta[] = [
  {
    id: 'none',
    name: 'Normal (Bawaan Tema)',
    description: 'Menggunakan palet standar tema aktif dengan ikon dan label eksplisit.',
    previewSwatches: ['#2E4E33', '#6E4E12', '#7E2D26'],
  },
  {
    id: 'protanopia',
    name: 'Protanopia (Buta Merah)',
    description: 'Memisahkan status ke teal-hijau gelap, emas-ochre, dan plum tinggi kontras.',
    previewSwatches: ['#10493E', '#6A4806', '#661E41'],
  },
  {
    id: 'deuteranopia',
    name: 'Deuteranopia (Buta Hijau)',
    description: 'Optimasi perbedaan luminositas antara teal, amber terang, dan burgundy.',
    previewSwatches: ['#10493E', '#6A4806', '#661E41'],
  },
  {
    id: 'tritanopia',
    name: 'Tritanopia (Buta Kuning-Biru)',
    description: 'Palet hijau zamrud, cokelat netral, dan merah marun kontras tinggi.',
    previewSwatches: ['#134A2D', '#4D3B2A', '#7A1B1B'],
  },
  {
    id: 'grayscale',
    name: 'Grayscale (Monokrom)',
    description: 'Menghilangkan seluruh warna ke skala abu-abu dengan tangga kontras jelas.',
    previewSwatches: ['#1A1A1A', '#5E5E5E', '#111111'],
  },
  {
    id: 'high-contrast',
    name: 'High Contrast Mode',
    description: 'Mempertebal batas tombol, input, kartu, dan teks di seluruh halaman.',
    previewSwatches: ['#0B3314', '#4D3300', '#590E0A'],
  },
  {
    id: 'color-friendly',
    name: 'Color-Friendly Mode',
    description: 'Kombinasi batas tegas, warna lembut ramah mata, dan ikon status konsisten.',
    previewSwatches: ['#144A3D', '#694709', '#661D3E'],
  },
];

interface AccessibilityContextValue {
  preferences: UserAccessibilityPreferences;
  resolvedTheme: Exclude<ThemeId, 'system'>;
  globalSettings: GlobalAccessibilitySettings;
  isPanelOpen: boolean;
  setIsPanelOpen: (open: boolean) => void;
  updatePreferences: (patch: Partial<UserAccessibilityPreferences>) => void;
  resetPreferences: () => Promise<void>;
  refreshGlobalSettings: () => Promise<void>;
  politeAnnouncement: string;
  assertiveAnnouncement: string;
  announce: (message: string, priority?: 'polite' | 'assertive') => void;
  // Text-to-Speech (Web Speech API)
  ttsSupported: boolean;
  voices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setSelectedVoiceURI: (uri: string) => void;
  ttsRate: number;
  setTtsRate: (rate: number) => void;
  ttsStatus: 'idle' | 'speaking' | 'paused';
  ttsLabel: string;
  ttsError: string;
  speakText: (text: string, label?: string) => void;
  speakMainContent: () => void;
  speakSelection: () => void;
  pauseTts: () => void;
  resumeTts: () => void;
  stopTts: () => void;
  // Global Audiobook Player
  activeAudiobook: AudiobookItem | null;
  isPlayingAudio: boolean;
  audioCurrentTime: number;
  audioDuration: number;
  audioRate: number;
  audioVolume: number;
  audioMuted: boolean;
  audioError: string;
  playAudiobook: (item: AudiobookItem, startAtSeconds?: number) => void;
  toggleAudioPlayPause: () => void;
  stopAudiobook: () => void;
  stopAllAudio: () => void;
  registerExternalAudioStop: (stopper: () => void) => () => void;
  seekAudioBy: (deltaSeconds: number) => void;
  seekAudioTo: (seconds: number) => void;
  setAudioRate: (rate: number) => void;
  setAudioVolume: (volume: number) => void;
  setAudioMuted: (muted: boolean) => void;
  closeAudioPlayer: () => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null);

function splitIntoSpeechChunks(rawText: string, maxLen = 220): string[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const sentences = normalized.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      const words = sentence.split(' ');
      let part = '';
      for (const word of words) {
        if ((part + ' ' + word).trim().length > maxLen) {
          if (part) chunks.push(part);
          part = word;
        } else {
          part = (part + ' ' + word).trim();
        }
      }
      if (part) chunks.push(part);
    } else if ((current + ' ' + sentence).trim().length > maxLen) {
      if (current) chunks.push(current);
      current = sentence;
    } else {
      current = (current + ' ' + sentence).trim();
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const TYPING_SYMBOL_LABELS_ID: Record<string, string> = {
  ' ': 'spasi',
  '.': 'titik',
  ',': 'koma',
  '?': 'tanda tanya',
  '!': 'tanda seru',
  ':': 'titik dua',
  ';': 'titik koma',
  '-': 'tanda hubung',
  _: 'garis bawah',
  '@': 'at',
  '#': 'pagar',
  '/': 'garis miring',
  '\\': 'garis miring terbalik',
  '(': 'kurung buka',
  ')': 'kurung tutup',
  '[': 'kurung siku buka',
  ']': 'kurung siku tutup',
  '"': 'kutip dua',
  "'": 'kutip tunggal',
  '+': 'tambah',
  '=': 'sama dengan',
  '%': 'persen',
  '&': 'dan',
  '*': 'bintang',
};

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'range',
  'file',
  'color',
  'submit',
  'button',
  'reset',
  'hidden',
  'image',
]);

function isEditableTextTarget(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) {
    return !target.readOnly && !target.disabled;
  }
  if (target instanceof HTMLInputElement) {
    if (target.readOnly || target.disabled) return false;
    return !NON_TEXT_INPUT_TYPES.has((target.type || 'text').toLowerCase());
  }
  return target.isContentEditable;
}

function formatTypedTokenForIndonesianSpeech(raw: string, isPassword = false): string {
  if (raw === 'Backspace') return 'hapus';
  if (raw === 'Delete') return 'hapus kanan';
  if (raw === 'Enter') return 'enter';
  if (isPassword) return 'karakter sandi';
  if (raw in TYPING_SYMBOL_LABELS_ID) return TYPING_SYMBOL_LABELS_ID[raw];
  if (raw.length === 1 && /^[A-Z]$/.test(raw)) {
    return `kapital ${raw.toLowerCase()}`;
  }
  return raw;
}

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const { user, token, apiFetch } = useAuth();
  const [globalSettings, setGlobalSettings] =
    useState<GlobalAccessibilitySettings>(DEFAULT_GLOBAL_SETTINGS);
  const [preferences, setPreferences] = useState<UserAccessibilityPreferences>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_PREFS_KEY);
      if (saved) {
        return {
          ...buildDefaultPreferences(DEFAULT_GLOBAL_SETTINGS),
          ...JSON.parse(saved),
        };
      }
    } catch {
      // ignore storage errors
    }
    return buildDefaultPreferences(DEFAULT_GLOBAL_SETTINGS);
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [politeAnnouncement, setPoliteAnnouncement] = useState('');
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState('');

  const announce = useCallback((message: string, priority: 'polite' | 'assertive' = 'polite') => {
    const clean = message.trim();
    if (!clean) return;
    if (priority === 'assertive') {
      setAssertiveAnnouncement('');
      window.setTimeout(() => setAssertiveAnnouncement(clean), 30);
    } else {
      setPoliteAnnouncement('');
      window.setTimeout(() => setPoliteAnnouncement(clean), 30);
    }
  }, []);

  // Listen to OS color-scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Load global defaults from backend
  const refreshGlobalSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/accessibility/settings');
      if (res.ok) {
        const data = await res.json();
        if (data.settings) {
          setGlobalSettings(data.settings);
          // Only update visitor defaults if visitor hasn't customized in localStorage and isn't logged in
          const hasLocal = Boolean(localStorage.getItem(LOCAL_PREFS_KEY));
          if (!hasLocal && !token) {
            setPreferences(buildDefaultPreferences(data.settings));
          }
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [token]);

  useEffect(() => {
    void refreshGlobalSettings();
  }, [refreshGlobalSettings]);

  // Load user-specific preferences when authenticated
  useEffect(() => {
    if (!user || !token) return;
    let cancelled = false;

    const loadUserPrefs = async () => {
      try {
        const res = await apiFetch('/api/user/preferences');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.preferences) {
          setPreferences((prev) => ({ ...prev, ...data.preferences }));
          try {
            localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(data.preferences));
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    };

    void loadUserPrefs();
    return () => {
      cancelled = true;
    };
  }, [user, token, apiFetch]);

  const resolvedTheme: Exclude<ThemeId, 'system'> = useMemo(() => {
    if (preferences.theme === 'system') {
      return systemPrefersDark ? 'dark' : 'default';
    }
    return preferences.theme;
  }, [preferences.theme, systemPrefersDark]);

  // Apply all display preferences onto <html> attributes for instant site-wide changes
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.cbMode = preferences.color_blind_mode;
    root.dataset.textSize = preferences.font_size;
    root.dataset.font = preferences.font_family;
    root.dataset.spacing = preferences.letter_spacing;
    root.dataset.lineHeight = preferences.line_spacing;
    root.dataset.zoom = String(preferences.zoom_level);
    root.dataset.contrast = preferences.contrast_mode;
    root.dataset.reduceMotion = preferences.reduce_motion ? 'true' : 'false';
    root.dataset.readingMode = preferences.reading_mode ? 'true' : 'false';
  }, [preferences, resolvedTheme]);

  // Global keyboard shortcut Alt+A to toggle Accessibility Panel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setIsPanelOpen((prev) => {
          const next = !prev;
          announce(
            next
              ? 'Panel Aksesibilitas dan Tema dibuka.'
              : 'Panel Aksesibilitas dan Tema ditutup.'
          );
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [announce]);

  const updatePreferences = useCallback(
    (patch: Partial<UserAccessibilityPreferences>) => {
      setPreferences((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        if (token) {
          void apiFetch('/api/user/preferences', {
            method: 'PUT',
            body: JSON.stringify(next),
          }).catch(() => {});
        }
        return next;
      });
    },
    [token, apiFetch]
  );

  const resetPreferences = useCallback(async () => {
    const defaults = buildDefaultPreferences(globalSettings);
    setPreferences(defaults);
    try {
      localStorage.removeItem(LOCAL_PREFS_KEY);
    } catch {
      // ignore
    }
    if (token) {
      try {
        await apiFetch('/api/user/preferences', { method: 'DELETE' });
      } catch {
        // ignore
      }
    }
    announce('Pengaturan tampilan dan aksesibilitas dikembalikan ke setelan awal.');
  }, [globalSettings, token, apiFetch, announce]);

  // =========================================================================
  // REAL WEB SPEECH API (READ ALOUD / TEXT-TO-SPEECH)
  // =========================================================================
  const ttsSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [ttsRate, setTtsRate] = useState<number>(1);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'speaking' | 'paused'>('idle');
  const [ttsLabel, setTtsLabel] = useState<string>('');
  const [ttsError, setTtsError] = useState<string>('');
  const ttsQueueRef = useRef<string[]>([]);
  const ttsActiveSessionRef = useRef<number>(0);
  const ttsUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsStatusRef = useRef<'idle' | 'speaking' | 'paused'>('idle');
  const isPlayingAudioRef = useRef<boolean>(false);
  const externalAudioStoppersRef = useRef<Set<() => void>>(new Set());
  const isStoppingExternalRef = useRef<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSessionRef = useRef<number>(0);
  const suppressAudioErrorRef = useRef<boolean>(false);

  useEffect(() => {
    ttsStatusRef.current = ttsStatus;
  }, [ttsStatus]);

  const registerExternalAudioStop = useCallback((stopper: () => void) => {
    externalAudioStoppersRef.current.add(stopper);
    return () => {
      externalAudioStoppersRef.current.delete(stopper);
    };
  }, []);

  const stopExternalAudio = useCallback(() => {
    if (isStoppingExternalRef.current) return;
    isStoppingExternalRef.current = true;
    try {
      externalAudioStoppersRef.current.forEach((stopper) => {
        try {
          stopper();
        } catch {
          // ignore individual stopper errors
        }
      });
    } finally {
      isStoppingExternalRef.current = false;
    }
  }, []);

  const clearCurrentUtterance = useCallback(() => {
    const active = ttsUtteranceRef.current;
    if (active) {
      active.onend = null;
      active.onerror = null;
      ttsUtteranceRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices();
      setVoices(available);
      if (available.length > 0 && !selectedVoiceURI) {
        const indonesian = available.find((v) => v.lang.toLowerCase().startsWith('id'));
        const english = available.find((v) => v.lang.toLowerCase().startsWith('en'));
        setSelectedVoiceURI((indonesian || english || available[0]).voiceURI);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [ttsSupported, selectedVoiceURI]);

  const stopTts = useCallback(() => {
    ttsActiveSessionRef.current += 1;
    ttsQueueRef.current = [];
    clearCurrentUtterance();
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore cancel errors on unsupported mobile engines
      }
    }
    setTtsStatus('idle');
    setTtsLabel('');
    setTtsError('');
  }, [ttsSupported, clearCurrentUtterance]);

  const speakNextChunk = useCallback(
    (sessionId: number) => {
      if (!ttsSupported || sessionId !== ttsActiveSessionRef.current) return;
      const nextChunk = ttsQueueRef.current.shift();
      if (!nextChunk) {
        clearCurrentUtterance();
        setTtsStatus('idle');
        setTtsLabel('');
        return;
      }
      const utterance = new SpeechSynthesisUtterance(nextChunk);
      ttsUtteranceRef.current = utterance;
      const voice = voices.find((v) => v.voiceURI === selectedVoiceURI);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'id-ID';
      }
      utterance.rate = ttsRate;
      utterance.onend = () => {
        if (sessionId !== ttsActiveSessionRef.current) return;
        speakNextChunk(sessionId);
      };
      utterance.onerror = (event) => {
        if (sessionId !== ttsActiveSessionRef.current) return;
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          setTtsError('Pembacaan suara terhenti atau suara bahasa tidak tersedia di perangkat ini.');
        }
        clearCurrentUtterance();
        setTtsStatus('idle');
        setTtsLabel('');
      };
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, voices, selectedVoiceURI, ttsRate, clearCurrentUtterance]
  );

  const speakText = useCallback(
    (text: string, label = 'Teks Halaman') => {
      setTtsError('');
      if (!globalSettings.available_features.read_aloud_tts) {
        setTtsError('Fitur Read Aloud sedang dinonaktifkan oleh administrator perpustakaan.');
        return;
      }
      if (!ttsSupported) {
        setTtsError(
          'Browser atau perangkat Anda belum mendukung Web Speech API untuk pembacaan teks otomatis.'
        );
        return;
      }
      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) {
        setTtsError('Tidak ada teks yang dapat dibacakan.');
        return;
      }
      // Enforce single-source audio: pause global audiobook & stop other readers first
      audioSessionRef.current += 1;
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      setIsPlayingAudio(false);
      stopExternalAudio();

      clearCurrentUtterance();
      window.speechSynthesis.cancel();
      const nextSession = ttsActiveSessionRef.current + 1;
      ttsActiveSessionRef.current = nextSession;
      ttsQueueRef.current = chunks;
      setTtsStatus('speaking');
      setTtsLabel(label);
      speakNextChunk(nextSession);
    },
    [
      globalSettings.available_features.read_aloud_tts,
      ttsSupported,
      speakNextChunk,
      stopExternalAudio,
      clearCurrentUtterance,
    ]
  );

  const speakMainContent = useCallback(() => {
    const mainEl = document.getElementById('main-content');
    const raw = mainEl?.innerText || document.body.innerText || '';
    speakText(raw.slice(0, 6000), 'Konten Utama Halaman');
  }, [speakText]);

  const speakSelection = useCallback(() => {
    const selected = window.getSelection()?.toString().trim() || '';
    if (!selected) {
      setTtsError('Sorot atau pilih teks terlebih dahulu sebelum menekan Baca Teks Terpilih.');
      announce('Pilih teks terlebih dahulu untuk dibacakan.');
      return;
    }
    speakText(selected, 'Teks Terpilih');
  }, [speakText, announce]);

  const pauseTts = useCallback(() => {
    if (ttsSupported && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setTtsStatus('paused');
    }
  }, [ttsSupported]);

  const resumeTts = useCallback(() => {
    if (ttsSupported && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setTtsStatus('speaking');
    }
  }, [ttsSupported]);

  // =========================================================================
  // LETTER-BY-LETTER TYPING VOICE (SUARA KETIK HURUF PER HURUF)
  // =========================================================================
  const lastTypedEventRef = useRef<{ token: string; time: number }>({ token: '', time: 0 });

  const speakTypedCharacter = useCallback(
    (spokenText: string) => {
      if (!ttsSupported || !spokenText) return;
      // Do not interrupt active audiobook or document read-aloud playback
      if (isPlayingAudioRef.current || ttsStatusRef.current === 'speaking') return;

      clearCurrentUtterance();
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      const idVoice =
        voices.find((v) => v.voiceURI === selectedVoiceURI && v.lang.toLowerCase().startsWith('id')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('id')) ||
        voices.find((v) => v.voiceURI === selectedVoiceURI);

      if (idVoice) {
        utterance.voice = idVoice;
        utterance.lang = idVoice.lang;
      } else {
        utterance.lang = 'id-ID';
      }
      utterance.rate = Math.min(1.5, Math.max(1.0, ttsRate));
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, voices, selectedVoiceURI, ttsRate, clearCurrentUtterance]
  );

  useEffect(() => {
    const enabled =
      preferences.typing_echo && globalSettings.available_features.typing_echo && ttsSupported;
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isEditableTextTarget(e.target)) return;

      const isPassword =
        e.target instanceof HTMLInputElement && e.target.type.toLowerCase() === 'password';

      let rawToken: string | null = null;
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
        rawToken = e.key;
      } else if (e.key.length === 1) {
        rawToken = e.key;
      }

      if (!rawToken) return;

      const spoken = formatTypedTokenForIndonesianSpeech(rawToken, isPassword);
      lastTypedEventRef.current = { token: rawToken, time: performance.now() };
      speakTypedCharacter(spoken);
    };

    const handleInput = (e: Event) => {
      const inputEvent = e as InputEvent;
      if (inputEvent.isComposing) return;
      if (!isEditableTextTarget(e.target)) return;

      const isPassword =
        e.target instanceof HTMLInputElement && e.target.type.toLowerCase() === 'password';

      let rawToken: string | null = null;
      if (inputEvent.inputType === 'deleteContentBackward') {
        rawToken = 'Backspace';
      } else if (inputEvent.inputType === 'deleteContentForward') {
        rawToken = 'Delete';
      } else if (inputEvent.inputType === 'insertLineBreak' || inputEvent.inputType === 'insertParagraph') {
        rawToken = 'Enter';
      } else if (typeof inputEvent.data === 'string' && inputEvent.data.length > 0) {
        rawToken = inputEvent.data.slice(-1);
      }

      if (!rawToken) return;

      const now = performance.now();
      const prev = lastTypedEventRef.current;
      if (prev.token === rawToken && now - prev.time < 75) {
        return;
      }

      lastTypedEventRef.current = { token: rawToken, time: now };
      speakTypedCharacter(formatTypedTokenForIndonesianSpeech(rawToken, isPassword));
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('input', handleInput, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('input', handleInput, true);
    };
  }, [
    preferences.typing_echo,
    globalSettings.available_features.typing_echo,
    ttsSupported,
    speakTypedCharacter,
  ]);

  // =========================================================================
  // PERSISTENT GLOBAL AUDIOBOOK PLAYER (REAL HTML5 <audio> STREAM)
  // =========================================================================
  const [activeAudiobook, setActiveAudiobook] = useState<AudiobookItem | null>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioRate, setAudioRateState] = useState(1);
  const [audioVolume, setAudioVolumeState] = useState(0.9);
  const [audioMuted, setAudioMutedState] = useState(false);
  const [audioError, setAudioError] = useState('');
  const pendingSeekRef = useRef<number | null>(null);
  const lastSavedPosRef = useRef<number>(-1);

  useEffect(() => {
    isPlayingAudioRef.current = isPlayingAudio;
  }, [isPlayingAudio]);

  const savePlaybackProgress = useCallback(
    (audiobookId: string, positionSec: number, durationSec: number, completed = false) => {
      if (!token) return;
      const roundedPos = Math.max(0, Math.floor(positionSec));
      if (!completed && Math.abs(roundedPos - lastSavedPosRef.current) < 4) {
        return;
      }
      lastSavedPosRef.current = roundedPos;
      void apiFetch(`/api/audiobooks/${encodeURIComponent(audiobookId)}/progress`, {
        method: 'POST',
        body: JSON.stringify({
          playback_position: roundedPos,
          duration_seconds: Math.max(0, Math.floor(durationSec)),
          completed,
        }),
      }).catch(() => {});
    },
    [token, apiFetch]
  );

  const playAudiobook = useCallback(
    (item: AudiobookItem, startAtSeconds?: number) => {
      setAudioError('');
      const el = audioRef.current;
      if (!el) return;

      const isSameTrack = activeAudiobook?.id === item.id;
      const targetResume =
        typeof startAtSeconds === 'number'
          ? startAtSeconds
          : item.playback_position > 0 && !item.completed
            ? item.playback_position
            : 0;

      if (isSameTrack) {
        if (typeof startAtSeconds === 'number' && Number.isFinite(el.duration)) {
          el.currentTime = Math.min(startAtSeconds, el.duration);
          setAudioCurrentTime(el.currentTime);
        }
        if (el.paused) {
          stopTts();
          stopExternalAudio();
          suppressAudioErrorRef.current = false;
          const mySession = ++audioSessionRef.current;
          void el.play().catch((err: unknown) => {
            if (mySession !== audioSessionRef.current) return;
            if (err instanceof DOMException && err.name === 'AbortError') return;
            setIsPlayingAudio(false);
            setAudioError('Gagal memutar berkas audio.');
          });
        } else {
          audioSessionRef.current += 1;
          el.pause();
          setIsPlayingAudio(false);
        }
        return;
      }

      // Stop all other audio & speech before switching audiobook track
      stopTts();
      stopExternalAudio();

      const mySession = ++audioSessionRef.current;
      suppressAudioErrorRef.current = true;
      el.pause();
      suppressAudioErrorRef.current = false;

      setActiveAudiobook(item);
      setIsPlayingAudio(false);
      setAudioCurrentTime(targetResume);
      setAudioDuration(item.duration_seconds || 0);
      pendingSeekRef.current = targetResume > 0 ? targetResume : null;
      lastSavedPosRef.current = -1;

      el.src = item.audio_url;
      el.playbackRate = audioRate;
      el.volume = audioVolume;
      el.muted = audioMuted;
      el.load();

      void fetch(`/api/audiobooks/${encodeURIComponent(item.id)}/play`, { method: 'POST' }).catch(
        () => {}
      );

      void el
        .play()
        .then(() => {
          if (mySession !== audioSessionRef.current) {
            el.pause();
            return;
          }
          announce(`Memutar audiobook: ${item.title}`);
        })
        .catch((err: unknown) => {
          if (mySession !== audioSessionRef.current) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setIsPlayingAudio(false);
          setAudioError('Pemutaran audio diblokir browser atau berkas audio tidak tersedia.');
        });
    },
    [activeAudiobook, audioRate, audioVolume, audioMuted, announce, stopTts, stopExternalAudio]
  );

  const toggleAudioPlayPause = useCallback(() => {
    const el = audioRef.current;
    if (!el || !activeAudiobook) return;
    if (el.paused) {
      setAudioError('');
      stopTts();
      stopExternalAudio();
      suppressAudioErrorRef.current = false;
      const mySession = ++audioSessionRef.current;
      void el.play().catch((err: unknown) => {
        if (mySession !== audioSessionRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setIsPlayingAudio(false);
        setAudioError('Gagal melanjutkan pemutaran audio.');
      });
    } else {
      audioSessionRef.current += 1;
      el.pause();
      setIsPlayingAudio(false);
    }
  }, [activeAudiobook, stopTts, stopExternalAudio]);

  const stopAudiobook = useCallback(() => {
    const el = audioRef.current;
    const mySession = ++audioSessionRef.current;
    suppressAudioErrorRef.current = true;
    if (el) {
      const lastTime = el.currentTime || 0;
      const lastDur = el.duration || audioDuration;
      el.pause();
      if (activeAudiobook && lastTime > 0) {
        savePlaybackProgress(activeAudiobook.id, lastTime, lastDur);
      }
      try {
        el.currentTime = 0;
      } catch {
        // ignore if media not seekable yet
      }
    }
    pendingSeekRef.current = null;
    setIsPlayingAudio(false);
    setAudioCurrentTime(0);
    setAudioError('');
    window.setTimeout(() => {
      if (audioSessionRef.current === mySession) {
        suppressAudioErrorRef.current = false;
      }
    }, 0);
  }, [activeAudiobook, audioDuration, savePlaybackProgress]);

  const stopAllAudio = useCallback(() => {
    stopAudiobook();
    stopTts();
    stopExternalAudio();
  }, [stopAudiobook, stopTts, stopExternalAudio]);

  const seekAudioBy = useCallback((deltaSeconds: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const nextTime = Math.max(0, Math.min(el.duration, el.currentTime + deltaSeconds));
    el.currentTime = nextTime;
    setAudioCurrentTime(nextTime);
  }, []);

  const seekAudioTo = useCallback((seconds: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxDur = Number.isFinite(el.duration) ? el.duration : audioDuration;
    const nextTime = Math.max(0, Math.min(maxDur || seconds, seconds));
    el.currentTime = nextTime;
    setAudioCurrentTime(nextTime);
  }, [audioDuration]);

  const setAudioRate = useCallback((rate: number) => {
    setAudioRateState(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, []);

  const setAudioVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setAudioVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      if (clamped > 0 && audioMuted) {
        audioRef.current.muted = false;
        setAudioMutedState(false);
      }
    }
  }, [audioMuted]);

  const setAudioMuted = useCallback((muted: boolean) => {
    setAudioMutedState(muted);
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, []);

  const closeAudioPlayer = useCallback(() => {
    const el = audioRef.current;
    const mySession = ++audioSessionRef.current;
    suppressAudioErrorRef.current = true;
    if (el) {
      if (activeAudiobook && el.currentTime > 0) {
        savePlaybackProgress(activeAudiobook.id, el.currentTime, el.duration || audioDuration);
      }
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    pendingSeekRef.current = null;
    setActiveAudiobook(null);
    setIsPlayingAudio(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setAudioError('');
    window.setTimeout(() => {
      if (audioSessionRef.current === mySession) {
        suppressAudioErrorRef.current = false;
      }
    }, 0);
  }, [activeAudiobook, audioDuration, savePlaybackProgress]);

  return (
    <AccessibilityContext.Provider
      value={{
        preferences,
        resolvedTheme,
        globalSettings,
        isPanelOpen,
        setIsPanelOpen,
        updatePreferences,
        resetPreferences,
        refreshGlobalSettings,
        politeAnnouncement,
        assertiveAnnouncement,
        announce,
        ttsSupported,
        voices,
        selectedVoiceURI,
        setSelectedVoiceURI,
        ttsRate,
        setTtsRate,
        ttsStatus,
        ttsLabel,
        ttsError,
        speakText,
        speakMainContent,
        speakSelection,
        pauseTts,
        resumeTts,
        stopTts,
        activeAudiobook,
        isPlayingAudio,
        audioCurrentTime,
        audioDuration,
        audioRate,
        audioVolume,
        audioMuted,
        audioError,
        playAudiobook,
        toggleAudioPlayPause,
        stopAudiobook,
        stopAllAudio,
        registerExternalAudioStop,
        seekAudioBy,
        seekAudioTo,
        setAudioRate,
        setAudioVolume,
        setAudioMuted,
        closeAudioPlayer,
      }}
    >
      {children}

      {/* Hidden single HTML5 audio engine persisting across all views */}
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (!el.getAttribute('src')) return;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setAudioDuration(el.duration);
          }
          if (pendingSeekRef.current !== null && Number.isFinite(el.duration)) {
            el.currentTime = Math.min(pendingSeekRef.current, el.duration);
            setAudioCurrentTime(el.currentTime);
            pendingSeekRef.current = null;
          }
        }}
        onPlay={(e) => {
          if (!e.currentTarget.getAttribute('src') || suppressAudioErrorRef.current) return;
          setIsPlayingAudio(true);
        }}
        onPause={(e) => {
          setIsPlayingAudio(false);
          if (suppressAudioErrorRef.current) return;
          if (activeAudiobook && e.currentTarget.getAttribute('src')) {
            savePlaybackProgress(
              activeAudiobook.id,
              e.currentTarget.currentTime,
              e.currentTarget.duration || audioDuration
            );
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (!el.getAttribute('src') || suppressAudioErrorRef.current) return;
          setAudioCurrentTime(el.currentTime);
          if (activeAudiobook) {
            savePlaybackProgress(
              activeAudiobook.id,
              el.currentTime,
              el.duration || audioDuration
            );
          }
        }}
        onEnded={(e) => {
          setIsPlayingAudio(false);
          if (suppressAudioErrorRef.current || !e.currentTarget.getAttribute('src')) return;
          if (activeAudiobook) {
            savePlaybackProgress(
              activeAudiobook.id,
              e.currentTarget.duration || audioDuration,
              e.currentTarget.duration || audioDuration,
              true
            );
            announce(`Audiobook selesai diputar: ${activeAudiobook.title}`);
          }
        }}
        onError={(e) => {
          if (suppressAudioErrorRef.current || !e.currentTarget.getAttribute('src')) return;
          setIsPlayingAudio(false);
          setAudioError('Gagal memuat aliran berkas audio.');
        }}
      />

      {/* Global ARIA Live Regions for TalkBack, NVDA, and VoiceOver */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {politeAnnouncement}
      </div>
      <div className="sr-only" role="alert" aria-live="assertive" aria-atomic="true">
        {assertiveAnnouncement}
      </div>
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility(): AccessibilityContextValue {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) {
    throw new Error('useAccessibility harus digunakan di dalam AccessibilityProvider');
  }
  return ctx;
}
