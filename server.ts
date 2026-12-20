import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Module-scope Gemini Audio AI client (v1beta required for gemini-3.8-flash-*-tts)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const EDGE_VOICES: Record<string, { voice: string; label: string }> = {
  'vi-VN-HoaiMyNeural': { voice: 'vi-VN-HoaiMyNeural', label: 'Hoài My (Nữ VN)' },
  'vi-VN-NamMinhNeural': { voice: 'vi-VN-NamMinhNeural', label: 'Nam Minh (Nam VN)' },
  'en-US-AriaNeural': { voice: 'en-US-AriaNeural', label: 'Aria (Nữ EN)' },
  'en-US-GuyNeural': { voice: 'en-US-GuyNeural', label: 'Guy (Nam EN)' },
};

const GEMINI_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

function escapeXmlForSsml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipKind = net.isIP(lower);
  if (ipKind === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  }
  if (ipKind === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function validateExternalServiceUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported URL scheme');
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error('Blocked internal or loopback host');
  }
  return parsed;
}

async function attemptEdgeTtsOnce(text: string, resolved: string, rate: number): Promise<Buffer> {
  const lang = resolved.startsWith('en-') ? 'en-US' : 'vi-VN';
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 10000,
    synthesisTimeoutMs: 22000,
  });

  const safeRatePct = Math.round((Math.max(0.65, Math.min(1.5, rate)) - 1) * 100);
  const rateAttr = `${safeRatePct >= 0 ? '+' : ''}${safeRatePct}%`;
  const escaped = escapeXmlForSsml(text);
  const body = safeRatePct === 0 ? escaped : `<prosody rate="${rateAttr}">${escaped}</prosody>`;
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${resolved}">${body}</voice></speak>`;

  try {
    await tts.setMetadata(resolved, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.rawToStream(ssml);

    const audioBuffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let settled = false;
      const doneResolve = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(Buffer.concat(chunks));
      };
      const doneReject = (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(err);
      };

      const timeout = setTimeout(() => {
        doneReject(new Error('Edge Neural TTS timed out'));
      }, 24000);

      audioStream.on('data', (chunk: Buffer) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', doneResolve);
      audioStream.on('close', doneResolve);
      audioStream.on('error', doneReject);
    });

    if (audioBuffer.length === 0) {
      throw new Error('Edge Neural TTS returned empty audio stream');
    }
    return audioBuffer;
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore socket close error
    }
  }
}

const TTS_CACHE_MAX = 160;
const ttsAudioCache = new Map<string, { buffer: Buffer; mimeType: string; providerLabel: string; voiceLabel: string }>();
let geminiLiteCooldownUntil = 0;
let geminiFlashCooldownUntil = 0;

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number; statusCode?: number } | null)?.status ?? (err as { statusCode?: number } | null)?.statusCode;
  return status === 429 || /429|rate\s*limit|too_many_requests|quota/i.test(msg);
}

function mapGeminiVoiceToEdge(voice: string, language = 'vi-VN'): string {
  const isEn = language.toLowerCase().startsWith('en');
  const isFemale = voice === 'Kore' || voice === 'Zephyr';
  if (isEn) return isFemale ? 'en-US-AriaNeural' : 'en-US-GuyNeural';
  return isFemale ? 'vi-VN-HoaiMyNeural' : 'vi-VN-NamMinhNeural';
}

function getCachedTts(key: string) {
  const hit = ttsAudioCache.get(key);
  if (hit) {
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTts(
  key: string,
  val: { buffer: Buffer; mimeType: string; providerLabel: string; voiceLabel: string },
) {
  ttsAudioCache.set(key, val);
  if (ttsAudioCache.size > TTS_CACHE_MAX) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest) ttsAudioCache.delete(oldest);
  }
}

async function synthesizeEdgeTts(
  text: string,
  voice: string,
  rate: number,
): Promise<{ buffer: Buffer; mimeType: string; providerLabel: string; voiceLabel: string }> {
  const resolved = EDGE_VOICES[voice] ? EDGE_VOICES[voice].voice : 'vi-VN-HoaiMyNeural';
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const buffer = await attemptEdgeTtsOnce(text, resolved, rate);
      return {
        buffer,
        mimeType: 'audio/mpeg',
        providerLabel: 'edge-neural',
        voiceLabel: resolved,
      };
    } catch (err) {
      lastErr = err;
    }
  }

  // If Microsoft Edge upstream WebSocket throttles/closes prematurely from cloud IPs and Gemini is NOT rate-limited, route cleanly to Gemini 3.8 Neural TTS
  if (process.env.GEMINI_API_KEY && Date.now() >= geminiLiteCooldownUntil) {
    const mappedGeminiVoice =
      resolved === 'vi-VN-NamMinhNeural' || resolved === 'en-US-GuyNeural' ? 'Fenrir' : 'Kore';
    try {
      const wavBuffer = await synthesizeGeminiTts(
        text,
        mappedGeminiVoice,
        'Tự nhiên, truyền cảm, phát âm tiếng Việt chuẩn',
        false,
      );
      return {
        buffer: wavBuffer,
        mimeType: 'audio/wav',
        providerLabel: 'edge-neural (Gemini 3.8 backup)',
        voiceLabel: `${resolved}->${mappedGeminiVoice}`,
      };
    } catch (gErr) {
      if (!isRateLimitError(gErr)) {
        lastErr = gErr;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function synthesizeGeminiTts(
  text: string,
  voice: string,
  style: string,
  useVoiceDesignModel: boolean,
  language = 'vi-VN',
): Promise<Buffer> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  const safeVoice = GEMINI_VOICES.has(voice) ? voice : 'Kore';
  const safeLang = language === 'en-US' ? 'en-US' : 'vi-VN';
  const modelId = useVoiceDesignModel ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
  const cooldownUntil = useVoiceDesignModel ? geminiFlashCooldownUntil : geminiLiteCooldownUntil;

  if (Date.now() < cooldownUntil) {
    throw new Error('GEMINI_RATE_LIMITED');
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: modelId,
      input: [
        {
          type: 'text',
          text,
          annotations: style
            ? [
                {
                  type: 'speech_metadata',
                  style,
                },
              ]
            : undefined,
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: safeLang,
            voice: safeVoice,
          },
        ],
      },
      store: false,
    });

    const audioData = interaction.output_audio?.data;
    if (!audioData) {
      throw new Error('Gemini TTS did not return audio data');
    }
    return Buffer.from(audioData, 'base64');
  } catch (err) {
    if (isRateLimitError(err)) {
      // Back off for 30 minutes so we don't spam Google Free Tier 429s
      const until = Date.now() + 30 * 60 * 1000;
      if (useVoiceDesignModel) geminiFlashCooldownUntil = until;
      else geminiLiteCooldownUntil = until;
      console.warn(`[TTS] ${modelId} hit 429 quota limit; cooling down and falling back to Edge Neural TTS.`);
      throw new Error('GEMINI_RATE_LIMITED');
    }
    throw err;
  }
}

async function synthesizeOmniVoiceTts(
  text: string,
  voice: string,
  rate: number,
  style: string,
): Promise<{ buffer: Buffer; mimeType: string; actualBackend: string }> {
  const endpoint = process.env.OMNIVOICE_API_URL?.trim();
  if (endpoint) {
    const validatedUrl = validateExternalServiceUrl(endpoint);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (process.env.OMNIVOICE_API_KEY) {
        headers.Authorization = `Bearer ${process.env.OMNIVOICE_API_KEY}`;
      }
      const res = await fetch(validatedUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({ text, voice, rate, style, format: 'wav' }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`OmniVoice endpoint returned HTTP ${res.status}`);
      }
      const arr = await res.arrayBuffer();
      const ct = res.headers.get('content-type') || 'audio/wav';
      return {
        buffer: Buffer.from(arr),
        mimeType: ct.includes('mpeg') ? 'audio/mpeg' : 'audio/wav',
        actualBackend: 'omnivoice-remote',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // If no custom OmniVoice endpoint is configured, route Voice Design to Gemini 3.8 Flash TTS
  const designVoice = GEMINI_VOICES.has(voice) ? voice : 'Fenrir';
  const designStyle = style || 'Giọng thuyết minh điện ảnh trầm ấm, nội lực và truyền cảm';
  const wavBuf = await synthesizeGeminiTts(text, designVoice, designStyle, true);
  return {
    buffer: wavBuf,
    mimeType: 'audio/wav',
    actualBackend: 'omnivoice-gemini-voice-design',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Serve generated & verified CC0 audio library directly from /AUDIO
  const audioDir = path.resolve(__dirname, 'AUDIO');
  if (fs.existsSync(audioDir)) {
    app.use(
      '/AUDIO',
      express.static(audioDir, {
        maxAge: isProduction ? '7d' : '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.ogg')) res.setHeader('Content-Type', 'audio/ogg');
          else if (filePath.endsWith('.wav')) res.setHeader('Content-Type', 'audio/wav');
          else if (filePath.endsWith('.json')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
        },
      }),
    );
  }

  // Serve 21,500+ Battle Voice Dialogue Library from /DIALOGUE
  const dialogueDir = path.resolve(__dirname, 'DIALOGUE');
  const overridesPath = path.join(dialogueDir, 'user_overrides.json');
  if (fs.existsSync(dialogueDir)) {
    app.use(
      '/DIALOGUE',
      express.static(dialogueDir, {
        maxAge: '10m',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.json')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
        },
      }),
    );
  }

  interface DialogueLineRecord {
    id: string;
    text: string;
    language: 'vi' | 'en';
    voiceId: string;
    gender: 'male' | 'female';
    personality: string;
    triggerEvent: string;
    category: string;
    emotion: string;
    profanityLevel: number;
    urgency: number;
    priority: number;
    cooldownSec: number;
    subtitle: string;
    contextTags?: string[];
    variationGroup?: string;
    isCustom?: boolean;
  }

  interface DialogueOverrides {
    added: DialogueLineRecord[];
    edited: Record<string, Partial<DialogueLineRecord>>;
    deleted: string[];
  }

  const readOverrides = (): DialogueOverrides => {
    try {
      if (fs.existsSync(overridesPath)) {
        const parsed = JSON.parse(fs.readFileSync(overridesPath, 'utf8')) as Partial<DialogueOverrides>;
        return {
          added: Array.isArray(parsed.added) ? parsed.added : [],
          edited: parsed.edited && typeof parsed.edited === 'object' ? parsed.edited : {},
          deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
        };
      }
    } catch {
      // Ignore corrupt override file and start clean
    }
    return { added: [], edited: {}, deleted: [] };
  };

  const writeOverrides = (ov: DialogueOverrides) => {
    fs.mkdirSync(dialogueDir, { recursive: true });
    fs.writeFileSync(overridesPath, JSON.stringify(ov, null, 2), 'utf8');
  };

  let cachedAllDialogue: DialogueLineRecord[] | null = null;
  const loadBaseDialogue = (): DialogueLineRecord[] => {
    if (cachedAllDialogue) return cachedAllDialogue;
    const all: DialogueLineRecord[] = [];
    const catsDir = path.join(dialogueDir, 'categories');
    if (fs.existsSync(catsDir)) {
      for (const f of fs.readdirSync(catsDir)) {
        if (!f.endsWith('.json')) continue;
        try {
          const rows = JSON.parse(fs.readFileSync(path.join(catsDir, f), 'utf8'));
          if (Array.isArray(rows)) all.push(...rows);
        } catch {
          // Skip invalid chunk
        }
      }
    }
    cachedAllDialogue = all;
    return all;
  };

  app.get('/api/dialogue/manifest', (_req, res) => {
    try {
      const manifestPath = path.join(dialogueDir, 'dialogue_manifest.json');
      if (!fs.existsSync(manifestPath)) {
        res.status(404).json({ error: 'Chưa tìm thấy dialogue_manifest.json' });
        return;
      }
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const ov = readOverrides();
      res.json({
        ...manifest,
        overrides: {
          added: ov.added.length,
          edited: Object.keys(ov.edited).length,
          deleted: ov.deleted.length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/dialogue/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const language = typeof req.query.language === 'string' ? req.query.language.trim() : '';
    const gender = typeof req.query.gender === 'string' ? req.query.gender.trim() : '';
    const triggerEvent = typeof req.query.event === 'string' ? req.query.event.trim() : '';
    const profRaw = typeof req.query.profanity === 'string' ? req.query.profanity.trim() : '';
    const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const ov = readOverrides();
    const deletedSet = new Set(ov.deleted);
    const base = loadBaseDialogue();

    const matches: DialogueLineRecord[] = [];
    const consider = (raw: DialogueLineRecord) => {
      if (deletedSet.has(raw.id)) return;
      const item = ov.edited[raw.id] ? { ...raw, ...ov.edited[raw.id] } : raw;
      if (category && category !== 'ALL' && item.category !== category) return;
      if (language && language !== 'ALL' && item.language !== language) return;
      if (gender && gender !== 'ALL' && item.gender !== gender) return;
      if (triggerEvent && triggerEvent !== 'ALL' && item.triggerEvent !== triggerEvent) return;
      if (profRaw !== '' && profRaw !== 'ALL' && item.profanityLevel !== Number(profRaw)) return;
      if (q && !item.text.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q) && !item.voiceId.toLowerCase().includes(q)) return;
      matches.push(item);
    };

    for (const row of ov.added) consider(row);
    for (const row of base) consider(row);

    res.json({
      total: matches.length,
      offset,
      limit,
      items: matches.slice(offset, offset + limit),
    });
  });

  app.post('/api/dialogue/lines', (req, res) => {
    const body = req.body as Partial<DialogueLineRecord> | undefined;
    if (!body || typeof body.text !== 'string' || !body.text.trim()) {
      res.status(400).json({ error: 'Nội dung câu thoại không được để trống.' });
      return;
    }
    const cleanText = body.text.trim().slice(0, 320);
    const ov = readOverrides();
    const newItem: DialogueLineRecord = {
      id: `DLG_CUSTOM_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      text: cleanText,
      subtitle: (body.subtitle || cleanText).trim().slice(0, 320),
      language: body.language === 'en' ? 'en' : 'vi',
      voiceId: typeof body.voiceId === 'string' && /^v[mf]_\d{2}$/.test(body.voiceId) ? body.voiceId : 'vm_01',
      gender: body.gender === 'female' ? 'female' : 'male',
      personality: typeof body.personality === 'string' ? body.personality.slice(0, 40) : 'giang_ho',
      triggerEvent: typeof body.triggerEvent === 'string' ? body.triggerEvent.slice(0, 40) : 'PLAYER_SEE_ENEMY',
      category: typeof body.category === 'string' ? body.category.slice(0, 40) : 'taunt_insult',
      emotion: typeof body.emotion === 'string' ? body.emotion.slice(0, 30) : 'anger',
      profanityLevel: Math.max(0, Math.min(3, Number(body.profanityLevel) || 0)),
      urgency: Math.max(1, Math.min(5, Number(body.urgency) || 3)),
      priority: Math.max(1, Math.min(7, Number(body.priority) || 4)),
      cooldownSec: Math.max(0.5, Math.min(30, Number(body.cooldownSec) || 3)),
      contextTags: ['custom'],
      variationGroup: 'custom',
      isCustom: true,
    };
    ov.added.unshift(newItem);
    writeOverrides(ov);
    res.status(201).json(newItem);
  });

  app.put('/api/dialogue/lines/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    const body = req.body as Partial<DialogueLineRecord> | undefined;
    if (!id || !body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dữ liệu cập nhật không hợp lệ.' });
      return;
    }
    const ov = readOverrides();
    const patch: Partial<DialogueLineRecord> = {};
    if (typeof body.text === 'string' && body.text.trim()) {
      patch.text = body.text.trim().slice(0, 320);
      patch.subtitle = typeof body.subtitle === 'string' && body.subtitle.trim() ? body.subtitle.trim().slice(0, 320) : patch.text;
    }
    if (body.language === 'vi' || body.language === 'en') patch.language = body.language;
    if (body.gender === 'male' || body.gender === 'female') patch.gender = body.gender;
    if (typeof body.emotion === 'string') patch.emotion = body.emotion.slice(0, 30);
    if (typeof body.triggerEvent === 'string') patch.triggerEvent = body.triggerEvent.slice(0, 40);
    if (typeof body.profanityLevel === 'number') patch.profanityLevel = Math.max(0, Math.min(3, Math.round(body.profanityLevel)));

    const customIdx = ov.added.findIndex((x) => x.id === id);
    if (customIdx >= 0) {
      ov.added[customIdx] = { ...ov.added[customIdx], ...patch };
    } else {
      ov.edited[id] = { ...(ov.edited[id] || {}), ...patch };
    }
    writeOverrides(ov);
    res.json({ ok: true, id, patch });
  });

  app.delete('/api/dialogue/lines/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Thiếu Dialogue ID.' });
      return;
    }
    const ov = readOverrides();
    const customIdx = ov.added.findIndex((x) => x.id === id);
    if (customIdx >= 0) {
      ov.added.splice(customIdx, 1);
    } else if (!ov.deleted.includes(id)) {
      ov.deleted.push(id);
    }
    delete ov.edited[id];
    writeOverrides(ov);
    res.json({ ok: true, id });
  });

  app.get('/api/tts/status', (_req, res) => {
    const now = Date.now();
    const rateLimited = now < geminiLiteCooldownUntil && now < geminiFlashCooldownUntil;
    res.json({
      edgeReady: true,
      geminiReady: Boolean(process.env.GEMINI_API_KEY) && !rateLimited,
      geminiRateLimited: rateLimited,
      geminiCooldownSec: Math.max(0, Math.ceil((Math.min(geminiLiteCooldownUntil, geminiFlashCooldownUntil) - now) / 1000)),
      omniVoiceReady: Boolean(process.env.OMNIVOICE_API_URL || (process.env.GEMINI_API_KEY && !rateLimited)),
      omniVoiceCustomEndpoint: Boolean(process.env.OMNIVOICE_API_URL),
    });
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Yêu cầu JSON không hợp lệ.' });
        return;
      }

      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText || rawText.length > 2500) {
        res.status(400).json({ error: 'Nội dung lời thoại phải từ 1 đến 2500 ký tự.' });
        return;
      }

      const rawProvider = typeof body.provider === 'string' ? body.provider : 'edge';
      const provider =
        rawProvider === 'gemini' || rawProvider === 'omnivoice' ? rawProvider : 'edge';

      const rawVoice = typeof body.voice === 'string' ? body.voice.trim() : 'vi-VN-HoaiMyNeural';
      const safeVoice = /^[A-Za-z0-9_-]{2,48}$/.test(rawVoice) ? rawVoice : 'vi-VN-HoaiMyNeural';

      const rawRate = typeof body.rate === 'number' && Number.isFinite(body.rate) ? body.rate : 1.0;
      const safeRate = Math.max(0.65, Math.min(1.5, rawRate));

      const rawStyle = typeof body.style === 'string' ? body.style.trim().slice(0, 160) : '';
      const rawLang = typeof body.language === 'string' && body.language.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';

      const cacheKey = `${provider}:${safeVoice}:${safeRate.toFixed(2)}:${rawLang}:${rawText}`;
      const cached = getCachedTts(cacheKey);
      if (cached) {
        res.setHeader('Content-Type', cached.mimeType);
        res.setHeader('X-TTS-Provider', `${cached.providerLabel} (cached)`);
        res.setHeader('X-TTS-Voice', cached.voiceLabel);
        res.send(cached.buffer);
        return;
      }

      if (provider === 'edge') {
        const edgeRes = await synthesizeEdgeTts(rawText, safeVoice, safeRate);
        setCachedTts(cacheKey, edgeRes);
        res.setHeader('Content-Type', edgeRes.mimeType);
        res.setHeader('X-TTS-Provider', edgeRes.providerLabel);
        res.setHeader('X-TTS-Voice', edgeRes.voiceLabel);
        res.send(edgeRes.buffer);
        return;
      }

      if (provider === 'gemini') {
        try {
          const wavBuffer = await synthesizeGeminiTts(rawText, safeVoice, rawStyle, false, rawLang);
          const item = {
            buffer: wavBuffer,
            mimeType: 'audio/wav',
            providerLabel: 'gemini-3.8-flash-lite-tts',
            voiceLabel: GEMINI_VOICES.has(safeVoice) ? safeVoice : 'Kore',
          };
          setCachedTts(cacheKey, item);
          res.setHeader('Content-Type', item.mimeType);
          res.setHeader('X-TTS-Provider', item.providerLabel);
          res.setHeader('X-TTS-Voice', item.voiceLabel);
          res.send(item.buffer);
          return;
        } catch (gErr) {
          const gMsg = gErr instanceof Error ? gErr.message : String(gErr);
          if (gMsg === 'GEMINI_RATE_LIMITED' || isRateLimitError(gErr)) {
            // Try Flash Voice Design model if it still has quota, else seamlessly serve Edge Neural TTS (200 OK)
            if (Date.now() >= geminiFlashCooldownUntil) {
              try {
                const flashWav = await synthesizeGeminiTts(rawText, safeVoice, rawStyle, true, rawLang);
                const item = {
                  buffer: flashWav,
                  mimeType: 'audio/wav',
                  providerLabel: 'gemini-3.8-flash-tts',
                  voiceLabel: GEMINI_VOICES.has(safeVoice) ? safeVoice : 'Kore',
                };
                setCachedTts(cacheKey, item);
                res.setHeader('Content-Type', item.mimeType);
                res.setHeader('X-TTS-Provider', item.providerLabel);
                res.setHeader('X-TTS-Voice', item.voiceLabel);
                res.send(item.buffer);
                return;
              } catch {
                // Fall through cleanly to Edge Neural TTS
              }
            }
            const fallbackEdgeVoice = mapGeminiVoiceToEdge(safeVoice, rawLang);
            const edgeRes = await synthesizeEdgeTts(rawText, fallbackEdgeVoice, safeRate);
            res.setHeader('Content-Type', edgeRes.mimeType);
            res.setHeader('X-TTS-Provider', `${edgeRes.providerLabel} (Gemini 429 fallback)`);
            res.setHeader('X-TTS-Voice', edgeRes.voiceLabel);
            res.setHeader('X-TTS-RateLimited', '1');
            res.send(edgeRes.buffer);
            return;
          }
          throw gErr;
        }
      }

      try {
        const omniResult = await synthesizeOmniVoiceTts(rawText, safeVoice, safeRate, rawStyle);
        const item = {
          buffer: omniResult.buffer,
          mimeType: omniResult.mimeType,
          providerLabel: omniResult.actualBackend,
          voiceLabel: safeVoice,
        };
        setCachedTts(cacheKey, item);
        res.setHeader('Content-Type', item.mimeType);
        res.setHeader('X-TTS-Provider', item.providerLabel);
        res.setHeader('X-TTS-Voice', item.voiceLabel);
        res.send(item.buffer);
      } catch (oErr) {
        const oMsg = oErr instanceof Error ? oErr.message : String(oErr);
        if (oMsg === 'GEMINI_RATE_LIMITED' || isRateLimitError(oErr)) {
          const fallbackEdgeVoice = mapGeminiVoiceToEdge(safeVoice, rawLang);
          const edgeRes = await synthesizeEdgeTts(rawText, fallbackEdgeVoice, safeRate);
          res.setHeader('Content-Type', edgeRes.mimeType);
          res.setHeader('X-TTS-Provider', `${edgeRes.providerLabel} (OmniVoice 429 fallback)`);
          res.setHeader('X-TTS-Voice', edgeRes.voiceLabel);
          res.setHeader('X-TTS-RateLimited', '1');
          res.send(edgeRes.buffer);
          return;
        }
        throw oErr;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'MISSING_GEMINI_API_KEY') {
        res.status(503).json({
          error:
            'Chưa cấu hình GEMINI_API_KEY trong Settings > Secrets. Vui lòng thiết lập khóa hoặc dùng Microsoft Edge Neural TTS mặc định.',
        });
        return;
      }
      console.error('[TTS API Error]:', err);
      res.status(502).json({
        error: `Lỗi dịch vụ chuyển văn bản thành giọng nói: ${msg}`,
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Omega Realm Server] Listening on http://0.0.0.0:${PORT} (${isProduction ? 'prod' : 'dev'})`);
  });
}

startServer().catch((err) => {
  console.error('[Omega Realm Server] Fatal startup error:', err);
  process.exit(1);
});
