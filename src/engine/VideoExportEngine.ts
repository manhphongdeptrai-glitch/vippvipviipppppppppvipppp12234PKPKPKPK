import { AudioDirector } from './AudioDirector';
import { AudioSettings } from './AudioTypes';

export type VideoResolutionPreset = '1080p' | '1440p' | '4k';
export type VideoFpsPreset = 30 | 60 | 120;
export type VideoAudioSourceMode = 'full_mix' | 'sfx_music_only' | 'voice_commentator_only' | 'silent';

export interface VideoExportConfig {
  resolution: VideoResolutionPreset;
  fps: VideoFpsPreset;
  bitrateMbps: number;
  audioMode: VideoAudioSourceMode;
}

export interface VideoExportStatus {
  isRecording: boolean;
  durationSec: number;
  avDriftMs: number;
  codec: string;
  videoTracks: number;
  audioTracks: number;
  resolutionLabel: string;
  targetFps: number;
  estimatedSizeMb: number;
}

export interface AvSyncProbeReport {
  probeTimestampIso: string;
  hasVideoTrack: boolean;
  hasAudioTrack: boolean;
  audioContextState: string;
  sampleRate: number;
  baseLatencyMs: number;
  measuredDriftMs: number;
  frameJitterMs: number;
  codecSelected: string;
  status: 'SYNC_OK' | 'WARNING' | 'UNSUPPORTED';
  notes: string[];
}

export const DEFAULT_VIDEO_EXPORT_CONFIG: VideoExportConfig = {
  resolution: '1080p',
  fps: 60,
  bitrateMbps: 12,
  audioMode: 'full_mix',
};

export const RESOLUTION_DIMENSIONS: Record<VideoResolutionPreset, { w: number; h: number; label: string }> = {
  '1080p': { w: 1920, h: 1080, label: '1920×1080 (Full HD)' },
  '1440p': { w: 2560, h: 1440, label: '2560×1440 (2K QHD)' },
  '4k': { w: 3840, h: 2160, label: '3840×2160 (4K UHD)' },
};

const CODEC_PRIORITY = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function selectSupportedCodec(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  for (const c of CODEC_PRIORITY) {
    try {
      if (MediaRecorder.isTypeSupported(c)) {
        return { mimeType: c, ext: c.startsWith('video/mp4') ? 'mp4' : 'webm' };
      }
    } catch {
      // Ignore probe failure on unsupported codec string
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export class VideoExportEngine {
  private recorder: MediaRecorder | null = null;
  private combinedStream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private byteCount = 0;
  private startedWallMs = 0;
  private startedAudioSec = 0;
  private config: VideoExportConfig = { ...DEFAULT_VIDEO_EXPORT_CONFIG };
  private codecInfo = selectSupportedCodec();
  private savedAudioSettings: AudioSettings | null = null;
  private lastDurationSec = 0;
  private lastDriftMs = 0;
  private restoreViewportCb?: () => void;

  public getConfig(): VideoExportConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<VideoExportConfig>) {
    this.config = { ...this.config, ...patch };
  }

  public isRecording(): boolean {
    return Boolean(this.recorder && this.recorder.state === 'recording');
  }

  public getStatus(director?: AudioDirector | null): VideoExportStatus {
    const rec = this.isRecording();
    let driftMs = this.lastDriftMs;
    let durSec = this.lastDurationSec;
    if (rec) {
      const wallElapsedMs = performance.now() - this.startedWallMs;
      durSec = Math.round(wallElapsedMs / 1000);
      this.lastDurationSec = durSec;
      const ctx = director?.mixer.ctx;
      if (ctx && ctx.state === 'running') {
        const audioElapsedMs = (ctx.currentTime - this.startedAudioSec) * 1000;
        driftMs = Number((audioElapsedMs - wallElapsedMs).toFixed(1));
        this.lastDriftMs = driftMs;
      }
    }

    return {
      isRecording: rec,
      durationSec: durSec,
      avDriftMs: driftMs,
      codec: this.codecInfo.mimeType,
      videoTracks: this.combinedStream ? this.combinedStream.getVideoTracks().length : 0,
      audioTracks: this.combinedStream ? this.combinedStream.getAudioTracks().length : 0,
      resolutionLabel: RESOLUTION_DIMENSIONS[this.config.resolution].label,
      targetFps: this.config.fps,
      estimatedSizeMb: Number((this.byteCount / (1024 * 1024)).toFixed(2)),
    };
  }

  public startRecording(opts: {
    canvas: HTMLCanvasElement;
    director: AudioDirector;
    isSoftwareGl: boolean;
    onApplyRenderSize?: (w: number, h: number) => () => void;
    onFinished: (blob: Blob, filename: string, status: VideoExportStatus) => void;
    onError: (message: string) => void;
  }): boolean {
    if (this.isRecording()) return false;
    if (typeof opts.canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      opts.onError('Trình duyệt không hỗ trợ captureStream / MediaRecorder.');
      return false;
    }

    try {
      opts.director.unlock();
      // Apply requested export resolution when running on real GPU
      if (opts.onApplyRenderSize && !opts.isSoftwareGl) {
        const dim = RESOLUTION_DIMENSIONS[this.config.resolution];
        this.restoreViewportCb = opts.onApplyRenderSize(dim.w, dim.h);
      }

      // Apply requested audio mix isolation for the recording if configured
      this.savedAudioSettings = opts.director.getSettings();
      if (this.config.audioMode === 'sfx_music_only') {
        opts.director.updateSettings({ dialogueVolume: 0 });
      } else if (this.config.audioMode === 'voice_commentator_only') {
        opts.director.updateSettings({ musicVolume: 0, environmentVolume: 0, sfxVolume: 0.15, combatVolume: 0.15 });
      }

      const fps = opts.isSoftwareGl ? Math.min(30, this.config.fps) : this.config.fps;
      const videoStream = opts.canvas.captureStream(fps);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      if (this.config.audioMode !== 'silent') {
        const audioStream = opts.director.mixer.getCaptureStream();
        if (audioStream) {
          audioStream.getAudioTracks().forEach((t) => tracks.push(t));
        }
      }

      const combined = new MediaStream(tracks);
      this.combinedStream = combined;
      this.codecInfo = selectSupportedCodec();
      this.chunks = [];
      this.byteCount = 0;

      const bps = Math.max(2_000_000, Math.min(45_000_000, this.config.bitrateMbps * 1_000_000));
      const recorder = new MediaRecorder(combined, {
        mimeType: this.codecInfo.mimeType,
        videoBitsPerSecond: bps,
        audioBitsPerSecond: 192_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
          this.byteCount += ev.data.size;
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.codecInfo.mimeType });
        const finalStatus = this.getStatus(opts.director);
        this.chunks = [];

        if (this.combinedStream) {
          this.combinedStream.getVideoTracks().forEach((t) => t.stop());
          this.combinedStream = null;
        }
        if (this.savedAudioSettings) {
          opts.director.updateSettings(this.savedAudioSettings);
          this.savedAudioSettings = null;
        }
        if (this.restoreViewportCb) {
          this.restoreViewportCb();
          this.restoreViewportCb = undefined;
        }

        const filename = `omega-realm-${this.config.resolution}-${fps}fps-${Date.now()}.${this.codecInfo.ext}`;
        opts.onFinished(blob, filename, finalStatus);
      };

      this.startedWallMs = performance.now();
      this.startedAudioSec = opts.director.mixer.ctx?.currentTime ?? 0;
      this.lastDurationSec = 0;
      this.lastDriftMs = 0;

      // Sync marker ensures audio clock locks immediately with frame 0
      if (this.config.audioMode !== 'silent') {
        opts.director.mixer.emitSyncTestPulse();
      }

      recorder.start(250);
      this.recorder = recorder;
      return true;
    } catch (err) {
      opts.onError(err instanceof Error ? err.message : 'Lỗi khởi tạo bộ ghi hình đồng bộ.');
      return false;
    }
  }

  public stopRecording() {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
    this.recorder = null;
  }

  public async runAvSyncProbe(
    canvas: HTMLCanvasElement | null,
    director: AudioDirector,
  ): Promise<AvSyncProbeReport> {
    const codec = selectSupportedCodec();
    const notes: string[] = [];

    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return {
        probeTimestampIso: new Date().toISOString(),
        hasVideoTrack: false,
        hasAudioTrack: false,
        audioContextState: director.mixer.ctx?.state || 'unavailable',
        sampleRate: director.mixer.ctx?.sampleRate || 44100,
        baseLatencyMs: 0,
        measuredDriftMs: 0,
        frameJitterMs: 0,
        codecSelected: codec.mimeType,
        status: 'UNSUPPORTED',
        notes: ['Canvas captureStream hoặc MediaRecorder không khả dụng trong môi trường hiện tại.'],
      };
    }

    director.unlock();
    const audioStream = director.mixer.getCaptureStream();
    const vStream = canvas.captureStream(30);
    const hasVideoTrack = vStream.getVideoTracks().length > 0;
    const hasAudioTrack = Boolean(audioStream && audioStream.getAudioTracks().length > 0);

    const ctx = director.mixer.ctx;
    const baseLatencyMs = ctx && typeof ctx.baseLatency === 'number' ? Number((ctx.baseLatency * 1000).toFixed(2)) : 0;

    // Timed 150ms drift measurement between WebAudio hardware clock and monotonic performance.now()
    const a0 = ctx ? ctx.currentTime : 0;
    const w0 = performance.now();
    const pulseAt = director.mixer.emitSyncTestPulse();
    if (pulseAt > 0) notes.push(`Đã phát xung đồng bộ 1kHz tại audioTime=${pulseAt.toFixed(3)}s.`);

    const frameTs: number[] = [];
    await new Promise<void>((resolve) => {
      let count = 0;
      const step = (ts: number) => {
        frameTs.push(ts);
        count++;
        if (count >= 8 || performance.now() - w0 >= 180) {
          resolve();
        } else {
          requestAnimationFrame(step);
        }
      };
      requestAnimationFrame(step);
    });

    const w1 = performance.now();
    const a1 = ctx ? ctx.currentTime : 0;
    const wallDeltaMs = w1 - w0;
    const audioDeltaMs = ctx && ctx.state === 'running' ? (a1 - a0) * 1000 : wallDeltaMs;
    const measuredDriftMs = Number(Math.abs(audioDeltaMs - wallDeltaMs).toFixed(2));

    let maxJitter = 0;
    for (let i = 1; i < frameTs.length; i++) {
      const gap = frameTs[i] - frameTs[i - 1];
      maxJitter = Math.max(maxJitter, Math.abs(gap - 16.67));
    }

    vStream.getTracks().forEach((t) => t.stop());

    if (!hasAudioTrack) notes.push('Chưa kích hoạt audio track (hãy chạm/click bật WebAudio trước khi quay).');
    if (hasVideoTrack && hasAudioTrack) {
      notes.push('Cả VideoTrack (WebGL Canvas) và AudioTrack (AudioMixer Master Limiter) đều sẵn sàng chung 1 MediaStream.');
    }

    const status: AvSyncProbeReport['status'] =
      !hasVideoTrack ? 'UNSUPPORTED' : hasAudioTrack && measuredDriftMs < 45 ? 'SYNC_OK' : 'WARNING';

    return {
      probeTimestampIso: new Date().toISOString(),
      hasVideoTrack,
      hasAudioTrack,
      audioContextState: ctx?.state || 'suspended',
      sampleRate: ctx?.sampleRate || 44100,
      baseLatencyMs,
      measuredDriftMs,
      frameJitterMs: Number(maxJitter.toFixed(2)),
      codecSelected: codec.mimeType,
      status,
      notes,
    };
  }

  public dispose() {
    this.stopRecording();
    if (this.combinedStream) {
      this.combinedStream.getVideoTracks().forEach((t) => t.stop());
      this.combinedStream = null;
    }
  }
}
