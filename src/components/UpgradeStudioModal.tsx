import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Film,
  Mic,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { BENCHMARK_SCENARIOS, BenchmarkResult, BenchmarkScenarioId } from '../engine/BenchmarkEngine';
import {
  CommentatorFrequency,
  CommentatorGender,
  CommentatorLine,
  CommentatorSettings,
  CommentatorStyle,
} from '../engine/CommentatorSystem';
import { GameEngine } from '../engine/GameEngine';
import { VerificationSuiteReport } from '../engine/VerificationSuite';
import {
  AvSyncProbeReport,
  VideoAudioSourceMode,
  VideoExportConfig,
  VideoExportStatus,
  VideoFpsPreset,
  VideoResolutionPreset,
} from '../engine/VideoExportEngine';
import { VoiceTelemetry } from '../engine/VoiceSystem';
import { GraphicsQuality } from '../types/game';

type StudioTab = 'crowd' | 'voices' | 'video' | 'benchmark' | 'qa';

interface UpgradeStudioModalProps {
  open: boolean;
  onClose: () => void;
  engine: GameEngine | null;
  recording: boolean;
  onToggleSyncedRecord: () => void;
  onQualityChange: (q: GraphicsQuality) => void;
  onToast: (msg: string) => void;
}

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string; note: string }> = [
  { id: 'low', label: 'Thấp (Low)', note: '320 hạt · Tiết kiệm tối đa' },
  { id: 'medium', label: 'Trung Bình', note: '600 hạt · Cân bằng mượt mà' },
  { id: 'high', label: 'Cao (High)', note: '950 hạt · Chuẩn chiến trường' },
  { id: 'ultra', label: 'Siêu Cao (Ultra)', note: '1.250 hạt · Sóng nước & tán cây' },
  { id: 'cinematic', label: 'Điện Ảnh 4K', note: '1.400 hạt · Hậu kỳ tối đa' },
];

export const UpgradeStudioModal: React.FC<UpgradeStudioModalProps> = ({
  open,
  onClose,
  engine,
  recording,
  onToggleSyncedRecord,
  onQualityChange,
  onToast,
}) => {
  const [tab, setTab] = useState<StudioTab>('crowd');
  const [quality, setQuality] = useState<GraphicsQuality>('high');
  const [vfxIntensity, setVfxIntensityState] = useState<number>(0.78);
  const [particleStats, setParticleStats] = useState({ active: 0, budget: 950 });
  const [crowdCounts, setCrowdCounts] = useState({ heroes: 0, bosses: 0 });
  const [voiceTelemetry, setVoiceTelemetry] = useState<VoiceTelemetry | null>(null);
  const [commentSettings, setCommentSettings] = useState<CommentatorSettings | null>(null);
  const [commentHistory, setCommentHistory] = useState<CommentatorLine[]>([]);
  const [videoConfig, setVideoConfig] = useState<VideoExportConfig | null>(null);
  const [videoStatus, setVideoStatus] = useState<VideoExportStatus | null>(null);
  const [avProbe, setAvProbe] = useState<AvSyncProbeReport | null>(null);
  const [probingSync, setProbingSync] = useState(false);

  const [benchResults, setBenchResults] = useState<BenchmarkResult[]>([]);
  const [runningBench, setRunningBench] = useState(false);
  const [qaReport, setQaReport] = useState<VerificationSuiteReport | null>(null);
  const [runningQa, setRunningQa] = useState(false);

  useEffect(() => {
    if (!open || !engine) return;
    const syncNow = () => {
      const api = engine.getUpgradeStudioApi();
      setQuality(api.getQuality());
      setVfxIntensityState(api.getVfxIntensity());
      setParticleStats(api.getParticleStats());
      setCrowdCounts(api.getCrowdCounts());
      setVoiceTelemetry(api.getVoiceTelemetry());
      setCommentSettings(api.getCommentatorSettings());
      setCommentHistory(api.getCommentatorHistory());
      setVideoConfig(api.getVideoConfig());
      setVideoStatus(api.getVideoStatus());
    };
    syncNow();
    const id = window.setInterval(syncNow, 450);
    return () => window.clearInterval(id);
  }, [open, engine]);

  if (!open || !engine) return null;
  const api = engine.getUpgradeStudioApi();

  const applyQuality = (q: GraphicsQuality) => {
    setQuality(q);
    api.setQuality(q);
    onQualityChange(q);
    setParticleStats(api.getParticleStats());
    onToast(`Đã đặt chất lượng đồ họa: ${q.toUpperCase()}`);
  };

  const applyCrowdPreset = (heroes: number, bosses: number, label: string) => {
    api.configureCrowd(heroes, bosses);
    setCrowdCounts(api.getCrowdCounts());
    onToast(`Đã triển khai ${label}`);
  };

  const updateComment = (patch: Partial<CommentatorSettings>) => {
    api.updateCommentatorSettings(patch);
    setCommentSettings(api.getCommentatorSettings());
  };

  const updateVideo = (patch: Partial<VideoExportConfig>) => {
    api.updateVideoConfig(patch);
    setVideoConfig(api.getVideoConfig());
    setVideoStatus(api.getVideoStatus());
  };

  const handleRunAvProbe = async () => {
    setProbingSync(true);
    try {
      const rep = await api.runAvSyncProbe();
      setAvProbe(rep);
    } finally {
      setProbingSync(false);
    }
  };

  const handleRunScenario = async (id: BenchmarkScenarioId) => {
    setRunningBench(true);
    try {
      const res = await api.runBenchmarkScenario(id);
      setBenchResults((prev) => [...prev.filter((r) => r.id !== res.id), res].sort((a, b) => a.id.localeCompare(b.id)));
      onToast(`Hoàn tất Kịch bản ${res.id}: ${res.avgFps} FPS`);
    } finally {
      setRunningBench(false);
    }
  };

  const handleRunAllBenchmarks = async () => {
    setRunningBench(true);
    setBenchResults([]);
    try {
      await api.runAllBenchmarks((res) => {
        setBenchResults((prev) => [...prev, res]);
      });
      onToast('Đã hoàn thành toàn bộ Benchmark A–G!');
    } finally {
      setRunningBench(false);
    }
  };

  const handleRunQa = async () => {
    setRunningQa(true);
    try {
      const rep = await api.runVerificationSuite();
      setQaReport(rep);
      onToast(`Kiểm định ${rep.totalCount} hạng mục: ${rep.passedCount}/${rep.totalCount} ĐẠT`);
    } finally {
      setRunningQa(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col sro-panel rounded-xl overflow-hidden text-[#efe6cf]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#8a7243]/50 bg-[#120e0a]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#f3d58a]">
              AAA Combat, AI Voices &amp; Export Studio
            </h2>
            <p className="text-xs text-[#b9aa8a]">
              Điều khiển Đám Đông 2.000 đơn vị · Giọng 5.000 Tướng &amp; 100 Boss · BLV AI · Quay Video Đồng Bộ A/V · Benchmark A–G
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md border border-[#8a7243]/60 hover:bg-[#2a2016] text-[#d5c39c]"
            aria-label="Đóng AAA Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 border-b border-[#8a7243]/40 bg-[#17120d]">
          {[
            { id: 'crowd', label: 'Chất Lượng & Đám Đông', icon: <Users className="w-3.5 h-3.5" /> },
            { id: 'voices', label: 'Giọng Nói & BLV AI', icon: <Mic className="w-3.5 h-3.5" /> },
            { id: 'video', label: 'Xuất Video Đồng Bộ', icon: <Film className="w-3.5 h-3.5" /> },
            { id: 'benchmark', label: 'Benchmark A–G', icon: <Activity className="w-3.5 h-3.5" /> },
            { id: 'qa', label: 'Kiểm Định 13 Hệ Thống', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id as StudioTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-[#c8a55b] text-[#140f09] border-[#f3d58a]'
                  : 'bg-[#1e1812] hover:bg-[#2b2219] text-[#d5c39c] border-[#8a7243]/50'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'crowd' && (
            <div className="space-y-5">
              <section className="rounded-lg border border-[#8a7243]/45 bg-[#120e0a] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#f3d58a]">Chất Lượng Đồ Họa &amp; Ngân Sách Hạt VFX</h3>
                    <p className="text-xs text-[#b9aa8a]">
                      Đang hoạt động:{' '}
                      <span className="font-mono-tabular text-amber-300">
                        {particleStats.active} / {particleStats.budget}
                      </span>{' '}
                      hạt · Sóng nước · Rạn đất · Tán cây rung theo xung lực
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => applyQuality(opt.id)}
                      className={`p-2.5 rounded-md border text-left transition-colors ${
                        quality === opt.id
                          ? 'bg-[#332412] border-[#f3d58a] text-[#fff2cc]'
                          : 'bg-[#1a1510] hover:bg-[#261e16] border-[#8a7243]/45 text-[#cbb88f]'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[10px] text-[#a89878] mt-0.5">{opt.note}</div>
                    </button>
                  ))}
                </div>

                <div className="mt-4 pt-3 border-t border-[#8a7243]/35 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-[#f3d58a]">Độ Sáng Kỹ Năng (Chống Chói VFX)</span>
                      <span className="ml-2 text-[#b9aa8a] font-mono-tabular">
                        {Math.round(vfxIntensity * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[
                        { label: 'Dịu Mắt 55%', val: 0.55 },
                        { label: 'Cân Bằng 78%', val: 0.78 },
                        { label: 'Rực Rỡ 105%', val: 1.05 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          onClick={() => {
                            api.setVfxIntensity(preset.val);
                            setVfxIntensityState(preset.val);
                          }}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                            Math.abs(vfxIntensity - preset.val) < 0.03
                              ? 'bg-[#c8a55b] text-[#140f09] border-[#f3d58a]'
                              : 'bg-[#1a1510] hover:bg-[#261e16] text-[#cbb88f] border-[#8a7243]/50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={35}
                    max={125}
                    value={Math.round(vfxIntensity * 100)}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value) / 100;
                      api.setVfxIntensity(nextVal);
                      setVfxIntensityState(nextVal);
                    }}
                    className="w-full accent-amber-400"
                  />
                </div>
              </section>

              <section className="rounded-lg border border-[#8a7243]/45 bg-[#120e0a] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#f3d58a]">Triển Khai Đám Đông GPU Instanced &amp; Thử AoE</h3>
                    <p className="text-xs text-[#b9aa8a]">
                      Đang hiển thị:{' '}
                      <span className="font-mono-tabular text-sky-300">{crowdCounts.heroes} Tướng</span> ·{' '}
                      <span className="font-mono-tabular text-rose-300">{crowdCounts.bosses} Boss</span> (chỉ 6 Draw Calls qua GPU InstancedMesh + SpatialHashGrid O(1))
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      const hit = api.triggerCrowdAoE();
                      onToast(`Bùng nổ AoE xung quanh người chơi — tác động ${hit} đơn vị & rung tán cây!`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-orange-400/70 bg-[#3a1c10] hover:bg-[#4e2414] text-xs font-bold text-orange-200 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Kích Nổ AoE Lửa + Sóng Cây
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    { h: 0, b: 0, label: 'Tắt Đám Đông (0)' },
                    { h: 100, b: 0, label: '100 Tướng (A)' },
                    { h: 500, b: 0, label: '500 Tướng (B)' },
                    { h: 1000, b: 0, label: '1.000 Tướng (C)' },
                    { h: 500, b: 100, label: '500 Tướng + 100 Boss (D)' },
                    { h: 1000, b: 1000, label: '1.000 Tướng + 1.000 Boss (E)' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      onClick={() => applyCrowdPreset(p.h, p.b, p.label)}
                      className="px-3 py-1.5 rounded-md border border-[#8a7243]/60 bg-[#1c1610] hover:bg-[#2a2117] text-xs font-semibold text-[#efe6cf] whitespace-nowrap shrink-0"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'voices' && voiceTelemetry && commentSettings && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="rounded-lg border border-[#8a7243]/45 bg-[#120e0a] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#f3d58a]">Hệ Thống Giọng 5.000 Nhân Vật &amp; 100 Boss</h3>
                  <span className="font-mono-tabular text-[11px] text-[#b9aa8a]">
                    {voiceTelemetry.voiceGroups} nhóm tướng · {voiceTelemetry.bossArchetypes} archetype Boss
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      api.setCharacterVoices(!voiceTelemetry.characterVoicesEnabled);
                      setVoiceTelemetry(api.getVoiceTelemetry());
                    }}
                    className={`px-3 py-2 rounded-md border text-xs font-semibold ${
                      voiceTelemetry.characterVoicesEnabled
                        ? 'bg-[#1a3324] border-emerald-400/60 text-emerald-200'
                        : 'bg-[#1e1812] border-[#8a7243]/50 text-[#9f8f70]'
                    }`}
                  >
                    Giọng Nhân Vật: {voiceTelemetry.characterVoicesEnabled ? 'BẬT' : 'TẮT'}
                  </button>
                  <button
                    onClick={() => {
                      api.setBossVoices(!voiceTelemetry.bossVoicesEnabled);
                      setVoiceTelemetry(api.getVoiceTelemetry());
                    }}
                    className={`px-3 py-2 rounded-md border text-xs font-semibold ${
                      voiceTelemetry.bossVoicesEnabled
                        ? 'bg-[#36161d] border-rose-400/60 text-rose-200'
                        : 'bg-[#1e1812] border-[#8a7243]/50 text-[#9f8f70]'
                    }`}
                  >
                    Giọng Boss Gầm: {voiceTelemetry.bossVoicesEnabled ? 'BẬT' : 'TẮT'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      const line = api.previewHeroVoice();
                      if (line) onToast(`Thoại Tướng: "${line}"`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-sky-400/60 bg-[#112438] hover:bg-[#193450] text-xs font-semibold text-sky-200 whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Thử Giọng Tướng Hiện Tại
                  </button>
                  <button
                    onClick={() => {
                      const line = api.previewBossVoice();
                      if (line) onToast(`Thoại Boss: "${line}"`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-400/60 bg-[#2e1319] hover:bg-[#411a23] text-xs font-semibold text-rose-200 whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> Thử Giọng Boss Gầm
                  </button>
                </div>

                <div className="text-xs text-[#b9aa8a] font-mono-tabular pt-1">
                  LRU Cache Formant Buffer: {voiceTelemetry.cacheSize} / 96 · Hits: {voiceTelemetry.cacheHits} · Misses:{' '}
                  {voiceTelemetry.cacheMisses} (Đi qua AudioMixer để thu vào video)
                </div>
              </section>

              <section className="rounded-lg border border-[#8a7243]/45 bg-[#120e0a] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#f3d58a]">Bình Luận Viên AI (BLV Chính + Co-Host)</h3>
                  <button
                    onClick={() => api.triggerSampleCommentary()}
                    className="px-2.5 py-1 rounded border border-[#c8a55b]/70 bg-[#2a2013] hover:bg-[#3a2c1a] text-[11px] font-semibold text-[#f3d58a] whitespace-nowrap shrink-0"
                  >
                    Thử Bình Luận
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    onClick={() => updateComment({ enabled: !commentSettings.enabled })}
                    className={`px-3 py-1.5 rounded border font-semibold ${
                      commentSettings.enabled
                        ? 'bg-[#1a3324] border-emerald-400/60 text-emerald-200'
                        : 'bg-[#1e1812] border-[#8a7243]/50 text-[#9f8f70]'
                    }`}
                  >
                    BLV AI: {commentSettings.enabled ? 'BẬT' : 'TẮT'}
                  </button>
                  <button
                    onClick={() => updateComment({ coHostEnabled: !commentSettings.coHostEnabled })}
                    className={`px-3 py-1.5 rounded border font-semibold ${
                      commentSettings.coHostEnabled
                        ? 'bg-[#17283b] border-sky-400/60 text-sky-200'
                        : 'bg-[#1e1812] border-[#8a7243]/50 text-[#9f8f70]'
                    }`}
                  >
                    Co-Host Phân Tích: {commentSettings.coHostEnabled ? 'BẬT' : 'TẮT'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Phong cách</span>
                    <select
                      value={commentSettings.style}
                      onChange={(e) => updateComment({ style: e.target.value as CommentatorStyle })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1 text-xs"
                    >
                      <option value="esports">Esports Sôi Động</option>
                      <option value="epic">Sử Thi Cổ Trang</option>
                      <option value="tactical">Phân Tích Chiến Thuật</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Giọng BLV Chính</span>
                    <select
                      value={commentSettings.mainGender}
                      onChange={(e) => updateComment({ mainGender: e.target.value as CommentatorGender })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1 text-xs"
                    >
                      <option value="male">Nam</option>
                      <option value="female">Nữ</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Tần suất nói</span>
                    <select
                      value={commentSettings.frequency}
                      onChange={(e) => updateComment({ frequency: e.target.value as CommentatorFrequency })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1 text-xs"
                    >
                      <option value="low">Ít</option>
                      <option value="medium">Vừa</option>
                      <option value="high">Nhiều</option>
                    </select>
                  </label>
                </div>

                <label className="block text-xs space-y-1">
                  <div className="flex justify-between text-[#b9aa8a]">
                    <span>Âm lượng Bình luận viên</span>
                    <span className="font-mono-tabular">{Math.round(commentSettings.volume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(commentSettings.volume * 100)}
                    onChange={(e) => updateComment({ volume: Number(e.target.value) / 100 })}
                    className="w-full accent-amber-400"
                  />
                </label>

                <div className="border-t border-[#8a7243]/35 pt-2 max-h-32 overflow-y-auto space-y-1">
                  {commentHistory.length === 0 ? (
                    <div className="text-[11px] text-[#8f8064]">Chưa có câu tường thuật nào. Nhấn &ldquo;Thử Bình Luận&rdquo; hoặc bắt đầu giao tranh.</div>
                  ) : (
                    commentHistory.slice(0, 6).map((c) => (
                      <div key={c.id} className="text-[11px] leading-snug">
                        <span className="font-bold text-[#f3d58a]">{c.speaker}:</span>{' '}
                        <span className="text-[#efe6cf]">{c.text}</span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'video' && videoConfig && (
            <div className="space-y-4">
              <section className="rounded-lg border border-[#8a7243]/45 bg-[#120e0a] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#f3d58a]">Xuất Video &amp; Âm Thanh Đồng Bộ Tuyệt Đối (Single MediaStream)</h3>
                    <p className="text-xs text-[#b9aa8a]">
                      Gộp trực tiếp VideoTrack từ WebGL Canvas và AudioTrack từ AudioMixer Master Limiter (SFX + Nhạc + Giọng Tướng/Boss + BLV AI)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleRunAvProbe}
                      disabled={probingSync}
                      className="px-3 py-1.5 rounded-md border border-sky-400/60 bg-[#102236] hover:bg-[#17314e] text-xs font-semibold text-sky-200 whitespace-nowrap shrink-0"
                    >
                      {probingSync ? 'Đang kiểm tra...' : 'Kiểm Tra Đồng Bộ A/V'}
                    </button>
                    <button
                      onClick={onToggleSyncedRecord}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border text-xs font-bold whitespace-nowrap shrink-0 ${
                        recording
                          ? 'bg-rose-600 hover:bg-rose-500 border-rose-300 text-white'
                          : 'bg-emerald-700 hover:bg-emerald-600 border-emerald-400 text-white'
                      }`}
                    >
                      {recording ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {recording ? 'Dừng & Tải Video' : 'Bắt Đầu Quay Đồng Bộ'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Độ phân giải xuất</span>
                    <select
                      value={videoConfig.resolution}
                      disabled={recording}
                      onChange={(e) => updateVideo({ resolution: e.target.value as VideoResolutionPreset })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1.5 text-xs"
                    >
                      <option value="1080p">1080p Full HD</option>
                      <option value="1440p">1440p 2K QHD</option>
                      <option value="4k">4K UHD (3840×2160)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Tốc độ khung hình</span>
                    <select
                      value={videoConfig.fps}
                      disabled={recording}
                      onChange={(e) => updateVideo({ fps: Number(e.target.value) as VideoFpsPreset })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1.5 text-xs"
                    >
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS</option>
                      <option value={120}>120 FPS</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Bitrate Video</span>
                    <select
                      value={videoConfig.bitrateMbps}
                      disabled={recording}
                      onChange={(e) => updateVideo({ bitrateMbps: Number(e.target.value) })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1.5 text-xs"
                    >
                      <option value={8}>8 Mbps (Nhẹ)</option>
                      <option value={12}>12 Mbps (Chuẩn)</option>
                      <option value={20}>20 Mbps (Cao)</option>
                      <option value={30}>30 Mbps (Siêu nét)</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#b9aa8a]">Nguồn Âm Thanh</span>
                    <select
                      value={videoConfig.audioMode}
                      disabled={recording}
                      onChange={(e) => updateVideo({ audioMode: e.target.value as VideoAudioSourceMode })}
                      className="w-full rounded bg-[#1b1510] border border-[#8a7243]/60 px-2 py-1.5 text-xs"
                    >
                      <option value="full_mix">Toàn Bộ (SFX + Nhạc + Giọng + BLV)</option>
                      <option value="sfx_music_only">Chỉ SFX + Nhạc nền</option>
                      <option value="voice_commentator_only">Ưu Tiên Giọng + BLV</option>
                      <option value="silent">Không Âm Thanh</option>
                    </select>
                  </label>
                </div>

                {videoStatus && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 border-t border-[#8a7243]/35 pt-3 text-xs font-mono-tabular">
                    <div>
                      <div className="text-[10px] text-[#b9aa8a]">Trạng thái</div>
                      <div className={videoStatus.isRecording ? 'text-rose-400 font-bold' : 'text-[#efe6cf]'}>
                        {videoStatus.isRecording ? `ĐANG QUAY (${videoStatus.durationSec}s)` : 'Sẵn sàng'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#b9aa8a]">Độ lệch A/V Drift</div>
                      <div className="text-emerald-300">{videoStatus.avDriftMs} ms</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#b9aa8a]">Tracks Gộp</div>
                      <div>{videoStatus.videoTracks}V / {videoStatus.audioTracks}A</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#b9aa8a]">Dung lượng tạm</div>
                      <div>{videoStatus.estimatedSizeMb} MB</div>
                    </div>
                    <div className="truncate">
                      <div className="text-[10px] text-[#b9aa8a]">Codec</div>
                      <div className="truncate">{videoStatus.codec}</div>
                    </div>
                  </div>
                )}

                {avProbe && (
                  <div className="rounded border border-sky-400/40 bg-[#0d1926] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between font-bold text-sky-200">
                      <span>Báo Cáo Probe Đồng Bộ A/V: {avProbe.status}</span>
                      <span className="font-mono-tabular">
                        Drift {avProbe.measuredDriftMs} ms · Jitter {avProbe.frameJitterMs} ms · {avProbe.sampleRate} Hz
                      </span>
                    </div>
                    {avProbe.notes.map((n, i) => (
                      <div key={i} className="text-[#cbd5e1]">
                        • {n}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'benchmark' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#f3d58a]">Đo Hiệu Năng Thực Tế A–G (Real Timed WebGL Telemetry)</h3>
                  <p className="text-xs text-[#b9aa8a]">
                    Mọi con số đều đo trực tiếp bằng `performance.now()` và `renderer.info` trên trình duyệt của bạn, không nội suy hay giả lập.
                  </p>
                </div>
                <button
                  onClick={handleRunAllBenchmarks}
                  disabled={runningBench}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#f3d58a] bg-[#7c1d13] hover:bg-[#9b2519] disabled:opacity-50 text-xs font-bold text-[#fff2cc] whitespace-nowrap shrink-0"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  {runningBench ? 'Đang chạy Benchmark...' : 'Chạy Tất Cả Kịch Bản A–G'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {BENCHMARK_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    disabled={runningBench}
                    onClick={() => handleRunScenario(sc.id)}
                    className="px-2.5 py-1 rounded border border-[#8a7243]/60 bg-[#1a140e] hover:bg-[#2a2016] disabled:opacity-50 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Chạy {sc.id} ({sc.heroCount}H / {sc.bossCount}B)
                  </button>
                ))}
              </div>

              {benchResults.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] text-amber-200">{benchResults[0].gpuNote}</div>
                  <div className="overflow-x-auto rounded-lg border border-[#8a7243]/45">
                    <table className="w-full text-left text-xs font-mono-tabular">
                      <thead className="bg-[#1b150f] text-[#f3d58a] border-b border-[#8a7243]/45">
                        <tr>
                          <th className="px-3 py-2">Kịch Bản</th>
                          <th className="px-2 py-2">Avg FPS</th>
                          <th className="px-2 py-2">1% Low</th>
                          <th className="px-2 py-2">Frame ms</th>
                          <th className="px-2 py-2">Draw Calls</th>
                          <th className="px-2 py-2">Triangles</th>
                          <th className="px-2 py-2">Va Chạm</th>
                          <th className="px-2 py-2">Hạt</th>
                          <th className="px-2 py-2">RAM / VRAM</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#8a7243]/25 bg-[#100c08]">
                        {benchResults.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 font-sans font-semibold text-[#efe6cf]">{r.nameVi}</td>
                            <td className="px-2 py-2 text-emerald-300 font-bold">{r.avgFps}</td>
                            <td className="px-2 py-2 text-sky-300">{r.onePercentLowFps}</td>
                            <td className="px-2 py-2">{r.avgFrameMs} ms</td>
                            <td className="px-2 py-2">{r.drawCalls}</td>
                            <td className="px-2 py-2">{r.triangles.toLocaleString('en-US')}</td>
                            <td className="px-2 py-2">{r.collisionPairs}</td>
                            <td className="px-2 py-2">{r.activeParticles}</td>
                            <td className="px-2 py-2">
                              {r.ramMb !== null ? `${r.ramMb}MB` : 'N/A'} / {r.vramEstimateMb}MB
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'qa' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#f3d58a]">Bộ Kiểm Định Tự Động 15 Hạng Mục AAA</h3>
                  <p className="text-xs text-[#b9aa8a]">
                    Kiểm tra phân tách vật lý Boss/Tướng, 500 vũ khí 3D khổng lồ, 23 pose Boss, cân bằng sáng VFX, Zero-BoxGeometry, SpatialHashGrid, 1000 Crowd, 5000 Giọng &amp; A/V Sync.
                  </p>
                </div>
                <button
                  onClick={handleRunQa}
                  disabled={runningQa}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-emerald-400/70 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold text-white whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {runningQa ? 'Đang kiểm định...' : 'Chạy Kiểm Định 15 Hạng Mục'}
                </button>
              </div>

              {qaReport && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-emerald-300 font-mono-tabular">
                    KẾT QUẢ TỔNG HỢP: {qaReport.passedCount} / {qaReport.totalCount} HẠNG MỤC ĐẠT · {qaReport.timestampIso}
                  </div>
                  <div className="divide-y divide-[#8a7243]/30 rounded-lg border border-[#8a7243]/45 bg-[#100c08]">
                    {qaReport.results.map((item) => (
                      <div key={item.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2 min-w-0">
                          {item.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#f3d58a]">{item.nameVi}</div>
                            <div className="text-[11px] text-[#cbb88f] mt-0.5">{item.detailVi}</div>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[#9f8f70] shrink-0">
                          {item.durationMs} ms
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
