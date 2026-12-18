import { AudioDirector } from './AudioDirector';
import { buildFormantSpeechBuffer } from './VoiceSystem';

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

export type CommentatorStyle = 'esports' | 'epic' | 'tactical';
export type CommentatorGender = 'male' | 'female';
export type CommentatorFrequency = 'low' | 'medium' | 'high';

export interface CommentatorSettings {
  enabled: boolean;
  style: CommentatorStyle;
  mainGender: CommentatorGender;
  coHostEnabled: boolean;
  coHostGender: CommentatorGender;
  volume: number; // 0 .. 1
  frequency: CommentatorFrequency;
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

export const DEFAULT_COMMENTATOR_SETTINGS: CommentatorSettings = {
  enabled: true,
  style: 'esports',
  mainGender: 'male',
  coHostEnabled: true,
  coHostGender: 'female',
  volume: 0.82,
  frequency: 'medium',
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
  match_start: 6000,
  faction_intro: 8000,
  boss_intro: 5000,
  army_clash: 5500,
  boss_spawn: 4500,
  objective_captured: 4000,
  gate_broken: 4500,
  counterattack: 4500,
  ultimate_skill: 3800,
  leader_killed: 3600,
  scenario_end: 4000,
};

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
    this.settings = { ...this.settings, ...patch };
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

    if (this.settings.coHostEnabled && prio >= 7) {
      const coText = this.formatLine(event, 'cohost', context);
      if (!this.isDuplicateRecent(coText)) {
        this.enqueue({
          event,
          role: 'cohost',
          priority: Math.max(5, prio - 1),
          text: coText,
          createdAt: now + 100,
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
    // Drop stale items older than 4.5s and cap queue to prevent backlog spam
    const cutoff = item.createdAt - 4500;
    this.queue = this.queue.filter((q) => q.createdAt >= cutoff);
    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
    if (this.queue.length > 4) {
      this.queue.length = 4;
    }
  }

  private isDuplicateRecent(text: string): boolean {
    return this.recentTexts.includes(text);
  }

  private flushQueue(now: number): CommentatorLine | null {
    if (this.queue.length === 0) return null;
    const top = this.queue[0];

    // Anti-overlap lock: wait until previous sentence finishes unless critical end/boss_intro interrupts
    if (now < this.busyUntil && top.priority < 9) {
      return null;
    }

    this.queue.shift();
    this.lastPlayedAt = now;

    const words = Math.max(3, top.text.split(/\s+/).length);
    const durationMs = Math.max(1900, Math.min(3600, words * 195));
    this.busyUntil = now + durationMs;

    this.recentTexts.push(top.text);
    if (this.recentTexts.length > 8) this.recentTexts.shift();

    const speaker =
      top.role === 'main'
        ? this.settings.mainGender === 'female'
          ? 'BLV Chính · Linh Chi'
          : 'BLV Chính · Minh Quân'
        : this.settings.coHostGender === 'female'
          ? 'Phân Tích Viên · Thảo Vy'
          : 'Phân Tích Viên · Hoàng Long';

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
      }, durationMs + 400);
    }

    this.speakBroadcastAudio(line);
    return line;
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

  private speakBroadcastAudio(line: CommentatorLine) {
    if (this.director?.isMuted()) return;
    const gender = line.role === 'main' ? this.settings.mainGender : this.settings.coHostGender;

    // Gentle sidechain ducking on background music while commentator speaks
    this.director?.mixer.triggerDucking(0.45, 2.2);

    // 1. Real audible Vietnamese SpeechSynthesis broadcast
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (line.role === 'main') {
          synth.cancel();
        }
        const utter = new SpeechSynthesisUtterance(line.text);
        const viVoice = this.resolveVietnameseVoice();
        if (viVoice) {
          utter.voice = viVoice;
          utter.lang = viVoice.lang || 'vi-VN';
        } else {
          utter.lang = 'vi-VN';
        }
        utter.pitch = gender === 'female' ? 1.16 : 0.94;
        utter.rate =
          this.settings.style === 'esports' ? 1.08 : this.settings.style === 'epic' ? 0.95 : 1.02;
        const masterScale = this.director
          ? Math.max(0.35, this.director.mixer.settings.masterVolume)
          : 1.0;
        utter.volume = Math.max(0.2, Math.min(1.0, this.settings.volume * masterScale));
        synth.speak(utter);
      } catch {
        // Ignore TTS restrictions if browser blocks autoplay before user gesture
      }
    }

    // 2. Subtle WebAudio dialogue track cue for export stream sync
    if (!this.director) return;
    const route = this.director.mixer.allocateRoute('dialogue', 1.6, {
      priority: 9,
      bypassCulling: true,
      reverbSend: 0.06,
    });
    if (!route) return;

    const { ctx, now, input } = route;
    const buf = buildFormantSpeechBuffer(ctx, line.text, {
      pitchHz: gender === 'female' ? 238 : 142,
      formant1Hz: gender === 'female' ? 710 : 530,
      formant2Hz: gender === 'female' ? 1960 : 1460,
      rate: this.settings.style === 'esports' ? 1.15 : this.settings.style === 'epic' ? 0.94 : 1.02,
      timbre: this.settings.style === 'esports' ? 'bright' : 'warm',
    });

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.02, Math.min(1.0, this.settings.volume)) * 0.14, now);
    src.connect(g).connect(input);
    src.start(now);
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
    const target = ctx?.targetName || 'Boss Huyền Thoại';
    const skill = ctx?.skillName || 'Tuyệt Kỹ Tối Thượng';
    const scenario = ctx?.scenarioName || 'Đại Chiến Huyền Thoại';
    const faction = ctx?.factionName || 'Liên Minh Đại Lục';
    const style = this.settings.style;

    if (role === 'cohost') {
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
      coHostEnabled: this.settings.coHostEnabled,
      queueLength: this.queue.length,
      lastPlayedAt: this.lastPlayedAt,
      historyCount: this.history.length,
    };
  }

  public dispose() {
    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    this.queue.length = 0;
    this.activeLine = null;
    this.director = null;
  }
}
