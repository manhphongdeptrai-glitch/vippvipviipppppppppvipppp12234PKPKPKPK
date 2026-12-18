import { BiomeId, WeatherMode } from '../types/game';
import { AdaptiveMusicEngine } from './AdaptiveMusicEngine';
import { AudioMixer } from './AudioMixer';
import {
  AUDIO_STATE_LABELS_VI,
  AudioDirectorState,
  AudioDirectorTelemetry,
  AudioSettings,
  BossAudioStage,
  MovementAudioAction,
  MUSIC_MOOD_LABELS_VI,
  MusicMood,
  ReverbEnvironment,
  SpatialEmitOptions,
  SurfaceMaterial,
  TargetImpactMaterial,
  UiAudioKind,
  WeaponAudioEvent,
  WeaponAudioFamily,
} from './AudioTypes';
import { SolidObstacle } from './environment';
import { EnvironmentAudioEngine } from './EnvironmentAudioEngine';
import { BattlefieldMapId } from './MapManager';
import { MovementAudioKind } from './MovementCore';
import {
  SkillAudioContextHint,
  SkillAudioEngine,
  SkillSoundSignature,
} from './SkillAudioEngine';
import { SkillElement } from './SkillCore';
import { AudioKind } from './types_bridge';
import type { SkillAudioStage } from './audio';

export interface DirectorFrameSnapshot {
  realDt: number;
  elapsed: number;
  listenerPos: { x: number; y: number; z: number };
  listenerFwd: { x: number; y: number; z: number };
  listenerUp: { x: number; y: number; z: number };
  playerPos: { x: number; y: number; z: number };
  playerSpeed: number;
  altitudeMeters: number;
  grounded: boolean;
  isFlying: boolean;
  isWaterRunning: boolean;
  inCombat: boolean;
  nearbyHostiles: number;
  combatHeat: number;
  bossActive: boolean;
  bossPhase: 1 | 2 | 3;
  weather: WeatherMode;
  biome: BiomeId;
  mapId: BattlefieldMapId;
  slowMoActive: boolean;
  playerDead: boolean;
  victoryBannerActive: boolean;
  nearWater: boolean;
}

interface WeaponProfileSpec {
  pitchBase: number;
  metalRingHz: number;
  whooshCutHz: number;
  weight: number;
  hasEnergy: boolean;
}

const WEAPON_PROFILES: Record<WeaponAudioFamily, WeaponProfileSpec> = {
  greatsword: { pitchBase: 92, metalRingHz: 940, whooshCutHz: 560, weight: 1.45, hasEnergy: true },
  sword: { pitchBase: 195, metalRingHz: 1580, whooshCutHz: 1250, weight: 1.0, hasEnergy: true },
  katana: { pitchBase: 270, metalRingHz: 2250, whooshCutHz: 2100, weight: 0.85, hasEnergy: true },
  daggers: { pitchBase: 390, metalRingHz: 2650, whooshCutHz: 2650, weight: 0.65, hasEnergy: false },
  halberd: { pitchBase: 120, metalRingHz: 1180, whooshCutHz: 820, weight: 1.32, hasEnergy: true },
  hammer: { pitchBase: 74, metalRingHz: 680, whooshCutHz: 420, weight: 1.6, hasEnergy: false },
  staff: { pitchBase: 340, metalRingHz: 1760, whooshCutHz: 1650, weight: 0.9, hasEnergy: true },
  bow: { pitchBase: 460, metalRingHz: 2400, whooshCutHz: 2800, weight: 0.72, hasEnergy: false },
  rifle: { pitchBase: 150, metalRingHz: 1920, whooshCutHz: 1450, weight: 1.15, hasEnergy: true },
  legendary: { pitchBase: 240, metalRingHz: 2050, whooshCutHz: 1850, weight: 1.35, hasEnergy: true },
};

export function resolveWeaponFamily(weaponStyle?: string, charClass?: string): WeaponAudioFamily {
  const w = (weaponStyle || '').toLowerCase();
  const c = (charClass || '').toLowerCase();
  if (w === 'katana') return 'katana';
  if (w === 'halberd') return 'halberd';
  if (w === 'voidstaff') return 'staff';
  if (w === 'bow') return 'bow';
  if (w === 'rifle') return 'rifle';
  if (w === 'daggers') return 'daggers';
  if (w === 'greatsword') return 'greatsword';
  if (w === 'gauntlets') return 'hammer';
  if (c.includes('hắc ám') || c.includes('độc')) return 'daggers';
  if (c.includes('cuồng thú') || c.includes('địa thạch') || c.includes('thánh quang')) return 'hammer';
  if (c.includes('hỏa long') || c.includes('huyết ma')) return 'greatsword';
  if (c.includes('hỗn mang') || c.includes('thiên kiếm')) return 'legendary';
  if (c.includes('băng thần') || c.includes('không gian') || c.includes('linh hồn')) return 'staff';
  if (c.includes('phong thần')) return 'bow';
  if (c.includes('cơ giới')) return 'rifle';
  return 'sword';
}

export class AudioDirector {
  public readonly mixer: AudioMixer;
  public readonly music: AdaptiveMusicEngine;
  public readonly environment: EnvironmentAudioEngine;
  public readonly skills: SkillAudioEngine;

  private state: AudioDirectorState = 'EXPLORATION';
  private reverbEnv: ReverbEnvironment = 'outdoor';
  private surfaceMat: SurfaceMaterial = 'grass';

  private recentCombatTimer = 0;
  private bossPhaseTransitionTimer = 0;
  private cinematicTimer = 0;
  private footstepAccum = 0;
  private prevBossPhase: 1 | 2 | 3 = 1;
  private prevVictoryBanner = false;
  private prevPlayerDead = false;

  constructor(initialSettings?: Partial<AudioSettings>) {
    this.mixer = new AudioMixer(initialSettings);
    this.music = new AdaptiveMusicEngine(this.mixer);
    this.environment = new EnvironmentAudioEngine(this.mixer);
    this.skills = new SkillAudioEngine(this.mixer);
  }

  public unlock(): boolean {
    return this.mixer.unlock();
  }

  public isAudioUnlocked(): boolean {
    return this.mixer.isUnlocked();
  }

  public setMuted(muted: boolean) {
    this.mixer.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.mixer.muted;
  }

  public getSettings(): AudioSettings {
    return { ...this.mixer.settings };
  }

  public updateSettings(patch: Partial<AudioSettings>) {
    this.mixer.updateSettings(patch);
  }

  public setWorldGeometry(obstacles: SolidObstacle[], terrainHeightFn: (x: number, z: number) => number) {
    this.mixer.setWorldGeometry(obstacles, terrainHeightFn);
  }

  public getState(): AudioDirectorState {
    return this.state;
  }

  public getStateLabelVi(): string {
    return AUDIO_STATE_LABELS_VI[this.state];
  }

  public getMusicMoodLabelVi(): string {
    return MUSIC_MOOD_LABELS_VI[this.music.getMood()];
  }

  public triggerCinematicMoment(duration = 1.6) {
    this.cinematicTimer = Math.max(this.cinematicTimer, duration);
  }

  public triggerBossPhaseTransition(worldPos?: { x: number; y: number; z: number }) {
    this.bossPhaseTransitionTimer = 2.8;
    this.music.setMood('final_boss', 1.0, true);
    this.music.triggerStinger('boss_phase');
    this.mixer.triggerDucking(0.32, 1.4);
    this.playBossAudio('phase_transition', 'boss', true, worldPos);
  }

  public markCombatActivity(duration = 3.5) {
    this.recentCombatTimer = Math.max(this.recentCombatTimer, duration);
  }

  public scheduleThunderFromFlash(x: number, y: number, z: number) {
    this.environment.scheduleThunderFromFlash(x, y, z, this.mixer.listenerPos);
  }

  // =========================================================================
  // MAIN FRAME UPDATE: Listener, State Machine, Footsteps, Music, Environment
  // =========================================================================
  public update(snap: DirectorFrameSnapshot) {
    const dt = Math.max(0.001, Math.min(0.1, snap.realDt));

    if (this.recentCombatTimer > 0) this.recentCombatTimer = Math.max(0, this.recentCombatTimer - dt);
    if (this.bossPhaseTransitionTimer > 0) this.bossPhaseTransitionTimer = Math.max(0, this.bossPhaseTransitionTimer - dt);
    if (this.cinematicTimer > 0) this.cinematicTimer = Math.max(0, this.cinematicTimer - dt);

    // 1. Sync Real 3D AudioListener every frame
    this.mixer.updateListener(snap.listenerPos, snap.listenerFwd, snap.listenerUp);
    this.mixer.stepFrame(dt);

    // 2. Determine Environmental Reverb & Surface Material
    const nextReverb = this.resolveReverbEnvironment(snap.biome, snap.mapId);
    if (nextReverb !== this.reverbEnv) {
      this.reverbEnv = nextReverb;
      this.mixer.setEnvironmentReverb(nextReverb);
    }
    this.surfaceMat = this.resolveSurfaceMaterial(snap.biome, snap.mapId, snap.isWaterRunning || snap.nearWater);

    // 3. Detect Boss Phase Transition / Victory / Defeat events
    if (snap.bossActive && snap.bossPhase > this.prevBossPhase) {
      this.triggerBossPhaseTransition(snap.playerPos);
    }
    this.prevBossPhase = snap.bossPhase;

    if (snap.victoryBannerActive && !this.prevVictoryBanner) {
      this.music.triggerStinger('victory');
      this.playCinematicImpact('victory', snap.playerPos, 1.2);
    }
    this.prevVictoryBanner = snap.victoryBannerActive;

    if (snap.playerDead && !this.prevPlayerDead) {
      this.music.triggerStinger('defeat');
    }
    this.prevPlayerDead = snap.playerDead;

    // 4. Evaluate 13-State Audio Director Machine & Adaptive Music Mood
    const inAnyCombat = snap.inCombat || this.recentCombatTimer > 0 || snap.nearbyHostiles > 0;
    const isAerial = !snap.grounded || snap.isFlying || snap.altitudeMeters > 2.2;

    let nextState: AudioDirectorState = 'EXPLORATION';
    let nextMood: MusicMood = 'exploration';
    let intensity = 0.2;

    if (snap.victoryBannerActive) {
      nextState = 'VICTORY';
      nextMood = 'victory';
      intensity = 0.85;
    } else if (snap.playerDead) {
      nextState = 'DEFEAT';
      nextMood = 'defeat';
      intensity = 0.25;
    } else if (this.bossPhaseTransitionTimer > 0) {
      nextState = 'BOSS_PHASE_CHANGE';
      nextMood = 'final_boss';
      intensity = 1.0;
    } else if (this.cinematicTimer > 0 || snap.slowMoActive) {
      nextState = 'CINEMATIC';
      nextMood = 'cinematic';
      intensity = 0.92;
    } else if (snap.bossActive) {
      nextState = 'BOSS_BATTLE';
      nextMood = snap.bossPhase >= 2 ? 'final_boss' : 'boss';
      intensity = snap.bossPhase === 3 ? 1.0 : snap.bossPhase === 2 ? 0.94 : 0.84;
    } else if (isAerial && inAnyCombat) {
      nextState = 'AERIAL_COMBAT';
      nextMood = 'aerial_combat';
      intensity = Math.min(0.95, 0.65 + snap.nearbyHostiles * 0.06);
    } else if (snap.nearbyHostiles >= 4 || snap.combatHeat >= 42) {
      nextState = 'INTENSE_COMBAT';
      nextMood = 'intense_combat';
      intensity = Math.min(0.95, 0.72 + snap.nearbyHostiles * 0.04);
    } else if (inAnyCombat) {
      nextState = 'GROUND_COMBAT';
      nextMood = 'combat';
      intensity = Math.min(0.75, 0.48 + snap.nearbyHostiles * 0.06);
    } else if (snap.isFlying) {
      nextState = 'FLIGHT';
      nextMood = snap.playerSpeed >= 22 ? 'aerial_combat' : 'adventure';
      intensity = Math.min(0.68, 0.35 + snap.playerSpeed / 60);
    } else if (snap.playerSpeed >= 18) {
      nextState = 'HIGH_SPEED_MOVEMENT';
      nextMood = 'chase';
      intensity = Math.min(0.75, 0.45 + snap.playerSpeed / 70);
    } else if (snap.weather === 'storm' || snap.weather === 'eclipse') {
      nextState = 'ENVIRONMENTAL_HAZARD';
      nextMood = 'adventure';
      intensity = 0.42;
    } else if (snap.playerSpeed >= 2.2) {
      nextState = 'NORMAL_MOVEMENT';
      nextMood = 'adventure';
      intensity = 0.32;
    } else {
      nextState = 'EXPLORATION';
      nextMood = 'exploration';
      intensity = 0.18;
    }

    this.state = nextState;
    this.music.setMood(nextMood, intensity);

    // 5. Continuous Ground Footsteps Synced to Speed & Surface Material
    if (snap.grounded && !snap.isFlying && snap.playerSpeed > 1.8 && !snap.playerDead) {
      const cadence = Math.max(0.16, Math.min(0.46, 0.44 - snap.playerSpeed * 0.011));
      this.footstepAccum -= dt;
      if (this.footstepAccum <= 0) {
        this.footstepAccum = cadence;
        this.playFootstep(this.surfaceMat, snap.playerSpeed, snap.playerPos);
      }
    } else {
      this.footstepAccum = Math.min(this.footstepAccum, 0.08);
    }

    // 6. Step Adaptive Music & Environmental Audio
    this.music.update(dt);
    this.environment.update(dt, snap.elapsed, {
      biome: snap.biome,
      mapId: snap.mapId,
      weather: snap.weather,
      reverbEnv: this.reverbEnv,
      playerSpeed: snap.playerSpeed,
      altitudeMeters: snap.altitudeMeters,
      nearWater: snap.nearWater || snap.isWaterRunning,
      listenerPos: snap.listenerPos,
    });
  }

  private resolveReverbEnvironment(biome: BiomeId, mapId: BattlefieldMapId): ReverbEnvironment {
    if (mapId === 'dragon_cave') return 'cave';
    if (biome === 'arena' || mapId === 'legend_arena' || mapId === 'monster_warzone') return 'coliseum';
    if (biome === 'ruins' || biome === 'citadel') return 'temple';
    if (biome === 'forest' || mapId === 'sword_forest') return 'forest';
    if (biome === 'highlands' || mapId === 'snow_mountain') return 'mountain';
    return 'outdoor';
  }

  private resolveSurfaceMaterial(biome: BiomeId, mapId: BattlefieldMapId, onWater: boolean): SurfaceMaterial {
    if (onWater) return 'water';
    if (mapId === 'snow_mountain') return 'snow';
    if (biome === 'citadel' || biome === 'ruins' || biome === 'arena' || mapId === 'fire_hell' || mapId === 'dragon_cave') {
      return 'stone';
    }
    if (biome === 'river') return 'sand';
    if (mapId === 'future_city') return 'metal';
    return 'grass';
  }

  // =========================================================================
  // PART 3: AAA WEAPON AUDIO SYSTEM (10 Families × 20 Events)
  // =========================================================================
  public playWeaponEvent(
    event: WeaponAudioEvent,
    family: WeaponAudioFamily,
    opts?: SpatialEmitOptions & {
      comboStep?: number;
      swingSpeed?: number;
      material?: TargetImpactMaterial;
      impactForce?: number;
    },
  ) {
    const key = `wp_${family}_${event}`;
    const cooldown =
      event === 'weapon_hit' || event === 'punch_flesh' || event === 'kick_flesh' || event === 'sword_slash_hit'
        ? 45
        : event === 'weapon_clash' || event === 'metal_clash' || event === 'parry_clang'
          ? 52
          : event === 'midair_collision' || event === 'shockwave'
            ? 85
            : 55;

    this.markCombatActivity(3.0);
    const spec = WEAPON_PROFILES[family];
    const combo = opts?.comboStep ?? 1;
    const speedMult = opts?.swingSpeed ?? 1.0;
    const forceScale = Math.max(0.55, Math.min(1.65, opts?.impactForce ?? 1.0));
    const pitchJitter = (0.94 + Math.random() * 0.12) * (1 + (combo - 1) * 0.06) * speedMult;

    const isCritOrUlt =
      event === 'critical_hit' ||
      event === 'ultimate_attack' ||
      event === 'boss_ultimate' ||
      event === 'perfect_parry' ||
      event === 'parry_clang' ||
      event === 'metal_clash' ||
      event === 'midair_collision' ||
      event === 'shockwave' ||
      event === 'weapon_clash';
    const bus = event === 'ultimate_attack' || event === 'boss_ultimate' ? 'skills' : isCritOrUlt || event.includes('hit') || event.includes('flesh') || event.includes('fall') ? 'combat' : 'weapons';
    const dur =
      event === 'ultimate_attack' || event === 'boss_ultimate'
        ? 0.78
        : event === 'midair_collision' || event === 'shockwave'
          ? 0.56
          : event === 'weapon_charge'
            ? 0.45
            : event === 'weapon_clash' || event === 'metal_clash'
              ? 0.38
              : 0.28;

    const route = this.mixer.allocateRoute(bus, dur, {
      priority: event === 'ultimate_attack' || event === 'boss_ultimate' || event === 'midair_collision' ? 9 : isCritOrUlt ? 8 : 6,
      throttleKey: key,
      throttleMs: cooldown,
      reverbSend: event === 'weapon_clash' || event === 'perfect_parry' || event === 'metal_clash' || event === 'midair_collision' ? 0.45 : undefined,
      ...opts,
    });
    if (!route) return;

    const { ctx, now, input, dopplerScale, lod } = route;
    const pitch = pitchJitter * dopplerScale;
    const baseHz = spec.pitchBase * pitch;

    // 0. Specialized High-Realism Impact, Collision & Rush Events
    if (event === 'punch_flesh' || event === 'kick_flesh') {
      const isKick = event === 'kick_flesh';
      const vol = (isKick ? 0.24 : 0.19) * forceScale;
      this.spawnToneSweep(ctx, input, now, isKick ? 132 : 168, isKick ? 34 : 46, isKick ? 0.19 : 0.14, 'triangle', vol);
      this.spawnFilteredNoise(ctx, input, now, 0.11, 'lowpass', isKick ? 920 : 1250, 160, 0.14 * forceScale);
      return;
    }
    if (event === 'sword_slash_hit') {
      this.spawnFilteredNoise(ctx, input, now, 0.14, 'bandpass', 2400 * pitch, 680, 0.17 * forceScale);
      this.spawnToneSweep(ctx, input, now, 220 * pitch, 48, 0.16, 'sawtooth', 0.16 * forceScale);
      this.spawnMetallicShimmer(ctx, input, now, spec.metalRingHz * pitch, 0.24, 0.11 * forceScale);
      return;
    }
    if (event === 'midair_collision') {
      // Heavy 3D sky collision boom + metallic ring + shockwave burst
      this.mixer.triggerDucking(0.32, 0.55);
      this.spawnToneSweep(ctx, input, now, 185, 32, 0.44, 'sawtooth', 0.28 * forceScale);
      this.spawnToneSweep(ctx, input, now, 92, 24, 0.52, 'sine', 0.26 * forceScale);
      this.spawnFilteredNoise(ctx, input, now, 0.36, 'bandpass', 1900, 260, 0.24 * forceScale);
      this.spawnMetallicShimmer(ctx, input, now, 2420 * pitch, 0.38, 0.18 * forceScale);
      return;
    }
    if (event === 'ground_fall' || event === 'shockwave') {
      const isWave = event === 'shockwave';
      this.spawnToneSweep(ctx, input, now, isWave ? 130 : 96, 26, isWave ? 0.42 : 0.28, 'sine', (isWave ? 0.25 : 0.2) * forceScale);
      this.spawnFilteredNoise(ctx, input, now, isWave ? 0.34 : 0.22, 'lowpass', 780, 95, 0.2 * forceScale);
      return;
    }
    if (event === 'highspeed_rush') {
      this.spawnFilteredNoise(ctx, input, now, 0.28, 'bandpass', 720 * pitch, 2800 * pitch, 0.16 * forceScale);
      this.spawnToneSweep(ctx, input, now, 180 * pitch, 540 * pitch, 0.22, 'sine', 0.11 * forceScale);
      return;
    }
    if (event === 'boss_ultimate') {
      this.mixer.triggerDucking(0.45, 0.85);
      this.spawnToneSweep(ctx, input, now, 160, 24, 0.72, 'sawtooth', 0.3);
      this.spawnFilteredNoise(ctx, input, now, 0.56, 'bandpass', 1400, 180, 0.26);
      this.spawnMetallicShimmer(ctx, input, now, 1180 * pitch, 0.52, 0.16);
      return;
    }

    // 1. Draw / Sheathe / Idle
    if (event === 'draw' || event === 'sheathe' || event === 'idle') {
      this.spawnMetallicShimmer(ctx, input, now, spec.metalRingHz * (event === 'draw' ? 1.15 : 0.85), 0.16, 0.08);
      this.spawnFilteredNoise(ctx, input, now, 0.14, 'bandpass', spec.whooshCutHz, spec.whooshCutHz * 1.4, 0.06);
      return;
    }

    // 2. Charge / Release
    if (event === 'weapon_charge') {
      this.spawnToneSweep(ctx, input, now, baseHz * 0.8, baseHz * 2.2, 0.42, 'sine', 0.12);
      if (lod !== 'far') this.spawnMetallicShimmer(ctx, input, now, spec.metalRingHz, 0.4, 0.07);
      return;
    }
    if (event === 'weapon_release' || event === 'ultimate_attack') {
      const isUlt = event === 'ultimate_attack';
      if (isUlt) {
        this.mixer.triggerDucking(0.45, 0.85);
        this.playCinematicImpact('ultimate', opts?.worldPos, 1.15);
      }
      this.spawnFilteredNoise(ctx, input, now, isUlt ? 0.45 : 0.24, 'bandpass', spec.whooshCutHz * 1.5, spec.whooshCutHz * 0.35, 0.16);
      this.spawnToneSweep(ctx, input, now, baseHz * 2.1, baseHz * 0.42, isUlt ? 0.45 : 0.22, 'sawtooth', 0.14);
      if (spec.hasEnergy) {
        this.spawnMetallicShimmer(ctx, input, now, spec.metalRingHz * 1.35, isUlt ? 0.48 : 0.24, 0.09);
      }
      return;
    }

    // 3. Shield Block / Perfect Parry / Parry Clang / Weapon Clash / Metal Clash / Weapon Break
    if (
      event === 'shield_block' ||
      event === 'perfect_parry' ||
      event === 'parry_clang' ||
      event === 'weapon_clash' ||
      event === 'metal_clash' ||
      event === 'weapon_break'
    ) {
      const isParry = event === 'perfect_parry' || event === 'parry_clang';
      const isClash = event === 'weapon_clash' || event === 'metal_clash';
      if (isParry) this.music.triggerStinger('parry');
      const ringHz = isParry ? 2550 : isClash ? 2180 : 620;
      this.spawnMetallicShimmer(ctx, input, now, ringHz * pitch, isParry || isClash ? 0.42 : 0.25, (isParry ? 0.24 : isClash ? 0.22 : 0.14) * forceScale);
      if (isClash || isParry) {
        this.spawnMetallicShimmer(ctx, input, now, 3260 * pitch, 0.28, 0.16 * forceScale);
        this.spawnMetallicShimmer(ctx, input, now, 1340 * pitch, 0.32, 0.14 * forceScale);
      }
      this.spawnToneSweep(ctx, input, now, isParry ? 440 : isClash ? 360 : 210, 62, 0.18, 'triangle', (isClash ? 0.2 : 0.16) * forceScale);
      this.spawnFilteredNoise(ctx, input, now, 0.14, 'highpass', 1800, 750, (isClash ? 0.17 : 0.12) * forceScale);
      return;
    }

    // 4. Hit Events (weapon_hit, armor_hit, critical_hit) modulated by target material & force
    if (event === 'weapon_hit' || event === 'armor_hit' || event === 'critical_hit') {
      const mat: TargetImpactMaterial = opts?.material || (event === 'armor_hit' ? 'armor' : 'flesh');
      const isCrit = event === 'critical_hit';
      const subVol = (isCrit ? 0.24 : 0.15) * Math.min(1.4, spec.weight) * forceScale;

      this.spawnToneSweep(ctx, input, now, isCrit ? 210 : 145, 38, isCrit ? 0.24 : 0.15, isCrit ? 'sawtooth' : 'triangle', subVol);

      if (mat === 'armor' || mat === 'shield' || mat === 'stone') {
        this.spawnMetallicShimmer(ctx, input, now, (mat === 'stone' ? 540 : 1680) * pitch, 0.2, 0.11 * forceScale);
        this.spawnFilteredNoise(ctx, input, now, 0.14, 'bandpass', 1800, 620, 0.12 * forceScale);
      } else {
        this.spawnFilteredNoise(ctx, input, now, 0.12, 'lowpass', 1100, 180, 0.14 * forceScale);
      }

      if (isCrit && lod !== 'far') {
        this.spawnMetallicShimmer(ctx, input, now, 1320 * pitch, 0.26, 0.1);
      }
      return;
    }

    // 5. All Swing Events (light_attack, heavy_attack, fast_swing, powerful_swing, air_slash, ground_slash, weapon_spin)
    const heavy = event === 'heavy_attack' || event === 'powerful_swing' || event === 'ground_slash';
    const spin = event === 'weapon_spin';
    const swingDur = spin ? 0.34 : heavy ? 0.26 : 0.15;

    if (family === 'bow') {
      // Twang + rapid air arrow zip
      this.spawnToneSweep(ctx, input, now, 520 * pitch, 190, 0.14, 'triangle', 0.13);
      this.spawnFilteredNoise(ctx, input, now, 0.15, 'highpass', 2400, 1100, 0.11);
    } else if (family === 'rifle') {
      // Sharp gunpowder transient + metallic bolt snap
      this.spawnToneSweep(ctx, input, now, 280 * pitch, 48, 0.16, 'sawtooth', 0.2);
      this.spawnFilteredNoise(ctx, input, now, 0.18, 'bandpass', 2600, 420, 0.19);
    } else {
      // Air whoosh + weapon pitch body + optional blade edge shimmer
      const startCut = spec.whooshCutHz * (heavy ? 0.78 : 1.18) * pitch;
      const endCut = startCut * (event === 'air_slash' ? 1.45 : 0.35);
      this.spawnFilteredNoise(ctx, input, now, swingDur, 'bandpass', startCut, endCut, heavy ? 0.16 : 0.12);
      this.spawnToneSweep(
        ctx,
        input,
        now,
        baseHz * (heavy ? 0.95 : 1.35),
        Math.max(45, baseHz * 0.32),
        swingDur * 0.9,
        heavy ? 'sawtooth' : 'triangle',
        0.12 * Math.min(1.3, spec.weight),
      );
      if (lod === 'near' && (spec.hasEnergy || heavy || spin)) {
        this.spawnMetallicShimmer(ctx, input, now, spec.metalRingHz * pitch, swingDur * 0.8, 0.055);
      }
      if (event === 'ground_slash') {
        this.spawnToneSweep(ctx, input, now + 0.04, 110, 36, 0.24, 'sine', 0.16);
      }
    }
  }

  // =========================================================================
  // PART 4: ULTRA MOVEMENT & FLIGHT AUDIO (25 Actions + Surface Footsteps)
  // =========================================================================
  public playFootstep(surface: SurfaceMaterial, speed: number, worldPos?: { x: number; y: number; z: number }) {
    if (!this.mixer.canTrigger('footstep', 130)) return;
    const route = this.mixer.allocateRoute('character', 0.14, {
      worldPos,
      priority: 3,
      reverbSend: 0.12,
    });
    if (!route) return;
    const { ctx, now, input } = route;
    const vScale = Math.min(1.35, 0.5 + speed / 24);
    const jitter = 0.9 + Math.random() * 0.2;

    if (surface === 'water') {
      this.spawnFilteredNoise(ctx, input, now, 0.14, 'bandpass', 1500 * jitter, 460, 0.11 * vScale);
      this.spawnToneSweep(ctx, input, now, 320 * jitter, 140, 0.09, 'sine', 0.06 * vScale);
    } else if (surface === 'stone' || surface === 'metal') {
      this.spawnToneSweep(ctx, input, now, (surface === 'metal' ? 240 : 140) * jitter, 46, 0.08, 'triangle', 0.09 * vScale);
      this.spawnFilteredNoise(ctx, input, now, 0.06, 'highpass', 1600, 900, 0.05 * vScale);
    } else if (surface === 'snow' || surface === 'sand') {
      this.spawnFilteredNoise(ctx, input, now, 0.11, 'bandpass', 2400 * jitter, 1100, 0.08 * vScale);
    } else {
      // Grass / dirt crisp step
      this.spawnFilteredNoise(ctx, input, now, 0.08, 'bandpass', 1100 * jitter, 420, 0.075 * vScale);
      this.spawnToneSweep(ctx, input, now, 105 * jitter, 44, 0.06, 'sine', 0.05 * vScale);
    }
  }

  public playMovementAction(
    action: MovementAudioAction,
    surface: SurfaceMaterial = this.surfaceMat,
    opts?: SpatialEmitOptions,
  ) {
    if (!this.mixer.canTrigger(`mv_${action}`, 65)) return;
    const isHigh = action === 'meteor_landing' || action === 'heavy_landing' || action === 'teleport';
    const route = this.mixer.allocateRoute('character', isHigh ? 0.52 : 0.3, {
      priority: isHigh ? 7 : 5,
      ...opts,
    });
    if (!route) return;
    const { ctx, now, input, dopplerScale } = route;

    switch (action) {
      case 'normal_run':
      case 'sprint':
      case 'extreme_sprint': {
        this.playFootstep(surface, action === 'extreme_sprint' ? 28 : 14, opts?.worldPos);
        if (action !== 'normal_run') {
          this.spawnFilteredNoise(ctx, input, now, 0.22, 'bandpass', 1600, 520, action === 'extreme_sprint' ? 0.14 : 0.08);
        }
        break;
      }
      case 'super_jump':
      case 'double_jump':
      case 'triple_jump':
      case 'wall_jump': {
        const tier = action === 'triple_jump' ? 1.4 : action === 'double_jump' ? 1.2 : 1.0;
        this.spawnFilteredNoise(ctx, input, now, 0.26, 'bandpass', 540 * tier, 2400 * tier, 0.12);
        this.spawnToneSweep(ctx, input, now, 150 * tier * dopplerScale, 580 * tier, 0.24, 'triangle', 0.11);
        break;
      }
      case 'backflip':
      case 'frontflip':
      case 'spiral_flight': {
        this.spawnFilteredNoise(ctx, input, now, 0.28, 'bandpass', 720, 2100, 0.11);
        this.spawnToneSweep(ctx, input, now, 280, 620, 0.14, 'sine', 0.08);
        break;
      }
      case 'wall_run': {
        this.spawnFilteredNoise(ctx, input, now, 0.18, 'bandpass', 1400, 720, 0.1);
        this.spawnToneSweep(ctx, input, now, 160, 88, 0.12, 'triangle', 0.07);
        break;
      }
      case 'slide': {
        this.spawnFilteredNoise(ctx, input, now, 0.3, 'bandpass', 2500, 740, 0.13);
        this.spawnToneSweep(ctx, input, now, 360, 130, 0.24, 'triangle', 0.07);
        break;
      }
      case 'dash':
      case 'high_speed_dash': {
        const boost = action === 'high_speed_dash' ? 1.35 : 1.0;
        this.spawnFilteredNoise(ctx, input, now, 0.24, 'bandpass', 2600 * boost, 340, 0.15 * boost);
        this.spawnToneSweep(ctx, input, now, 380 * boost, 68, 0.2, 'sawtooth', 0.12);
        break;
      }
      case 'teleport': {
        this.spawnToneSweep(ctx, input, now, 1120, 210, 0.22, 'sine', 0.15);
        this.spawnFilteredNoise(ctx, input, now, 0.18, 'highpass', 2000, 520, 0.09);
        break;
      }
      case 'grappling_hook': {
        this.spawnFilteredNoise(ctx, input, now, 0.16, 'highpass', 1900, 3600, 0.1);
        this.spawnToneSweep(ctx, input, now, 540, 1380, 0.16, 'square', 0.08);
        break;
      }
      case 'free_flight':
      case 'high_speed_flight':
      case 'hovering':
      case 'aerial_chase': {
        const hi = action === 'high_speed_flight' || action === 'aerial_chase';
        this.spawnFilteredNoise(ctx, input, now, 0.34, 'bandpass', hi ? 1300 : 720, hi ? 560 : 380, hi ? 0.11 : 0.06);
        this.spawnToneSweep(ctx, input, now, hi ? 290 : 190, hi ? 420 : 230, 0.28, 'sine', 0.07);
        break;
      }
      case 'water_running': {
        this.playFootstep('water', 18, opts?.worldPos);
        break;
      }
      case 'meteor_descent': {
        this.spawnFilteredNoise(ctx, input, now, 0.38, 'bandpass', 1800, 320, 0.16);
        this.spawnToneSweep(ctx, input, now, 420, 95, 0.35, 'sawtooth', 0.13);
        break;
      }
      case 'meteor_landing':
      case 'heavy_landing':
      case 'landing': {
        const isMeteor = action === 'meteor_landing';
        const isHeavy = action === 'heavy_landing' || isMeteor;
        if (isMeteor) {
          this.playCinematicImpact('meteor', opts?.worldPos, 1.15);
        }
        this.spawnToneSweep(ctx, input, now, isMeteor ? 145 : isHeavy ? 115 : 92, 34, isHeavy ? 0.34 : 0.15, 'sine', isHeavy ? 0.2 : 0.11);
        this.spawnFilteredNoise(ctx, input, now, isHeavy ? 0.32 : 0.14, 'lowpass', isHeavy ? 1100 : 580, 85, isHeavy ? 0.16 : 0.09);
        break;
      }
    }
  }

  public mapLegacyMovementKind(kind: MovementAudioKind): MovementAudioAction {
    switch (kind) {
      case 'sonic': return 'high_speed_dash';
      case 'takeoff': return 'super_jump';
      case 'flight': return 'free_flight';
      case 'land': return 'heavy_landing';
      case 'slide': return 'slide';
      case 'grapple': return 'grappling_hook';
      case 'teleport': return 'teleport';
      case 'water': return 'water_running';
      case 'spin': return 'spiral_flight';
      case 'pursuit': return 'aerial_chase';
      case 'meteor': return 'meteor_landing';
      case 'god': return 'high_speed_flight';
    }
  }

  // =========================================================================
  // PART 7: BOSS, SPECIES MONSTER & SKY-DROP AUDIO DIRECTOR
  // =========================================================================
  public playBossAudio(
    stage: BossAudioStage,
    creatureKind: string = 'boss',
    isBoss = true,
    worldPos?: { x: number; y: number; z: number },
  ) {
    if (stage === 'sky_drop') {
      const route = this.mixer.allocateRoute('combat', 0.42, {
        worldPos,
        priority: isBoss ? 8 : 5,
        maxDistance: isBoss ? 180 : 95,
        reverbSend: 0.25,
        throttleKey: `sky_drop_${isBoss ? 'boss' : 'mob'}`,
        throttleMs: isBoss ? 180 : 280,
      });
      if (!route) return;
      const { ctx, now, input } = route;
      this.spawnToneSweep(ctx, input, now, isBoss ? 860 : 1240, isBoss ? 140 : 220, 0.36, 'triangle', isBoss ? 0.14 : 0.09);
      this.spawnFilteredNoise(ctx, input, now, 0.38, 'bandpass', 1800, 320, isBoss ? 0.14 : 0.09);
      return;
    }

    const dur = stage === 'roar' || stage === 'enrage' || stage === 'phase_transition' || stage === 'ultimate' ? 0.85 : 0.38;
    const route = this.mixer.allocateRoute(stage === 'ultimate' ? 'cinematic' : 'combat', dur, {
      worldPos,
      priority: isBoss ? 9 : 6,
      maxDistance: isBoss ? 220 : 105,
      reverbSend: 0.36,
      throttleKey: `boss_${creatureKind}_${stage}`,
      throttleMs: isBoss ? 140 : 190,
    });
    if (!route) return;
    const { ctx, now, input } = route;

    const scaleWeight = isBoss || creatureKind === 'ancient_boss'
      ? 1.45
      : creatureKind === 'golem' || creatureKind === 'stone_golem' || creatureKind === 'dragon'
        ? 1.2
        : 0.85;
    const pitchBase = isBoss ? 68 : creatureKind === 'wolf' ? 165 : creatureKind === 'wraith' || creatureKind === 'shadow_beast' ? 320 : creatureKind === 'goblin' ? 240 : 94;

    if (stage === 'roar' || stage === 'awakening' || stage === 'enrage' || stage === 'phase_transition' || stage === 'intro') {
      if (isBoss) this.mixer.triggerDucking(0.38, 1.0);
      this.spawnToneSweep(ctx, input, now, pitchBase * 1.25, pitchBase * 0.58, 0.72, 'sawtooth', 0.22 * scaleWeight);
      this.spawnToneSweep(ctx, input, now, pitchBase * 0.65, 34, 0.75, 'sine', 0.2 * scaleWeight);
      this.spawnFilteredNoise(ctx, input, now, 0.68, 'bandpass', 520, 140, 0.16 * scaleWeight);
    } else if (stage === 'charge' || stage === 'special' || stage === 'ultimate') {
      this.spawnToneSweep(ctx, input, now, pitchBase * 1.1, pitchBase * 3.1, 0.45, 'sawtooth', 0.16 * scaleWeight);
      this.spawnFilteredNoise(ctx, input, now, 0.4, 'bandpass', 700, 2100, 0.13);
      if (stage === 'ultimate') {
        this.playCinematicImpact('boss_roar', worldPos, 1.3);
      }
    } else if (stage === 'movement') {
      this.spawnToneSweep(ctx, input, now, 72, 30, 0.2, 'sine', 0.14 * scaleWeight);
      this.spawnFilteredNoise(ctx, input, now, 0.16, 'lowpass', 360, 80, 0.1);
    } else if (stage === 'defeat') {
      this.spawnToneSweep(ctx, input, now, pitchBase * 1.4, 28, 0.9, 'sawtooth', 0.24);
      this.spawnFilteredNoise(ctx, input, now, 0.85, 'lowpass', 950, 75, 0.18);
    } else {
      // Species-distinct attack / damage signatures
      if (creatureKind === 'wolf') {
        // Resonant wolf howl + bite snap
        this.spawnToneSweep(ctx, input, now, 210, 460, 0.14, 'triangle', 0.12);
        this.spawnToneSweep(ctx, input, now + 0.14, 460, 240, 0.24, 'triangle', 0.11);
        this.spawnFilteredNoise(ctx, input, now, 0.08, 'highpass', 1800, 750, 0.1);
      } else if (creatureKind === 'golem' || creatureKind === 'stone_golem') {
        // Heavy granite rock crush + deep thud
        this.spawnToneSweep(ctx, input, now, 84, 32, 0.3, 'sine', 0.2);
        this.spawnFilteredNoise(ctx, input, now, 0.26, 'lowpass', 620, 95, 0.17);
      } else if (creatureKind === 'wraith' || creatureKind === 'shadow_beast') {
        // Eerie dual-detuned spectral screech
        this.spawnToneSweep(ctx, input, now, 560, 940, 0.16, 'sine', 0.11);
        this.spawnToneSweep(ctx, input, now + 0.04, 595, 380, 0.28, 'sine', 0.1);
        this.spawnFilteredNoise(ctx, input, now, 0.26, 'bandpass', 2400, 900, 0.1);
      } else if (creatureKind === 'dragon' || creatureKind === 'fire_monster') {
        // Wing rush + blazing dragon snarl
        this.spawnToneSweep(ctx, input, now, 130, 52, 0.34, 'sawtooth', 0.18);
        this.spawnFilteredNoise(ctx, input, now, 0.32, 'bandpass', 1100, 280, 0.16);
      } else if (creatureKind === 'ice_monster') {
        // Crystalline ice shatter slash
        this.spawnMetallicShimmer(ctx, input, now, 2100, 0.24, 0.11);
        this.spawnFilteredNoise(ctx, input, now, 0.2, 'highpass', 2800, 1200, 0.13);
      } else if (creatureKind === 'goblin' || creatureKind === 'skeleton') {
        // Crisp clatter / rapid metallic swipe
        this.spawnMetallicShimmer(ctx, input, now, 1680, 0.14, 0.09);
        this.spawnToneSweep(ctx, input, now, 260, 95, 0.14, 'triangle', 0.12);
      } else {
        this.spawnToneSweep(ctx, input, now, pitchBase * 1.6, 46, 0.22, 'sawtooth', 0.15 * scaleWeight);
        this.spawnFilteredNoise(ctx, input, now, 0.18, 'lowpass', 850, 140, 0.12);
      }
    }
  }

  public playLegionClash(worldPos: { x: number; y: number; z: number }) {
    const route = this.mixer.allocateRoute('weapons', 0.22, {
      worldPos,
      priority: 2,
      maxDistance: 68,
      reverbSend: 0.2,
      throttleKey: 'legion_clash',
      throttleMs: 165,
    });
    if (!route) return;
    const { ctx, now, input } = route;
    const ring = 1450 + Math.random() * 680;
    this.spawnMetallicShimmer(ctx, input, now, ring, 0.18, 0.065);
    this.spawnToneSweep(ctx, input, now, 140, 54, 0.12, 'triangle', 0.07);
    this.spawnFilteredNoise(ctx, input, now, 0.11, 'highpass', 1900, 750, 0.055);
  }

  public playUiSfx(kind: UiAudioKind) {
    const isHeroic = kind === 'level_up' || kind === 'berserk' || kind === 'immortal' || kind === 'upgrade';
    const route = this.mixer.allocateRoute(isHeroic ? 'cinematic' : 'ui', isHeroic ? 0.72 : 0.28, {
      priority: 9,
      bypassCulling: true,
      reverbSend: isHeroic ? 0.3 : 0.1,
      throttleKey: `ui_${kind}`,
      throttleMs: 45,
    });
    if (!route) return;
    const { ctx, now, input } = route;

    switch (kind) {
      case 'level_up': {
        [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
          this.spawnToneSweep(ctx, input, now + idx * 0.075, hz, hz * 1.01, 0.34, 'triangle', 0.11);
        });
        this.spawnMetallicShimmer(ctx, input, now + 0.18, 1567.98, 0.45, 0.08);
        break;
      }
      case 'berserk': {
        this.mixer.triggerDucking(0.45, 0.75);
        this.spawnToneSweep(ctx, input, now, 95, 36, 0.55, 'sawtooth', 0.2);
        this.spawnToneSweep(ctx, input, now, 220, 440, 0.42, 'triangle', 0.12);
        this.spawnFilteredNoise(ctx, input, now, 0.5, 'bandpass', 580, 1800, 0.15);
        break;
      }
      case 'immortal': {
        this.spawnToneSweep(ctx, input, now, 392, 784, 0.32, 'sine', 0.12);
        this.spawnMetallicShimmer(ctx, input, now + 0.04, 1568, 0.42, 0.09);
        break;
      }
      case 'potion_hp': {
        this.spawnToneSweep(ctx, input, now, 440, 880, 0.24, 'sine', 0.1);
        this.spawnToneSweep(ctx, input, now + 0.08, 659, 987, 0.22, 'triangle', 0.08);
        break;
      }
      case 'potion_mp': {
        this.spawnToneSweep(ctx, input, now, 620, 1240, 0.24, 'sine', 0.1);
        this.spawnMetallicShimmer(ctx, input, now + 0.06, 1760, 0.26, 0.07);
        break;
      }
      case 'upgrade':
      case 'quest_claim': {
        this.spawnMetallicShimmer(ctx, input, now, 1318, 0.24, 0.1);
        this.spawnMetallicShimmer(ctx, input, now + 0.09, 1760, 0.3, 0.11);
        break;
      }
      case 'equip': {
        this.spawnMetallicShimmer(ctx, input, now, 1420, 0.16, 0.085);
        this.spawnToneSweep(ctx, input, now, 220, 95, 0.1, 'triangle', 0.08);
        break;
      }
      case 'camera': {
        this.spawnFilteredNoise(ctx, input, now, 0.09, 'bandpass', 1800, 900, 0.07);
        this.spawnToneSweep(ctx, input, now, 740, 520, 0.08, 'sine', 0.06);
        break;
      }
      case 'weather': {
        this.spawnFilteredNoise(ctx, input, now, 0.24, 'bandpass', 520, 1600, 0.09);
        break;
      }
      case 'tab': {
        this.spawnToneSweep(ctx, input, now, 540, 720, 0.07, 'sine', 0.07);
        break;
      }
      case 'click':
      default: {
        this.spawnToneSweep(ctx, input, now, 680, 860, 0.055, 'sine', 0.06);
        break;
      }
    }
  }

  // =========================================================================
  // PART 9: CINEMATIC IMPACT & 8-STAGE SKILL SYNTHESIS
  // =========================================================================
  public playCinematicImpact(
    kind: 'slash' | 'explosion' | 'beam' | 'lightning' | 'ground_break' | 'meteor' | 'boss_roar' | 'ultimate' | 'crit' | 'parry' | 'finisher' | 'victory',
    worldPos?: { x: number; y: number; z: number },
    powerScale = 1.0,
  ) {
    if (!this.mixer.canTrigger(`cin_${kind}`, 70)) return;
    const isVictory = kind === 'victory';
    const route = this.mixer.allocateRoute('cinematic', isVictory ? 1.1 : 0.72, {
      worldPos,
      priority: 9,
      maxDistance: 200,
      reverbSend: 0.42,
    });
    if (!route) return;
    const { ctx, now, input } = route;
    const amp = Math.min(1.4, powerScale);

    if (isVictory) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        this.spawnToneSweep(ctx, input, now + idx * 0.09, freq, freq * 1.005, 0.36, 'triangle', 0.12);
      });
      return;
    }

    // Layer 1: Transient Snap
    this.spawnFilteredNoise(ctx, input, now, 0.06, 'highpass', 2800, 1200, 0.15 * amp);
    // Layer 2: Controlled Sub-Bass Punch (40-85 Hz)
    this.spawnToneSweep(ctx, input, now, 92, 34, 0.42, 'sine', 0.24 * amp);
    // Layer 3: Mid Body Slam
    this.spawnToneSweep(ctx, input, now, kind === 'lightning' ? 420 : 175, 48, 0.32, 'sawtooth', 0.16 * amp);
    // Layer 4 & 5: Energy Texture + High Crisp Detail
    this.spawnFilteredNoise(ctx, input, now, 0.44, 'lowpass', kind === 'lightning' ? 3200 : 1350, 95, 0.18 * amp);
    if (kind === 'ultimate' || kind === 'parry' || kind === 'finisher' || kind === 'crit') {
      this.spawnMetallicShimmer(ctx, input, now, kind === 'parry' ? 2300 : 1480, 0.38, 0.11 * amp);
    }
  }

  public playSkillStage(
    stage: SkillAudioStage,
    elementOrHint: SkillElement | SkillAudioContextHint,
    posOrDist: { x: number; y: number; z: number } | number = 0,
    pitchScale = 1.0,
    isUltimate = false,
  ) {
    const hint: SkillAudioContextHint =
      typeof elementOrHint === 'string'
        ? { element: elementOrHint, pitchScale, isUltimate }
        : elementOrHint;
    this.skills.playSkillStage(stage, hint, posOrDist);
  }

  public previewSkillSignature(sig: SkillSoundSignature, worldPos?: { x: number; y: number; z: number }) {
    this.skills.previewSignature(sig, worldPos);
  }

  public playEffect(kind: AudioKind, worldPos?: { x: number; y: number; z: number }) {
    if (kind === 'swing') return this.playWeaponEvent('light_attack', 'sword', { worldPos });
    if (kind === 'hit') return this.playWeaponEvent('weapon_hit', 'sword', { worldPos });
    if (kind === 'crit') return this.playWeaponEvent('critical_hit', 'sword', { worldPos });
    if (kind === 'roar') return this.playBossAudio('roar', 'boss', true, worldPos);
    if (kind === 'victory') return this.playCinematicImpact('victory', worldPos);
    if (kind === 'thunder') {
      const p = worldPos || this.mixer.listenerPos;
      return this.scheduleThunderFromFlash(p.x + 24, p.y + 22, p.z - 18);
    }
    if (kind === 'explosion') return this.playCinematicImpact('explosion', worldPos, 1.1);
    if (kind === 'teleport') return this.playMovementAction('teleport', this.surfaceMat, { worldPos });
    if (kind === 'fly') return this.playMovementAction('free_flight', this.surfaceMat, { worldPos });
    if (kind === 'slide') return this.playMovementAction('slide', this.surfaceMat, { worldPos });
    if (kind === 'dive') return this.playMovementAction('meteor_landing', this.surfaceMat, { worldPos });
    if (kind === 'pillar') return this.playCinematicImpact('ground_break', worldPos, 1.0);
    if (kind === 'charge') return this.playWeaponEvent('weapon_charge', 'legendary', { worldPos });
    if (kind === 'timeFreeze') return this.skills.playSkillStage('impact', { element: 'cosmic', effect: 'timeFreeze' }, worldPos || 0);
    if (kind === 'flame') return this.skills.playSkillStage('impact', { element: 'fire', pattern: 'fire_tornado' }, worldPos || 0);
    if (kind === 'frost') return this.skills.playSkillStage('impact', { element: 'ice', pattern: 'ice_storm' }, worldPos || 0);
    if (kind === 'storm') return this.skills.playSkillStage('impact', { element: 'lightning', pattern: 'lightning_spear' }, worldPos || 0);
    if (kind === 'aegis') return this.skills.playSkillStage('impact', { element: 'holy', pattern: 'energy_dome' }, worldPos || 0);
  }

  public getTelemetry(): AudioDirectorTelemetry {
    return {
      state: this.state,
      musicMood: this.music.getMood(),
      musicBpm: this.music.getBpm(),
      musicIntensity: Number(this.music.getIntensity().toFixed(2)),
      reverbEnv: this.reverbEnv,
      surfaceMaterial: this.surfaceMat,
      activeVoices: this.mixer.getActiveVoiceCount(),
      maxVoices: this.mixer.getMaxVoices(),
      culledCount: this.mixer.culledCount,
      throttledCount: this.mixer.throttledCount,
      stolenCount: this.mixer.stolenCount,
      occludedCount: this.mixer.occludedCount,
      duckLevel: Number(this.mixer.getDuckLevel().toFixed(2)),
      sampleRate: this.mixer.ctx?.sampleRate || 44100,
    };
  }

  // =========================================================================
  // LOW-LEVEL SYNTHESIS HELPERS (Routed cleanly into AllocatedRoute)
  // =========================================================================
  private spawnToneSweep(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    fStart: number,
    fEnd: number,
    dur: number,
    type: OscillatorType,
    peakGain: number,
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, fStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, fEnd), now + Math.max(0.03, dur));
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + Math.min(0.025, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0005, now + Math.max(0.04, dur));
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private spawnMetallicShimmer(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    hz: number,
    dur: number,
    peakGain: number,
  ) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(120, hz), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(100, hz * 1.18), now + dur);
    g.gain.setValueAtTime(Math.max(0.001, peakGain), now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private spawnFilteredNoise(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    dur: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
  ) {
    const buf = this.mixer.noisePink || this.mixer.noiseWhite;
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(Math.max(40, freqStart), now);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  public dispose() {
    this.music.dispose();
    this.environment.dispose();
    this.mixer.dispose();
  }
}
