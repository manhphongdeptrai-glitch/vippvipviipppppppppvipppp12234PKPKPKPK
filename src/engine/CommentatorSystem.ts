import { AudioDirector } from './AudioDirector';

export type CommentatorEventType =
  | 'match_start'
  | 'faction_intro'
  | 'boss_intro'
  | 'army_clash'
  | 'boss_spawn'
  | 'objective_captured'
  | 'gate_broken'
  | 'counterattack'
  | 'ultimate_skill'
  | 'leader_killed'
  | 'scenario_end';

export type CommentatorStyle = 'mrbeast' | 'esports' | 'epic' | 'tactical';
export type CommentatorGender = 'male' | 'female';
export type CommentatorFrequency = 'low' | 'medium' | 'high';
export type CommentatorVoiceEngine = 'auto' | 'gemini' | 'edge';

export interface CommentatorSettings {
  enabled: boolean;
  style: CommentatorStyle;
  mainGender: CommentatorGender;
  coHostEnabled: boolean;
  coHostGender: CommentatorGender;
  volume: number; // 0 .. 1
  frequency: CommentatorFrequency;
  voiceEngine: CommentatorVoiceEngine;
}

export interface CommentatorLine {
  id: number;
  speaker: string;
  role: 'main' | 'cohost';
  text: string;
  event: CommentatorEventType;
  style: CommentatorStyle;
  timestampMs: number;
}

interface QueuedComment {
  event: CommentatorEventType;
  role: 'main' | 'cohost';
  priority: number;
  text: string;
  createdAt: number;
}

const STORAGE_KEY = 'omega_commentator_settings_v1';

export const DEFAULT_COMMENTATOR_SETTINGS: CommentatorSettings = {
  enabled: true,
  style: 'mrbeast',
  mainGender: 'male',
  coHostEnabled: true,
  coHostGender: 'female',
  volume: 0.92,
  frequency: 'medium',
  voiceEngine: 'auto',
};

const PRIORITY_BY_EVENT: Record<CommentatorEventType, number> = {
  scenario_end: 10,
  boss_intro: 9,
  boss_spawn: 9,
  ultimate_skill: 8,
  gate_broken: 8,
  objective_captured: 7,
  counterattack: 7,
  leader_killed: 6,
  army_clash: 5,
  match_start: 8,
  faction_intro: 6,
};

const COOLDOWN_BY_EVENT_MS: Record<CommentatorEventType, number> = {
  match_start: 7000,
  faction_intro: 9000,
  boss_intro: 6500,
  army_clash: 7500,
  boss_spawn: 6000,
  objective_captured: 5500,
  gate_broken: 6000,
  counterattack: 5500,
  ultimate_skill: 5000,
  leader_killed: 4500,
  scenario_end: 5000,
};

function pickRandom(items: string[]): string {
  return items[Math.floor(Math.random() * items.length)] || items[0] || '';
}

export class CommentatorSystem {
  private settings: CommentatorSettings = { ...DEFAULT_COMMENTATOR_SETTINGS };
  private director: AudioDirector | null = null;
  private queue: QueuedComment[] = [];
  private lastPlayedAt = 0;
  private busyUntil = 0;
  private lastEventAt = new Map<CommentatorEventType, number>();
  private recentTexts: string[] = [];
  private history: CommentatorLine[] = [];
  private lineSeq = 1;
  private activeLine: CommentatorLine | null = null;
  private onLineUpdate?: (line: CommentatorLine | null) => void;
  private clearTimer: number | null = null;

  // Real neural TTS audio playback state (routed into WebAudio dialogue bus -> captured in video exports!)
  private ttsCache = new Map<string, AudioBuffer>();
  private activeSource: AudioBufferSourceNode | null = null;
  private playbackToken = 0;
  private geminiReady: boolean | null = null;
  private geminiCooldownUntil = 0;

  constructor() {
    this.settings = this.loadSettings();
  }

  private loadSettings(): CommentatorSettings {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_COMMENTATOR_SETTINGS };
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_COMMENTATOR_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<CommentatorSettings>;
      return { ...DEFAULT_COMMENTATOR_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_COMMENTATOR_SETTINGS };
    }
  }

  private saveSettings() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage errors
    }
  }

  public attachDirector(director: AudioDirector) {
    this.director = director;
  }

  public setOnLineUpdate(cb: (line: CommentatorLine | null) => void) {
    this.onLineUpdate = cb;
  }

  public getSettings(): CommentatorSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<CommentatorSettings>) {
    const wasEnabled = this.settings.enabled;
    this.settings = { ...this.settings, ...patch };
    this.saveSettings();
    if (wasEnabled && !this.settings.enabled) {
      this.stopImmediately();
    }
  }

  public stopImmediately() {
    this.playbackToken++;
    this.queue.length = 0;
    this.busyUntil = 0;
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.activeSource = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation error
      }
    }
    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    if (this.activeLine) {
      this.activeLine = null;
      this.onLineUpdate?.(null);
    }
  }

  public getActiveLine(): CommentatorLine | null {
    return this.activeLine;
  }

  public getHistory(): CommentatorLine[] {
    return [...this.history];
  }

  public notifyEvent(
    event: CommentatorEventType,
    context?: {
      actorName?: string;
      targetName?: string;
      skillName?: string;
      scenarioName?: string;
      factionName?: string;
    },
  ): CommentatorLine | null {
    if (!this.settings.enabled) return null;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const freqMult =
      this.settings.frequency === 'high' ? 0.65 : this.settings.frequency === 'low' ? 1.85 : 1.0;
    const prevEvent = this.lastEventAt.get(event);
    if (prevEvent !== undefined && now - prevEvent < COOLDOWN_BY_EVENT_MS[event] * freqMult) {
      return null;
    }

    this.lastEventAt.set(event, now);
    const mainText = this.formatLine(event, 'main', context);
    const prio = PRIORITY_BY_EVENT[event];

    if (!this.isDuplicateRecent(mainText)) {
      this.enqueue({ event, role: 'main', priority: prio, text: mainText, createdAt: now });
    }

    if (this.settings.coHostEnabled && prio >= 8) {
      const coText = this.formatLine(event, 'cohost', context);
      if (!this.isDuplicateRecent(coText)) {
        this.enqueue({
          event,
          role: 'cohost',
          priority: Math.max(5, prio - 1),
          text: coText,
          createdAt: now + 120,
        });
      }
    }

    return this.flushQueue(now);
  }

  public step(nowMs?: number) {
    if (!this.settings.enabled || this.queue.length === 0) return;
    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this.flushQueue(now);
  }

  private enqueue(item: QueuedComment) {
    const cutoff = item.createdAt - 5500;
    this.queue = this.queue.filter((q) => q.createdAt >= cutoff);
    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
    if (this.queue.length > 3) {
      this.queue.length = 3;
    }
  }

  private isDuplicateRecent(text: string): boolean {
    return this.recentTexts.includes(text);
  }

  private flushQueue(now: number): CommentatorLine | null {
    if (this.queue.length === 0) return null;
    const top = this.queue[0];

    // Prevent overlapping speech unless a critical boss intro / finale interrupts
    if (now < this.busyUntil && top.priority < 9) {
      return null;
    }

    this.queue.shift();
    this.lastPlayedAt = now;

    const words = Math.max(3, top.text.split(/\s+/).length);
    const estDurationMs = Math.max(2400, Math.min(5400, words * 235));
    this.busyUntil = now + estDurationMs;

    this.recentTexts.push(top.text);
    if (this.recentTexts.length > 10) this.recentTexts.shift();

    const speaker =
      top.role === 'main'
        ? this.settings.style === 'mrbeast'
          ? this.settings.mainGender === 'female'
            ? 'MC Hype · Linh Nhi'
            : 'MC Hype · Phong Beast'
          : this.settings.mainGender === 'female'
            ? 'BLV Chính · Linh Chi'
            : 'BLV Chính · Minh Quân'
        : this.settings.coHostGender === 'female'
          ? 'Đồng Hành · Thảo Vy'
          : 'Đồng Hành · Hoàng Long';

    const line: CommentatorLine = {
      id: this.lineSeq++,
      speaker,
      role: top.role,
      text: top.text,
      event: top.event,
      style: this.settings.style,
      timestampMs: now,
    };

    this.activeLine = line;
    this.history.unshift(line);
    if (this.history.length > 30) this.history.length = 30;
    this.onLineUpdate?.(line);

    if (typeof window !== 'undefined') {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, estDurationMs + 900);
    }

    void this.speakNeuralBroadcastAudio(line);
    return line;
  }

  private async ensureGeminiStatus(): Promise<boolean> {
    if (Date.now() < this.geminiCooldownUntil) return false;
    if (this.geminiReady !== null) return this.geminiReady;
    try {
      const res = await fetch('/api/tts/status');
      if (res.ok) {
        const data = (await res.json()) as { geminiReady?: boolean; geminiRateLimited?: boolean; geminiCooldownSec?: number };
        if (data.geminiRateLimited) {
          this.geminiCooldownUntil = Date.now() + Math.max(60, data.geminiCooldownSec || 600) * 1000;
          this.geminiReady = false;
          return false;
        }
        this.geminiReady = Boolean(data.geminiReady);
        return this.geminiReady;
      }
    } catch {
      // Ignore network probe failure
    }
    this.geminiReady = false;
    return false;
  }

  private getStylePromptForLine(line: CommentatorLine): string {
    if (line.style === 'mrbeast') {
      return line.role === 'main'
        ? 'Giọng nam/nữ YouTuber Việt Nam kiểu MrBeast cực kỳ năng lượng, hào hứng bùng nổ, nói nhanh dứt khoát, nhấn mạnh cảm xúc kinh ngạc như thật, cuốn hút người xem từ giây đầu tiên!'
        : 'Giọng bình luận viên Việt Nam trẻ trung, bất ngờ phấn khích, tung hứng tự nhiên như bạn quay cùng trong video MrBeast!';
    }
    if (line.style === 'epic') {
      return 'Giọng bình luận viên sử thi Việt Nam trầm hùng, giàu cảm xúc, đầy uy lực điện ảnh!';
    }
    if (line.style === 'tactical') {
      return 'Giọng bình luận viên Esports Việt Nam sắc sảo, rõ ràng, chuyên nghiệp và cuốn hút.';
    }
    return 'Giọng bình luận viên Esports Việt Nam sôi động, máu lửa, tăng tốc kịch tính khi giao tranh!';
  }

  private async fetchNeuralBuffer(
    ctx: AudioContext,
    line: CommentatorLine,
    provider: 'gemini' | 'edge',
  ): Promise<AudioBuffer | null> {
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    const voice =
      provider === 'gemini'
        ? gender === 'female'
          ? 'Kore'
          : line.style === 'mrbeast'
            ? 'Puck'
            : 'Fenrir'
        : gender === 'female'
          ? 'vi-VN-HoaiMyNeural'
          : 'vi-VN-NamMinhNeural';
    const rate = line.style === 'mrbeast' ? 1.16 : line.style === 'esports' ? 1.12 : line.style === 'epic' ? 0.98 : 1.05;
    const cacheKey = `${provider}:${voice}:${line.style}:${line.text}`;
    const cached = this.ttsCache.get(cacheKey);
    if (cached && cached.sampleRate === ctx.sampleRate) {
      return cached;
    }

    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: line.text,
        provider,
        voice,
        rate,
        style: this.getStylePromptForLine(line),
      }),
    });
    if (res.headers.get('X-TTS-RateLimited') === '1') {
      this.geminiCooldownUntil = Date.now() + 15 * 60 * 1000;
      this.geminiReady = false;
    }
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 256) return null;
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    if (this.ttsCache.size >= 36) {
      const oldest = this.ttsCache.keys().next().value;
      if (oldest) this.ttsCache.delete(oldest);
    }
    this.ttsCache.set(cacheKey, decoded);
    return decoded;
  }

  private playDecodedBroadcastBuffer(ctx: AudioContext, buf: AudioBuffer, line: CommentatorLine) {
    if (!this.director || !this.settings.enabled || this.director.isMuted()) return;
    const dialogueBus = this.director.mixer.getBusNode('dialogue') || ctx.destination;

    // Stop any previous active line smoothly
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already ended
      }
      this.activeSource = null;
    }

    // Sidechain ducking timed precisely to real audio duration!
    this.director.mixer.triggerDucking(0.38, Math.max(1.2, buf.duration + 0.25));
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.busyUntil = Math.max(this.busyUntil, nowPerf + buf.duration * 1000 + 250);

    const src = ctx.createBufferSource();
    src.buffer = buf;

    // Punchy broadcast YouTuber vocal chain (warm low-mid + crisp 3.2 kHz presence)
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowshelf';
    warmth.frequency.setValueAtTime(175, ctx.currentTime);
    warmth.gain.setValueAtTime(2.5, ctx.currentTime);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.setValueAtTime(3200, ctx.currentTime);
    presence.Q.setValueAtTime(1.1, ctx.currentTime);
    presence.gain.setValueAtTime(3.2, ctx.currentTime);

    const g = ctx.createGain();
    const vol = Math.max(0.05, Math.min(1.5, this.settings.volume * 1.18));
    g.gain.setValueAtTime(vol, ctx.currentTime);

    src.connect(warmth).connect(presence).connect(g).connect(dialogueBus);
    src.onended = () => {
      if (this.activeSource === src) this.activeSource = null;
      try {
        src.disconnect();
        warmth.disconnect();
        presence.disconnect();
        g.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    this.activeSource = src;
    src.start(ctx.currentTime);

    if (typeof window !== 'undefined' && this.activeLine?.id === line.id) {
      if (this.clearTimer !== null) window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        if (this.activeLine?.id === line.id) {
          this.activeLine = null;
          this.onLineUpdate?.(null);
        }
      }, Math.ceil(buf.duration * 1000) + 550);
    }
  }

  private async speakNeuralBroadcastAudio(line: CommentatorLine) {
    if (!this.settings.enabled || this.director?.isMuted()) return;
    const token = ++this.playbackToken;
    const ctx = this.director?.mixer.ensureContext();
    if (!ctx) {
      this.speakFallbackBrowserTts(line);
      return;
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const engine = this.settings.voiceEngine;
    const geminiAllowed = Date.now() >= this.geminiCooldownUntil;
    const useGeminiFirst =
      geminiAllowed && (engine === 'gemini' || (engine === 'auto' && (await this.ensureGeminiStatus())));
    const providers: Array<'gemini' | 'edge'> = useGeminiFirst ? ['gemini', 'edge'] : ['edge'];

    for (const provider of providers) {
      if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
        return;
      }
      try {
        const buf = await this.fetchNeuralBuffer(ctx, line, provider);
        if (token !== this.playbackToken || !this.settings.enabled || this.director?.isMuted()) {
          return;
        }
        if (buf) {
          this.playDecodedBroadcastBuffer(ctx, buf, line);
          return;
        }
      } catch {
        // Try fallback provider cleanly
      }
    }

    // Last-resort offline fallback
    if (token === this.playbackToken && this.settings.enabled && !this.director?.isMuted()) {
      this.speakFallbackBrowserTts(line);
    }
  }

  private resolveVietnameseVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    return (
      voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ||
      voices.find((v) => v.lang.toLowerCase().includes('vn')) ||
      null
    );
  }

  private speakFallbackBrowserTts(line: CommentatorLine) {
    if (!this.settings.enabled || this.director?.isMuted()) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;
    this.director?.mixer.triggerDucking(0.45, 2.2);
    try {
      const synth = window.speechSynthesis;
      if (line.role === 'main') synth.cancel();
      const utter = new SpeechSynthesisUtterance(line.text);
      const viVoice = this.resolveVietnameseVoice();
      if (viVoice) {
        utter.voice = viVoice;
        utter.lang = viVoice.lang || 'vi-VN';
      } else {
        utter.lang = 'vi-VN';
      }
      utter.pitch = gender === 'female' ? 1.18 : 0.96;
      utter.rate = line.style === 'mrbeast' ? 1.16 : line.style === 'esports' ? 1.1 : 1.0;
      const masterScale = this.director
        ? Math.max(0.35, this.director.mixer.settings.masterVolume)
        : 1.0;
      utter.volume = Math.max(0.2, Math.min(1.0, this.settings.volume * masterScale));
      synth.speak(utter);
    } catch {
      // Ignore browser speech blocks before gesture
    }
  }

  private formatLine(
    event: CommentatorEventType,
    role: 'main' | 'cohost',
    ctx?: {
      actorName?: string;
      targetName?: string;
      skillName?: string;
      scenarioName?: string;
      factionName?: string;
    },
  ): string {
    const actor = ctx?.actorName || 'Chủ Tướng';
    const target = ctx?.targetName || 'Boss Khổng Lồ';
    const skill = ctx?.skillName || 'Tuyệt Kỹ Tối Thượng';
    const scenario = ctx?.scenarioName || 'Đại Chiến 100 Cao Thủ';
    const faction = ctx?.factionName || 'Liên Minh';
    const style = this.settings.style;

    if (role === 'cohost') {
      if (style === 'mrbeast') {
        switch (event) {
          case 'boss_intro':
          case 'boss_spawn':
            return pickRandom([
              `Ôi trời ơi! Con ${target} kia to gấp mười lần bình thường luôn anh em!`,
              `Không đùa đâu, một hit của ${target} có khi bay luôn nửa bản đồ đấy!`,
            ]);
          case 'ultimate_skill':
            return pickRandom([
              `Khoan đã! Cả bầu trời vừa nổ tung vì ${skill} luôn kìa!`,
              `Tôi nổi da gà rồi đấy! Sát thương vừa rồi đúng là không tưởng!`,
            ]);
          case 'scenario_end':
            return pickRandom([
              `Video hôm nay đúng là điên rồ nhất lịch sử luôn!`,
              `Hết nước chấm anh em ơi, một trận chiến quá xứng đáng!`,
            ]);
          default:
            return `Nhìn xem không ai chịu lùi một bước nào, quá cháy luôn!`;
        }
      }
      switch (event) {
        case 'boss_intro':
        case 'boss_spawn':
          return `Góc nhìn chuyên môn: ${target} sở hữu tầm đánh rộng và nhiều pha chuyển dạng cực kỳ nguy hiểm!`;
        case 'ultimate_skill':
          return `Pha tung ${skill} vừa rồi tạo xung chấn lan rộng toàn bộ khu vực giao tranh!`;
        case 'counterattack':
          return `Một tình huống xoay chuyển cục diện quá ấn tượng, áp lực phản công đang đè nặng lên đối phương!`;
        case 'scenario_end':
          return `Sự phối hợp giữa di chuyển cơ động và dồn sát thương đã định đoạt hoàn toàn trận đánh này!`;
        default:
          return `Nhịp độ trận chiến đang được đẩy lên cực đại, các cánh quân liên tục va chạm!`;
      }
    }

    // MrBeast-style viral Vietnamese hype commentary (DEFAULT)
    if (style === 'mrbeast') {
      switch (event) {
        case 'match_start':
          return pickRandom([
            `Chào mừng anh em đến với thử thách điên rồ nhất hôm nay: ${scenario}! Ai sống sót cuối cùng sẽ trở thành Huyền Thoại!`,
            `Khoan đã! Một trăm cao thủ đang lao thẳng vào nhau trong ${scenario}! Không chớp mắt nổi một giây đâu!`,
          ]);
        case 'faction_intro':
          return pickRandom([
            `Nhìn kìa! Đội quân ${faction} vừa bước ra với sát khí ngút trời! Liệu họ có trụ nổi năm phút không?!`,
          ]);
        case 'boss_intro':
        case 'boss_spawn':
          return pickRandom([
            `Ôi không, dừng lại hết! ${target} vừa rơi thẳng xuống giữa chiến trường! Chạy mau anh em ơi!`,
            `Không thể tin nổi! Hai con trùm khổng lồ xuất hiện, và ${target} đang săn lùng tất cả mọi người!`,
            `Coi chừng cái đầu của nó! ${target} vừa gầm rung cả bản đồ rồi!`,
          ]);
        case 'army_clash':
          return pickRandom([
            `BÙM! Một trăm tướng va chạm trực diện! Kỹ năng bay rợp trời, không ai kịp nhìn thấy gì luôn!`,
            `Hỗn chiến toàn tập! Cả bản đồ đang rung chuyển theo từng cú chém!`,
          ]);
        case 'objective_captured':
          return pickRandom([
            `Quá đỉnh! ${actor} vừa cướp trắng cứ điểm ngay trước mũi cả đội địch!`,
          ]);
        case 'gate_broken':
          return pickRandom([
            `TOANG RỒI! Cổng thành vỡ tan tành! Tất cả lao thẳng vào trong đi!`,
          ]);
        case 'counterattack':
          return pickRandom([
            `Chờ đã, chờ đã! ${actor} vừa lật kèo không tưởng! Từ thua biến thành thắng ngay trong một giây!`,
            `Không ai tin nổi chuyện vừa xảy ra! ${actor} phản công cực gắt, đẩy bay cả đám!`,
          ]);
        case 'ultimate_skill':
          return pickRandom([
            `Ồ Ồ Ồ! ${actor} vừa xả ${skill}! Nhìn cái vụ nổ đó đi, điên rồ thực sự!`,
            `Mọi người nhìn lên trời kìa! ${actor} tung ${skill} thổi bay cả chiến trường!`,
          ]);
        case 'leader_killed':
          return pickRandom([
            `BẤT NGỜ CHƯA! ${actor} vừa tiễn ${target} lên bảng đếm số ngay giữa vòng vây!`,
            `Quá ảo ma! ${target} vừa gục ngã dưới tay ${actor}!`,
          ]);
        case 'scenario_end':
          return pickRandom([
            `KHÔNG THỂ TIN NỔI! ${actor} đã chiến thắng ${scenario}! Bấm like ngay nếu anh em muốn trận sau còn khủng hơn nữa!`,
            `KẾT THÚC RỒI! ${actor} là người sống sót cuối cùng trong ${scenario}! Quá xứng đáng!`,
          ]);
      }
    }

    if (style === 'esports') {
      switch (event) {
        case 'match_start':
          return `Chào mừng khán giả đến với ${scenario}! Trận đại chiến chính thức bùng nổ!`;
        case 'faction_intro':
          return `${faction} đã vào vị trí sẵn sàng giao tranh tổng lực!`;
        case 'boss_intro':
        case 'boss_spawn':
          return `CHÚ Ý! ${target} đã đổ bộ xuống chiến trường với áp lực kinh hoàng!`;
        case 'army_clash':
          return `Hai đại quân đã đụng độ trực diện! Tiếng vũ khí và kỹ năng nổ tung khắp mặt trận!`;
        case 'objective_captured':
          return `TUYỆT VỜI! ${actor} vừa chiếm giữ thành công mục tiêu chiến lược!`;
        case 'gate_broken':
          return `CỔNG THÀNH ĐÃ SỤP ĐỔ! Lực lượng tiên phong đang tràn thẳng vào trung tâm!`;
        case 'counterattack':
          return `PHA PHẢN CÔNG KHÔNG TƯỞNG đến từ ${actor}! Đối thủ đang bị đẩy văng hoàn toàn!`;
        case 'ultimate_skill':
          return `${actor} KÍCH HOẠT ${skill.toUpperCase()}!! Màn hình bùng cháy với sát thương hủy diệt!`;
        case 'leader_killed':
          return `${actor} vừa hạ gục ${target} ngay giữa vòng vây! Quá đẳng cấp!`;
        case 'scenario_end':
          return `TRẬN ĐẤU KHÉP LẠI! Chiến thắng vang dội gọi tên ${actor} trong ${scenario}!`;
      }
    }

    if (style === 'epic') {
      switch (event) {
        case 'match_start':
          return `Trống trận vang rền khắp chín tầng mây — ${scenario} chính thức khai màn!`;
        case 'faction_intro':
          return `Hùng binh ${faction} giương cao chiến kỳ, tiến bước vào chiến địa cổ xưa!`;
        case 'boss_intro':
        case 'boss_spawn':
          return `Bầu trời rạn nứt! Thực thể cổ đại ${target} giáng thế giữa tiếng gầm rung chuyển sơn hà!`;
        case 'army_clash':
          return `Thiên quân vạn mã giao phong, kiếm khí và ánh lửa phủ kín cả một vùng trời!`;
        case 'objective_captured':
          return `Ánh hào quang chiến thắng bừng sáng khi ${actor} đoạt lấy cứ điểm then chốt!`;
        case 'gate_broken':
          return `Tường thành ngàn năm vỡ tan trước sức mạnh long trời lở đất!`;
        case 'counterattack':
          return `Giữa cơn nguy khốn, ${actor} bùng nổ khí thế nghịch chuyển càn khôn!`;
        case 'ultimate_skill':
          return `Thiên địa biến sắc! ${actor} giáng xuống tuyệt học ${skill}!`;
        case 'leader_killed':
          return `${target} đã ngã xuống trước lưỡi gươm bất khuất của ${actor}!`;
        case 'scenario_end':
          return `Khúc khải hoàn ngân vang khắp đại lục — ${scenario} đã được ghi vào sử sách!`;
      }
    }

    // Tactical
    switch (event) {
      case 'match_start':
        return `Chiến dịch ${scenario} bắt đầu. Các đội hình đang triển khai theo đúng lộ trình.`;
      case 'faction_intro':
        return `Đội hình ${faction} kiểm soát hành lang trung lộ và chuẩn bị mở giao tranh.`;
      case 'boss_intro':
      case 'boss_spawn':
        return `Cảnh báo chiến thuật: ${target} đã xuất hiện, cần giữ khoảng cách an toàn khi Boss chuẩn bị tụ lực.`;
      case 'army_clash':
        return `Hai cánh quân đang va chạm trực diện, ưu tiên dồn sát thương vào mục tiêu chủ lực.`;
      case 'objective_captured':
        return `Đã kiểm soát thành công điểm chiến lược, lợi thế bản đồ nghiêng về phe ta.`;
      case 'gate_broken':
        return `Phòng tuyến cổng thành đã bị xuyên thủng, mở đường tiến vào khu vực trung tâm.`;
      case 'counterattack':
        return `Đợt phản công chuẩn xác của ${actor} đã bẻ gãy đội hình đối phương.`;
      case 'ultimate_skill':
        return `${actor} tung chiêu diện rộng ${skill}, gây hiệu ứng vật lý và đẩy lùi hàng loạt mục tiêu.`;
      case 'leader_killed':
        return `Mục tiêu ưu tiên ${target} đã bị loại khỏi vòng chiến bởi ${actor}.`;
      case 'scenario_end':
        return `Mục tiêu chiến dịch ${scenario} hoàn tất. Đánh giá hiệu suất chiến đấu đạt chuẩn.`;
    }
  }

  public getTelemetry() {
    return {
      enabled: this.settings.enabled,
      style: this.settings.style,
      voiceEngine: this.settings.voiceEngine,
      coHostEnabled: this.settings.coHostEnabled,
      queueLength: this.queue.length,
      lastPlayedAt: this.lastPlayedAt,
      historyCount: this.history.length,
    };
  }

  public dispose() {
    this.stopImmediately();
    this.ttsCache.clear();
    this.director = null;
  }
}
