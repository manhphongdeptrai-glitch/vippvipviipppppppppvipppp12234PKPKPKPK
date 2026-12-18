import * as THREE from 'three';

export type AudioDirectorState =
  | 'EXPLORATION'
  | 'NORMAL_MOVEMENT'
  | 'HIGH_SPEED_MOVEMENT'
  | 'FLIGHT'
  | 'AERIAL_COMBAT'
  | 'GROUND_COMBAT'
  | 'INTENSE_COMBAT'
  | 'BOSS_BATTLE'
  | 'BOSS_PHASE_CHANGE'
  | 'ENVIRONMENTAL_HAZARD'
  | 'VICTORY'
  | 'DEFEAT'
  | 'CINEMATIC';

export type AudioBusName =
  | 'master'
  | 'music'
  | 'dialogue'
  | 'character'
  | 'weapons'
  | 'combat'
  | 'skills'
  | 'environment'
  | 'ui'
  | 'cinematic';

export type SoundQuality = 'low' | 'medium' | 'high' | 'ultra';
export type AudioOutputMode = 'stereo' | 'binaural' | 'cinema';

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  dialogueVolume: number;
  environmentVolume: number;
  combatVolume: number;
  spatialAudio: boolean;
  dynamicMusic: boolean;
  soundQuality: SoundQuality;
  outputMode: AudioOutputMode;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.85,
  musicVolume: 0.62,
  sfxVolume: 0.85,
  dialogueVolume: 0.9,
  environmentVolume: 0.68,
  combatVolume: 0.88,
  spatialAudio: true,
  dynamicMusic: true,
  soundQuality: 'high',
  outputMode: 'binaural',
};

export type WeaponAudioEvent =
  | 'draw'
  | 'sheathe'
  | 'idle'
  | 'light_attack'
  | 'heavy_attack'
  | 'fast_swing'
  | 'powerful_swing'
  | 'air_slash'
  | 'ground_slash'
  | 'weapon_spin'
  | 'weapon_charge'
  | 'weapon_release'
  | 'weapon_hit'
  | 'armor_hit'
  | 'shield_block'
  | 'perfect_parry'
  | 'critical_hit'
  | 'weapon_clash'
  | 'weapon_break'
  | 'ultimate_attack'
  | 'punch_flesh'
  | 'kick_flesh'
  | 'sword_slash_hit'
  | 'parry_clang'
  | 'metal_clash'
  | 'highspeed_rush'
  | 'midair_collision'
  | 'ground_fall'
  | 'shockwave'
  | 'boss_ultimate';

export type WeaponAudioFamily =
  | 'greatsword'
  | 'sword'
  | 'katana'
  | 'daggers'
  | 'halberd'
  | 'hammer'
  | 'staff'
  | 'bow'
  | 'rifle'
  | 'legendary';

export type TargetImpactMaterial = 'flesh' | 'armor' | 'stone' | 'shield' | 'wood' | 'void';

export type MovementAudioAction =
  | 'normal_run'
  | 'sprint'
  | 'extreme_sprint'
  | 'super_jump'
  | 'double_jump'
  | 'triple_jump'
  | 'backflip'
  | 'frontflip'
  | 'wall_run'
  | 'wall_jump'
  | 'slide'
  | 'dash'
  | 'high_speed_dash'
  | 'teleport'
  | 'grappling_hook'
  | 'free_flight'
  | 'high_speed_flight'
  | 'spiral_flight'
  | 'aerial_chase'
  | 'water_running'
  | 'meteor_descent'
  | 'meteor_landing'
  | 'hovering'
  | 'landing'
  | 'heavy_landing';

export type SurfaceMaterial = 'grass' | 'stone' | 'water' | 'snow' | 'sand' | 'wood' | 'metal';

export type ReverbEnvironment = 'outdoor' | 'forest' | 'mountain' | 'cave' | 'temple' | 'arena' | 'coliseum';

export type MusicMood =
  | 'exploration'
  | 'adventure'
  | 'combat'
  | 'intense_combat'
  | 'chase'
  | 'aerial_combat'
  | 'boss'
  | 'final_boss'
  | 'victory'
  | 'defeat'
  | 'cinematic';

export type BossAudioStage =
  | 'intro'
  | 'awakening'
  | 'roar'
  | 'movement'
  | 'attack'
  | 'charge'
  | 'special'
  | 'ultimate'
  | 'damage'
  | 'enrage'
  | 'phase_transition'
  | 'defeat'
  | 'sky_drop';

export type UiAudioKind =
  | 'click'
  | 'tab'
  | 'equip'
  | 'potion_hp'
  | 'potion_mp'
  | 'level_up'
  | 'berserk'
  | 'immortal'
  | 'camera'
  | 'weather'
  | 'quest_claim'
  | 'upgrade';

export type AudioLodLevel = 'near' | 'mid' | 'far';

export interface SpatialEmitOptions {
  worldPos?: THREE.Vector3 | { x: number; y: number; z: number };
  velocity?: { x: number; y: number; z: number };
  priority?: number; // 1 (lowest ambient) .. 10 (boss roar / ultimate / player UI)
  maxDistance?: number;
  bypassCulling?: boolean;
  reverbSend?: number; // 0..1
  pitchScale?: number;
  throttleKey?: string;
  throttleMs?: number;
}

export interface AudioDirectorTelemetry {
  state: AudioDirectorState;
  musicMood: MusicMood;
  musicBpm: number;
  musicIntensity: number;
  reverbEnv: ReverbEnvironment;
  surfaceMaterial: SurfaceMaterial;
  activeVoices: number;
  maxVoices: number;
  culledCount: number;
  throttledCount: number;
  stolenCount: number;
  occludedCount: number;
  duckLevel: number;
  sampleRate: number;
}

export const AUDIO_STATE_LABELS_VI: Record<AudioDirectorState, string> = {
  EXPLORATION: 'Thám Hiểm',
  NORMAL_MOVEMENT: 'Di Chuyển',
  HIGH_SPEED_MOVEMENT: 'Siêu Tốc Độ',
  FLIGHT: 'Bay Tự Do',
  AERIAL_COMBAT: 'Không Chiến',
  GROUND_COMBAT: 'Giao Chiến',
  INTENSE_COMBAT: 'Hỗn Chiến Ác Liệt',
  BOSS_BATTLE: 'Boss Chiến',
  BOSS_PHASE_CHANGE: 'Boss Chuyển Giai Đoạn',
  ENVIRONMENTAL_HAZARD: 'Thiên Tai Thời Tiết',
  VICTORY: 'Chiến Thắng',
  DEFEAT: 'Thất Bại',
  CINEMATIC: 'Điện Ảnh',
};

export const MUSIC_MOOD_LABELS_VI: Record<MusicMood, string> = {
  exploration: 'Thanh Bình Cổ Đại',
  adventure: 'Hành Trình Lục Địa',
  combat: 'Xung Trận',
  intense_combat: 'Cuồng Chiến Huyền Thoại',
  chase: 'Truy Kích Tốc Độ',
  aerial_combat: 'Chiến Trường Trên Không',
  boss: 'Áp Lực Ma Vương',
  final_boss: 'Tử Chiến Tối Thượng',
  victory: 'Khải Hoàn Ca',
  defeat: 'Bi Ca Chiến Trường',
  cinematic: 'Cao Trào Điện Ảnh',
};
