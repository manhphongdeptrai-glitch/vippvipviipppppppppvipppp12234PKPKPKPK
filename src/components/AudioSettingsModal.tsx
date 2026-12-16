import { RotateCcw, Sliders, Sparkles, Volume2, X } from 'lucide-react';
import {
  AudioOutputMode,
  AudioSettings,
  DEFAULT_AUDIO_SETTINGS,
  SoundQuality,
} from '../engine/AudioTypes';
import { SkillSoundSignature } from '../engine/SkillAudioEngine';

interface AudioSettingsModalProps {
  open: boolean;
  settings: AudioSettings;
  audioStateLabel: string;
  musicMoodLabel: string;
  activeVoices: number;
  audioUnlocked: boolean;
  audioBpm: number;
  audioReverbEnv: string;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AudioSettings>) => void;
  onPreviewTest: (kind: 'weapon' | 'thunder' | 'boss') => void;
  onPreviewSkill: (sig: SkillSoundSignature) => void;
}

const VOLUME_CONTROLS: Array<{
  key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'dialogueVolume' | 'environmentVolume' | 'combatVolume';
  label: string;
}> = [
  { key: 'masterVolume', label: 'Âm Lượng Tổng (Master)' },
  { key: 'musicVolume', label: 'Nhạc Nền Thích Ứng (Music)' },
  { key: 'combatVolume', label: 'Chiến Đấu & Va Chạm (Combat)' },
  { key: 'sfxVolume', label: 'Hiệu Ứng & Vũ Khí (SFX)' },
  { key: 'dialogueVolume', label: 'Giọng Nói & Thoại (Dialogue)' },
  { key: 'environmentVolume', label: 'Môi Trường & Thời Tiết (Environment)' },
];

const QUALITY_OPTIONS: Array<{ id: SoundQuality; label: string }> = [
  { id: 'low', label: 'Thấp (18 Kênh)' },
  { id: 'medium', label: 'Trung (28 Kênh)' },
  { id: 'high', label: 'Cao (40 Kênh)' },
  { id: 'ultra', label: 'Ultra (52 Kênh)' },
];

const OUTPUT_OPTIONS: Array<{ id: AudioOutputMode; label: string }> = [
  { id: 'stereo', label: 'Stereo Chuẩn' },
  { id: 'binaural', label: 'Tai Nghe 3D HRTF' },
  { id: 'cinema', label: 'Rạp Điện Ảnh' },
];

const SKILL_SOUNDBOARD: Array<{ sig: SkillSoundSignature; label: string; accent: string }> = [
  { sig: 'meteor_drop', label: 'Thiên Thạch Rơi', accent: 'text-orange-300 border-orange-500/45' },
  { sig: 'sword_rain', label: 'Vạn Kiếm Quy Tông', accent: 'text-sky-300 border-sky-500/45' },
  { sig: 'dragon_breath', label: 'Long Thần Gầm Thét', accent: 'text-amber-300 border-amber-500/45' },
  { sig: 'phoenix_rebirth', label: 'Phượng Hoàng Tái Sinh', accent: 'text-rose-300 border-rose-500/45' },
  { sig: 'lightning_spear', label: 'Thiên Lôi Cửu Thiên', accent: 'text-cyan-300 border-cyan-500/45' },
  { sig: 'time_crystal', label: 'Ngưng Đọng Thời Gian', accent: 'text-indigo-200 border-indigo-400/50' },
  { sig: 'black_hole_devour', label: 'Hố Đen Không Gian', accent: 'text-purple-300 border-purple-500/45' },
  { sig: 'reverse_gravity', label: 'Đảo Ngược Trọng Lực', accent: 'text-fuchsia-300 border-fuchsia-500/45' },
  { sig: 'plasma_beam', label: 'Tia Plasma Hủy Diệt', accent: 'text-emerald-300 border-emerald-500/45' },
  { sig: 'fire_tornado', label: 'Bão Lửa Cuồng Phong', accent: 'text-red-300 border-red-500/45' },
  { sig: 'ice_storm', label: 'Bão Băng Vĩnh Cửu', accent: 'text-blue-200 border-blue-400/45' },
  { sig: 'cosmic_explosion', label: 'Tuyệt Kỹ Vũ Trụ', accent: 'text-yellow-200 border-yellow-400/70' },
];

export function AudioSettingsModal({
  open,
  settings,
  audioStateLabel,
  musicMoodLabel,
  activeVoices,
  audioUnlocked,
  audioBpm,
  audioReverbEnv,
  onClose,
  onUpdateSettings,
  onPreviewTest,
  onPreviewSkill,
}: AudioSettingsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
      <div className="sro-panel w-full max-w-2xl rounded-xl border border-[#c8a55b]/60 bg-[#14100b] text-[#efe6cf] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#8a7243]/50 bg-[#1a140d]">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-[#f3d58a]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#f3d58a]">
                Đạo Diễn Âm Thanh AAA (Audio Director)
              </h2>
              <p className="text-[11px] text-[#cbb88f] font-mono-tabular">
                {audioUnlocked ? 'WebAudio: Đang Hoạt Động' : 'WebAudio: Chờ Kích Hoạt'} · {audioStateLabel} · Nhạc: {musicMoodLabel} ({audioBpm} BPM) · Vang: {audioReverbEnv} · Kênh: {activeVoices}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md border border-[#8a7243]/60 hover:bg-[#2a2117] text-[#d5c39c]"
            aria-label="Đóng cài đặt âm thanh"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* 12-Signature Skill Audio Director Soundboard */}
          <div className="space-y-2 rounded-lg border border-[#8a7243]/50 bg-[#1a140d]/85 p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3d58a]">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Bảng Kiểm Âm 12 Hệ Kỹ Năng Đặc Biệt (Click Nghe Trực Tiếp)
              </div>
              <span className="text-[10px] text-[#cbb88f]">16 chữ ký âm thanh riêng biệt</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {SKILL_SOUNDBOARD.map((item) => (
                <button
                  key={item.sig}
                  onClick={() => onPreviewSkill(item.sig)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded border bg-[#120e0a] hover:bg-[#271e15] text-[11px] font-semibold text-left transition-colors ${item.accent}`}
                >
                  <Volume2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 6 Mixer Bus Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
            {VOLUME_CONTROLS.map((ctrl) => {
              const val = Math.round(settings[ctrl.key] * 100);
              return (
                <div key={ctrl.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#efe6cf]">{ctrl.label}</span>
                    <span className="font-mono-tabular font-bold text-[#f3d58a]">{val}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) =>
                      onUpdateSettings({ [ctrl.key]: Number(e.target.value) / 100 })
                    }
                    className="w-full h-1.5 rounded bg-[#272018] accent-[#d4af37] cursor-pointer"
                  />
                </div>
              );
            })}
          </div>

          {/* Spatial Audio & Dynamic Music Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#8a7243]/35">
            <button
              onClick={() => onUpdateSettings({ spatialAudio: !settings.spatialAudio })}
              className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs font-semibold transition-colors ${
                settings.spatialAudio
                  ? 'border-[#f3d58a]/80 bg-[#2a2115] text-[#f3d58a]'
                  : 'border-[#8a7243]/40 bg-[#19140e] text-[#9f8f70]'
              }`}
            >
              <span>Âm Thanh Không Gian 3D</span>
              <span>{settings.spatialAudio ? 'BẬT' : 'TẮT'}</span>
            </button>

            <button
              onClick={() => onUpdateSettings({ dynamicMusic: !settings.dynamicMusic })}
              className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs font-semibold transition-colors ${
                settings.dynamicMusic
                  ? 'border-[#f3d58a]/80 bg-[#2a2115] text-[#f3d58a]'
                  : 'border-[#8a7243]/40 bg-[#19140e] text-[#9f8f70]'
              }`}
            >
              <span>Nhạc Thích Ứng Chiến Trường</span>
              <span>{settings.dynamicMusic ? 'BẬT' : 'TẮT'}</span>
            </button>
          </div>

          {/* Sound Quality & Output Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-[#8a7243]/35">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#cbb88f]">Chất Lượng Xử Lý Âm Thanh</div>
              <div className="grid grid-cols-2 gap-1.5">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onUpdateSettings({ soundQuality: opt.id })}
                    className={`px-2 py-1.5 rounded text-[11px] font-semibold border transition-colors ${
                      settings.soundQuality === opt.id
                        ? 'bg-[#c8a55b] text-[#140f09] border-[#f3d58a]'
                        : 'bg-[#1c1610] text-[#d5c39c] border-[#8a7243]/50 hover:bg-[#272018]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#cbb88f]">Chế Độ Đầu Ra</div>
              <div className="flex flex-col gap-1.5">
                {OUTPUT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => onUpdateSettings({ outputMode: opt.id })}
                    className={`px-2.5 py-1.5 rounded text-[11px] font-semibold border text-left transition-colors ${
                      settings.outputMode === opt.id
                        ? 'bg-[#c8a55b] text-[#140f09] border-[#f3d58a]'
                        : 'bg-[#1c1610] text-[#d5c39c] border-[#8a7243]/50 hover:bg-[#272018]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live Acoustic Preview & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#8a7243]/40">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => onPreviewTest('weapon')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#8a7243]/70 bg-[#201911] hover:bg-[#2d2318] text-xs font-semibold text-[#f3d58a]"
              >
                <Volume2 className="w-3.5 h-3.5" /> Thử Vũ Khí
              </button>
              <button
                onClick={() => onPreviewTest('thunder')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#8a7243]/70 bg-[#201911] hover:bg-[#2d2318] text-xs font-semibold text-sky-300"
              >
                <Volume2 className="w-3.5 h-3.5" /> Thử Sấm Sét
              </button>
              <button
                onClick={() => onPreviewTest('boss')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-rose-500/60 bg-[#2a1210] hover:bg-[#3f1916] text-xs font-semibold text-rose-200"
              >
                <Volume2 className="w-3.5 h-3.5" /> Thử Tiếng Boss
              </button>
            </div>

            <button
              onClick={() => onUpdateSettings({ ...DEFAULT_AUDIO_SETTINGS })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#8a7243]/60 bg-[#181410] hover:bg-[#272018] text-xs font-medium text-[#cbb88f]"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Mặc Định
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
