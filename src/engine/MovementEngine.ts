import * as THREE from 'three';
import { HeroAnimState } from './characterRig';
import { SolidObstacle } from './environment';
import { getMovementSkillsForArchetype, getArchetypeProfile } from './MovementCatalog200';
import {
  MOVEMENT_CATEGORIES,
  MovementArchetypeId,
  MovementAudioKind,
  MovementCategoryId,
  MovementPhysicsProfile,
  MovementSkillDefinition,
} from './MovementCore';
import { TerrainSystem, WATER_LEVEL } from './terrain';
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';
import { VfxSystem } from './vfx';

export interface FighterMovementState {
  archetypeId: MovementArchetypeId;
  profile: MovementPhysicsProfile;
  skills: MovementSkillDefinition[];
  cooldowns: Float32Array;

  // 3D Velocity & Momentum
  vx: number;
  vy: number;
  vz: number;
  speedHoriz: number;
  turnLean: number;
  slopePitch: number;
  prevYaw: number;

  // Ground / Air / Multi-jump
  grounded: boolean;
  wasAirborne: boolean;
  jumpCount: number;
  coyoteTimer: number;
  landingTimer: number;

  // Active Movement Mode Timers
  isFlying: boolean;
  hoverTimer: number;
  superSpeedTimer: number;
  slideTimer: number;
  wallRunTimer: number;
  wallNormalX: number;
  wallNormalZ: number;
  parkourTimer: number;
  aerialSpinTimer: number;
  spiralTimer: number;
  spiralRadius: number;
  spiralRpm: number;
  spiralPhase: number;
  waterRunTimer: number;
  isWaterRunning: boolean;
  waterStepAccum: number;
  worldTravelTimer: number;
  godModeTimer: number;

  // Meteor Drop State
  meteorPhase: 'none' | 'ascend' | 'dive';
  meteorTimer: number;
  meteorImpactRadius: number;
  meteorDamageMult: number;
  meteorColor: number;

  // Grappling Hook State
  grappleActive: boolean;
  grappleTimer: number;
  grappleTarget: THREE.Vector3;
  grappleColor: number;

  // Shadow Movement Anchor
  shadowAnchorSet: boolean;
  shadowAnchorPos: THREE.Vector3;
  shadowTimer: number;

  // Pursuit Chase System
  pursuitActive: boolean;
  pursuitTimer: number;
  pursuitOrbitAngle: number;
  pursuitModeLabel: string;
  lockedTargetId: string | null;

  // Combo Engine
  comboChain: MovementCategoryId[];
  comboTimer: number;
  comboBanner: string | null;
  comboBannerTimer: number;
  lastCategory: MovementCategoryId | null;

  // Active Feedback
  activeSkillId: string | null;
  activeSkillName: string;
  activeSkillColor: number;
  activeAnimOverride: HeroAnimState | null;
  activeAnimOverrideTimer: number;
  afterimageAccum: number;
  flightTrailAccum: number;
}

export interface MovementTargetHint {
  id: string;
  name: string;
  pos: THREE.Vector3;
  velX?: number;
  velZ?: number;
  radius: number;
}

export interface MovementStepInput {
  moveX: number; // normalized desired world X direction
  moveZ: number; // normalized desired world Z direction
  hasInput: boolean;
  sprintHeld: boolean;
  ascendHeld: boolean;
  descendHeld: boolean;
}

export interface MovementHooks {
  onPlaySfx?: (kind: MovementAudioKind, pos: THREE.Vector3) => void;
  onCameraShake?: (intensity: number, duration: number) => void;
  onComboTrigger?: (label: string, colorHex: number, pos: THREE.Vector3) => void;
  onAoeImpact?: (pos: THREE.Vector3, radius: number, damageMult: number, colorHex: number) => void;
  onTeleportEffect?: (from: THREE.Vector3, to: THREE.Vector3, colorHex: number) => void;
}

export class MovementEngine {
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpTo = new THREE.Vector3();
  private readonly _prevTargetPos = new Map<string, { x: number; y: number; z: number }>();

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly vfx: VfxSystem,
    private readonly hooks: MovementHooks = {},
  ) {}

  public createState(archetypeId: MovementArchetypeId): FighterMovementState {
    const profile = getArchetypeProfile(archetypeId);
    const skills = getMovementSkillsForArchetype(archetypeId);
    return {
      archetypeId,
      profile,
      skills,
      cooldowns: new Float32Array(skills.length),
      vx: 0,
      vy: 0,
      vz: 0,
      speedHoriz: 0,
      turnLean: 0,
      slopePitch: 0,
      prevYaw: 0,
      grounded: true,
      wasAirborne: false,
      jumpCount: 0,
      coyoteTimer: 0,
      landingTimer: 0,
      isFlying: false,
      hoverTimer: 0,
      superSpeedTimer: 0,
      slideTimer: 0,
      wallRunTimer: 0,
      wallNormalX: 0,
      wallNormalZ: 1,
      parkourTimer: 0,
      aerialSpinTimer: 0,
      spiralTimer: 0,
      spiralRadius: 3.5,
      spiralRpm: 1.8,
      spiralPhase: 0,
      waterRunTimer: 0,
      isWaterRunning: false,
      waterStepAccum: 0,
      worldTravelTimer: 0,
      godModeTimer: 0,
      meteorPhase: 'none',
      meteorTimer: 0,
      meteorImpactRadius: 8,
      meteorDamageMult: 1.2,
      meteorColor: profile.accentColorHex,
      grappleActive: false,
      grappleTimer: 0,
      grappleTarget: new THREE.Vector3(),
      grappleColor: profile.accentColorHex,
      shadowAnchorSet: false,
      shadowAnchorPos: new THREE.Vector3(),
      shadowTimer: 0,
      pursuitActive: false,
      pursuitTimer: 0,
      pursuitOrbitAngle: 0,
      pursuitModeLabel: 'Sẵn sàng',
      lockedTargetId: null,
      comboChain: [],
      comboTimer: 0,
      comboBanner: null,
      comboBannerTimer: 0,
      lastCategory: null,
      activeSkillId: null,
      activeSkillName: 'Sẵn sàng',
      activeSkillColor: profile.accentColorHex,
      activeAnimOverride: null,
      activeAnimOverrideTimer: 0,
      afterimageAccum: 0,
      flightTrailAccum: 0,
    };
  }

  public switchArchetype(state: FighterMovementState, archetypeId: MovementArchetypeId) {
    state.archetypeId = archetypeId;
    state.profile = getArchetypeProfile(archetypeId);
    state.skills = getMovementSkillsForArchetype(archetypeId);
    state.cooldowns = new Float32Array(state.skills.length);
    state.activeSkillColor = state.profile.accentColorHex;
  }

  private registerComboStep(state: FighterMovementState, category: MovementCategoryId, pos: THREE.Vector3, colorHex: number) {
    const prev = state.lastCategory;
    let comboText: string | null = null;

    if (state.comboTimer > 0 && prev && prev !== category) {
      if ((prev === 'super_speed' || prev === 'hyper_slide') && (category === 'super_jump' || category === 'multi_jump')) {
        comboText = 'COMBO: SIÊU BẬT NHẢY!';
        state.vy += 4.2;
      } else if ((prev === 'super_jump' || prev === 'multi_jump') && category === 'free_flight') {
        comboText = 'COMBO: PHI THIÊN LIÊN HOÀN!';
        state.superSpeedTimer = Math.max(state.superSpeedTimer, 2.0);
      } else if (prev === 'free_flight' && category === 'spiral_flight') {
        comboText = 'COMBO: BÃO XOẮN KHÔNG TRUNG!';
      } else if (prev === 'free_flight' && (category === 'lightning_dash' || category === 'teleport_dash')) {
        comboText = 'COMBO: KHÔNG TRUNG THUẤN THIỂM!';
      } else if (prev === 'wall_run' && (category === 'super_jump' || category === 'multi_jump')) {
        comboText = 'COMBO: BÍCH HỔ ĐẰNG KHÔNG!';
        state.vx += state.wallNormalX * 11;
        state.vz += state.wallNormalZ * 11;
      } else if (prev === 'hyper_slide' && category === 'super_speed') {
        comboText = 'COMBO: TRƯỢT PHÁ ÂM THANH!';
      } else if (prev === 'teleport_dash' && (category === 'aerial_spin' || category === 'meteor_drop')) {
        comboText = 'COMBO: THUẤN DI KHÔNG KÍCH!';
      } else if ((prev === 'hunter_pursuit' || prev === 'aerial_chase') && category === 'free_flight') {
        comboText = 'COMBO: TRUY SÁT TRÊN MÂY!';
      } else if (prev === 'meteor_drop' && category === 'super_speed') {
        comboText = 'COMBO: TIẾP ĐẤT BỨT PHÁ!';
      } else if (prev === 'grappling_hook' && (category === 'super_jump' || category === 'free_flight')) {
        comboText = 'COMBO: MÓC KÉO VƯỢT THÀNH!';
      } else {
        const meta = MOVEMENT_CATEGORIES.find((m) => m.id === category);
        if (meta) comboText = `LIÊN HOÀN: ${meta.nameVi.toUpperCase()}!`;
      }

      // Reduce cooldowns by 18% on valid movement combo!
      for (let i = 0; i < state.cooldowns.length; i++) {
        state.cooldowns[i] *= 0.82;
      }
      if (comboText) {
        state.comboBanner = comboText;
        state.comboBannerTimer = 2.0;
        this.hooks.onComboTrigger?.(comboText, colorHex, pos);
      }
    }

    state.lastCategory = category;
    state.comboTimer = 3.2;
    state.comboChain = [...state.comboChain.slice(-4), category];
  }

  public executeMovementSkill(
    state: FighterMovementState,
    categoryOrId: MovementCategoryId | number | string,
    pos: THREE.Vector3,
    yawRef: { yaw: number },
    obstacles: SolidObstacle[],
    targetHint: MovementTargetHint | null,
    ignoreCooldown = false,
  ): MovementSkillDefinition | null {
    let skill: MovementSkillDefinition | undefined;
    if (typeof categoryOrId === 'number') {
      skill = state.skills[Math.max(0, Math.min(state.skills.length - 1, categoryOrId))];
    } else if (categoryOrId.startsWith('MV-')) {
      skill = state.skills.find((s) => s.id === categoryOrId);
    } else {
      skill = state.skills.find((s) => s.categoryId === categoryOrId);
    }
    if (!skill) return null;

    const cdIdx = skill.categoryIndex;
    if (!ignoreCooldown && state.cooldowns[cdIdx] > 0) return null;

    const cdMult = state.godModeTimer > 0 ? 0.5 : 1.0;
    state.cooldowns[cdIdx] = skill.cooldown * cdMult;
    state.activeSkillId = skill.id;
    state.activeSkillName = skill.name;
    state.activeSkillColor = skill.vfxColorHex;
    state.activeAnimOverride = skill.animState;
    state.activeAnimOverrideTimer = Math.min(1.4, Math.max(0.38, skill.duration * 0.45));

    const fwdX = Math.sin(yawRef.yaw);
    const fwdZ = Math.cos(yawRef.yaw);

    if (targetHint && (skill.behavior === 'pursuit_lock' || skill.behavior === 'aerial_chase' || skill.behavior === 'grapple')) {
      const dx = targetHint.pos.x - pos.x;
      const dz = targetHint.pos.z - pos.z;
      if (dx * dx + dz * dz > 0.04) {
        yawRef.yaw = Math.atan2(dx, dz);
      }
    }

    const dirX = Math.sin(yawRef.yaw);
    const dirZ = Math.cos(yawRef.yaw);

    switch (skill.behavior) {
      case 'speed_burst': {
        state.superSpeedTimer = Math.max(state.superSpeedTimer, skill.duration);
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.4, 4.8, 0.36);
        this.vfx.spawnBurst(pos.x, pos.y + 0.8, pos.z, skill.vfxColorHex, 14, 7.5, 0.8);
        break;
      }
      case 'flight_toggle': {
        state.isFlying = !state.isFlying;
        if (state.isFlying) {
          state.grounded = false;
          state.vy = Math.max(state.vy, skill.impulseUp * 1.38);
          state.vx += dirX * 10;
          state.vz += dirZ * 10;
          state.spiralTimer = Math.max(state.spiralTimer, 0.78);
          state.spiralRadius = Math.max(state.spiralRadius, 3.2);
          state.spiralRpm = Math.max(state.spiralRpm, 2.2);
          state.activeAnimOverride = 'spiral_flight';
          state.activeAnimOverrideTimer = 0.78;
          this.vfx.spawnMagicCircle(pos.x, pos.y, pos.z, skill.vfxColorHex, 3.6, 0.75);
          this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.3, 4.5, 0.4);
          this.vfx.spawnVortex(pos.x, pos.y, pos.z, skill.vfxColorHex, 2.6, 7.5, 0.7);
        } else {
          state.activeAnimOverride = 'landing';
          state.activeAnimOverrideTimer = 0.28;
        }
        break;
      }
      case 'super_jump': {
        state.isFlying = false;
        state.grounded = false;
        state.vy = skill.impulseUp;
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        state.jumpCount = 1;
        this.vfx.spawnShockwave(pos.x, pos.y + 0.08, pos.z, skill.vfxColorHex, 0.5, 5.4, 0.42);
        this.vfx.spawnDebrisDust(pos.x, pos.y, pos.z, 3.2, 8);
        this.hooks.onCameraShake?.(0.16, 0.16);
        break;
      }
      case 'multi_jump': {
        if (state.jumpCount < state.profile.maxJumps || ignoreCooldown) {
          state.grounded = false;
          state.isFlying = false;
          state.jumpCount = Math.min(state.profile.maxJumps, state.jumpCount + 1);
          state.vy = skill.impulseUp * (0.94 + state.jumpCount * 0.06);
          state.vx += dirX * skill.impulseForward;
          state.vz += dirZ * skill.impulseForward;
          state.activeAnimOverride = state.jumpCount >= 3 ? 'triple_jump' : 'double_jump';
          state.activeAnimOverrideTimer = 0.48;
          this.vfx.spawnShockwave(pos.x, pos.y + 0.1, pos.z, skill.vfxColorHex, 0.3, 3.2, 0.32);
          this.vfx.spawnMagicCircle(pos.x, pos.y, pos.z, skill.vfxColorHex, 2.2, 0.5);
        }
        break;
      }
      case 'parkour_vault': {
        state.parkourTimer = skill.duration;
        state.grounded = false;
        state.vy = skill.impulseUp;
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        this.vfx.spawnBurst(pos.x, pos.y + 0.7, pos.z, skill.vfxColorHex, 10, 6.2, 0.7);
        break;
      }
      case 'teleport': {
        const from = this._tmpPos.copy(pos);
        let tx = pos.x + dirX * skill.range;
        let tz = pos.z + dirZ * skill.range;
        if (targetHint && Math.hypot(targetHint.pos.x - pos.x, targetHint.pos.z - pos.z) <= skill.range * 1.45) {
          const tDirX = targetHint.pos.x - pos.x;
          const tDirZ = targetHint.pos.z - pos.z;
          const tLen = Math.max(0.1, Math.hypot(tDirX, tDirZ));
          tx = targetHint.pos.x + (tDirX / tLen) * 2.2;
          tz = targetHint.pos.z + (tDirZ / tLen) * 2.2;
          yawRef.yaw = Math.atan2(-tDirX, -tDirZ);
        }
        const ty = Math.max(this.terrain.getHeightAt(tx, tz) + 0.15, pos.y);
        this.vfx.spawnAfterimage(from.x, from.y, from.z, yawRef.yaw, skill.vfxColorHex);
        this.vfx.spawnSpacePortal(from.x, from.y, from.z, skill.vfxColorHex, 2.0);
        this.vfx.spawnBeamStreak(from.x, from.y + 1.1, from.z, tx, ty + 1.1, tz, skill.vfxColorHex, 1.3, 0.28);
        pos.set(tx, ty, tz);
        state.vx = dirX * 14;
        state.vz = dirZ * 14;
        this.vfx.spawnSpacePortal(tx, ty, tz, skill.vfxColorHex, 2.2);
        this.vfx.spawnShockwave(tx, ty + 0.1, tz, skill.vfxColorHex, 0.3, 4.2, 0.35);
        this.hooks.onTeleportEffect?.(from, pos, skill.vfxColorHex);
        break;
      }
      case 'slide': {
        state.slideTimer = skill.duration;
        state.vx = dirX * Math.max(state.profile.slideSpeed, skill.impulseForward);
        state.vz = dirZ * Math.max(state.profile.slideSpeed, skill.impulseForward);
        this.vfx.spawnAfterimage(pos.x, pos.y, pos.z, yawRef.yaw, skill.vfxColorHex);
        this.vfx.spawnDebrisDust(pos.x, pos.y, pos.z, 2.6, 6);
        break;
      }
      case 'aerial_spin': {
        state.aerialSpinTimer = skill.duration;
        state.grounded = false;
        state.vy = Math.max(state.vy, skill.impulseUp);
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        this.vfx.spawnSlashArc(pos.x, pos.y + 1.0, pos.z, yawRef.yaw, 0, skill.vfxColorHex, 1.4, 4.4, 18, 0.38);
        if (skill.aoeImpactRadius > 0) {
          this.hooks.onAoeImpact?.(pos, skill.aoeImpactRadius, skill.aoeDamageMult, skill.vfxColorHex);
        }
        break;
      }
      case 'grapple': {
        // Search tall obstacle or enemy target within range
        let bestScore = -Infinity;
        let gx = pos.x + dirX * (skill.range * 0.65);
        let gz = pos.z + dirZ * (skill.range * 0.65);
        let gy = this.terrain.getHeightAt(gx, gz) + 9.0;

        if (targetHint) {
          const d = Math.hypot(targetHint.pos.x - pos.x, targetHint.pos.z - pos.z);
          if (d <= skill.range && d > 3) {
            gx = targetHint.pos.x;
            gy = targetHint.pos.y + 2.4;
            gz = targetHint.pos.z;
            bestScore = 1000;
          }
        }
        for (let i = 0; i < obstacles.length; i++) {
          const ob = obstacles[i];
          const dx = ob.x - pos.x;
          const dz = ob.z - pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 5 || d > skill.range || ob.height < 3.0) continue;
          const align = (dx * fwdX + dz * fwdZ) / d;
          const score = align * 40 + ob.height * 2 - d * 0.35;
          if (score > bestScore) {
            bestScore = score;
            gx = ob.x;
            gz = ob.z;
            gy = this.terrain.getHeightAt(ob.x, ob.z) + ob.height * 0.85;
          }
        }
        state.grappleActive = true;
        state.grappleTimer = skill.duration;
        state.grappleTarget.set(gx, gy, gz);
        state.grappleColor = skill.vfxColorHex;
        state.grounded = false;
        this.vfx.spawnBeamStreak(pos.x, pos.y + 1.3, pos.z, gx, gy, gz, skill.vfxColorHex, 0.75, 0.38);
        this.vfx.spawnBurst(gx, gy, gz, skill.vfxColorHex, 10, 5.5, 0.55);
        break;
      }
      case 'lightning_dash': {
        state.superSpeedTimer = Math.max(state.superSpeedTimer, 1.4);
        state.vx = dirX * skill.impulseForward * 1.45;
        state.vz = dirZ * skill.impulseForward * 1.45;
        state.vy = Math.max(state.vy, 3.2);
        this.vfx.spawnAfterimage(pos.x, pos.y, pos.z, yawRef.yaw, skill.vfxColorHex);
        this.vfx.spawnBeamStreak(
          pos.x,
          pos.y + 1.1,
          pos.z,
          pos.x + dirX * 14,
          pos.y + 1.2,
          pos.z + dirZ * 14,
          skill.vfxColorHex,
          1.4,
          0.32,
        );
        this.vfx.spawnLightningBolt(pos.x + dirX * 4, pos.y, pos.z + dirZ * 4, skill.vfxColorHex);
        break;
      }
      case 'wall_run': {
        state.wallRunTimer = skill.duration;
        state.grounded = false;
        state.vy = Math.max(state.vy, skill.impulseUp);
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        this.vfx.spawnBurst(pos.x, pos.y + 0.6, pos.z, skill.vfxColorHex, 10, 5.0, 0.7);
        break;
      }
      case 'meteor_drop': {
        state.isFlying = false;
        state.grounded = false;
        state.meteorPhase = 'ascend';
        state.meteorTimer = 0.28;
        state.meteorImpactRadius = skill.aoeImpactRadius || 9;
        state.meteorDamageMult = skill.aoeDamageMult || 1.4;
        state.meteorColor = skill.vfxColorHex;
        state.vy = Math.max(state.vy, skill.impulseUp);
        state.vx += dirX * 6;
        state.vz += dirZ * 6;
        this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.3, 4.0, 0.35);
        break;
      }
      case 'hover': {
        state.isFlying = true;
        state.hoverTimer = skill.duration;
        state.grounded = false;
        state.vy = Math.max(2.5, skill.impulseUp);
        state.vx *= 0.35;
        state.vz *= 0.35;
        this.vfx.spawnMagicCircle(pos.x, pos.y - 0.1, pos.z, skill.vfxColorHex, 2.8, 0.9);
        break;
      }
      case 'water_run': {
        state.waterRunTimer = skill.duration;
        state.superSpeedTimer = Math.max(state.superSpeedTimer, skill.duration * 0.65);
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        this.vfx.spawnShockwave(pos.x, Math.max(pos.y, WATER_LEVEL) + 0.06, pos.z, 0x38bdf8, 0.3, 4.2, 0.38);
        break;
      }
      case 'spiral_flight': {
        state.isFlying = true;
        state.grounded = false;
        state.spiralTimer = skill.duration;
        state.spiralRadius = skill.spiralRadius || 4.8;
        state.spiralRpm = skill.spiralRpm || 2.35;
        state.vy = Math.max(state.vy, skill.impulseUp * 1.15);
        state.vx += dirX * skill.impulseForward;
        state.vz += dirZ * skill.impulseForward;
        state.activeAnimOverride = 'spiral_flight';
        state.activeAnimOverrideTimer = Math.min(1.8, skill.duration * 0.55);
        this.vfx.spawnVortex(pos.x, pos.y, pos.z, skill.vfxColorHex, state.spiralRadius, 12, 1.1);
        break;
      }
      case 'pursuit_lock': {
        state.pursuitActive = !state.pursuitActive || Boolean(targetHint && state.lockedTargetId !== targetHint.id);
        state.pursuitTimer = state.pursuitActive ? skill.duration : 0;
        if (state.pursuitActive) {
          state.lockedTargetId = targetHint?.id || state.lockedTargetId;
          state.superSpeedTimer = Math.max(state.superSpeedTimer, 3.0);
          this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.3, 4.2, 0.36);
        }
        break;
      }
      case 'aerial_chase': {
        state.isFlying = true;
        state.grounded = false;
        state.pursuitActive = true;
        state.pursuitTimer = skill.duration;
        state.lockedTargetId = targetHint?.id || state.lockedTargetId;
        state.vy = Math.max(state.vy, skill.impulseUp);
        state.vx += dirX * 14;
        state.vz += dirZ * 14;
        this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.4, 5.2, 0.42);
        break;
      }
      case 'shadow_step': {
        if (!state.shadowAnchorSet || state.shadowTimer <= 0) {
          state.shadowAnchorSet = true;
          state.shadowAnchorPos.copy(pos);
          state.shadowTimer = skill.duration;
          for (let c = 0; c < Math.max(2, skill.cloneCount); c++) {
            const ang = yawRef.yaw + (c - 1) * 0.7;
            this.vfx.spawnAfterimage(
              pos.x + Math.sin(ang) * (1.2 + c * 0.7),
              pos.y,
              pos.z + Math.cos(ang) * (1.2 + c * 0.7),
              yawRef.yaw,
              skill.vfxColorHex,
            );
          }
          state.vx += dirX * 16;
          state.vz += dirZ * 16;
        } else {
          // Swap back to anchor position!
          const cur = this._tmpPos.copy(pos);
          this.vfx.spawnAfterimage(cur.x, cur.y, cur.z, yawRef.yaw, skill.vfxColorHex);
          pos.copy(state.shadowAnchorPos);
          state.shadowAnchorSet = false;
          state.shadowTimer = 0;
          this.vfx.spawnSpacePortal(pos.x, pos.y, pos.z, skill.vfxColorHex, 2.2);
          this.hooks.onTeleportEffect?.(cur, pos, skill.vfxColorHex);
        }
        break;
      }
      case 'world_travel': {
        state.worldTravelTimer = skill.duration;
        state.superSpeedTimer = Math.max(state.superSpeedTimer, skill.duration);
        state.isFlying = true;
        state.grounded = false;
        state.vy = Math.max(state.vy, skill.impulseUp);
        state.vx = dirX * skill.impulseForward;
        state.vz = dirZ * skill.impulseForward;
        this.vfx.spawnEnergyDome(pos.x, pos.y, pos.z, skill.vfxColorHex, 6.2, 0.65);
        this.vfx.spawnBeamStreak(pos.x, pos.y + 1, pos.z, pos.x + dirX * 26, pos.y + 8, pos.z + dirZ * 26, skill.vfxColorHex, 1.8, 0.45);
        break;
      }
      case 'god_mode': {
        state.godModeTimer = skill.duration;
        state.superSpeedTimer = Math.max(state.superSpeedTimer, skill.duration);
        state.waterRunTimer = Math.max(state.waterRunTimer, skill.duration);
        state.wallRunTimer = Math.max(state.wallRunTimer, skill.duration);
        state.isFlying = true;
        state.grounded = false;
        state.vy = Math.max(state.vy, skill.impulseUp);
        this.vfx.spawnElementalPillar(pos.x, pos.y, pos.z, skill.vfxColorHex, 2.2, 18, 0.9);
        this.vfx.spawnEnergyDome(pos.x, pos.y, pos.z, skill.vfxColorHex, 7.2, 0.75);
        this.vfx.spawnShockwave(pos.x, pos.y + 0.2, pos.z, skill.vfxColorHex, 0.5, 8.0, 0.52);
        this.hooks.onCameraShake?.(0.28, 0.25);
        if (skill.aoeImpactRadius > 0) {
          this.hooks.onAoeImpact?.(pos, skill.aoeImpactRadius, skill.aoeDamageMult, skill.vfxColorHex);
        }
        break;
      }
    }

    this.hooks.onPlaySfx?.(skill.audioKind, pos);
    this.registerComboStep(state, skill.categoryId, pos, skill.vfxColorHex);
    return skill;
  }

  /**
   * Smart Chase AI & Predictive Intercept + Obstacle Avoidance + Dynamic Mode Switching
   */
  public computePursuitSteering(
    state: FighterMovementState,
    pos: THREE.Vector3,
    yawRef: { yaw: number },
    target: MovementTargetHint,
    obstacles: SolidObstacle[],
    dt: number,
    allowAutoSkills: boolean,
  ): MovementStepInput {
    // Estimate target horizontal velocity safely using previous frame position cache
    const prev = this._prevTargetPos.get(target.id);
    let tvx = target.velX ?? 0;
    let tvz = target.velZ ?? 0;
    if (prev && dt > 0.001) {
      if (tvx === 0 && tvz === 0) {
        tvx = THREE.MathUtils.clamp((target.pos.x - prev.x) / dt, -40, 40);
        tvz = THREE.MathUtils.clamp((target.pos.z - prev.z) / dt, -40, 40);
      }
      prev.x = target.pos.x;
      prev.y = target.pos.y;
      prev.z = target.pos.z;
    } else {
      this._prevTargetPos.set(target.id, { x: target.pos.x, y: target.pos.y, z: target.pos.z });
    }

    const dxRaw = target.pos.x - pos.x;
    const dzRaw = target.pos.z - pos.z;
    const dyRaw = target.pos.y - pos.y;
    const dist = Math.hypot(dxRaw, dzRaw);

    // Predictive lead intercept
    const leadTime = THREE.MathUtils.clamp(dist / Math.max(12, state.profile.superSpeed), 0, 0.85);
    const predX = target.pos.x + tvx * leadTime;
    const predZ = target.pos.z + tvz * leadTime;

    let aimX = predX - pos.x;
    let aimZ = predZ - pos.z;
    const aimLen = Math.max(0.01, Math.hypot(aimX, aimZ));
    aimX /= aimLen;
    aimZ /= aimLen;

    // Circling / Orbiting when close to prevent stacking
    if (dist < 6.5) {
      state.pursuitOrbitAngle += dt * 1.9;
      const side = Math.sin(state.pursuitOrbitAngle) * 0.55;
      const rx = -aimZ;
      const rz = aimX;
      aimX = aimX * 0.72 + rx * side;
      aimZ = aimZ * 0.72 + rz * side;
      const nl = Math.max(0.01, Math.hypot(aimX, aimZ));
      aimX /= nl;
      aimZ /= nl;
    }

    // Obstacle Avoidance Steering Feelers (left & right avoidance)
    let obstacleAhead = false;
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      const ox = ob.x - pos.x;
      const oz = ob.z - pos.z;
      const d = Math.hypot(ox, oz);
      const safeR = ob.radius + 3.2;
      if (d < safeR + 4.5 && d > 0.1) {
        const dotFwd = (ox / d) * aimX + (oz / d) * aimZ;
        if (dotFwd > 0.45) {
          obstacleAhead = true;
          const cross = aimX * (oz / d) - aimZ * (ox / d);
          const pushSign = cross >= 0 ? -1 : 1;
          aimX += -aimZ * pushSign * 0.85;
          aimZ += aimX * pushSign * 0.85;
        }
      }
    }
    const finalLen = Math.max(0.01, Math.hypot(aimX, aimZ));
    aimX /= finalLen;
    aimZ /= finalLen;

    // Dynamic Mode Switching so AI / Locked Player smoothly overcomes gaps, height & water
    let ascend = false;
    let descend = false;

    if (dyRaw > 3.8) {
      state.pursuitModeLabel = 'Đuổi Trên Không';
      ascend = true;
      if (allowAutoSkills && !state.isFlying && state.cooldowns[16] <= 0) {
        this.executeMovementSkill(state, 'aerial_chase', pos, yawRef, obstacles, target);
      } else if (allowAutoSkills && !state.isFlying && state.cooldowns[7] <= 0 && dist < 44) {
        this.executeMovementSkill(state, 'grappling_hook', pos, yawRef, obstacles, target);
      } else if (!state.isFlying && state.grounded) {
        this.executeMovementSkill(state, 'super_jump', pos, yawRef, obstacles, target);
      }
    } else if (dyRaw < -4.0 && state.isFlying) {
      descend = true;
      state.pursuitModeLabel = 'Bổ Nhào Áp Sát';
    } else if (obstacleAhead && state.grounded && allowAutoSkills) {
      state.pursuitModeLabel = 'Parkour Vượt Cản';
      if (state.cooldowns[3] <= 0) {
        this.executeMovementSkill(state, 'parkour_vault', pos, yawRef, obstacles, target);
      } else if (state.cooldowns[9] <= 0) {
        this.executeMovementSkill(state, 'wall_run', pos, yawRef, obstacles, target);
      }
    } else if (dist > ENGINE_TUNING_100.pursuitWorldTravelDist && allowAutoSkills) {
      if (state.cooldowns[18] <= 0) {
        state.pursuitModeLabel = 'Du Hành Truy Sát';
        this.executeMovementSkill(state, 'world_travel', pos, yawRef, obstacles, target);
      } else if (state.cooldowns[14] <= 0) {
        state.pursuitModeLabel = 'Bay Xoắn Áp Sát';
        this.executeMovementSkill(state, 'spiral_flight', pos, yawRef, obstacles, target);
      } else if (state.cooldowns[0] <= 0) {
        state.pursuitModeLabel = 'Siêu Tốc Truy Đuổi';
        this.executeMovementSkill(state, 'super_speed', pos, yawRef, obstacles, target);
      }
    } else if (dist > ENGINE_TUNING_100.pursuitTeleportDist && allowAutoSkills) {
      if (state.cooldowns[4] <= 0) {
        state.pursuitModeLabel = 'Thuấn Di Truy Kích';
        this.executeMovementSkill(state, 'teleport_dash', pos, yawRef, obstacles, target);
      } else if (state.cooldowns[16] <= 0) {
        state.pursuitModeLabel = 'Đuổi Theo Trên Không';
        this.executeMovementSkill(state, 'aerial_chase', pos, yawRef, obstacles, target);
      } else if (state.cooldowns[0] <= 0) {
        state.pursuitModeLabel = 'Siêu Tốc Truy Đuổi';
        this.executeMovementSkill(state, 'super_speed', pos, yawRef, obstacles, target);
      }
    } else if (dist > 14 && allowAutoSkills && state.cooldowns[8] <= 0 && Math.random() < 0.08) {
      state.pursuitModeLabel = 'Lướt Sét Đón Đầu';
      this.executeMovementSkill(state, 'lightning_dash', pos, yawRef, obstacles, target);
    } else {
      state.pursuitModeLabel = state.isFlying ? 'Ngự Không Bám Sát' : 'Chạy Bám Đuổi';
    }

    if (state.isFlying && pos.y < target.pos.y + 1.8) ascend = true;
    if (state.isFlying && pos.y > target.pos.y + 4.5 && dyRaw < -2.2) descend = true;

    return {
      moveX: aimX,
      moveZ: aimZ,
      hasInput: dist > Math.max(1.8, target.radius + 0.8),
      sprintHeld: dist > 7.5,
      ascendHeld: ascend,
      descendHeld: descend,
    };
  }

  /**
   * Core 3D Movement Physics Step (Acceleration, Deceleration, Momentum, Dynamic Gravity,
   * Air Resistance, Ground Friction, Slope Adaptation, Water Run, Wall Run, Grapple, Spiral, Meteor)
   */
  public stepFighterMovementPhysics(
    state: FighterMovementState,
    pos: THREE.Vector3,
    yawRef: { yaw: number },
    input: MovementStepInput,
    dt: number,
    elapsed: number,
    arenaRadius: number,
    obstacles: SolidObstacle[],
    externalKnockVel: THREE.Vector3,
    statusFlags: { dead: boolean; stunned: boolean; slowed: boolean; berserk: boolean; speedScale: number },
  ): { animState: HeroAnimState; moveNorm: number } {
    // Tick cooldowns & timers
    for (let i = 0; i < state.cooldowns.length; i++) {
      if (state.cooldowns[i] > 0) state.cooldowns[i] = Math.max(0, state.cooldowns[i] - dt);
    }
    if (state.superSpeedTimer > 0) state.superSpeedTimer = Math.max(0, state.superSpeedTimer - dt);
    if (state.slideTimer > 0) state.slideTimer = Math.max(0, state.slideTimer - dt);
    if (state.wallRunTimer > 0) state.wallRunTimer = Math.max(0, state.wallRunTimer - dt);
    if (state.parkourTimer > 0) state.parkourTimer = Math.max(0, state.parkourTimer - dt);
    if (state.hoverTimer > 0) state.hoverTimer = Math.max(0, state.hoverTimer - dt);
    if (state.aerialSpinTimer > 0) state.aerialSpinTimer = Math.max(0, state.aerialSpinTimer - dt);
    if (state.spiralTimer > 0) state.spiralTimer = Math.max(0, state.spiralTimer - dt);
    if (state.waterRunTimer > 0) state.waterRunTimer = Math.max(0, state.waterRunTimer - dt);
    if (state.shadowTimer > 0) {
      state.shadowTimer = Math.max(0, state.shadowTimer - dt);
      if (state.shadowTimer <= 0) state.shadowAnchorSet = false;
    }
    if (state.worldTravelTimer > 0) state.worldTravelTimer = Math.max(0, state.worldTravelTimer - dt);
    if (state.godModeTimer > 0) state.godModeTimer = Math.max(0, state.godModeTimer - dt);
    if (state.pursuitTimer > 0) {
      state.pursuitTimer = Math.max(0, state.pursuitTimer - dt);
      if (state.pursuitTimer <= 0) state.pursuitActive = false;
    }
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - dt);
      if (state.comboTimer <= 0) state.comboChain = [];
    }
    if (state.comboBannerTimer > 0) {
      state.comboBannerTimer = Math.max(0, state.comboBannerTimer - dt);
      if (state.comboBannerTimer <= 0) state.comboBanner = null;
    }
    if (state.landingTimer > 0) state.landingTimer = Math.max(0, state.landingTimer - dt);
    if (state.activeAnimOverrideTimer > 0) {
      state.activeAnimOverrideTimer = Math.max(0, state.activeAnimOverrideTimer - dt);
      if (state.activeAnimOverrideTimer <= 0) state.activeAnimOverride = null;
    }

    const prof = state.profile;
    const isGod = state.godModeTimer > 0;
    const slowFactor = statusFlags.slowed && !isGod ? 0.56 : 1.0;
    const berserkBoost = (statusFlags.berserk ? 1.22 : 1.0) * (isGod ? 1.38 : 1.0);
    const skillScale = Math.max(0.75, statusFlags.speedScale);

    // 1. Slope Measurement under Fighter
    const hCenter = this.terrain.getHeightAt(pos.x, pos.z);
    const sampleStep = 0.85;
    const fwdX = Math.sin(yawRef.yaw);
    const fwdZ = Math.cos(yawRef.yaw);
    const hAhead = this.terrain.getHeightAt(pos.x + fwdX * sampleStep, pos.z + fwdZ * sampleStep);
    const slopeDelta = THREE.MathUtils.clamp((hAhead - hCenter) / sampleStep, -1.0, 1.0);
    state.slopePitch = THREE.MathUtils.damp(state.slopePitch, -slopeDelta * 0.7, 10, dt);

    // Slope speed modifier: uphill slows slightly, downhill accelerates!
    const slopeSpeedFactor = state.isFlying ? 1.0 : 1.0 - slopeDelta * 0.22;

    if (statusFlags.dead || statusFlags.stunned) {
      state.vx *= Math.exp(-10 * dt);
      state.vz *= Math.exp(-10 * dt);
    } else if (state.grappleActive) {
      // 2. Grappling Hook Real Pull Physics
      state.grappleTimer -= dt;
      this._tmpTo.subVectors(state.grappleTarget, pos);
      const distToHook = this._tmpTo.length();
      if (distToHook < 2.6 || state.grappleTimer <= 0) {
        state.grappleActive = false;
        state.vy = Math.max(state.vy, 9.5); // Release vault arc at hook top!
        this.vfx.spawnBurst(pos.x, pos.y + 0.9, pos.z, state.grappleColor, 10, 6.0, 0.6);
      } else {
        this._tmpTo.divideScalar(distToHook);
        const pullSpeed = Math.max(36, prof.superSpeed * 1.45);
        state.vx = this._tmpTo.x * pullSpeed;
        state.vy = this._tmpTo.y * pullSpeed;
        state.vz = this._tmpTo.z * pullSpeed;
        yawRef.yaw = Math.atan2(this._tmpTo.x, this._tmpTo.z);
        if (Math.random() < 0.55) {
          this.vfx.spawnBeamStreak(
            pos.x,
            pos.y + 1.2,
            pos.z,
            state.grappleTarget.x,
            state.grappleTarget.y,
            state.grappleTarget.z,
            state.grappleColor,
            0.35,
            0.09,
          );
        }
      }
    } else if (state.meteorPhase !== 'none') {
      // 3. Meteor Drop Two-Stage Physics
      if (state.meteorPhase === 'ascend') {
        state.meteorTimer -= dt;
        state.vy -= 14 * dt;
        if (state.meteorTimer <= 0) {
          state.meteorPhase = 'dive';
          state.vy = -48.0;
          state.vx += fwdX * 14;
          state.vz += fwdZ * 14;
        }
      } else {
        state.vy = Math.min(state.vy - 42 * dt, -46);
      }
    } else {
      // 4. Standard + Supernatural Acceleration / Deceleration / Friction / Air Resistance
      let targetSpeed = 0;
      if (input.hasInput) {
        if (state.worldTravelTimer > 0) targetSpeed = prof.superSpeed * 1.35;
        else if (state.isFlying) targetSpeed = prof.flightSpeed * (input.sprintHeld || state.superSpeedTimer > 0 ? 1.25 : 1.0);
        else if (state.superSpeedTimer > 0 || isGod) targetSpeed = prof.superSpeed;
        else if (state.waterRunTimer > 0 || (state.isWaterRunning && prof.waterRunAlways)) targetSpeed = prof.waterSpeed;
        else if (input.sprintHeld) targetSpeed = prof.sprintSpeed;
        else targetSpeed = prof.baseWalkSpeed;
        targetSpeed *= slowFactor * berserkBoost * slopeSpeedFactor * (skillScale * 0.25 + 0.75);
      }

      const desiredVx = input.hasInput ? input.moveX * targetSpeed : 0;
      const desiredVz = input.hasInput ? input.moveZ * targetSpeed : 0;

      // Spiral Flight Helical Tangential Boost & Upward Climb
      let spiralAddX = 0;
      let spiralAddZ = 0;
      if (state.spiralTimer > 0 && state.isFlying) {
        state.spiralPhase += dt * state.spiralRpm * Math.PI * 2;
        const tangentX = -Math.sin(state.spiralPhase);
        const tangentZ = Math.cos(state.spiralPhase);
        const spiralSpd = state.spiralRadius * state.spiralRpm * 3.4;
        spiralAddX = tangentX * spiralSpd;
        spiralAddZ = tangentZ * spiralSpd;
        const desiredSpiralClimb = input.descendHeld
          ? -prof.flightClimbSpeed
          : (input.ascendHeld ? prof.flightClimbSpeed * 0.85 : 6.2) + Math.sin(state.spiralPhase) * 2.8;
        state.vy = THREE.MathUtils.damp(state.vy, desiredSpiralClimb, 6.5, dt);
      }

      if (state.slideTimer > 0) {
        // Hyper Slide preserves momentum with low sliding friction
        state.vx *= Math.exp(-1.4 * dt);
        state.vz *= Math.exp(-1.4 * dt);
      } else if (state.grounded && !state.isFlying) {
        const accelRate = input.hasInput ? prof.groundAccel : prof.groundDecel;
        const blend = 1 - Math.exp(-(accelRate / Math.max(8, prof.sprintSpeed)) * 6.5 * dt);
        state.vx = THREE.MathUtils.lerp(state.vx, desiredVx, blend);
        state.vz = THREE.MathUtils.lerp(state.vz, desiredVz, blend);
        if (!input.hasInput) {
          state.vx *= Math.exp(-prof.groundFriction * dt);
          state.vz *= Math.exp(-prof.groundFriction * dt);
        }
      } else {
        // Airborne or Free Flight Steering & Air Drag
        const airRate = state.isFlying ? prof.flightSpeed * 1.45 : prof.airAccel;
        if (input.hasInput) {
          state.vx += (desiredVx + spiralAddX - state.vx) * Math.min(1, (airRate / 18) * dt * 2.2);
          state.vz += (desiredVz + spiralAddZ - state.vz) * Math.min(1, (airRate / 18) * dt * 2.2);
        } else if (state.hoverTimer > 0 || state.isFlying) {
          state.vx *= Math.exp(-prof.hoverDrag * dt);
          state.vz *= Math.exp(-prof.hoverDrag * dt);
        } else {
          state.vx *= Math.exp(-prof.airDrag * dt);
          state.vz *= Math.exp(-prof.airDrag * dt);
        }
      }

      // Vertical Physics: Flight / Hover / Wall Run / Dynamic Gravity
      if (state.isFlying) {
        const climbTarget = input.ascendHeld
          ? prof.flightClimbSpeed
          : input.descendHeld
            ? -prof.flightClimbSpeed * 1.15
            : state.hoverTimer > 0
              ? Math.sin(elapsed * 3.0) * 0.45
              : 0;
        state.vy = THREE.MathUtils.damp(state.vy, climbTarget, 7.5, dt);
      } else {
        let gMult = prof.gravityScale;
        if (state.hoverTimer > 0) gMult = 0.06;
        else if (state.wallRunTimer > 0) gMult = 0.16;
        else if (state.parkourTimer > 0 && state.vy < 0) gMult = 0.55;
        else if (state.vy < 0) gMult *= 1.18; // Snappier falling arc
        state.vy -= 26.0 * gMult * dt;
      }

      // Responsive Turning & High-Speed Banking Lean
      if (input.hasInput && state.slideTimer <= 0) {
        const targetYaw = Math.atan2(input.moveX, input.moveZ);
        let diff = targetYaw - yawRef.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const yawStep = diff * Math.min(1, prof.turnResponsiveness * dt);
        yawRef.yaw += yawStep;
        const bankTarget = THREE.MathUtils.clamp(-diff * 0.42 * prof.leanMultiplier, -0.52, 0.52);
        state.turnLean = THREE.MathUtils.damp(state.turnLean, bankTarget, 12, dt);
      } else {
        state.turnLean = THREE.MathUtils.damp(state.turnLean, 0, 10, dt);
      }
    }

    // Apply integrated velocity + external combat knockback
    pos.x += (state.vx + externalKnockVel.x) * dt;
    pos.z += (state.vz + externalKnockVel.z) * dt;
    pos.y += state.vy * dt;
    externalKnockVel.multiplyScalar(Math.exp(-8.5 * dt));

    // Arena Boundary Clamp
    const radial = Math.hypot(pos.x, pos.z);
    if (radial > arenaRadius) {
      pos.x = (pos.x / radial) * arenaRadius;
      pos.z = (pos.z / radial) * arenaRadius;
    }

    // 5. Solid Obstacle Collision, Auto Parkour Vault & Wall Run Contact
    let touchingWall = false;
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      const dx = pos.x - ob.x;
      const dz = pos.z - ob.z;
      const minD = ob.radius + 0.65;
      const dSq = dx * dx + dz * dz;
      const obTop = this.terrain.getHeightAt(ob.x, ob.z) + ob.height;

      if (dSq < (minD + 0.45) * (minD + 0.45) && pos.y < obTop - 0.3) {
        const d = Math.max(0.01, Math.sqrt(dSq));
        const nx = dx / d;
        const nz = dz / d;

        if (d < minD) {
          // Auto-vault low obstacles if Parkour Master active or moving fast
          if (obTop - pos.y < 2.2 && (state.parkourTimer > 0 || state.speedHoriz > prof.sprintSpeed * 0.85)) {
            state.vy = Math.max(state.vy, 11.2);
            state.grounded = false;
            state.activeAnimOverride = 'jump';
            state.activeAnimOverrideTimer = 0.32;
          } else {
            // Solid pushout
            pos.x = ob.x + nx * minD;
            pos.z = ob.z + nz * minD;

            // Remove inward normal velocity component (preserve sliding along wall tangent!)
            const vn = state.vx * nx + state.vz * nz;
            if (vn < 0) {
              state.vx -= vn * nx;
              state.vz -= vn * nz;
            }
          }
        }

        // Wall Run Detection against tall structures / cliffs
        if (ob.height >= 3.2 && !state.grounded && (state.wallRunTimer > 0 || state.speedHoriz > prof.sprintSpeed * 0.8)) {
          touchingWall = true;
          state.wallNormalX = nx;
          state.wallNormalZ = nz;
          if (state.wallRunTimer <= 0) state.wallRunTimer = 1.6;
          // Tangential wall boost
          const tx = -nz;
          const tz = nx;
          const sign = tx * state.vx + tz * state.vz >= 0 ? 1 : -1;
          state.vx = THREE.MathUtils.lerp(state.vx, tx * sign * prof.wallRunSpeed, 6 * dt);
          state.vz = THREE.MathUtils.lerp(state.vz, tz * sign * prof.wallRunSpeed, 6 * dt);
          state.vy = Math.max(state.vy, 1.5);
        }
      }
    }
    if (!touchingWall && state.wallRunTimer > 0 && state.wallRunTimer < 1.35) {
      // Decay wall run quickly once away from wall unless freshly activated
    }

    // 6. Terrain Grounding & Water Run Surface Detection
    const terrainY = this.terrain.getHeightAt(pos.x, pos.z);
    const overWater = this.terrain.isWaterAt(pos.x, pos.z);
    const canWaterRun =
      overWater &&
      (state.waterRunTimer > 0 ||
        isGod ||
        (prof.waterRunAlways && state.speedHoriz >= prof.sprintSpeed * 0.72) ||
        state.superSpeedTimer > 0);
    state.isWaterRunning = canWaterRun;

    const surfaceY = canWaterRun
      ? Math.max(terrainY, WATER_LEVEL + 0.08)
      : Math.max(terrainY, WATER_LEVEL - 0.65) + 0.02;

    if (pos.y <= surfaceY && state.vy <= 0.5) {
      pos.y = surfaceY;

      // Landing Impact Physics (shockwaves, dust, meteor crater, camera shake)
      if (state.wasAirborne) {
        if (state.meteorPhase !== 'none') {
          state.meteorPhase = 'none';
          this.vfx.spawnShockwave(pos.x, surfaceY + 0.05, pos.z, state.meteorColor, 0.5, state.meteorImpactRadius, 0.52);
          this.vfx.spawnGroundCrack(pos.x, surfaceY + 0.03, pos.z, state.meteorImpactRadius * 0.8, true);
          this.vfx.spawnDebrisDust(pos.x, surfaceY, pos.z, state.meteorImpactRadius * 0.65, 16);
          this.vfx.spawnChiExplosion(pos.x, surfaceY + 0.5, pos.z, state.meteorColor, state.meteorImpactRadius);
          this.hooks.onPlaySfx?.('meteor', pos);
          this.hooks.onCameraShake?.(0.36, 0.28);
          this.hooks.onAoeImpact?.(pos, state.meteorImpactRadius, state.meteorDamageMult, state.meteorColor);
          state.landingTimer = 0.26;
        } else if (state.vy < -14) {
          this.vfx.spawnShockwave(pos.x, surfaceY + 0.05, pos.z, prof.accentColorHex, 0.3, 3.8, 0.32);
          this.vfx.spawnDebrisDust(pos.x, surfaceY, pos.z, 2.8, 8);
          this.hooks.onPlaySfx?.('land', pos);
          state.landingTimer = 0.2;
        } else if (state.vy < -6) {
          this.vfx.spawnDebrisDust(pos.x, surfaceY, pos.z, 1.8, 4);
        }
      }

      if (state.isFlying && input.descendHeld) {
        state.isFlying = false;
      }

      state.vy = 0;
      state.grounded = true;
      state.wasAirborne = false;
      state.jumpCount = 0;
      state.coyoteTimer = 0.16;
    } else {
      state.grounded = false;
      state.coyoteTimer = Math.max(0, state.coyoteTimer - dt);
      if (pos.y - surfaceY > 0.55) {
        state.wasAirborne = true;
      }
    }

    // Clamp ceiling altitude cleanly
    if (pos.y > 185) {
      pos.y = 185;
      state.vy = Math.min(state.vy, 0);
    }

    state.speedHoriz = Math.hypot(state.vx, state.vz);

    // 7. Pooled High-Speed Afterimages, Water Ripples & Flight Plumes
    if (canWaterRun && state.grounded && state.speedHoriz > 5) {
      state.waterStepAccum -= dt;
      if (state.waterStepAccum <= 0) {
        state.waterStepAccum = 0.16;
        this.vfx.spawnShockwave(pos.x, WATER_LEVEL + 0.05, pos.z, 0x7dd3fc, 0.25, 2.2, 0.35);
        this.vfx.spawnBurst(pos.x, WATER_LEVEL + 0.15, pos.z, 0xe0f2fe, 5, 4.2, 0.45);
        this.hooks.onPlaySfx?.('water', pos);
      }
    }

    if (
      state.superSpeedTimer > 0 ||
      state.slideTimer > 0 ||
      state.godModeTimer > 0 ||
      state.worldTravelTimer > 0 ||
      state.speedHoriz >= prof.superSpeed * 0.85
    ) {
      state.afterimageAccum -= dt;
      if (state.afterimageAccum <= 0) {
        state.afterimageAccum = state.godModeTimer > 0 ? 0.075 : 0.11;
        this.vfx.spawnAfterimage(pos.x, pos.y, pos.z, yawRef.yaw, state.activeSkillColor);
      }
    }

    if (state.isFlying || state.spiralTimer > 0 || state.aerialSpinTimer > 0) {
      state.flightTrailAccum -= dt;
      if (state.flightTrailAccum <= 0) {
        state.flightTrailAccum = 0.09;
        this.vfx.spawnBurst(pos.x, pos.y + 0.6, pos.z, state.activeSkillColor, 2, 3.2, 0.5);
      }
    }

    // 8. Resolve Procedural Animation State
    let animState: HeroAnimState = 'idle';
    if (statusFlags.dead) animState = 'death';
    else if (statusFlags.stunned) animState = 'stun';
    else if (state.activeAnimOverride && state.activeAnimOverrideTimer > 0) animState = state.activeAnimOverride;
    else if (state.grappleActive) animState = 'grapple';
    else if (state.meteorPhase === 'dive') animState = 'dive';
    else if (state.spiralTimer > 0) animState = 'spiral_flight';
    else if (state.aerialSpinTimer > 0) animState = 'aerial_spin';
    else if (state.wallRunTimer > 0 && touchingWall) animState = 'wall_run';
    else if (state.slideTimer > 0) animState = 'slide';
    else if (state.isFlying) animState = state.speedHoriz > 4.5 ? 'fly' : 'hover';
    else if (state.landingTimer > 0) animState = 'landing';
    else if (!state.grounded) {
      animState = state.jumpCount >= 3 ? 'triple_jump' : state.jumpCount === 2 ? 'double_jump' : 'jump';
    } else if (canWaterRun && state.speedHoriz > 4) animState = 'water_run';
    else if (state.pursuitActive && state.speedHoriz > 5) animState = 'pursuit';
    else if (state.speedHoriz >= prof.sprintSpeed * 1.08) animState = 'super_sprint';
    else if (state.speedHoriz >= prof.baseWalkSpeed * 0.9) animState = 'run';
    else if (state.speedHoriz > 0.6) animState = 'walk';

    const moveNorm = THREE.MathUtils.clamp(state.speedHoriz / Math.max(1, prof.superSpeed), 0, 1.4);
    return { animState, moveNorm };
  }
}
