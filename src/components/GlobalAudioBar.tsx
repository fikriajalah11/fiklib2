import {
  FastForward,
  Headphones,
  Pause,
  Play,
  Rewind,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAccessibility } from '../context/AccessibilityContext';
import type { AppView } from '../types/repository';

interface GlobalAudioBarProps {
  onNavigate: (view: AppView) => void;
}

export function formatAudioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function GlobalAudioBar({ onNavigate }: GlobalAudioBarProps) {
  const {
    activeAudiobook,
    isPlayingAudio,
    audioCurrentTime,
    audioDuration,
    audioRate,
    audioMuted,
    audioError,
    toggleAudioPlayPause,
    stopAudiobook,
    seekAudioBy,
    seekAudioTo,
    setAudioRate,
    setAudioMuted,
    closeAudioPlayer,
  } = useAccessibility();

  if (!activeAudiobook) return null;

  const duration = audioDuration || activeAudiobook.duration_seconds || 1;
  const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];

  const handleCycleRate = () => {
    const idx = rates.indexOf(audioRate);
    const next = rates[(idx + 1) % rates.length];
    setAudioRate(next);
  };

  return (
    <div
      role="region"
      aria-label={`Pemutar audiobook aktif: ${activeAudiobook.title}`}
      className="sticky bottom-0 z-30 border-t border-[var(--fl-border)] bg-[var(--fl-surface)]/95 backdrop-blur px-4 py-3 shadow-lg"
    >
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center gap-3">
        {/* Track Info */}
        <button
          type="button"
          onClick={() => onNavigate('audio')}
          className="flex items-center gap-3 text-left min-w-0 md:w-72 shrink-0 hover:opacity-85 transition-opacity"
        >
          <div className="w-10 h-10 rounded-lg bg-[var(--fl-surface-alt)] border border-[var(--fl-border)] flex items-center justify-center shrink-0 overflow-hidden">
            {activeAudiobook.cover_url ? (
              <img
                src={activeAudiobook.cover_url}
                alt={`Sampul ${activeAudiobook.title}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <Headphones className="w-5 h-5 text-[var(--fl-accent-text)]" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--fl-ink)] truncate">
              {activeAudiobook.title}
            </p>
            <p className="text-[11px] text-[var(--fl-ink-muted)] truncate">
              Narator: {activeAudiobook.narrator}
            </p>
          </div>
        </button>

        {/* Controls & Seek Bar */}
        <div className="flex-1 flex flex-col gap-1.5">
          {audioError ? (
            <p role="alert" className="text-xs text-[var(--fl-err-fg)]">
              {audioError}
            </p>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => seekAudioBy(-15)}
              aria-label="Mundur 15 detik"
              className="min-w-[40px] min-h-[40px] px-2 rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] text-xs font-medium inline-flex items-center gap-1 hover:bg-[var(--fl-surface-hover)]"
            >
              <Rewind className="w-3.5 h-3.5" aria-hidden="true" />
              <span>15d</span>
            </button>

            <button
              type="button"
              onClick={toggleAudioPlayPause}
              aria-label={isPlayingAudio ? 'Jeda audiobook' : 'Putar audiobook'}
              className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-[var(--fl-accent-dark)] text-[var(--fl-btn-fg)] inline-flex items-center justify-center hover:bg-[var(--fl-accent-dark-hover)]"
            >
              {isPlayingAudio ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={stopAudiobook}
              aria-label="Hentikan audiobook"
              title="Hentikan"
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-lg border border-[var(--fl-err-border)] bg-[var(--fl-err-bg)] text-[var(--fl-err-fg)] inline-flex items-center justify-center hover:opacity-90"
            >
              <Square className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => seekAudioBy(15)}
              aria-label="Maju 15 detik"
              className="min-w-[40px] min-h-[40px] px-2 rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] text-xs font-medium inline-flex items-center gap-1 hover:bg-[var(--fl-surface-hover)]"
            >
              <span>15d</span>
              <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <span className="text-xs font-mono tabular-nums text-[var(--fl-ink-muted)] ml-1">
              {formatAudioTime(audioCurrentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration}
              value={Math.min(audioCurrentTime, duration)}
              onChange={(e) => seekAudioTo(Number(e.target.value))}
              aria-label="Posisi pemutaran audiobook"
              className="flex-1 accent-[var(--fl-accent-dark)] cursor-pointer h-2"
            />
            <span className="text-xs font-mono tabular-nums text-[var(--fl-ink-muted)]">
              {formatAudioTime(duration)}
            </span>
          </div>
        </div>

        {/* Speed, Mute & Close */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCycleRate}
            aria-label={`Kecepatan putar saat ini ${audioRate}x, tekan untuk mengubah`}
            className="min-h-[40px] px-3 rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-xs font-semibold tabular-nums text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)]"
          >
            {audioRate}x
          </button>
          <button
            type="button"
            onClick={() => setAudioMuted(!audioMuted)}
            aria-label={audioMuted ? 'Nyalakan suara audiobook' : 'Bisukan suara audiobook'}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)]"
          >
            {audioMuted ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={closeAudioPlayer}
            aria-label="Tutup pemutar audiobook"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[var(--fl-border)] bg-[var(--fl-surface-alt)] text-[var(--fl-ink)] hover:bg-[var(--fl-surface-hover)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
