import { VoiceProfile } from '../types/game';
import { AudioDirector } from './AudioDirector';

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
  private viVoice: SpeechSynthesisVoice | null = null;
  private voicesLoaded = false;
  private director: AudioDirector | null = null;

  public attachDirector(director: AudioDirector) {
    this.director = director;
  }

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

  private playVocalCue(
    profile: VoiceProfile,
    priority: number,
    worldPos?: { x: number; y: number; z: number },
  ) {
    if (this.muted || !this.director) return;
    const route = this.director.mixer.allocateRoute('dialogue', 0.28, {
      worldPos,
      priority: Math.max(6, Math.min(10, priority + 4)),
      reverbSend: 0.14,
    });
    if (!route) return;

    const { ctx, now, input } = route;
    const cfg = PROFILE_PARAMS[profile];
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    const startF = cfg.baseFreq * (priority >= 4 ? 1.15 : 1.0);
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.82, now + 0.24);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cfg.baseFreq * 3.2, now);
    filter.Q.setValueAtTime(3.0, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(priority >= 4 ? 0.085 : 0.055, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(filter).connect(gain).connect(input);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playEffortGrunt(
    profile: VoiceProfile,
    kind: 'attack' | 'heavy' | 'hurt' | 'jump' | 'shout',
    worldPos?: { x: number; y: number; z: number },
  ) {
    if (this.muted || !this.director) return;
    if (!this.director.mixer.canTrigger(`effort_${profile}_${kind}`, 280)) return;
    const prio = kind === 'shout' ? 7 : 5;
    const route = this.director.mixer.allocateRoute('dialogue', 0.18, {
      worldPos,
      priority: prio,
      reverbSend: 0.1,
    });
    if (!route) return;
    const { ctx, now, input } = route;
    const cfg = PROFILE_PARAMS[profile];

    const osc = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const startHz = cfg.baseFreq * (kind === 'hurt' ? 0.9 : kind === 'shout' ? 1.28 : 1.08);
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 0.72, now + 0.14);

    f.type = 'bandpass';
    f.frequency.setValueAtTime(cfg.baseFreq * 2.8, now);
    f.Q.setValueAtTime(2.6, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(kind === 'shout' ? 0.075 : 0.042, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
    osc.connect(f).connect(g).connect(input);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public speak(
    text: string,
    profile: VoiceProfile,
    priority: number,
    onLineActive?: (line: string | null) => void,
    worldPos?: { x: number; y: number; z: number },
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

    // Duck background music & ambient gently while character speaks
    this.director?.mixer.triggerDucking(0.42, 1.4);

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
          const dlgVol = this.director
            ? this.director.mixer.settings.masterVolume * this.director.mixer.settings.dialogueVolume
            : 0.72;
          utter.pitch = cfg.pitch;
          utter.rate = cfg.rate;
          utter.volume = Math.max(0.05, Math.min(1, dlgVol));
          synth.speak(utter);
          ttsSpoken = true;
        }
      } catch {
        ttsSpoken = false;
      }
    }

    if (!ttsSpoken) {
      this.playVocalCue(profile, priority, worldPos);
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
    this.director = null;
  }
}
