import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

// Dedicated v1beta client for Gemini TTS speech generation
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export type TtsVoiceName = 'Charon' | 'Kore' | 'Puck' | 'Fenrir' | 'Zephyr';

export const VALID_TTS_VOICES = new Set<TtsVoiceName>([
  'Charon',
  'Kore',
  'Puck',
  'Fenrir',
  'Zephyr',
]);

/**
 * Writes a fallback 16-bit PCM mono WAVE file (22050 Hz, byteRate 44100) only for
 * initial synchronous DB seeding before async AI TTS warmup upgrades the file.
 */
export function writeSampleAudioWavFile(
  destPath: string,
  durationSeconds = 20,
  baseFreq = 261.63
): { size: number; durationSeconds: number } {
  const sampleRate = 22050;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = Math.max(sampleRate, Math.floor(sampleRate * durationSeconds));
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  const ratios = [1, 1.125, 1.25, 1.5, 1.667, 1.5, 1.25, 1.125];
  const noteDuration = 2.5;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const noteIndex = Math.floor(t / noteDuration) % ratios.length;
    const localT = t % noteDuration;
    const freq = baseFreq * ratios[noteIndex];

    const attack = Math.min(1, localT / 0.12);
    const decay = Math.exp(-localT * 1.4);
    const fadeOutTail = i > numSamples - sampleRate ? (numSamples - i) / sampleRate : 1;
    const envelope = attack * decay * fadeOutTail * 0.18;

    const fundamental = Math.sin(2 * Math.PI * freq * t);
    const harmonic = 0.35 * Math.sin(2 * Math.PI * freq * 2 * t);
    const sample = Math.max(-1, Math.min(1, (fundamental + harmonic) * envelope));
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }

  fs.writeFileSync(destPath, buffer);
  return { size: buffer.length, durationSeconds };
}

/**
 * Checks if an existing WAV file on disk is the legacy 22050 Hz synthetic tone
 * (byteRate === 44100) rather than real spoken narration (Gemini TTS uses 24000 Hz, byteRate 48000).
 */
export function isPlaceholderToneWav(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return true;
    const stat = fs.statSync(filePath);
    if (stat.size < 44) return true;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(44);
    fs.readSync(fd, header, 0, 44, 0);
    fs.closeSync(fd);
    if (header.subarray(0, 4).toString('ascii') !== 'RIFF') return false;
    const sampleRate = header.readUInt32LE(24);
    const byteRate = header.readUInt32LE(28);
    return sampleRate === 22050 && byteRate === 44100;
  } catch {
    return false;
  }
}

export function computeWavDurationSeconds(wavBuffer: Buffer): number {
  if (wavBuffer.length < 44 || wavBuffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
    return 15;
  }
  const byteRate = wavBuffer.readUInt32LE(28);
  if (!byteRate) return 15;
  const dataBytes = Math.max(0, wavBuffer.length - 44);
  return Math.max(1, Math.round(dataBytes / byteRate));
}

import { getRichCollectionSections } from './collectionContent.ts';

export function buildSummaryNarrationScript(params: {
  title: string;
  authorName?: string;
  narrator?: string;
  category?: string;
  description?: string;
  collectionId?: string | null;
  collectionTitle?: string | null;
  collectionAbstract?: string | null;
}): string {
  const parts: string[] = [];
  parts.push(`Perpustakaan Digital FikLib mempersembahkan ${params.title}.`);

  if (params.category) {
    parts.push(`Kategori koleksi: ${params.category}.`);
  }
  if (params.authorName) {
    parts.push(`Karya oleh ${params.authorName}.`);
  }
  if (params.narrator) {
    parts.push(`Dibacakan oleh ${params.narrator}.`);
  }

  const desc = (params.description || '').trim();
  const colAbstract = (params.collectionAbstract || '').trim();

  if (desc) {
    parts.push(`Bagian ringkasan. ${desc}`);
  }
  if (colAbstract && colAbstract !== desc) {
    parts.push(`Bagian abstrak lengkap. ${colAbstract}`);
  }

  const richSections = getRichCollectionSections({
    id: params.collectionId || '',
    title: params.collectionTitle || params.title,
    docType: params.category || 'Koleksi',
    description: colAbstract || desc,
    authors: params.authorName ? [params.authorName] : [],
  });
  if (richSections.length > 0) {
    parts.push('Bagian isi koleksi.');
    for (const sec of richSections.slice(0, 3)) {
      parts.push(`${sec.heading}. ${sec.body}`);
    }
  }

  parts.push('Terima kasih telah mendengarkan Audio Library FikLib.');
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 3600);
}

export async function generateSummaryNarrationWav(params: {
  destPath: string;
  scriptText: string;
  voice?: TtsVoiceName;
  style?: string;
}): Promise<{ size: number; durationSeconds: number }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY tidak tersedia di konfigurasi server.');
  }

  const voice: TtsVoiceName =
    params.voice && VALID_TTS_VOICES.has(params.voice) ? params.voice : 'Charon';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: params.scriptText,
        annotations: [
          {
            type: 'speech_metadata',
            style:
              params.style ||
              'Narator buku audio dan ringkasan karya ilmiah berbahasa Indonesia yang jelas, hangat, tenang, artikulatif, dan mudah dipahami.',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'id-ID',
          voice,
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Layanan TTS tidak mengembalikan data audio.');
  }

  const wavBuffer = Buffer.from(audio.data, 'base64');
  fs.writeFileSync(params.destPath, wavBuffer);
  return {
    size: wavBuffer.length,
    durationSeconds: computeWavDurationSeconds(wavBuffer),
  };
}
