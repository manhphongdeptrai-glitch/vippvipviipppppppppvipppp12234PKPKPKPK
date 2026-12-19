import { ArrayBufferTarget as Mp4ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import { AudioDirector } from './AudioDirector';
import { AudioSettings } from './AudioTypes';
import {
  DecodedTtsSegment,
  DEFAULT_OFFLINE_TTS_CONFIG,
  OfflineTtsConfig,
  previewDecodedSegmentsInSpeaker,
  scheduleTtsWithAutoDucking,
  synthesizeTtsSegmentsOffline,
  TtsSynthesisResult,
} from './OfflineTtsMixer';

export type VideoResolutionPreset = '720p' | '1080p' | '1440p' | '4k' | '8k';
export type VideoFpsPreset = 30 | 60 | 120 | 144 | 240 | 250;
export type VideoAudioSourceMode = 'full_mix' | 'sfx_music_only' | 'voice_commentator_only' | 'silent';
export type VideoCodecFamily = 'auto' | 'avc' | 'hevc' | 'av1' | 'vp9';
export type VideoContainerFormat = 'mp4' | 'webm';
export type VideoExportMode = 'offline_webcodecs' | 'mediarecorder_fallback';

export interface VideoExportConfig {
  resolution: VideoResolutionPreset;
  fps: VideoFpsPreset;
  bitrateMbps: number;
  audioMode: VideoAudioSourceMode;
  codec: VideoCodecFamily;
  container: VideoContainerFormat;
  exportMode: VideoExportMode;
  clipDurationSec: number;
  includeHud: boolean;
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
  modeUsed: VideoExportMode;
  progressPct: number;
  framesEncoded: number;
  totalFrames: number;
  phaseLabel: string;
  webCodecsSupported: boolean;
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

export interface OfflineAudioCue {
  timeSec: number;
  kind: 'hit' | 'crit' | 'skill' | 'boss';
  intensity: number;
}

export interface OfflineHudFloatingCallout {
  nx: number;
  ny: number;
  text: string;
  color: string;
  ageNorm: number;
}

export interface OfflineHudFrameData {
  clipTimeSec: number;
  targetFps: number;
  heroName: string;
  heroClass: string;
  evolutionTier: number;
  rankName: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attackPower: number;
  mapName: string;
  biomeLabel: string;
  aliveTeamA: number;
  aliveTeamB: number;
  invasionWave: number;
  aliveMonsters: number;
  activeSkillName: string;
  bossName?: string;
  bossPhase?: number;
  bossHp?: number;
  bossMaxHp?: number;
  targetName?: string;
  targetHp?: number;
  targetMaxHp?: number;
  targetKind?: 'boss' | 'monster' | 'rival';
  playerPos: { x: number; z: number };
  camYaw: number;
  radarDots: Array<{ x: number; z: number; kind: 'ally' | 'rival' | 'monster' | 'boss' }>;
  floatingCallouts: OfflineHudFloatingCallout[];
}

export interface OfflineExportCallbacks {
  canvas: HTMLCanvasElement;
  director: AudioDirector;
  isSoftwareGl: boolean;
  onApplyRenderSize?: (w: number, h: number) => () => void;
  prepareOfflineFramePipeline?: (
    w: number,
    h: number,
  ) => {
    stepAndRenderFrame: (fixedDt: number, simTimeSec: number, frameIdx: number) => OfflineHudFrameData | null;
    drainAudioCues: () => OfflineAudioCue[];
    restorePipeline: () => void;
  };
  onProgress?: (status: VideoExportStatus) => void;
  onFinished: (blob: Blob, filename: string, status: VideoExportStatus) => void;
  onError: (message: string) => void;
}

export const DEFAULT_VIDEO_EXPORT_CONFIG: VideoExportConfig = {
  resolution: '1080p',
  fps: 60,
  bitrateMbps: 24,
  audioMode: 'full_mix',
  codec: 'auto',
  container: 'mp4',
  exportMode: 'offline_webcodecs',
  clipDurationSec: 10,
  includeHud: true,
};

export const RESOLUTION_DIMENSIONS: Record<VideoResolutionPreset, { w: number; h: number; label: string }> = {
  '720p': { w: 1280, h: 720, label: '1280×720 (HD)' },
  '1080p': { w: 1920, h: 1080, label: '1920×1080 (Full HD)' },
  '1440p': { w: 2560, h: 1440, label: '2560×1440 (2K QHD)' },
  '4k': { w: 3840, h: 2160, label: '3840×2160 (4K UHD)' },
  '8k': { w: 7680, h: 4320, label: '7680×4320 (8K UHD)' },
};

const CODEC_PRIORITY_MEDIA_RECORDER = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
];

export function selectSupportedCodec(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  for (const c of CODEC_PRIORITY_MEDIA_RECORDER) {
    try {
      if (MediaRecorder.isTypeSupported(c)) {
        return { mimeType: c, ext: c.startsWith('video/mp4') ? 'mp4' : 'webm' };
      }
    } catch {
      // Ignore probe failure
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { VideoEncoder?: unknown }).VideoEncoder === 'function' &&
    typeof (globalThis as { VideoFrame?: unknown }).VideoFrame === 'function'
  );
}

interface ResolvedWebCodecsVideo {
  family: Exclude<VideoCodecFamily, 'auto'>;
  codecString: string;
  muxerCodecMp4: 'avc' | 'hevc' | 'av1' | 'vp9';
  muxerCodecWebm: 'V_VP9' | 'V_AV1';
  container: VideoContainerFormat;
  hardwareAcceleration: HardwareAcceleration;
  avcFormat?: 'avc' | 'annexb';
}

const WEBCODECS_CANDIDATES: Record<Exclude<VideoCodecFamily, 'auto'>, string[]> = {
  avc: ['avc1.64003E', 'avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.4D402A', 'avc1.42E01E'],
  hevc: ['hvc1.1.6.L183.B0', 'hev1.1.6.L153.B0', 'hvc1.1.6.L150.90', 'hvc1.1.6.L123.B0'],
  av1: ['av01.0.16M.08', 'av01.0.12M.08', 'av01.0.09M.08', 'av01.0.05M.08'],
  vp9: ['vp09.00.61.08', 'vp09.00.51.08', 'vp09.00.41.08', 'vp09.00.31.08'],
};

async function resolveBestWebCodecsVideo(
  width: number,
  height: number,
  fps: number,
  bitrateBps: number,
  prefCodec: VideoCodecFamily,
  prefContainer: VideoContainerFormat,
): Promise<ResolvedWebCodecsVideo | null> {
  if (!isWebCodecsSupported()) return null;

  const order: Array<Exclude<VideoCodecFamily, 'auto'>> =
    prefCodec === 'auto'
      ? prefContainer === 'webm'
        ? ['vp9', 'av1', 'avc', 'hevc']
        : ['avc', 'hevc', 'av1', 'vp9']
      : [prefCodec, ...(['avc', 'hevc', 'av1', 'vp9'] as const).filter((c) => c !== prefCodec)];

  const accelOrder: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];

  for (const family of order) {
    // WebM muxer only accepts VP9 or AV1; if user wants AVC/HEVC, switch container cleanly to MP4
    const targetContainer: VideoContainerFormat =
      prefContainer === 'webm' && (family === 'avc' || family === 'hevc') ? 'mp4' : prefContainer;

    for (const accel of accelOrder) {
      for (const codecString of WEBCODECS_CANDIDATES[family]) {
        const cfg: VideoEncoderConfig = {
          codec: codecString,
          width,
          height,
          bitrate: bitrateBps,
          framerate: fps,
          hardwareAcceleration: accel,
          latencyMode: 'quality',
        };
        if (family === 'avc') {
          cfg.avc = { format: 'avc' };
        }
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res.supported) {
            return {
              family,
              codecString,
              muxerCodecMp4: family,
              muxerCodecWebm: family === 'av1' ? 'V_AV1' : 'V_VP9',
              container: targetContainer,
              hardwareAcceleration: accel,
              avcFormat: family === 'avc' ? 'avc' : undefined,
            };
          }
        } catch {
          // Try next codec profile
        }
      }
    }
  }
  return null;
}

async function resolveSupportedAudioCodec(container: VideoContainerFormat): Promise<{
  codecString: string;
  muxerCodecMp4: 'aac';
  muxerCodecWebm: 'A_OPUS';
} | null> {
  if (typeof globalThis === 'undefined' || typeof (globalThis as { AudioEncoder?: unknown }).AudioEncoder !== 'function') {
    return null;
  }
  // Never put Opus inside MP4 — QuickTime, Windows Media Player, iOS & Android silently mute it.
  // Require true AAC (mp4a.40.2) for MP4, and Opus for WebM.
  const tryCodecs =
    container === 'mp4'
      ? [{ codecString: 'mp4a.40.2', muxerCodecMp4: 'aac' as const, muxerCodecWebm: 'A_OPUS' as const }]
      : [{ codecString: 'opus', muxerCodecMp4: 'aac' as const, muxerCodecWebm: 'A_OPUS' as const }];

  for (const item of tryCodecs) {
    try {
      const res = await AudioEncoder.isConfigSupported({
        codec: item.codecString,
        sampleRate: 48000,
        numberOfChannels: 2,
        bitrate: 192_000,
      });
      if (res.supported) return item;
    } catch {
      // Try next audio codec
    }
  }
  return null;
}

function formatCompactVi(v: number): string {
  const n = Math.round(v);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function formatClockTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export class VideoExportEngine {
  private recorder: MediaRecorder | null = null;
  private combinedStream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private byteCount = 0;
  private startedWallMs = 0;
  private startedAudioSec = 0;
  private config: VideoExportConfig = { ...DEFAULT_VIDEO_EXPORT_CONFIG };
  private ttsConfig: OfflineTtsConfig = { ...DEFAULT_OFFLINE_TTS_CONFIG };
  private codecInfo = selectSupportedCodec();
  private savedAudioSettings: AudioSettings | null = null;
  private lastDurationSec = 0;
  private lastDriftMs = 0;
  private restoreViewportCb?: () => void;

  // Offline WebGL + Canvas 2D + WebCodecs export state
  private offlineCanvas: HTMLCanvasElement | null = null;
  private offlineCtx: CanvasRenderingContext2D | null = null;
  private offlineActive = false;
  private offlineStopRequested = false;
  private offlineFramesDone = 0;
  private offlineFramesTotal = 0;
  private offlineCodecLabel = '';
  private offlinePhaseLabel = 'Sẵn sàng';
  private activeModeUsed: VideoExportMode = 'offline_webcodecs';
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;

  public getConfig(): VideoExportConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<VideoExportConfig>) {
    this.config = { ...this.config, ...patch };
  }

  public getTtsConfig(): OfflineTtsConfig {
    return { ...this.ttsConfig };
  }

  public updateTtsConfig(patch: Partial<OfflineTtsConfig>) {
    this.ttsConfig = { ...this.ttsConfig, ...patch };
  }

  public async previewTtsVoice(): Promise<TtsSynthesisResult> {
    const res = await synthesizeTtsSegmentsOffline(this.ttsConfig);
    await previewDecodedSegmentsInSpeaker(res.segments);
    return res;
  }

  public isRecording(): boolean {
    return this.offlineActive || Boolean(this.recorder && this.recorder.state === 'recording');
  }

  public getStatus(director?: AudioDirector | null): VideoExportStatus {
    const rec = this.isRecording();
    let driftMs = this.lastDriftMs;
    let durSec = this.lastDurationSec;

    if (this.offlineActive) {
      durSec = Number((this.offlineFramesDone / Math.max(1, this.config.fps)).toFixed(1));
      driftMs = 0;
    } else if (rec) {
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

    const totalFrames = this.offlineActive
      ? this.offlineFramesTotal
      : Math.max(1, Math.round(this.config.clipDurationSec * this.config.fps));
    const progressPct = this.offlineActive
      ? Math.min(100, Math.round((this.offlineFramesDone / Math.max(1, totalFrames)) * 100))
      : 0;

    return {
      isRecording: rec,
      durationSec: durSec,
      avDriftMs: driftMs,
      codec: this.offlineActive && this.offlineCodecLabel ? this.offlineCodecLabel : this.codecInfo.mimeType,
      videoTracks: this.offlineActive ? 1 : this.combinedStream ? this.combinedStream.getVideoTracks().length : 0,
      audioTracks: this.offlineActive
        ? this.config.audioMode !== 'silent' || this.ttsConfig.enabled
          ? 1
          : 0
        : this.combinedStream
          ? this.combinedStream.getAudioTracks().length
          : 0,
      resolutionLabel: RESOLUTION_DIMENSIONS[this.config.resolution].label,
      targetFps: this.config.fps,
      estimatedSizeMb: Number((this.byteCount / (1024 * 1024)).toFixed(2)),
      modeUsed: this.offlineActive ? 'offline_webcodecs' : this.activeModeUsed,
      progressPct,
      framesEncoded: this.offlineFramesDone,
      totalFrames,
      phaseLabel: this.offlineActive ? this.offlinePhaseLabel : rec ? 'Đang quay MediaRecorder' : 'Sẵn sàng',
      webCodecsSupported: isWebCodecsSupported(),
    };
  }

  private getOrCreateCompositionCanvas(width: number, height: number): CanvasRenderingContext2D {
    if (!this.offlineCanvas) {
      this.offlineCanvas = document.createElement('canvas');
    }
    if (this.offlineCanvas.width !== width || this.offlineCanvas.height !== height) {
      this.offlineCanvas.width = width;
      this.offlineCanvas.height = height;
    }
    if (!this.offlineCtx) {
      this.offlineCtx = this.offlineCanvas.getContext('2d', { alpha: false, desynchronized: true });
    }
    if (!this.offlineCtx) {
      throw new Error('Không thể khởi tạo Canvas 2D cho kết xuất offline.');
    }
    return this.offlineCtx;
  }

  private drawOfflineHudOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    hud: OfflineHudFrameData,
    codecTag: string,
  ) {
    const s = h / 1080;
    const pad = Math.round(24 * s);

    // Subtle cinematic vignette top gradient for HUD readability
    const topGrad = ctx.createLinearGradient(0, 0, 0, 140 * s);
    topGrad.addColorStop(0, 'rgba(6, 9, 16, 0.62)');
    topGrad.addColorStop(1, 'rgba(6, 9, 16, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, w, 140 * s);

    // Floating combat damage numbers drawn crisply in Canvas 2D at exact target resolution
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < hud.floatingCallouts.length; i++) {
      const c = hud.floatingCallouts[i];
      const cx = c.nx * w;
      const cy = c.ny * h;
      if (cx < 20 || cx > w - 20 || cy < 20 || cy > h - 20) continue;
      const alpha = Math.max(0.15, 1 - c.ageNorm);
      ctx.globalAlpha = alpha;
      const fSize = Math.round((c.text.includes('!') || c.color === '#facc15' ? 30 : 23) * s);
      ctx.font = `900 ${fSize}px Inter, system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2, 4 * s);
      ctx.strokeStyle = 'rgba(0,0,0,0.88)';
      ctx.strokeText(c.text, cx, cy);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, cx, cy);
    }
    ctx.restore();

    // 1. Top-Left: Hero Plate (Name, Rank, HP, MP, ATK)
    const pBoxW = Math.round(370 * s);
    const pBoxH = Math.round(108 * s);
    ctx.save();
    ctx.fillStyle = 'rgba(13, 10, 8, 0.78)';
    ctx.strokeStyle = 'rgba(205, 164, 94, 0.72)';
    ctx.lineWidth = Math.max(1.5, 2 * s);
    ctx.beginPath();
    ctx.roundRect(pad, pad, pBoxW, pBoxH, 10 * s);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8e6b4';
    ctx.font = `700 ${Math.round(17 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(`${hud.heroName} · Bậc ${hud.evolutionTier}`, pad + 14 * s, pad + 26 * s);

    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 ${Math.round(12.5 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(
      `Lv.${hud.level} · ${hud.rankName} · ATK ${formatCompactVi(hud.attackPower)}`,
      pad + 14 * s,
      pad + 45 * s,
    );

    // Hero HP Bar
    const barX = pad + 14 * s;
    const barW = pBoxW - 28 * s;
    const hpY = pad + 56 * s;
    const hpH = 16 * s;
    const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(barX, hpY, barW, hpH);
    const hpGrad = ctx.createLinearGradient(barX, hpY, barX + barW, hpY);
    hpGrad.addColorStop(0, '#dc2626');
    hpGrad.addColorStop(1, '#22c55e');
    ctx.fillStyle = hpGrad;
    ctx.fillRect(barX, hpY, barW * hpRatio, hpH);

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(11.5 * s)}px monospace`;
    ctx.fillText(`${formatCompactVi(hud.hp)} / ${formatCompactVi(hud.maxHp)} HP`, barX + 6 * s, hpY + 12.5 * s);

    // Hero MP Bar
    const mpY = hpY + 21 * s;
    const mpH = 10 * s;
    const mpRatio = Math.max(0, Math.min(1, hud.mp / Math.max(1, hud.maxMp)));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(barX, mpY, barW, mpH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, mpY, barW * mpRatio, mpH);

    // 2. Top-Center: Match Stats & Boss / Target Plate
    const cBoxW = Math.round(520 * s);
    const cBoxH = Math.round((hud.bossName || hud.targetName ? 106 : 56) * s);
    const cx0 = Math.round((w - cBoxW) * 0.5);
    ctx.fillStyle = 'rgba(12, 11, 14, 0.78)';
    ctx.strokeStyle = 'rgba(205, 164, 94, 0.65)';
    ctx.beginPath();
    ctx.roundRect(cx0, pad, cBoxW, cBoxH, 10 * s);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3d58a';
    ctx.font = `700 ${Math.round(15 * s)}px Inter, system-ui, sans-serif`;
    ctx.fillText(
      `${hud.mapName} (${hud.biomeLabel}) · Phe A ${hud.aliveTeamA} vs ${hud.aliveTeamB} Phe B · Đợt Quái #${hud.invasionWave}`,
      w * 0.5,
      pad + 22 * s,
    );

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 ${Math.round(12.5 * s)}px monospace`;
    ctx.fillText(
      `${formatClockTime(hud.clipTimeSec)} · ${hud.targetFps} FPS · ${w}×${h} · ${codecTag}`,
      w * 0.5,
      pad + 42 * s,
    );

    const focusBarName = hud.bossName || hud.targetName;
    const focusBarHp = hud.bossName ? hud.bossHp ?? 0 : hud.targetHp ?? 0;
    const focusBarMaxHp = hud.bossName ? hud.bossMaxHp ?? 1 : hud.targetMaxHp ?? 1;
    if (focusBarName) {
      const bX = cx0 + 18 * s;
      const bW = cBoxW - 36 * s;
      const bY = pad + 56 * s;
      const bH = 18 * s;
      const bRatio = Math.max(0, Math.min(1, focusBarHp / Math.max(1, focusBarMaxHp)));
      ctx.fillStyle = '#fca5a5';
      ctx.font = `700 ${Math.round(13 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(
        hud.bossName
          ? `${hud.bossName}${hud.bossPhase ? ` · Phase ${hud.bossPhase}` : ''}`
          : focusBarName,
        w * 0.5,
        bY - 3 * s,
      );
      ctx.fillStyle = 'rgba(30, 14, 18, 0.92)';
      ctx.fillRect(bX, bY + 3 * s, bW, bH);
      ctx.fillStyle = hud.bossName ? '#e11d48' : '#f97316';
      ctx.fillRect(bX, bY + 3 * s, bW * bRatio, bH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(11.5 * s)}px monospace`;
      ctx.fillText(`${formatCompactVi(focusBarHp)} / ${formatCompactVi(focusBarMaxHp)}`, w * 0.5, bY + 16 * s);
    }

    // 3. Top-Right: Radar Minimap
    const rSize = Math.round(156 * s);
    const rCenterX = w - pad - rSize * 0.5;
    const rCenterY = pad + rSize * 0.5;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.82)';
    ctx.strokeStyle = 'rgba(205, 164, 94, 0.72)';
    ctx.beginPath();
    ctx.arc(rCenterX, rCenterY, rSize * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const mapSpan = 950;
    for (let i = 0; i < hud.radarDots.length; i++) {
      const d = hud.radarDots[i];
      const rx = ((d.x - hud.playerPos.x) / mapSpan) * (rSize * 0.45);
      const rz = ((d.z - hud.playerPos.z) / mapSpan) * (rSize * 0.45);
      if (rx * rx + rz * rz > (rSize * 0.44) ** 2) continue;
      ctx.fillStyle =
        d.kind === 'boss' ? '#f43f5e' : d.kind === 'monster' ? '#f59e0b' : d.kind === 'ally' ? '#38bdf8' : '#ef4444';
      ctx.beginPath();
      ctx.arc(rCenterX + rx, rCenterY + rz, d.kind === 'boss' ? 4.2 * s : 2.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(rCenterX, rCenterY, 3.6 * s, 0, Math.PI * 2);
    ctx.fill();

    // Bottom Skill Strip Indicator
    if (hud.activeSkillName) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(13, 10, 8, 0.75)';
      const badgeW = Math.round(340 * s);
      const badgeH = Math.round(34 * s);
      ctx.beginPath();
      ctx.roundRect((w - badgeW) * 0.5, h - pad - badgeH, badgeW, badgeH, 8 * s);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.font = `700 ${Math.round(14 * s)}px Inter, system-ui, sans-serif`;
      ctx.fillText(`Tuyệt Kỹ: ${hud.activeSkillName}`, w * 0.5, h - pad - 11 * s);
    }

    ctx.restore();
  }

  private async renderSynchronizedOfflineAudio(
    durationSec: number,
    cues: OfflineAudioCue[],
    director: AudioDirector,
    audioMode: VideoAudioSourceMode,
    ttsSegments: DecodedTtsSegment[] = [],
  ): Promise<AudioBuffer | null> {
    const hasTts = ttsSegments.length > 0;
    if ((audioMode === 'silent' && !hasTts) || durationSec <= 0.05) return null;
    if (typeof OfflineAudioContext === 'undefined') return null;

    const sampleRate = 48000;
    const totalSamples = Math.max(1024, Math.ceil(durationSec * sampleRate));
    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
    const settings = director.getSettings();

    // Limiter / Compressor at master output so mixed Music + SFX + TTS stays clean without clipping
    const compressor = offlineCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, 0);
    compressor.knee.setValueAtTime(16, 0);
    compressor.ratio.setValueAtTime(3.5, 0);
    compressor.attack.setValueAtTime(0.005, 0);
    compressor.release.setValueAtTime(0.18, 0);
    compressor.connect(offlineCtx.destination);

    const master = offlineCtx.createGain();
    master.gain.value = Math.min(0.95, Math.max(0.2, settings.masterVolume));
    master.connect(compressor);

    const musicBus = offlineCtx.createGain();
    musicBus.gain.setValueAtTime(1.0, 0);
    musicBus.connect(master);

    const sfxBus = offlineCtx.createGain();
    sfxBus.gain.setValueAtTime(1.0, 0);
    sfxBus.connect(master);

    const voiceBus = offlineCtx.createGain();
    voiceBus.gain.setValueAtTime(Math.max(0.4, Math.min(2.2, this.ttsConfig.voiceGain)), 0);
    voiceBus.connect(master);

    // Pre-generate a short broadband noise buffer for visceral impact cracks & percussion
    const noiseLen = Math.floor(sampleRate * 0.32);
    const noiseBuf = offlineCtx.createBuffer(1, noiseLen, sampleRate);
    const noiseData = noiseBuf.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < noiseLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      noiseData[i] = (seed / 0xffffffff) * 2 - 1;
    }

    // 1. Punchy 120 BPM War Kick + Rolling Sub-Bass + Heroic Pad Bed (ducked automatically during TTS)
    if (audioMode === 'full_mix' || audioMode === 'sfx_music_only') {
      const musicLevel = offlineCtx.createGain();
      musicLevel.gain.value = Math.max(0.14, settings.musicVolume * 0.52);
      musicLevel.connect(musicBus);

      // Subtle dark harmonic drone bed underneath the drums
      const padGain = offlineCtx.createGain();
      padGain.gain.value = 0.22;
      const padFilter = offlineCtx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(520, 0);
      padGain.connect(padFilter).connect(musicLevel);

      const chordFreqs = [73.42, 110.0, 146.83]; // D2 / A2 / D3
      for (const f of chordFreqs) {
        const osc = offlineCtx.createOscillator();
        osc.type = f < 120 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(f, 0);
        osc.connect(padGain);
        osc.start(0);
        osc.stop(durationSec);
      }

      // 120 BPM War Kick every 0.5s + rolling D-minor bass pulse on offbeats
      const beatSec = 0.5;
      const bassNotes = [36.71, 36.71, 43.65, 41.2]; // D1, D1, F1, E1
      let beatIdx = 0;
      for (let t = 0; t < durationSec - 0.04; t += beatSec) {
        // War Kick body
        const kOsc = offlineCtx.createOscillator();
        const kGain = offlineCtx.createGain();
        kOsc.type = 'sine';
        kOsc.frequency.setValueAtTime(132, t);
        kOsc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
        kGain.gain.setValueAtTime(0.0001, t);
        kGain.gain.linearRampToValueAtTime(0.82, t + 0.005);
        kGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        kOsc.connect(kGain).connect(musicLevel);
        kOsc.start(t);
        kOsc.stop(Math.min(durationSec, t + 0.28));

        // Kick beater click transient
        const kNoise = offlineCtx.createBufferSource();
        kNoise.buffer = noiseBuf;
        const kHp = offlineCtx.createBiquadFilter();
        kHp.type = 'bandpass';
        kHp.frequency.setValueAtTime(1600, t);
        kHp.Q.setValueAtTime(1.1, t);
        const kNg = offlineCtx.createGain();
        kNg.gain.setValueAtTime(0.28, t);
        kNg.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
        kNoise.connect(kHp).connect(kNg).connect(musicLevel);
        kNoise.start(t);
        kNoise.stop(Math.min(durationSec, t + 0.038));

        // Offbeat rolling bass stab (+0.25s)
        const bt = t + beatSec * 0.5;
        if (bt < durationSec - 0.04) {
          const bOsc = offlineCtx.createOscillator();
          const bFilter = offlineCtx.createBiquadFilter();
          const bGain = offlineCtx.createGain();
          bOsc.type = 'sawtooth';
          bOsc.frequency.setValueAtTime(bassNotes[Math.floor(beatIdx / 2) % bassNotes.length], bt);
          bFilter.type = 'lowpass';
          bFilter.frequency.setValueAtTime(460, bt);
          bFilter.frequency.exponentialRampToValueAtTime(110, bt + 0.2);
          bGain.gain.setValueAtTime(0.0001, bt);
          bGain.gain.linearRampToValueAtTime(0.46, bt + 0.012);
          bGain.gain.exponentialRampToValueAtTime(0.0001, bt + 0.23);
          bOsc.connect(bFilter).connect(bGain).connect(musicLevel);
          bOsc.start(bt);
          bOsc.stop(Math.min(durationSec, bt + 0.24));
        }

        // Accent war clap/snare on beats 2 & 4
        if (beatIdx % 2 === 1) {
          const sSrc = offlineCtx.createBufferSource();
          sSrc.buffer = noiseBuf;
          const sBp = offlineCtx.createBiquadFilter();
          sBp.type = 'bandpass';
          sBp.frequency.setValueAtTime(1150, t);
          sBp.Q.setValueAtTime(0.8, t);
          const sGain = offlineCtx.createGain();
          sGain.gain.setValueAtTime(0.24, t);
          sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
          sSrc.connect(sBp).connect(sGain).connect(musicLevel);
          sSrc.start(t);
          sSrc.stop(Math.min(durationSec, t + 0.12));
        }
        beatIdx++;
      }
    }

    // 2. Frame-accurate multi-layer combat impacts (sub punch + noise crack + metallic shimmer)
    if (audioMode !== 'silent') {
      const sfxLevel =
        audioMode === 'voice_commentator_only'
          ? 0.28
          : Math.max(0.28, settings.sfxVolume * settings.combatVolume);

      const limitedCues = cues.slice(0, 600);
      for (let i = 0; i < limitedCues.length; i++) {
        const cue = limitedCues[i];
        if (cue.timeSec < 0 || cue.timeSec >= durationSec - 0.02) continue;

        const t0 = cue.timeSec;
        const isBoss = cue.kind === 'boss';
        const isCrit = cue.kind === 'crit';
        const isSkill = cue.kind === 'skill';
        const dur = isBoss ? 0.34 : isCrit ? 0.2 : isSkill ? 0.16 : 0.11;
        const amp = Math.min(0.75, sfxLevel * cue.intensity * (isBoss ? 0.92 : isCrit ? 0.72 : isSkill ? 0.58 : 0.48));

        // Sub-bass body thump
        const osc = offlineCtx.createOscillator();
        const g = offlineCtx.createGain();
        osc.type = isBoss ? 'sawtooth' : 'sine';
        const startFreq = isBoss ? 115 : isCrit ? 195 : isSkill ? 280 : 158;
        const endFreq = isBoss ? 28 : isCrit ? 42 : 52;
        osc.frequency.setValueAtTime(startFreq, t0);
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(amp, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        const bodyFilter = offlineCtx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(isBoss ? 480 : 900, t0);
        osc.connect(bodyFilter).connect(g).connect(sfxBus);
        osc.start(t0);
        osc.stop(Math.min(durationSec, t0 + dur + 0.02));

        // Crunch / blade noise crack layer (prevents hollow stick sound)
        const nSrc = offlineCtx.createBufferSource();
        nSrc.buffer = noiseBuf;
        const nFilter = offlineCtx.createBiquadFilter();
        nFilter.type = isCrit || isSkill ? 'bandpass' : 'lowpass';
        nFilter.frequency.setValueAtTime(isBoss ? 780 : isCrit ? 2200 : isSkill ? 3100 : 1450, t0);
        if (isCrit || isSkill) nFilter.Q.setValueAtTime(0.95, t0);
        const nGain = offlineCtx.createGain();
        const nDur = isBoss ? 0.24 : isCrit ? 0.12 : 0.075;
        nGain.gain.setValueAtTime(amp * (isBoss ? 0.72 : 0.56), t0);
        nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + nDur);
        nSrc.connect(nFilter).connect(nGain).connect(sfxBus);
        nSrc.start(t0);
        nSrc.stop(Math.min(durationSec, t0 + nDur + 0.01));

        // Crisp steel ring accent for crit/skill impacts
        if (isCrit || isSkill) {
          const ring = offlineCtx.createOscillator();
          const rg = offlineCtx.createGain();
          ring.type = 'triangle';
          ring.frequency.setValueAtTime(isCrit ? 1840 : 1320, t0);
          ring.frequency.exponentialRampToValueAtTime(isCrit ? 980 : 720, t0 + 0.14);
          rg.gain.setValueAtTime(amp * 0.26, t0);
          rg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
          ring.connect(rg).connect(sfxBus);
          ring.start(t0);
          ring.stop(Math.min(durationSec, t0 + 0.16));
        }
      }
    }

    // 3. Direct TTS Speech Buffers + Automatic Music/SFX Ducking aligned to video duration
    if (hasTts) {
      scheduleTtsWithAutoDucking(
        offlineCtx,
        durationSec,
        musicBus,
        sfxBus,
        voiceBus,
        ttsSegments,
        this.ttsConfig,
      );
    }

    return offlineCtx.startRendering();
  }

  public startRecording(opts: OfflineExportCallbacks): boolean {
    if (this.isRecording()) return false;

    // Choose Offline WebGL + Canvas 2D + WebCodecs (mp4-muxer/webm-muxer), falling back cleanly to MediaRecorder
    if (this.config.exportMode === 'offline_webcodecs' && isWebCodecsSupported() && opts.prepareOfflineFramePipeline) {
      void this.runOfflineWebCodecsExport(opts);
      return true;
    }

    this.activeModeUsed = 'mediarecorder_fallback';
    return this.startMediaRecorderFallback(opts);
  }

  private async runOfflineWebCodecsExport(opts: OfflineExportCallbacks) {
    const dim = RESOLUTION_DIMENSIONS[this.config.resolution];
    const fps = this.config.fps;
    const bitrateBps = Math.max(4_000_000, Math.min(180_000_000, this.config.bitrateMbps * 1_000_000));
    const totalFrames = Math.max(1, Math.round(this.config.clipDurationSec * fps));

    this.offlineActive = true;
    this.offlineStopRequested = false;
    this.offlineFramesDone = 0;
    this.offlineFramesTotal = totalFrames;
    this.byteCount = 0;
    this.activeModeUsed = 'offline_webcodecs';
    this.offlinePhaseLabel = 'Đang kiểm tra phần cứng WebCodecs...';
    opts.onProgress?.(this.getStatus(opts.director));

    const resolvedVideo = await resolveBestWebCodecsVideo(
      dim.w,
      dim.h,
      fps,
      bitrateBps,
      this.config.codec,
      this.config.container,
    );

    if (!resolvedVideo) {
      // Automatic clean fallback to MediaRecorder when hardware WebCodecs config is unsupported
      this.offlineActive = false;
      this.activeModeUsed = 'mediarecorder_fallback';
      const ok = this.startMediaRecorderFallback(opts);
      if (!ok) {
        opts.onError('Trình duyệt không hỗ trợ cấu hình WebCodecs hoặc MediaRecorder khả dụng.');
      }
      return;
    }

    // 0. Synthesize & decode direct TTS audio bytes into memory before stepping frames
    let ttsSegments: DecodedTtsSegment[] = [];
    if (this.ttsConfig.enabled && this.ttsConfig.scriptText.trim().length > 0) {
      this.offlinePhaseLabel = `Đang tổng hợp giọng đọc TTS (${this.ttsConfig.provider})...`;
      opts.onProgress?.(this.getStatus(opts.director));
      try {
        const ttsRes = await synthesizeTtsSegmentsOffline(this.ttsConfig, (done, total) => {
          this.offlinePhaseLabel = `Đang tổng hợp giọng đọc TTS (${done}/${total})...`;
          opts.onProgress?.(this.getStatus(opts.director));
        });
        ttsSegments = ttsRes.segments;
      } catch (ttsErr) {
        this.offlineActive = false;
        const msg = ttsErr instanceof Error ? ttsErr.message : 'Lỗi tổng hợp giọng đọc TTS.';
        opts.onProgress?.(this.getStatus(opts.director));
        opts.onError(msg);
        return;
      }
      if (this.offlineStopRequested) {
        this.offlineActive = false;
        opts.onProgress?.(this.getStatus(opts.director));
        opts.onError('Đã hủy quá trình xuất video offline.');
        return;
      }
    }

    let activeVideo = resolvedVideo;
    let useContainer: VideoContainerFormat = activeVideo.container;
    const wantsAudio = this.config.audioMode !== 'silent' || ttsSegments.length > 0;
    let resolvedAudio = wantsAudio ? await resolveSupportedAudioCodec(useContainer) : null;

    // Never silently export a video-only file when audio was requested.
    // If MP4 AAC encoding is unavailable on this browser (common on Chromium/Linux),
    // automatically switch container to WebM with VP9/AV1 + Opus so audio ALWAYS works.
    if (wantsAudio && !resolvedAudio && useContainer === 'mp4') {
      const webmAudio = await resolveSupportedAudioCodec('webm');
      if (webmAudio) {
        const webmVideo =
          activeVideo.family === 'vp9' || activeVideo.family === 'av1'
            ? { ...activeVideo, container: 'webm' as const }
            : await resolveBestWebCodecsVideo(dim.w, dim.h, fps, bitrateBps, 'vp9', 'webm');
        if (webmVideo && (webmVideo.family === 'vp9' || webmVideo.family === 'av1')) {
          activeVideo = { ...webmVideo, container: 'webm' };
          useContainer = 'webm';
          resolvedAudio = webmAudio;
          this.offlinePhaseLabel = 'Trình duyệt thiếu AAC cho MP4 — tự chuyển sang WebM + Opus để giữ nguyên âm thanh!';
          opts.onProgress?.(this.getStatus(opts.director));
        }
      }
    }

    if (wantsAudio && !resolvedAudio) {
      // Final safety net: fall back to MediaRecorder (which prefers WebM/Opus with full live audio mix + TTS)
      this.offlineActive = false;
      this.activeModeUsed = 'mediarecorder_fallback';
      const fallbackOk = this.startMediaRecorderFallback(opts);
      if (!fallbackOk) {
        opts.onError('Trình duyệt không hỗ trợ bộ mã hóa âm thanh cho video xuất offline.');
      }
      return;
    }

    this.offlineCodecLabel = `${activeVideo.codecString}${resolvedAudio ? ` + ${resolvedAudio.codecString}` : ''} (${activeVideo.hardwareAcceleration === 'prefer-hardware' ? 'HW' : 'SW'})`;
    let pipelineSession: ReturnType<NonNullable<OfflineExportCallbacks['prepareOfflineFramePipeline']>> | null = null;
    let videoEncoder: VideoEncoder | null = null;
    let audioEncoder: AudioEncoder | null = null;

    try {
      const compCtx = this.getOrCreateCompositionCanvas(dim.w, dim.h);
      const compCanvas = this.offlineCanvas!;
      pipelineSession = opts.prepareOfflineFramePipeline!(dim.w, dim.h);

      let finalizedBlob: Blob | null = null;
      const mp4Target = useContainer === 'mp4' ? new Mp4ArrayBufferTarget() : null;
      const webmTarget = useContainer === 'webm' ? new WebmArrayBufferTarget() : null;

      const mp4Muxer = mp4Target
        ? new Mp4Muxer({
            target: mp4Target,
            video: {
              codec: activeVideo.muxerCodecMp4,
              width: dim.w,
              height: dim.h,
              frameRate: fps,
            },
            audio: resolvedAudio
              ? {
                  codec: resolvedAudio.muxerCodecMp4,
                  numberOfChannels: 2,
                  sampleRate: 48000,
                }
              : undefined,
            fastStart: 'in-memory',
          })
        : null;

      const webmMuxer = webmTarget
        ? new WebmMuxer({
            target: webmTarget,
            video: {
              codec: activeVideo.muxerCodecWebm,
              width: dim.w,
              height: dim.h,
              frameRate: fps,
            },
            audio: resolvedAudio
              ? {
                  codec: resolvedAudio.muxerCodecWebm,
                  numberOfChannels: 2,
                  sampleRate: 48000,
                }
              : undefined,
          })
        : null;

      let encoderFailure: Error | null = null;

      videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          this.byteCount += chunk.byteLength;
          if (mp4Muxer) mp4Muxer.addVideoChunk(chunk, meta);
          else if (webmMuxer) webmMuxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderFailure = err instanceof Error ? err : new Error(String(err));
        },
      });

      const videoCfg: VideoEncoderConfig = {
        codec: activeVideo.codecString,
        width: dim.w,
        height: dim.h,
        bitrate: bitrateBps,
        framerate: fps,
        hardwareAcceleration: activeVideo.hardwareAcceleration,
        latencyMode: 'quality',
      };
      if (activeVideo.avcFormat) {
        videoCfg.avc = { format: activeVideo.avcFormat };
      }
      videoEncoder.configure(videoCfg);

      if (resolvedAudio) {
        audioEncoder = new AudioEncoder({
          output: (chunk, meta) => {
            this.byteCount += chunk.byteLength;
            if (mp4Muxer) mp4Muxer.addAudioChunk(chunk, meta);
            else if (webmMuxer) webmMuxer.addAudioChunk(chunk, meta);
          },
          error: (err) => {
            console.warn('[VideoExportEngine] AudioEncoder warning:', err);
          },
        });
        audioEncoder.configure({
          codec: resolvedAudio.codecString,
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 192_000,
        });
      }

      const fixedDt = 1 / fps;
      const frameDurationUs = Math.round(1_000_000 / fps);
      const keyFrameInterval = Math.max(30, Math.round(fps));
      this.offlinePhaseLabel = `Đang kết xuất Offline ${dim.label} @ ${fps} FPS...`;

      let renderedFrames = 0;
      for (let i = 0; i < totalFrames; i++) {
        if (this.offlineStopRequested || encoderFailure) break;

        while (videoEncoder.encodeQueueSize > 8 && !this.offlineStopRequested && !encoderFailure) {
          await new Promise<void>((r) => window.setTimeout(r, 4));
        }
        if (this.offlineStopRequested || encoderFailure) break;

        const simTimeSec = i * fixedDt;
        const hudData = pipelineSession.stepAndRenderFrame(fixedDt, simTimeSec, i);

        // 1. Blit rendered WebGL scene cleanly to target Canvas 2D resolution
        compCtx.drawImage(opts.canvas, 0, 0, dim.w, dim.h);

        // 2. Direct Canvas 2D HUD overlay at exact target resolution (no screen capture)
        if (this.config.includeHud && hudData) {
          this.drawOfflineHudOverlay(compCtx, dim.w, dim.h, hudData, activeVideo.family.toUpperCase());
        }

        // 3. Hardware WebCodecs encode with exact microsecond timestamp (silky even at 240–250 FPS)
        const timestampUs = Math.round((i * 1_000_000) / fps);
        const frame = new VideoFrame(compCanvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });
        videoEncoder.encode(frame, { keyFrame: i === 0 || i % keyFrameInterval === 0 });
        frame.close();

        renderedFrames++;
        this.offlineFramesDone = renderedFrames;

        if ((i & 3) === 0) {
          opts.onProgress?.(this.getStatus(opts.director));
          await new Promise<void>((r) => window.setTimeout(r, 0));
        }
      }

      if (encoderFailure) throw encoderFailure;

      this.offlinePhaseLabel =
        ttsSegments.length > 0
          ? `Đang trộn giọng đọc TTS + hạ nhạc & mã hóa ${resolvedAudio?.muxerCodecMp4.toUpperCase() === 'AAC' && useContainer === 'mp4' ? 'AAC' : 'Opus'}...`
          : 'Đang đồng bộ AudioEncoder & đóng gói...';
      opts.onProgress?.(this.getStatus(opts.director));

      // Encode synchronized offline audio aligned down to the microsecond
      const cues = pipelineSession.drainAudioCues();
      const renderedSec = renderedFrames / fps;
      if (audioEncoder && resolvedAudio && renderedFrames > 0) {
        const audioBuf = await this.renderSynchronizedOfflineAudio(
          renderedSec,
          cues,
          opts.director,
          this.config.audioMode,
          ttsSegments,
        );
        if (audioBuf) {
          const ch0 = audioBuf.getChannelData(0);
          const ch1 = audioBuf.getChannelData(1);
          const chunkFrames = 1024;
          for (let offset = 0; offset < audioBuf.length; offset += chunkFrames) {
            const count = Math.min(chunkFrames, audioBuf.length - offset);
            const planar = new Float32Array(count * 2);
            planar.set(ch0.subarray(offset, offset + count), 0);
            planar.set(ch1.subarray(offset, offset + count), count);
            const audioTsUs = Math.round((offset / 48000) * 1_000_000);
            const aData = new AudioData({
              format: 'f32-planar',
              sampleRate: 48000,
              numberOfFrames: count,
              numberOfChannels: 2,
              timestamp: audioTsUs,
              data: planar,
            });
            audioEncoder.encode(aData);
            aData.close();
          }
          await audioEncoder.flush();
        }
      }

      await videoEncoder.flush();

      if (mp4Muxer && mp4Target) {
        mp4Muxer.finalize();
        finalizedBlob = new Blob([mp4Target.buffer], { type: 'video/mp4' });
      } else if (webmMuxer && webmTarget) {
        webmMuxer.finalize();
        finalizedBlob = new Blob([webmTarget.buffer], { type: 'video/webm' });
      }

      if (!finalizedBlob || finalizedBlob.size <= 0) {
        throw new Error('Dữ liệu video sau khi đóng gói rỗng.');
      }

      this.lastDurationSec = Number(renderedSec.toFixed(1));
      this.lastDriftMs = 0;
      const finalStatus = this.getStatus(opts.director);
      finalStatus.estimatedSizeMb = Number((finalizedBlob.size / (1024 * 1024)).toFixed(2));
      finalStatus.progressPct = 100;
      finalStatus.isRecording = false;
      finalStatus.phaseLabel = 'Hoàn tất!';

      const ext = useContainer;
      const filename = `omega-realm-${this.config.resolution}-${fps}fps-${activeVideo.family}-${Date.now()}.${ext}`;
      this.offlineActive = false;
      pipelineSession.restorePipeline();
      pipelineSession = null;
      opts.onFinished(finalizedBlob, filename, finalStatus);
    } catch (err) {
      this.offlineActive = false;
      pipelineSession?.restorePipeline();
      // Fallback to MediaRecorder on encoder error unless user cancelled intentionally
      if (!this.offlineStopRequested) {
        console.warn('[VideoExportEngine] WebCodecs offline export failed, falling back to MediaRecorder:', err);
        this.activeModeUsed = 'mediarecorder_fallback';
        const fallbackOk = this.startMediaRecorderFallback(opts);
        if (!fallbackOk) {
          opts.onError(err instanceof Error ? err.message : 'Lỗi kết xuất video offline WebCodecs.');
        }
      } else {
        opts.onError('Đã hủy quá trình xuất video offline.');
      }
    } finally {
      try {
        if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
      } catch {
        // Ignore close cleanup errors
      }
      try {
        if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
      } catch {
        // Ignore close cleanup errors
      }
      pipelineSession?.restorePipeline();
      this.offlineActive = false;
    }
  }

  private startMediaRecorderFallback(opts: OfflineExportCallbacks): boolean {
    if (typeof opts.canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      opts.onError('Trình duyệt không hỗ trợ captureStream / MediaRecorder.');
      return false;
    }

    try {
      opts.director.unlock();
      const ctx = opts.director.mixer.ctx;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }

      if (opts.onApplyRenderSize && !opts.isSoftwareGl) {
        const dim = RESOLUTION_DIMENSIONS[this.config.resolution];
        this.restoreViewportCb = opts.onApplyRenderSize(dim.w, dim.h);
      }

      this.savedAudioSettings = opts.director.getSettings();
      if (this.config.audioMode === 'sfx_music_only') {
        opts.director.updateSettings({ dialogueVolume: 0 });
      } else if (this.config.audioMode === 'voice_commentator_only') {
        opts.director.updateSettings({ musicVolume: 0, environmentVolume: 0, sfxVolume: 0.15, combatVolume: 0.15 });
      }

      const fps = opts.isSoftwareGl ? Math.min(30, this.config.fps) : Math.min(120, this.config.fps);
      const videoStream = opts.canvas.captureStream(fps);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      if (this.config.audioMode !== 'silent') {
        const audioStream = opts.director.mixer.getCaptureStream();
        if (audioStream) {
          audioStream.getAudioTracks().forEach((t) => {
            t.enabled = true;
            tracks.push(t);
          });
        }
        // Keep-alive inaudible signal keeps MediaStreamAudioDestinationNode continuously pushing
        // audio frames during quiet moments so MediaRecorder never drops or stalls the audio track.
        const activeCtx = opts.director.mixer.ctx;
        const uiBus = opts.director.mixer.getBusNode('ui');
        if (activeCtx && uiBus) {
          try {
            this.stopKeepAliveAudio();
            const osc = activeCtx.createOscillator();
            const g = activeCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(44, activeCtx.currentTime);
            g.gain.setValueAtTime(0.00015, activeCtx.currentTime);
            osc.connect(g).connect(uiBus);
            osc.start();
            this.keepAliveOsc = osc;
            this.keepAliveGain = g;
          } catch {
            // Ignore keep-alive error if context is locked
          }
        }
      }

      const combined = new MediaStream(tracks);
      this.combinedStream = combined;
      this.codecInfo = selectSupportedCodec();
      this.chunks = [];
      this.byteCount = 0;

      const bps = Math.max(2_000_000, Math.min(60_000_000, this.config.bitrateMbps * 1_000_000));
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
        this.stopKeepAliveAudio();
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
      this.startedAudioSec = ctx?.currentTime ?? 0;
      this.lastDurationSec = 0;
      this.lastDriftMs = 0;

      if (this.config.audioMode !== 'silent') {
        opts.director.mixer.emitSyncTestPulse();
      }

      recorder.start(250);
      this.recorder = recorder;
      return true;
    } catch (err) {
      this.stopKeepAliveAudio();
      opts.onError(err instanceof Error ? err.message : 'Lỗi khởi tạo bộ ghi hình dự phòng.');
      return false;
    }
  }

  private stopKeepAliveAudio() {
    try {
      this.keepAliveOsc?.stop();
    } catch {
      // Already stopped
    }
    try {
      this.keepAliveOsc?.disconnect();
      this.keepAliveGain?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.keepAliveOsc = null;
    this.keepAliveGain = null;
  }

  public stopRecording() {
    if (this.offlineActive) {
      this.offlineStopRequested = true;
      return;
    }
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
    const wcSupported = isWebCodecsSupported();

    if (wcSupported) {
      const dim = RESOLUTION_DIMENSIONS[this.config.resolution];
      const probeRes = await resolveBestWebCodecsVideo(
        dim.w,
        dim.h,
        this.config.fps,
        this.config.bitrateMbps * 1_000_000,
        this.config.codec,
        this.config.container,
      );
      if (probeRes) {
        notes.push(
          `WebCodecs Hardware sẵn sàng: ${probeRes.codecString} (${probeRes.hardwareAcceleration}) · Muxer ${probeRes.container.toUpperCase()} (${dim.label} @ ${this.config.fps} FPS).`,
        );
      } else {
        notes.push('WebCodecs có sẵn nhưng codec hiện tại không khớp phần cứng, sẽ tự fallback sang codec khác hoặc MediaRecorder.');
      }
    } else {
      notes.push('Trình duyệt không hỗ trợ WebCodecs — hệ thống sẽ tự động dự phòng sang MediaRecorder.');
    }

    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      return {
        probeTimestampIso: new Date().toISOString(),
        hasVideoTrack: wcSupported,
        hasAudioTrack: typeof OfflineAudioContext !== 'undefined',
        audioContextState: director.mixer.ctx?.state || 'unavailable',
        sampleRate: director.mixer.ctx?.sampleRate || 48000,
        baseLatencyMs: 0,
        measuredDriftMs: 0,
        frameJitterMs: 0,
        codecSelected: codec.mimeType,
        status: wcSupported ? 'SYNC_OK' : 'UNSUPPORTED',
        notes,
      };
    }

    director.unlock();
    const audioStream = director.mixer.getCaptureStream();
    const vStream = canvas.captureStream(30);
    const hasVideoTrack = vStream.getVideoTracks().length > 0 || wcSupported;
    const hasAudioTrack = Boolean((audioStream && audioStream.getAudioTracks().length > 0) || typeof OfflineAudioContext !== 'undefined');

    const ctx = director.mixer.ctx;
    const baseLatencyMs = ctx && typeof ctx.baseLatency === 'number' ? Number((ctx.baseLatency * 1000).toFixed(2)) : 0;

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
    const measuredDriftMs = wcSupported ? 0 : Number(Math.abs(audioDeltaMs - wallDeltaMs).toFixed(2));

    let maxJitter = 0;
    for (let i = 1; i < frameTs.length; i++) {
      const gap = frameTs[i] - frameTs[i - 1];
      maxJitter = Math.max(maxJitter, Math.abs(gap - 16.67));
    }

    vStream.getTracks().forEach((t) => t.stop());

    const status: AvSyncProbeReport['status'] =
      !hasVideoTrack ? 'UNSUPPORTED' : hasAudioTrack && measuredDriftMs < 45 ? 'SYNC_OK' : 'WARNING';

    return {
      probeTimestampIso: new Date().toISOString(),
      hasVideoTrack,
      hasAudioTrack,
      audioContextState: ctx?.state || 'suspended',
      sampleRate: ctx?.sampleRate || 48000,
      baseLatencyMs,
      measuredDriftMs,
      frameJitterMs: Number(maxJitter.toFixed(2)),
      codecSelected: wcSupported ? `WebCodecs (${this.config.codec.toUpperCase()} -> ${this.config.container.toUpperCase()})` : codec.mimeType,
      status,
      notes,
    };
  }

  public dispose() {
    this.stopKeepAliveAudio();
    this.stopRecording();
    if (this.combinedStream) {
      this.combinedStream.getVideoTracks().forEach((t) => t.stop());
      this.combinedStream = null;
    }
    this.offlineCanvas = null;
    this.offlineCtx = null;
  }
}
