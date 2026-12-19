export type TtsProvider = 'edge' | 'gemini' | 'omnivoice';

export interface TtsVoiceOption {
  id: string;
  label: string;
  provider: TtsProvider;
  lang: 'vi-VN' | 'en-US';
}

export const TTS_VOICE_OPTIONS: TtsVoiceOption[] = [
  { id: 'vi-VN-HoaiMyNeural', label: 'Hoài My · Edge Neural (Nữ VN - Mặc định)', provider: 'edge', lang: 'vi-VN' },
  { id: 'vi-VN-NamMinhNeural', label: 'Nam Minh · Edge Neural (Nam VN)', provider: 'edge', lang: 'vi-VN' },
  { id: 'en-US-AriaNeural', label: 'Aria · Edge Neural (Nữ EN)', provider: 'edge', lang: 'en-US' },
  { id: 'en-US-GuyNeural', label: 'Guy · Edge Neural (Nam EN)', provider: 'edge', lang: 'en-US' },
  { id: 'Kore', label: 'Kore · Gemini 3.8 TTS (Nữ rõ nét)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Fenrir', label: 'Fenrir · Gemini 3.8 TTS (Nam hùng tráng)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Puck', label: 'Puck · Gemini 3.8 TTS (Năng động)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Charon', label: 'Charon · Gemini 3.8 TTS (Trầm uy nghi)', provider: 'gemini', lang: 'vi-VN' },
  { id: 'Zephyr', label: 'Zephyr · Gemini 3.8 TTS (Nhẹ nhàng)', provider: 'gemini', lang: 'vi-VN' },
];

export interface OfflineTtsConfig {
  enabled: boolean;
  provider: TtsProvider;
  voice: string;
  rate: number;
  stylePrompt: string;
  scriptText: string;
  duckingStrength: number;
  voiceGain: number;
  autoFitDuration: boolean;
}

export const DEFAULT_TTS_SCRIPT = [
  '00:00 | KHÔNG THỂ TIN NỔI! Một trăm cao thủ đang lao thẳng vào nhau trong trận đại chiến điên rồ nhất hôm nay!',
  '00:04 | Nhìn kìa anh em ơi! Boss khổng lồ vừa rơi xuống giữa bản đồ, kỹ năng nổ tung khắp bầu trời!',
].join('\n');

export const DEFAULT_OFFLINE_TTS_CONFIG: OfflineTtsConfig = {
  enabled: false,
  provider: 'edge',
  voice: 'vi-VN-NamMinhNeural',
  rate: 1.14,
  stylePrompt: 'Giọng YouTuber Việt Nam kiểu MrBeast cực kỳ năng lượng, hào hứng bùng nổ, nhấn mạnh cảm xúc kinh ngạc như người thật!',
  scriptText: DEFAULT_TTS_SCRIPT,
  duckingStrength: 0.78,
  voiceGain: 1.32,
  autoFitDuration: true,
};

export interface ParsedScriptLine {
  text: string;
  requestedStartSec: number | null;
}

export interface DecodedTtsSegment {
  text: string;
  requestedStartSec: number | null;
  audioBuffer: AudioBuffer;
  byteLength: number;
  providerUsed: string;
  voiceUsed: string;
}

export interface TtsSynthesisResult {
  segments: DecodedTtsSegment[];
  totalSpeechSec: number;
  totalBytes: number;
  providerSummary: string;
}

export interface TtsBackendStatus {
  edgeReady: boolean;
  geminiReady: boolean;
  omniVoiceReady: boolean;
  omniVoiceCustomEndpoint: boolean;
}

export function getDefaultVoiceForProvider(provider: TtsProvider): string {
  if (provider === 'edge') return 'vi-VN-HoaiMyNeural';
  if (provider === 'gemini') return 'Kore';
  return 'Fenrir';
}

export function parseTtsScriptLines(scriptText: string): ParsedScriptLine[] {
  const rawLines = scriptText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 16);

  return rawLines
    .map((line) => {
      // Match "00:04 | text" or "00:04 - text"
      const mmss = /^(\d{1,2}):(\d{2}(?:\.\d+)?)\s*[|\-–]\s*(.+)$/.exec(line);
      if (mmss) {
        const startSec = Math.max(0, Number(mmss[1]) * 60 + Number(mmss[2]));
        return { text: mmss[3].trim(), requestedStartSec: Number.isFinite(startSec) ? startSec : null };
      }
      // Match "3.5s | text" or "3.5 | text"
      const secOnly = /^(\d+(?:\.\d+)?)s?\s*[|\-–]\s*(.+)$/.exec(line);
      if (secOnly) {
        const startSec = Math.max(0, Number(secOnly[1]));
        return { text: secOnly[2].trim(), requestedStartSec: Number.isFinite(startSec) ? startSec : null };
      }
      return { text: line, requestedStartSec: null };
    })
    .filter((l) => l.text.length > 0);
}

export async function fetchTtsBackendStatus(): Promise<TtsBackendStatus> {
  try {
    const res = await fetch('/api/tts/status');
    if (!res.ok) {
      return { edgeReady: true, geminiReady: false, omniVoiceReady: false, omniVoiceCustomEndpoint: false };
    }
    return (await res.json()) as TtsBackendStatus;
  } catch {
    return { edgeReady: true, geminiReady: false, omniVoiceReady: false, omniVoiceCustomEndpoint: false };
  }
}

export async function synthesizeTtsSegmentsOffline(
  config: OfflineTtsConfig,
  onProgress?: (completed: number, total: number, currentLine: string) => void,
): Promise<TtsSynthesisResult> {
  const lines = parseTtsScriptLines(config.scriptText);
  if (lines.length === 0) {
    return {
      segments: [],
      totalSpeechSec: 0,
      totalBytes: 0,
      providerSummary: config.provider,
    };
  }

  // OfflineAudioContext decodes MP3/WAV byte arrays purely in RAM without touching speakers
  const decodeCtx = new OfflineAudioContext(2, 48000, 48000);
  const segments: DecodedTtsSegment[] = [];
  let totalSpeechSec = 0;
  let totalBytes = 0;
  let providerSummary: string = config.provider;

  for (let i = 0; i < lines.length; i++) {
    const item = lines[i];
    onProgress?.(i, lines.length, item.text);

    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: item.text,
        provider: config.provider,
        voice: config.voice,
        rate: config.rate,
        style: config.stylePrompt,
      }),
    });

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      try {
        const j = (await response.json()) as { error?: string };
        if (j?.error) errMsg = j.error;
      } catch {
        // Ignore parse error
      }
      throw new Error(errMsg);
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength === 0) {
      throw new Error('Dịch vụ TTS trả về dữ liệu âm thanh rỗng.');
    }

    // Clone ArrayBuffer before decodeAudioData because decode detaches ownership in browsers
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
    const providerUsed = response.headers.get('X-TTS-Provider') || config.provider;
    const voiceUsed = response.headers.get('X-TTS-Voice') || config.voice;

    providerSummary = providerUsed;
    totalBytes += arrayBuf.byteLength;
    totalSpeechSec += audioBuffer.duration;

    segments.push({
      text: item.text,
      requestedStartSec: item.requestedStartSec,
      audioBuffer,
      byteLength: arrayBuf.byteLength,
      providerUsed,
      voiceUsed,
    });
  }

  onProgress?.(lines.length, lines.length, 'Hoàn tất giải mã giọng đọc');
  return {
    segments,
    totalSpeechSec,
    totalBytes,
    providerSummary,
  };
}

interface PlacedSegment {
  seg: DecodedTtsSegment;
  startSec: number;
  endSec: number;
  playbackRate: number;
}

export function scheduleTtsWithAutoDucking(
  offlineCtx: OfflineAudioContext,
  durationSec: number,
  musicBus: GainNode | null,
  sfxBus: GainNode | null,
  voiceBus: GainNode,
  segments: DecodedTtsSegment[],
  config: OfflineTtsConfig,
): { placedCount: number } {
  if (segments.length === 0 || durationSec <= 0.1) return { placedCount: 0 };

  const placed: PlacedSegment[] = [];
  let cursor = 0.25;

  // Initial sequential/timestamp placement
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const desiredStart = seg.requestedStartSec !== null ? Math.max(0.05, seg.requestedStartSec) : cursor;
    if (desiredStart >= durationSec - 0.12) continue;

    const rawDur = seg.audioBuffer.duration;
    let playbackRate = 1.0;
    let effectiveDur = rawDur;

    // Fit cleanly inside remaining video duration if autoFitDuration is enabled
    const remaining = Math.max(0.2, durationSec - 0.08 - desiredStart);
    if (config.autoFitDuration && rawDur > remaining) {
      const ratio = rawDur / remaining;
      playbackRate = Math.min(1.28, Math.max(1.0, ratio));
      effectiveDur = Math.min(remaining, rawDur / playbackRate);
    } else {
      effectiveDur = Math.min(remaining, rawDur);
    }

    const endSec = Math.min(durationSec - 0.02, desiredStart + effectiveDur);
    placed.push({
      seg,
      startSec: desiredStart,
      endSec,
      playbackRate,
    });
    cursor = endSec + 0.26;
  }

  if (placed.length === 0) return { placedCount: 0 };

  // Schedule each decoded AudioBuffer onto voiceBus inside OfflineAudioContext
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i];
    const src = offlineCtx.createBufferSource();
    src.buffer = p.seg.audioBuffer;
    src.playbackRate.setValueAtTime(p.playbackRate, p.startSec);

    const lineGain = offlineCtx.createGain();
    lineGain.gain.setValueAtTime(1.0, p.startSec);
    // Clean tail fade to prevent click when clipped at clip end
    if (p.endSec - p.startSec > 0.08) {
      lineGain.gain.setValueAtTime(1.0, Math.max(p.startSec, p.endSec - 0.04));
      lineGain.gain.linearRampToValueAtTime(0.001, p.endSec);
    }

    src.connect(lineGain).connect(voiceBus);
    src.start(p.startSec);
    src.stop(p.endSec + 0.02);
  }

  // Merge adjacent/overlapping speech intervals to avoid pumping ducking curves
  const intervals = placed
    .map((p) => ({ start: Math.max(0, p.startSec - 0.08), end: Math.min(durationSec, p.endSec + 0.22) }))
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (!last || iv.start > last.end + 0.08) {
      merged.push({ ...iv });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }

  const duckStrength = Math.max(0.2, Math.min(0.92, config.duckingStrength));
  const musicDuckGain = Math.max(0.08, 1 - duckStrength);
  const sfxDuckGain = Math.max(0.35, 1 - duckStrength * 0.45);

  if (musicBus) {
    musicBus.gain.setValueAtTime(1.0, 0);
    for (const w of merged) {
      const rampInStart = Math.max(0, w.start - 0.05);
      const holdStart = Math.min(durationSec, w.start + 0.07);
      const holdEnd = Math.max(holdStart, w.end - 0.16);
      const restoreEnd = Math.min(durationSec, w.end + 0.14);

      musicBus.gain.setValueAtTime(1.0, rampInStart);
      musicBus.gain.linearRampToValueAtTime(musicDuckGain, holdStart);
      musicBus.gain.setValueAtTime(musicDuckGain, holdEnd);
      musicBus.gain.linearRampToValueAtTime(1.0, restoreEnd);
    }
  }

  if (sfxBus) {
    sfxBus.gain.setValueAtTime(1.0, 0);
    for (const w of merged) {
      const rampInStart = Math.max(0, w.start - 0.04);
      const holdStart = Math.min(durationSec, w.start + 0.06);
      const holdEnd = Math.max(holdStart, w.end - 0.12);
      const restoreEnd = Math.min(durationSec, w.end + 0.12);

      sfxBus.gain.setValueAtTime(1.0, rampInStart);
      sfxBus.gain.linearRampToValueAtTime(sfxDuckGain, holdStart);
      sfxBus.gain.setValueAtTime(sfxDuckGain, holdEnd);
      sfxBus.gain.linearRampToValueAtTime(1.0, restoreEnd);
    }
  }

  return { placedCount: placed.length };
}

export async function previewDecodedSegmentsInSpeaker(segments: DecodedTtsSegment[]): Promise<void> {
  if (segments.length === 0 || typeof AudioContext === 'undefined') return;
  const ctx = new AudioContext();
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    let cursor = ctx.currentTime + 0.04;
    for (const seg of segments) {
      const src = ctx.createBufferSource();
      src.buffer = seg.audioBuffer;
      src.connect(ctx.destination);
      src.start(cursor);
      cursor += seg.audioBuffer.duration + 0.25;
    }
  } catch {
    // Preview is user-initiated; ignore transient audio device errors
  }
}
