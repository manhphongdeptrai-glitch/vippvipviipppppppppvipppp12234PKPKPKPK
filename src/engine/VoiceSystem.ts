import { VoiceProfile } from '../types/game';

const PROFILE_PARAMS: Record<VoiceProfile, { pitch: number; rate: number; baseFreq: number }> = {
  male: { pitch: 0.95, rate: 1.08, baseFreq: 165 },
  female: { pitch: 1.28, rate: 1.12, baseFreq: 255 },
  elder: { pitch: 0.78, rate: 0.94, baseFreq: 130 },
  assassin: { pitch: 1.05, rate: 1.2, baseFreq: 195 },
  titan: { pitch: 0.62, rate: 0.88, baseFreq: 105 },
};

export class VoiceSystem {
  private muted = false;
  private lastSpokeTime = 0;
  private lastPriority = 0;
  private clearTimer: number | null = null;
  private ctx: AudioContext | null = null;
  private viVoice: SpeechSynthesisVoice | null = null;
  private voicesLoaded = false;

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser TTS cancellation issues
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private resolveVietnameseVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    if (this.voicesLoaded && this.viVoice) return this.viVoice;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      this.voicesLoaded = true;
      this.viVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('vi')) ||
        voices.find((v) => v.lang.toLowerCase().includes('vn')) ||
        null;
    }
    return this.viVoice;
  }

  private playVocalCue(profile: VoiceProfile, priority: number) {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const cfg = PROFILE_PARAMS[profile];
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    const startF = cfg.baseFreq * (priority >= 4 ? 1.15 : 1.0);
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.82, now + 0.24);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cfg.baseFreq * 3.2, now);
    filter.Q.setValueAtTime(3.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(priority >= 4 ? 0.055 : 0.035, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public speak(
    text: string,
    profile: VoiceProfile,
    priority: number,
    onLineActive?: (line: string | null) => void,
  ) {
    const now = performance.now();
    const elapsedMs = now - this.lastSpokeTime;
    if (elapsedMs < 1500 && priority <= this.lastPriority && priority < 4) {
      return;
    }

    this.lastSpokeTime = now;
    this.lastPriority = priority;

    if (onLineActive) {
      onLineActive(text);
      if (this.clearTimer !== null) {
        window.clearTimeout(this.clearTimer);
      }
      this.clearTimer = window.setTimeout(() => {
        onLineActive(null);
        this.clearTimer = null;
      }, 2600);
    }

    if (this.muted) return;

    let ttsSpoken = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        const vi = this.resolveVietnameseVoice();
        if (vi) {
          if (priority >= 4) synth.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.voice = vi;
          utter.lang = vi.lang || 'vi-VN';
          const cfg = PROFILE_PARAMS[profile];
          utter.pitch = cfg.pitch;
          utter.rate = cfg.rate;
          utter.volume = 0.72;
          synth.speak(utter);
          ttsSpoken = true;
        }
      } catch {
        ttsSpoken = false;
      }
    }

    if (!ttsSpoken) {
      this.playVocalCue(profile, priority);
    }
  }

  public dispose() {
    if (this.clearTimer !== null) {
      window.clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
