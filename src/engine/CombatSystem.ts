import * as THREE from 'three';
import { CameraAnglePreset, FloatingDamage } from '../types/game';
import { SkillAudioStage } from './audio';
import { TargetImpactMaterial, WeaponAudioEvent } from './AudioTypes';
import { CharacterDefinition, getEffectiveCharacterStats } from './CharacterDatabase';
import { CombatAnimLayer, HeroAnimState, HeroRig } from './characterRig';
import {
  computeFootPlacementIK,
  createRagdollState,
  RagdollPhysicsState,
  stepRagdollSolver,
} from './CombatPhysics';
import { EvolutionTier } from './EvolutionDatabase';
import {
  COMBAT_MOVE_BY_ID,
  CombatAnimStyle,
  CombatMoveId,
  CombatMoveSpec,
  getCombatCancelWindow,
  getWeaponCombatProfile,
} from './CombatLocomotion';
import { SolidObstacle } from './environment';
import { getMovementArchetypeForCharacter } from './MovementCore';
import { FighterMovementState, MovementEngine, MovementStepInput } from './MovementEngine';
import { SkillRegistry } from './SkillCore';
import { SkillConfig, SkillEffectType, getCharacterSkills } from './SkillDatabase';
import { SkillVFXManager } from './SkillVFXManager';
import { TerrainSystem } from './terrain';
import { AudioKind } from './types_bridge';
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';
import { VfxSystem } from './vfx';

export type AIStateName =
  | 'IDLE'
  | 'SEARCH_TARGET'
  | 'APPROACH'
  | 'ATTACK'
  | 'CAST_SKILL'
  | 'DODGE'
  | 'BLOCK'
  | 'RETREAT'
  | 'CHASE'
  | 'VICTORY'
  | 'DEFEAT';

export type FactionTeam = 'teamA' | 'teamB' | 'monster';

export interface DamageableTarget {
  id: string;
  name: string;
  team: FactionTeam;
  pos: THREE.Vector3;
  radius: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  isStealthed?: boolean;
  isBoss?: boolean;
}

export interface FighterRuntime {
  id: string;
  charDef: CharacterDefinition;
  team: 'teamA' | 'teamB';
  isPlayer: boolean;
  rig: HeroRig;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spawnPos: THREE.Vector3;
  yaw: number;
  velY: number;
  grounded: boolean;
  radius: number;

  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  attackPower: number;
  defense: number;
  moveSpeed: number;
  critChance: number;
  evolutionTier: EvolutionTier;
  skillPowerMult: number;

  skills: SkillConfig[];
  cooldowns: Float32Array;

  // Status timers
  stunTimer: number;
  slowTimer: number;
  armorBreakTimer: number;
  shieldTimer: number;
  counterTimer: number;
  stealthTimer: number;
  invulnTimer: number;
  hitFlashTimer: number;
  hitStunTimer: number;

  // Action & AI state
  animState: HeroAnimState;
  animTimer: number;
  aiState: AIStateName;
  aiTimer: number;
  aiDecisionTimer: number;
  aiPhase: 'CLASH' | 'BREAKAWAY' | 'PURSUIT';
  aiPhaseTimer: number;
  activeSkillName: string;
  pendingSkill: SkillConfig | null;
  pendingTargetPos: THREE.Vector3;
  castTimer: number;
  castHitFired: boolean;
  dodgeDir: THREE.Vector3;

  targetId: string | null;
  dead: boolean;
  respawnTimer: number;
  kills: number;
  berserkOrbs: number;
  berserkHits: number;
  berserkTimer: number;
  heatScore: number;

  // AAA Supernatural & Aerial State
  flyTimer: number;
  divePending: boolean;
  slideTimer: number;
  afterimageTimer: number;
  transformTimer: number;
  transformKind: 'none' | 'god' | 'dark' | 'berserk';
  satelliteTimer: number;
  satelliteFireTimer: number;
  wasAirborne: boolean;

  // ULTRA MOVEMENT GOD SYSTEM
  movement: FighterMovementState;

  // COMBAT MOVEMENT REVOLUTION
  combatMove: CombatMoveSpec | null;
  combatMoveAnim: CombatAnimStyle;
  combatMoveTimer: number;
  combatMoveDuration: number;
  combatMoveHitFired: boolean;
  combatMoveComboStep: number;
  combatMoveCooldowns: Record<string, number>;
  aerialComboStep: number;
  dodgeCounterTimer: number;
  queuedAttack: boolean;
  lastMoveHadInput: boolean;

  // REALISTIC COMBAT PHYSICS & ACTIVE RAGDOLL
  ragdoll: RagdollPhysicsState;
}

export interface SpiritSummon {
  mesh: THREE.Group;
  team: 'teamA' | 'teamB';
  ownerId: string;
  pos: THREE.Vector3;
  life: number;
  damage: number;
  colorHex: number;
  pulseTimer: number;
}

export interface CombatCallbacks {
  onFloatingDamage: (pos: THREE.Vector3, amount: number | string, kind: FloatingDamage['kind'], yOffset?: number) => void;
  onShake: (intensity: number, duration: number) => void;
  onPlaySfx: (kind: AudioKind | 'swing' | 'hit' | 'crit' | 'victory', worldPos?: THREE.Vector3) => void;
  onWeaponAudio?: (
    caster: FighterRuntime,
    event: WeaponAudioEvent,
    worldPos: THREE.Vector3,
    opts?: { comboStep?: number; swingSpeed?: number; material?: TargetImpactMaterial },
  ) => void;
  onFighterKill?: (killer: FighterRuntime, victimName: string, victimTeam: FactionTeam) => void;
  onFighterBanter?: (fighter: FighterRuntime, trigger: 'engage' | 'cast' | 'hit' | 'kill' | 'berserk' | 'ultimate') => void;
  onSkillCastFeedback?: (caster: FighterRuntime, skill: SkillConfig) => void;
  onCameraEvent?: (caster: FighterRuntime, hint: CameraAnglePreset, duration: number, slowMo?: boolean) => void;
  onSkillStageAudio?: (stage: SkillAudioStage, skill: SkillConfig, pos: THREE.Vector3) => void;
}

export class CombatSystem {
  private readonly _knock = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _impactVec = new THREE.Vector3();
  private skillVfx: SkillVFXManager | null = null;
  private movementEngine: MovementEngine | null = null;
  public readonly summons: SpiritSummon[] = [];
  public readonly summonGroup = new THREE.Group();

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly vfx: VfxSystem,
    private readonly callbacks: CombatCallbacks,
  ) {
    this.summonGroup.name = 'SpiritBeastSummons';
  }

  public setSkillVfxManager(mgr: SkillVFXManager) {
    this.skillVfx = mgr;
  }

  public setMovementEngine(mgr: MovementEngine) {
    this.movementEngine = mgr;
  }

  public createFighterRuntime(
    id: string,
    charDef: CharacterDefinition,
    team: 'teamA' | 'teamB',
    isPlayer: boolean,
    rig: HeroRig,
    spawnX: number,
    spawnZ: number,
    evolutionTier?: EvolutionTier,
  ): FighterRuntime {
    const y = this.terrain.getHeightAt(spawnX, spawnZ);
    const skills = getCharacterSkills(charDef.id);
    const evoTier: EvolutionTier = evolutionTier ?? charDef.defaultEvolutionTier;
    const effStats = getEffectiveCharacterStats(charDef, evoTier);
    rig.root.position.set(spawnX, y, spawnZ);
    rig.setTeamRingColor(isPlayer ? 0x38bdf8 : team === 'teamA' ? 0x22d3ee : 0xf43f5e);
    rig.setEvolutionTier(evoTier);

    return {
      id,
      charDef,
      team,
      isPlayer,
      rig,
      pos: new THREE.Vector3(spawnX, y, spawnZ),
      vel: new THREE.Vector3(),
      spawnPos: new THREE.Vector3(spawnX, y, spawnZ),
      yaw: team === 'teamA' ? -Math.PI * 0.5 : Math.PI * 0.5,
      velY: 0,
      grounded: true,
      radius: 0.65 * charDef.scale,

      hp: effStats.maxHp,
      maxHp: effStats.maxHp,
      mp: effStats.maxMp,
      maxMp: effStats.maxMp,
      attackPower: effStats.attackPower,
      defense: effStats.defense,
      moveSpeed: effStats.moveSpeed,
      critChance: effStats.critChance,
      evolutionTier: evoTier,
      skillPowerMult: effStats.skillPowerMult,

      skills,
      cooldowns: new Float32Array(skills.length),

      stunTimer: 0,
      slowTimer: 0,
      armorBreakTimer: 0,
      shieldTimer: 0,
      counterTimer: 0,
      stealthTimer: 0,
      invulnTimer: 0,
      hitFlashTimer: 0,
      hitStunTimer: 0,

      animState: 'idle',
      animTimer: 0,
      aiState: 'SEARCH_TARGET',
      aiTimer: 0,
      aiDecisionTimer: Math.random() * 0.2,
      aiPhase: 'CLASH',
      aiPhaseTimer:
        ENGINE_TUNING_100.breakawayMinIntervalSec +
        Math.random() * (ENGINE_TUNING_100.breakawayMaxIntervalSec - ENGINE_TUNING_100.breakawayMinIntervalSec),
      activeSkillName: skills[0].name,
      pendingSkill: null,
      pendingTargetPos: new THREE.Vector3(),
      castTimer: 0,
      castHitFired: false,
      dodgeDir: new THREE.Vector3(0, 0, 1),

      targetId: null,
      dead: false,
      respawnTimer: 0,
      kills: 0,
      berserkOrbs: isPlayer ? 2 : 0,
      berserkHits: 0,
      berserkTimer: 0,
      heatScore: 0,

      flyTimer: 0,
      divePending: false,
      slideTimer: 0,
      afterimageTimer: 0,
      transformTimer: 0,
      transformKind: 'none',
      satelliteTimer: 0,
      satelliteFireTimer: 0,
      wasAirborne: false,

      movement: (this.movementEngine || new MovementEngine(this.terrain, this.vfx)).createState(
        getMovementArchetypeForCharacter(charDef.charClass, charDef.index),
      ),

      combatMove: null,
      combatMoveAnim: 'none',
      combatMoveTimer: 0,
      combatMoveDuration: 0.36,
      combatMoveHitFired: false,
      combatMoveComboStep: 1,
      combatMoveCooldowns: {},
      aerialComboStep: 0,
      dodgeCounterTimer: 0,
      queuedAttack: false,
      lastMoveHadInput: false,
      ragdoll: createRagdollState(),
    };
  }

  public notifyDodgeWindow(f: FighterRuntime, duration = 0.95) {
    f.dodgeCounterTimer = Math.max(f.dodgeCounterTimer, duration);
  }

  public startDynamicCombatMove(
    f: FighterRuntime,
    moveId: CombatMoveId,
    targetPos: THREE.Vector3 | null,
    comboStep = 1,
    dirOverride?: { x: number; z: number },
  ): boolean {
    if (f.dead || f.stunTimer > 0) return false;
    const move = COMBAT_MOVE_BY_ID[moveId];
    if (!move) return false;

    // Enforce Combo Cancel Window if currently mid-move
    if (f.combatMove) {
      const progress = f.combatMoveTimer / Math.max(0.08, f.combatMoveDuration);
      const win = getCombatCancelWindow(f.combatMove, progress, f.dodgeCounterTimer);
      const isEmergencyChain =
        moveId === 'counter_attack' ||
        moveId === 'backflip_attack' ||
        moveId === 'side_dodge_strike' ||
        moveId === 'aerial_evasion' ||
        moveId === 'dive_attack';
      if (!win.allowAttackChain && !isEmergencyChain) {
        f.queuedAttack = true;
        return false;
      }
    }

    const cdLeft = f.combatMoveCooldowns[moveId] || 0;
    if (cdLeft > 0) return false;

    const wp = getWeaponCombatProfile(f.charDef.weapon);
    let animStyle: CombatAnimStyle = wp.runningAnim;
    if (moveId === 'jump_attack') animStyle = wp.jumpAnim;
    else if (moveId === 'flying_attack') animStyle = comboStep % 2 === 0 ? wp.spinAnim : wp.runningAnim;
    else if (moveId === 'dash_slash') animStyle = wp.dashAnim;
    else if (moveId === 'spin_attack' || moveId === 'multi_dir_attack' || moveId === 'ultimate_movement_combo')
      animStyle = wp.spinAnim;
    else if (moveId === 'backflip_attack' || moveId === 'aerial_evasion') animStyle = 'backflip';
    else if (moveId === 'side_dodge_strike') animStyle = wp.runningAnim;
    else if (moveId === 'aerial_combo') animStyle = wp.airComboAnims[(comboStep - 1) % 3];
    else if (moveId === 'dive_attack') animStyle = wp.diveAnim;
    else if (moveId === 'running_slash' || moveId === 'sliding_attack' || moveId === 'wall_jump_attack') {
      animStyle = comboStep % 3 === 0 ? wp.groundMoves[2] : comboStep % 2 === 0 ? wp.groundMoves[1] : wp.runningAnim;
    } else if (moveId === 'weapon_throw') animStyle = 'weapon_throw';
    else if (moveId === 'grapple_attack' || moveId === 'teleport_strike' || moveId === 'air_chase') {
      animStyle = comboStep % 2 === 0 ? wp.spinAnim : wp.dashAnim;
    } else if (moveId === 'counter_attack') animStyle = 'counter_thrust';
    else if (moveId === 'ground_slam') animStyle = 'ground_slam';

    // Aim / Multi-directional facing
    if (dirOverride && (dirOverride.x * dirOverride.x + dirOverride.z * dirOverride.z > 0.01) && (move.isMultiDir || !targetPos)) {
      f.yaw = Math.atan2(dirOverride.x, dirOverride.z);
    } else if (targetPos) {
      const dx = targetPos.x - f.pos.x;
      const dz = targetPos.z - f.pos.z;
      if (dx * dx + dz * dz > 0.04) {
        f.yaw = Math.atan2(dx, dz);
      }
      f.pendingTargetPos.copy(targetPos);
    } else {
      f.pendingTargetPos.set(
        f.pos.x + Math.sin(f.yaw) * 6,
        f.pos.y,
        f.pos.z + Math.cos(f.yaw) * 6,
      );
    }

    f.pendingSkill = null;
    f.combatMove = move;
    f.combatMoveAnim = animStyle;
    f.combatMoveTimer = 0;
    f.combatMoveDuration = Math.max(0.24, move.duration / wp.attackSpeedMult);
    f.combatMoveHitFired = false;
    f.combatMoveComboStep = comboStep;
    f.queuedAttack = false;
    f.hitStunTimer = 0;
    f.ragdoll.wasLaunched = false;
    f.ragdoll.knockdownTimer = 0;
    f.ragdoll.getUpTimer = 0;
    f.combatMoveCooldowns[moveId] = move.cooldown;
    f.activeSkillName = `${move.nameVi} (${wp.labelVi})`;
    if (moveId === 'counter_attack') {
      f.dodgeCounterTimer = 0;
    }

    const fwdX = Math.sin(f.yaw);
    const fwdZ = Math.cos(f.yaw);
    const sideX = Math.cos(f.yaw);
    const sideZ = -Math.sin(f.yaw);

    // Physical Impulses & Aerial Mobility
    const fwdPush = move.forwardImpulse * (0.65 + wp.lungeImpulse * 0.035);
    f.movement.vx += fwdX * fwdPush;
    f.movement.vz += fwdZ * fwdPush;

    if (move.sideImpulse !== 0) {
      const sideSign = comboStep % 2 === 0 ? 1 : -1;
      f.movement.vx += sideX * move.sideImpulse * sideSign;
      f.movement.vz += sideZ * move.sideImpulse * sideSign;
      f.invulnTimer = Math.max(f.invulnTimer, 0.34);
      this.notifyDodgeWindow(f, 0.95);
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, move.colorHex);
    }

    if (moveId === 'backflip_attack') {
      f.invulnTimer = Math.max(f.invulnTimer, 0.38);
      this.notifyDodgeWindow(f, 0.95);
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, move.colorHex);
    }

    if (moveId === 'sliding_attack') {
      f.slideTimer = Math.max(f.slideTimer, 0.46);
      f.movement.slideTimer = Math.max(f.movement.slideTimer, 0.46);
      this.vfx.spawnDebrisDust(f.pos.x, f.pos.y, f.pos.z, 2.2, 5);
    }

    if (moveId === 'jump_attack' || moveId === 'wall_jump_attack' || moveId === 'backflip_attack' || moveId === 'aerial_evasion') {
      f.movement.vy = Math.max(f.movement.vy, move.upImpulse);
      f.movement.grounded = false;
      f.grounded = false;
    } else if (moveId === 'aerial_combo') {
      f.aerialComboStep = (f.aerialComboStep % 3) + 1;
      f.movement.vy = Math.max(f.movement.vy, wp.airLiftVelocity);
      f.movement.grounded = false;
      f.grounded = false;
    } else if (moveId === 'flying_attack') {
      f.movement.isFlying = true;
      f.movement.vy = Math.max(f.movement.vy, 2.4);
    } else if (moveId === 'dive_attack') {
      f.movement.isFlying = false;
      f.movement.vy = Math.min(f.movement.vy, -32);
      f.movement.grounded = false;
      f.grounded = false;
    } else if (moveId === 'air_chase' && targetPos) {
      const dy = targetPos.y - f.pos.y;
      f.movement.vy = THREE.MathUtils.clamp(dy * 2.8 + 8.5, 4.5, 22);
      f.movement.grounded = false;
      f.grounded = false;
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, move.colorHex);
    } else if (moveId === 'teleport_strike' && targetPos) {
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, move.colorHex);
      this.vfx.spawnSpacePortal(f.pos.x, f.pos.y, f.pos.z, move.colorHex, 1.8);
      const tx = targetPos.x - fwdX * 1.9;
      const tz = targetPos.z - fwdZ * 1.9;
      const ty = Math.max(this.terrain.getHeightAt(tx, tz), targetPos.y);
      f.pos.set(tx, ty, tz);
      f.invulnTimer = Math.max(f.invulnTimer, 0.38);
      this.vfx.spawnSpacePortal(tx, ty, tz, 0x67e8f9, 2.0);
    } else if (moveId === 'grapple_attack' && targetPos) {
      this.vfx.spawnBeamStreak(
        f.pos.x,
        f.pos.y + 1.25,
        f.pos.z,
        targetPos.x,
        targetPos.y + 1.15,
        targetPos.z,
        move.colorHex,
        0.55,
        0.34,
      );
      f.movement.vy = Math.max(f.movement.vy, 6.2);
      f.movement.grounded = false;
    } else if (moveId === 'ultimate_movement_combo') {
      f.movement.vy = Math.max(f.movement.vy, 11.5);
      f.movement.grounded = false;
      f.invulnTimer = Math.max(f.invulnTimer, 0.55);
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, 0xfacc15);
    }

    const wEvent: WeaponAudioEvent =
      moveId === 'ultimate_movement_combo'
        ? 'ultimate_attack'
        : moveId === 'spin_attack' || moveId === 'multi_dir_attack'
          ? 'weapon_spin'
          : moveId === 'ground_slam' || moveId === 'dive_attack'
            ? 'ground_slash'
            : moveId === 'aerial_combo' || moveId === 'flying_attack' || moveId === 'air_chase' || moveId === 'jump_attack'
              ? 'air_slash'
              : moveId === 'counter_attack'
                ? 'perfect_parry'
                : moveId === 'dash_slash' || moveId === 'teleport_strike'
                  ? 'fast_swing'
                  : comboStep >= 3
                    ? 'heavy_attack'
                    : 'light_attack';
    this.callbacks.onWeaponAudio?.(f, wEvent, f.pos, {
      comboStep,
      swingSpeed: wp.attackSpeedMult,
    });
    if (moveId === 'dash_slash' || moveId === 'teleport_strike') {
      this.callbacks.onPlaySfx('teleport', f.pos);
    } else if (moveId === 'ground_slam' || moveId === 'dive_attack') {
      this.callbacks.onPlaySfx('pillar', f.pos);
    }
    return true;
  }

  public executeCombatMoveImpact(
    f: FighterRuntime,
    move: CombatMoveSpec,
    allTargets: DamageableTarget[],
    applyDamageFn: (
      targetId: string,
      rawAmount: number,
      knockDir: THREE.Vector3,
      knockForce: number,
      effect: SkillEffectType,
      isCrit: boolean,
      attacker: FighterRuntime,
    ) => boolean,
  ) {
    const wp = getWeaponCombatProfile(f.charDef.weapon);
    const fwdX = Math.sin(f.yaw);
    const fwdZ = Math.cos(f.yaw);
    const reach = move.isMultiDir ? move.aoeRadius : Math.max(move.aoeRadius, wp.reachMeters + 0.8);
    const hitCenterX = move.isMultiDir ? f.pos.x : f.pos.x + fwdX * Math.min(2.6, wp.reachMeters * 0.65);
    const hitCenterZ = move.isMultiDir ? f.pos.z : f.pos.z + fwdZ * Math.min(2.6, wp.reachMeters * 0.65);
    const hitCenterY = f.pos.y;
    const col = wp.trailColorHex || move.colorHex;

    // 1. Visual Slash / Sparks / Shockwaves synced at exact weapon swing apex
    if (
      move.id === 'spin_attack' ||
      move.id === 'multi_dir_attack' ||
      move.id === 'ultimate_movement_combo'
    ) {
      this.vfx.spawnSlashArc(f.pos.x, f.pos.y + 0.2, f.pos.z, f.yaw, 0.12, col, wp.trailWidth * 1.1, reach * 1.15, 18, 0.42);
      this.vfx.spawnSlashArc(f.pos.x, f.pos.y + 0.45, f.pos.z, f.yaw + Math.PI, -0.18, 0xffffff, wp.trailWidth * 0.85, reach, 20, 0.36);
      this.vfx.spawnShockwave(f.pos.x, f.pos.y, f.pos.z, col, 0.5, reach * 1.25, 0.38);
    } else if (move.id === 'dive_attack' || move.id === 'ground_slam') {
      const gy = this.terrain.getHeightAt(hitCenterX, hitCenterZ);
      this.vfx.spawnShockwave(hitCenterX, gy, hitCenterZ, col, 0.5, reach * 1.2, 0.48);
      this.vfx.spawnGroundCrack(hitCenterX, gy, hitCenterZ, reach * 0.85, move.id === 'dive_attack');
      this.vfx.spawnDebrisDust(hitCenterX, gy, hitCenterZ, reach * 0.7, 10);
      if (f.isPlayer) this.callbacks.onShake(0.32, 0.25);
    } else {
      const tilt = (f.combatMoveComboStep % 2 === 0 ? -1 : 1) * 0.52;
      this.vfx.spawnSlashArc(
        f.pos.x,
        f.pos.y + 0.2,
        f.pos.z,
        f.yaw,
        tilt,
        col,
        wp.trailWidth,
        Math.max(3.2, wp.reachMeters * 1.15),
        16,
        0.32,
      );
    }

    // 2. Ranged / Weapon Throw / Backflip Counter Projectile
    const isRangedWeapon =
      f.charDef.weapon === 'bow' || f.charDef.weapon === 'rifle' || f.charDef.weapon === 'voidstaff';
    if (move.spawnsProjectile || (isRangedWeapon && move.id !== 'ground_slam' && move.id !== 'dive_attack')) {
      const projCount = move.id === 'weapon_throw' || move.id === 'backflip_attack' ? 1 : f.combatMoveComboStep === 3 ? 3 : 1;
      for (let i = 0; i < projCount; i++) {
        const spread = (i - (projCount - 1) / 2) * 0.16;
        const ang = f.yaw + spread;
        const speed = move.id === 'weapon_throw' ? 28 : 34;
        const dmg = Math.round(f.attackPower * wp.damageMult * move.damageMult);
        this.vfx.spawnProjectile(
          f.pos.x + Math.sin(ang) * 0.9,
          f.pos.y + 1.35,
          f.pos.z + Math.cos(ang) * 0.9,
          Math.sin(ang) * speed,
          0,
          Math.cos(ang) * speed,
          col,
          dmg,
          f.team !== 'teamA',
          f.id,
          f.team,
          move.knockForce,
        );
      }
    }

    // 3. Synchronized Melee/AoE Hitbox Check
    const transformMult = f.transformTimer > 0 ? 1.28 : 1.0;
    const berserkMult = (f.berserkTimer > 0 ? 1.35 : 1.0) * transformMult;
    let hitCount = 0;
    for (let i = 0; i < allTargets.length; i++) {
      const target = allTargets[i];
      if (target.dead || target.team === f.team) continue;
      const dx = target.pos.x - hitCenterX;
      const dz = target.pos.z - hitCenterZ;
      const dy = Math.abs(target.pos.y - hitCenterY);
      const dist = Math.hypot(dx, dz);
      if (dist <= reach + target.radius && dy <= (move.isAerial ? 6.5 : 4.2)) {
        hitCount++;
        const isCrit =
          move.id === 'counter_attack' ||
          move.id === 'teleport_strike' ||
          move.id === 'ultimate_movement_combo' ||
          Math.random() < f.critChance + 0.08;
        const dmg = Math.round(
          f.attackPower *
            wp.damageMult *
            move.damageMult *
            berserkMult *
            (isCrit ? 1.45 : 1.0) *
            (0.92 + Math.random() * 0.16),
        );
        const len = Math.max(0.01, dist);
        this._knock.set(dx / len, 0, dz / len);
        const eff: SkillEffectType =
          move.id === 'dive_attack' || move.id === 'ground_slam'
            ? 'stun'
            : move.id === 'jump_attack' || move.id === 'aerial_combo'
              ? 'airborne'
              : 'none';
        applyDamageFn(target.id, dmg, this._knock, move.knockForce, eff, isCrit, f);
        this.callbacks.onWeaponAudio?.(
          f,
          isCrit ? 'critical_hit' : 'weapon_hit',
          target.pos,
          { material: target.isBoss ? 'stone' : 'flesh' },
        );
        // Weapon impact spark burst!
        this.vfx.spawnBurst(target.pos.x, target.pos.y + 1.2, target.pos.z, 0xfef08a, 8, 8.5, 0.72);
        this.vfx.spawnBurst(target.pos.x, target.pos.y + 1.2, target.pos.z, col, 6, 6.0, 0.65);
      }
    }

    if (hitCount > 0) {
      f.mp = Math.min(f.maxMp, f.mp + 5);
      f.heatScore += hitCount * 4;
      if (f.berserkTimer <= 0 && f.berserkOrbs < 5) {
        f.berserkHits += hitCount;
        if (f.berserkHits >= 3) {
          f.berserkHits = 0;
          f.berserkOrbs = Math.min(5, f.berserkOrbs + 1);
        }
      }
      if (f.isPlayer) {
        this.callbacks.onShake(move.damageMult >= 1.6 ? 0.22 : 0.11, 0.14);
      }
    }
  }

  public startSkillCast(
    caster: FighterRuntime,
    skill: SkillConfig,
    targetPos: THREE.Vector3 | null,
  ): boolean {
    if (caster.dead || caster.stunTimer > 0) return false;
    const idx = skill.slot - 1;
    if (caster.cooldowns[idx] > 0 || caster.mp < skill.mpCost) return false;

    caster.mp = Math.max(0, caster.mp - skill.mpCost);
    caster.cooldowns[idx] = skill.cooldown * SkillRegistry.getLevelCooldownScale(skill.skillId);
    caster.pendingSkill = skill;
    caster.activeSkillName = skill.name;
    caster.castTimer = 0;
    caster.castHitFired = false;

    if (targetPos) {
      caster.pendingTargetPos.copy(targetPos);
      const dx = targetPos.x - caster.pos.x;
      const dz = targetPos.z - caster.pos.z;
      if (dx * dx + dz * dz > 0.01) {
        caster.yaw = Math.atan2(dx, dz);
      }
    } else {
      caster.pendingTargetPos.set(
        caster.pos.x + Math.sin(caster.yaw) * Math.min(skill.castRange, 8),
        caster.pos.y,
        caster.pos.z + Math.cos(caster.yaw) * Math.min(skill.castRange, 8),
      );
    }

    const anim = skill.animType || 'auto';
    if (skill.slot === 1) {
      caster.animState = Math.random() > 0.5 ? 'attack1' : 'attack2';
      this.callbacks.onWeaponAudio?.(caster, 'light_attack', caster.pos, { comboStep: 1 });
    } else if (anim === 'flyDive' || skill.effect === 'airborne') {
      caster.animState = 'fly';
      caster.movement.vy = Math.max(caster.movement.vy, 18.5);
      caster.movement.grounded = false;
      caster.movement.wasAirborne = true;
      caster.velY = caster.movement.vy;
      caster.grounded = false;
      caster.flyTimer = 0.42;
      caster.divePending = true;
      caster.ragdoll.wasLaunched = false;
      this.callbacks.onPlaySfx('fly', caster.pos);
      this.vfx.spawnBurst(caster.pos.x, caster.pos.y + 0.3, caster.pos.z, skill.colorHex, 14, 7.5, 1.0);
    } else if (anim === 'slide') {
      caster.animState = 'slide';
      caster.slideTimer = 0.42;
      caster.movement.slideTimer = Math.max(caster.movement.slideTimer, 0.42);
      caster.movement.vx += Math.sin(caster.yaw) * 18;
      caster.movement.vz += Math.cos(caster.yaw) * 18;
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onPlaySfx('slide', caster.pos);
    } else if (anim === 'kick') {
      caster.animState = 'kick';
      this.callbacks.onWeaponAudio?.(caster, 'heavy_attack', caster.pos, { comboStep: 2 });
    } else if (anim === 'flurry') {
      caster.animState = 'flurry';
      this.callbacks.onWeaponAudio?.(caster, 'fast_swing', caster.pos, { comboStep: 3 });
    } else if (anim === 'transform' || skill.effect === 'transform') {
      caster.animState = 'transform';
      caster.movement.vy = Math.max(caster.movement.vy, 7.6);
      caster.movement.grounded = false;
      this.skillVfx?.spawnOrbitalArcs(caster.pos.x, caster.pos.y, caster.pos.z, skill.colorHex, 0x67e8f9, 2.8, 0.95, 7.2);
      this.callbacks.onPlaySfx('charge', caster.pos);
    } else if (anim === 'teleport' || skill.effect === 'teleport') {
      caster.animState = 'cast';
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onPlaySfx('teleport', caster.pos);
    } else if (anim === 'pillar') {
      caster.animState = 'cast';
      caster.movement.vy = Math.max(caster.movement.vy, 6.2);
      this.skillVfx?.spawnOrbitalArcs(caster.pos.x, caster.pos.y, caster.pos.z, skill.colorHex, 0xffffff, 2.5, 0.85, 6.5);
      this.callbacks.onWeaponAudio?.(caster, 'weapon_charge', caster.pos);
    } else if (anim === 'vortex') {
      caster.animState = 'skill';
      caster.movement.vy = Math.max(caster.movement.vy, 8.2);
      caster.movement.grounded = false;
      this.skillVfx?.spawnOrbitalArcs(caster.pos.x, caster.pos.y, caster.pos.z, skill.colorHex, 0x38bdf8, 3.2, 1.0, 8.5);
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onPlaySfx('storm', caster.pos);
    } else if (anim === 'counter' || skill.category === 'defense') {
      caster.animState = 'block';
      this.callbacks.onWeaponAudio?.(caster, 'shield_block', caster.pos);
    } else if (anim === 'ranged' || skill.category === 'ranged') {
      caster.animState = 'ranged';
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onWeaponAudio?.(caster, 'weapon_release', caster.pos);
    } else if (skill.category === 'ultimate' || skill.category === 'summon' || skill.vfxType === 'meteor') {
      caster.animState = 'cast';
      caster.movement.vy = Math.max(caster.movement.vy, 8.8);
      caster.movement.grounded = false;
      this.skillVfx?.spawnOrbitalArcs(caster.pos.x, caster.pos.y, caster.pos.z, skill.colorHex, 0xfacc15, 3.4, 1.05, 8.2);
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onWeaponAudio?.(caster, 'weapon_charge', caster.pos);
    } else if (anim === 'slash') {
      caster.animState = 'attack3';
      caster.movement.vy = Math.max(caster.movement.vy, 6.4);
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onWeaponAudio?.(caster, 'powerful_swing', caster.pos, { comboStep: 3 });
    } else {
      caster.animState = skill.slot % 2 === 0 ? 'skill' : 'attack3';
      if (skill.slot > 1) {
        caster.movement.vy = Math.max(caster.movement.vy, 5.8);
        this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      }
      this.callbacks.onWeaponAudio?.(caster, 'light_attack', caster.pos, { comboStep: 2 });
    }
    caster.animTimer = 0;

    if (skill.slot > 1) {
      this.skillVfx?.triggerCastWindup(skill.definition, caster.pos, caster.pendingTargetPos, caster.yaw);
      this.callbacks.onSkillStageAudio?.(
        skill.category9 === 'ultimate' ? 'charging' : 'casting',
        skill,
        caster.pos,
      );
    }

    this.callbacks.onSkillCastFeedback?.(caster, skill);
    if (skill.cameraHint && skill.cameraHint !== 'none') {
      this.callbacks.onCameraEvent?.(
        caster,
        skill.cameraHint,
        skill.category === 'ultimate' ? 1.45 : 0.9,
        skill.category === 'ultimate',
      );
    }
    if (skill.category === 'ultimate') {
      this.callbacks.onFighterBanter?.(caster, 'ultimate');
    }

    return true;
  }

  public executeSkillImpact(
    caster: FighterRuntime,
    skill: SkillConfig,
    allTargets: DamageableTarget[],
    applyDamageFn: (
      targetId: string,
      rawAmount: number,
      knockDir: THREE.Vector3,
      knockForce: number,
      effect: SkillEffectType,
      isCrit: boolean,
      attacker: FighterRuntime,
    ) => boolean,
  ) {
    const color = skill.colorHex;
    const dmgScale = SkillRegistry.getLevelDamageScale(skill.skillId);
    const radScale = SkillRegistry.getLevelRadiusScale(skill.skillId);
    const effectiveRadius = skill.hitboxRadius * radScale;

    // 1. Self Buffs / Defense / Mobility / Transform / Supernatural Space-Time
    if (skill.effect === 'transform') {
      const mode: 'god' | 'dark' | 'berserk' =
        skill.element === 'void' || skill.slot === 58
          ? 'dark'
          : skill.element === 'fire' || skill.element === 'physical' || skill.slot === 56
            ? 'berserk'
            : 'god';
      caster.transformTimer = 14.0;
      caster.transformKind = mode;
      caster.rig.setTransformAura(mode);
      const heal = Math.round(caster.maxHp * 0.2);
      caster.hp = Math.min(caster.maxHp, caster.hp + heal);
      const auraCol = mode === 'dark' ? 0xa855f7 : mode === 'berserk' ? 0xf97316 : 0xfacc15;
      this.vfx.spawnElementalPillar(caster.pos.x, caster.pos.y, caster.pos.z, auraCol, 2.6, 20, 1.1);
      this.vfx.spawnEnergyDome(caster.pos.x, caster.pos.y, caster.pos.z, auraCol, 7.5, 0.72);
      this.vfx.spawnGroundCrack(caster.pos.x, caster.pos.y, caster.pos.z, 6.2, mode === 'berserk');
      this.vfx.spawnLightFlash(caster.pos.x, caster.pos.y + 1.5, caster.pos.z, auraCol, 9, 20, 0.5);
      this.callbacks.onPlaySfx('roar', caster.pos);
      if (caster.isPlayer) {
        this.callbacks.onFloatingDamage(caster.pos, `+${heal}`, 'heal', 2.4);
        this.callbacks.onShake(0.36, 0.3);
      }
    }

    if (skill.effect === 'shield') {
      caster.shieldTimer = skill.category9 === 'defensive' ? 5.8 : 4.5;
      caster.rig.setShieldVisible(true);
      const heal = Math.round(caster.maxHp * (skill.slot === 50 || skill.category9 === 'defensive' ? 0.16 : 0.14));
      caster.hp = Math.min(caster.maxHp, caster.hp + heal);
      this.skillVfx?.triggerSkillImpactVFX(skill.definition, caster.pos, caster.pos, caster.yaw);
      this.callbacks.onSkillStageAudio?.('impact', skill, caster.pos);
      if (skill.slot === 50 || skill.category9 === 'summoning') {
        this.spawnSpiritBeast(caster, color || 0xfef08a);
      }
      if (caster.isPlayer) this.callbacks.onFloatingDamage(caster.pos, `+${heal}`, 'heal', 2.2);
      return;
    }

    if (skill.effect === 'counter') {
      caster.counterTimer = 2.8;
      caster.rig.setShieldVisible(true);
      this.vfx.spawnShockwave(caster.pos.x, caster.pos.y, caster.pos.z, 0x38bdf8, 0.4, 4.4, 0.38);
      this.vfx.spawnLightFlash(caster.pos.x, caster.pos.y + 1.2, caster.pos.z, 0x38bdf8, 7, 15, 0.3);
    }

    if (skill.effect === 'stealth') {
      caster.stealthTimer = 4.0;
      caster.rig.setStealth(true);
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, 0x94a3b8);
      this.skillVfx?.triggerSkillImpactVFX(skill.definition, caster.pos, caster.pos, caster.yaw);
      this.callbacks.onSkillStageAudio?.('dissipation', skill, caster.pos);
      return;
    }

    if (skill.effect === 'teleport') {
      const ox = caster.pos.x;
      const oy = caster.pos.y;
      const oz = caster.pos.z;
      this.vfx.spawnAfterimage(ox, oy, oz, caster.yaw, color);
      this.vfx.spawnSpacePortal(ox, oy, oz, color, 2.2);
      const tx = caster.pendingTargetPos.x - Math.sin(caster.yaw) * 1.9;
      const tz = caster.pendingTargetPos.z - Math.cos(caster.yaw) * 1.9;
      const ty = this.terrain.getHeightAt(tx, tz);
      caster.pos.set(tx, ty, tz);
      caster.invulnTimer = Math.max(caster.invulnTimer, 0.55);
      this.vfx.spawnSpacePortal(tx, ty, tz, 0x67e8f9, 2.4);
      this.vfx.spawnShockwave(tx, ty, tz, color, 0.4, 4.6, 0.36);
      this.callbacks.onPlaySfx('teleport', caster.pos);
    }

    if (skill.effect === 'summon') {
      if (skill.slot === 54 || skill.definition.vfx.pattern === 'orbital_arcs') {
        caster.satelliteTimer = 14.0;
        caster.satelliteFireTimer = 0.25;
        this.vfx.spawnShockwave(caster.pos.x, caster.pos.y, caster.pos.z, 0x38bdf8, 0.4, 5.2, 0.42);
      } else {
        const count = skill.slot === 37 || skill.slot === 51 || skill.category9 === 'summoning' ? 2 : 1;
        for (let s = 0; s < count; s++) {
          this.spawnSpiritBeast(caster, color);
        }
      }
    }

    // 2. Projectile Skills
    if (skill.projectileSpeed > 0) {
      const count = skill.slot === 10 || skill.isMultiHit ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.2;
        const ang = caster.yaw + spread;
        const dmg = Math.round((caster.attackPower * skill.damageMultiplier * dmgScale) / (count > 1 ? 1.8 : 1));
        this.vfx.spawnProjectile(
          caster.pos.x + Math.sin(ang) * 0.9,
          caster.pos.y + 1.35,
          caster.pos.z + Math.cos(ang) * 0.9,
          Math.sin(ang) * skill.projectileSpeed,
          0,
          Math.cos(ang) * skill.projectileSpeed,
          color,
          dmg,
          caster.team !== 'teamA',
          caster.id,
          caster.team,
          skill.knockback,
        );
      }
      this._impactVec.set(
        caster.pos.x + Math.sin(caster.yaw) * Math.min(skill.castRange, 8),
        caster.pos.y,
        caster.pos.z + Math.cos(caster.yaw) * Math.min(skill.castRange, 8),
      );
      this.skillVfx?.triggerSkillImpactVFX(skill.definition, caster.pos, this._impactVec, caster.yaw);
      this.callbacks.onSkillStageAudio?.('projectile', skill, caster.pos);
      return;
    }

    // 3. Area / Melee / Ultimate / Supernatural Impact Center
    const cx =
      skill.category === 'melee'
        ? caster.pos.x + Math.sin(caster.yaw) * 1.75
        : skill.vfxType === 'meteor' ||
            skill.vfxType === 'lightning' ||
            skill.vfxType === 'lava' ||
            skill.vfxType === 'water' ||
            skill.category9 === 'aoe' ||
            skill.category9 === 'ultimate' ||
            skill.category9 === 'cc_support'
          ? caster.pendingTargetPos.x
          : caster.pos.x;
    const cz =
      skill.category === 'melee'
        ? caster.pos.z + Math.cos(caster.yaw) * 1.75
        : skill.vfxType === 'meteor' ||
            skill.vfxType === 'lightning' ||
            skill.vfxType === 'lava' ||
            skill.vfxType === 'water' ||
            skill.category9 === 'aoe' ||
            skill.category9 === 'ultimate' ||
            skill.category9 === 'cc_support'
          ? caster.pendingTargetPos.z
          : caster.pos.z;
    const cy = this.terrain.getHeightAt(cx, cz);
    this._impactVec.set(cx, cy, cz);

    // Trigger bespoke AAA 20-pattern shader & layered VFX engine for every skill
    this.skillVfx?.triggerSkillImpactVFX(skill.definition, caster.pos, this._impactVec, caster.yaw);
    this.callbacks.onSkillStageAudio?.(
      skill.category9 === 'ultimate' ? 'explosion' : 'impact',
      skill,
      this._impactVec,
    );
    if (skill.category9 === 'ultimate' || effectiveRadius >= 7.5) {
      this.callbacks.onSkillStageAudio?.('shockwave', skill, this._impactVec);
    }

    if (skill.slot > 1) {
      this.vfx.spawnBeamStreak(
        caster.pos.x,
        caster.pos.y + 1.35,
        caster.pos.z,
        cx,
        cy + 1.15,
        cz,
        color,
        skill.category === 'ultimate' ? 2.2 : 1.3,
        0.32,
      );
    }

    // 4. Supernatural & AAA Visual FX Dispatch (Audio already led by onSkillStageAudio 16-signature engine)
    if (skill.effect === 'timeFreeze') {
      this.vfx.spawnTimeFreezeDome(cx, cy, cz, skill.hitboxRadius);
      this.vfx.spawnMagicCircle(cx, cy, cz, 0x67e8f9, skill.hitboxRadius, 1.4);
    } else if (skill.effect === 'reverseGravity') {
      this.vfx.spawnVortex(cx, cy, cz, 0xa855f7, skill.hitboxRadius * 0.72, 13, 1.35);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.85, false);
    } else if (skill.animType === 'pillar' || skill.vfxType === 'lava') {
      const pillarCol = skill.vfxType === 'lava' ? 0xff5a1f : color;
      this.vfx.spawnElementalPillar(cx, cy, cz, pillarCol, 2.0, 17, 1.0);
      if (skill.hitboxRadius > 6.5) {
        this.vfx.spawnElementalPillar(cx - 2.6, cy, cz + 2.2, pillarCol, 1.3, 13, 0.85);
        this.vfx.spawnElementalPillar(cx + 2.6, cy, cz - 2.2, pillarCol, 1.3, 13, 0.85);
      }
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.9, skill.vfxType === 'lava');
      this.vfx.spawnDebrisDust(cx, cy, cz, skill.hitboxRadius * 0.7, 12);
    } else if (skill.animType === 'vortex' || skill.vfxType === 'tornado' || skill.vfxType === 'galaxy') {
      this.vfx.spawnVortex(cx, cy, cz, color, Math.max(3.6, skill.hitboxRadius * 0.65), skill.slot === 60 ? 16 : 11, 1.4);
      this.vfx.spawnMagicCircle(cx, cy, cz, color, skill.hitboxRadius, 1.25);
      this.skillVfx?.spawnOrbitalArcs(cx, cy, cz, color, 0x67e8f9, Math.max(3.0, skill.hitboxRadius * 0.72), 1.05, 8.8);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.75, false);
      if (skill.slot === 60) {
        this.vfx.spawnEnergyDome(cx, cy, cz, 0xa855f7, skill.hitboxRadius * 1.15, 0.85);
        this.vfx.spawnSkyDragon(caster.pos.x, caster.pos.y, caster.pos.z, cx, cy, cz, 0x38bdf8, false);
      }
    } else if (skill.vfxType === 'dragon' || skill.vfxType === 'water' || skill.slot === 49 || skill.slot === 52 || skill.slot === 32) {
      const isPhoenix = skill.slot === 52;
      const dragonCol = skill.slot === 32 ? 0x67e8f9 : skill.vfxType === 'water' ? 0x0ea5e9 : isPhoenix ? 0xf97316 : color;
      this.vfx.spawnSkyDragon(caster.pos.x, caster.pos.y, caster.pos.z, cx, cy, cz, dragonCol, isPhoenix);
      this.vfx.spawnMagicCircle(cx, cy, cz, dragonCol, skill.hitboxRadius * 1.15, 1.2);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.7, isPhoenix);
      if (caster.isPlayer) this.callbacks.onShake(0.32, 0.28);
    } else if (skill.vfxType === 'slash' || skill.vfxType === 'beam') {
      this.vfx.spawnSlashArc(
        caster.pos.x,
        caster.pos.y,
        caster.pos.z,
        caster.yaw,
        0.55,
        color,
        1.5,
        skill.slot >= 20 ? 5.8 : 4.2,
        20,
        0.44,
      );
      if (skill.slot >= 8) {
        this.vfx.spawnSlashArc(
          caster.pos.x,
          caster.pos.y + 0.35,
          caster.pos.z,
          caster.yaw,
          -0.55,
          color,
          1.25,
          4.4,
          22,
          0.38,
        );
      }
      if (skill.slot >= 14) {
        this.skillVfx?.spawnOrbitalArcs(caster.pos.x, caster.pos.y, caster.pos.z, color, 0x38bdf8, 2.8, 0.75, 9.2);
      }
      if (skill.slot === 59) {
        for (let sw = 0; sw < 6; sw++) {
          this.vfx.spawnMeteor(
            cx + (Math.random() - 0.5) * skill.hitboxRadius,
            cy,
            cz + (Math.random() - 0.5) * skill.hitboxRadius,
            0x38bdf8,
            true,
          );
        }
        this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.85, false);
      }
      this.vfx.spawnBurst(cx, cy + 1.1, cz, color, 14, 6.5, 0.95);
    } else if (skill.vfxType === 'lightning') {
      this.vfx.spawnMagicCircle(cx, cy, cz, color, skill.hitboxRadius * 1.1, 1.0);
      this.vfx.spawnLightningBolt(cx, cy, cz, color);
      this.vfx.spawnLightningBolt(cx + 0.9, cy, cz - 0.6, 0xffffff);
      this.vfx.spawnChiExplosion(cx, cy, cz, color, skill.hitboxRadius);
    } else if (skill.vfxType === 'meteor') {
      this.vfx.spawnMagicCircle(cx, cy, cz, color, skill.hitboxRadius * 1.2, 1.25);
      this.vfx.spawnTelegraph(cx, cy, cz, skill.hitboxRadius, 0.4, 0xf97316);
      const isSwordRain = skill.slot === 24 || skill.slot === 28 || skill.name.includes('Kiếm');
      const drops = isSwordRain ? 5 : 3;
      for (let d = 0; d < drops; d++) {
        const ox = d === 0 ? 0 : (Math.random() - 0.5) * skill.hitboxRadius * 1.2;
        const oz = d === 0 ? 0 : (Math.random() - 0.5) * skill.hitboxRadius * 1.2;
        this.vfx.spawnMeteor(cx + ox, cy, cz + oz, color, isSwordRain);
      }
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.9, !isSwordRain);
      this.vfx.spawnDebrisDust(cx, cy, cz, skill.hitboxRadius * 0.75, 12);
      this.vfx.spawnChiExplosion(cx, cy, cz, color, skill.hitboxRadius);
      if (caster.isPlayer) this.callbacks.onShake(0.35, 0.3);
    } else if (skill.category === 'ultimate') {
      this.vfx.spawnMagicCircle(cx, cy, cz, 0xfacc15, skill.hitboxRadius * 1.35, 1.35);
      this.vfx.spawnEnergyDome(cx, cy, cz, color, skill.hitboxRadius * 1.15, 0.72);
      this.vfx.spawnChiExplosion(cx, cy, cz, 0xfacc15, skill.hitboxRadius * 1.15);
      this.vfx.spawnShockwave(cx, cy, cz, color, 0.4, skill.hitboxRadius, 0.48);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.85, false);
      this.vfx.spawnLightningBolt(cx, cy, cz, 0xfacc15);
      if (caster.isPlayer) this.callbacks.onShake(0.38, 0.32);
    } else if (skill.vfxType === 'fire' || skill.vfxType === 'ice' || skill.vfxType === 'shockwave' || skill.vfxType === 'void' || skill.vfxType === 'holy' || skill.vfxType === 'portal') {
      this.vfx.spawnMagicCircle(cx, cy, cz, color, Math.max(2.8, skill.hitboxRadius), 0.9);
      this.vfx.spawnChiExplosion(cx, cy, cz, color, skill.hitboxRadius);
      if (skill.hitboxRadius >= 5.5) {
        this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.7, skill.vfxType === 'fire');
        this.vfx.spawnDebrisDust(cx, cy, cz, skill.hitboxRadius * 0.6, 8);
      }
    } else {
      this.vfx.spawnBurst(cx, cy + 1.1, cz, color, 12, 5.8, 0.85);
    }

    const transformMult = caster.transformTimer > 0 ? 1.28 : 1.0;
    const berserkMult = (caster.berserkTimer > 0 ? 1.35 : 1.0) * transformMult;
    let hitCount = 0;
    for (let i = 0; i < allTargets.length; i++) {
      const target = allTargets[i];
      if (target.dead || target.team === caster.team) continue;
      const dx = target.pos.x - cx;
      const dz = target.pos.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist <= effectiveRadius + target.radius) {
        hitCount++;
        const isCrit = skill.category === 'ultimate' || Math.random() < caster.critChance;
        const armorFactor = caster.armorBreakTimer > 0 ? 1.2 : 1.0;
        const dmg = Math.round(
          caster.attackPower *
            skill.damageMultiplier *
            caster.skillPowerMult *
            dmgScale *
            armorFactor *
            berserkMult *
            (isCrit ? 1.45 : 1.0) *
            (0.92 + Math.random() * 0.16),
        );
        const len = Math.max(0.01, dist);
        this._knock.set(dx / len, 0, dz / len);
        applyDamageFn(target.id, dmg, this._knock, skill.knockback, skill.effect, isCrit, caster);

        if (skill.effect === 'lifesteal') {
          const heal = Math.round(dmg * 0.45);
          caster.hp = Math.min(caster.maxHp, caster.hp + heal);
          if (caster.isPlayer) this.callbacks.onFloatingDamage(caster.pos, `+${heal}`, 'heal', 2.2);
        }
      }
    }

    if (hitCount > 0) {
      caster.mp = Math.min(caster.maxMp, caster.mp + 6);
      if (caster.berserkTimer <= 0 && caster.berserkOrbs < 5) {
        caster.berserkHits += hitCount;
        if (caster.berserkHits >= 3) {
          caster.berserkHits = 0;
          caster.berserkOrbs = Math.min(5, caster.berserkOrbs + 1);
        }
      }
      if (caster.isPlayer && skill.slot === 1) {
        this.callbacks.onShake(0.1, 0.12);
      }
    }
  }

  private spawnSpiritBeast(caster: FighterRuntime, colorHex: number) {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mat);
    core.position.y = 0.8;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.06, 6, 16), mat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.8;
    grp.add(core, halo);

    const sx = caster.pos.x + Math.sin(caster.yaw) * 1.5;
    const sz = caster.pos.z + Math.cos(caster.yaw) * 1.5;
    const sy = this.terrain.getHeightAt(sx, sz);
    grp.position.set(sx, sy, sz);
    this.summonGroup.add(grp);

    this.summons.push({
      mesh: grp,
      team: caster.team,
      ownerId: caster.id,
      pos: new THREE.Vector3(sx, sy, sz),
      life: 7.0,
      damage: Math.round(caster.attackPower * 0.9),
      colorHex,
      pulseTimer: 0.4,
    });
  }

  public updateSummons(
    dt: number,
    allTargets: DamageableTarget[],
    applyDamageFn: (
      targetId: string,
      rawAmount: number,
      knockDir: THREE.Vector3,
      knockForce: number,
      effect: SkillEffectType,
      isCrit: boolean,
      attackerId: string,
      attackerTeam: 'teamA' | 'teamB',
    ) => void,
  ) {
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      s.life -= dt;
      s.pulseTimer -= dt;
      if (s.life <= 0) {
        this.summonGroup.remove(s.mesh);
        s.mesh.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            (o as THREE.Mesh).geometry.dispose();
            ((o as THREE.Mesh).material as THREE.Material).dispose();
          }
        });
        this.summons.splice(i, 1);
        continue;
      }

      // Find nearest enemy target
      let nearest: DamageableTarget | null = null;
      let bestDist = 28;
      for (let t = 0; t < allTargets.length; t++) {
        const tg = allTargets[t];
        if (tg.dead || tg.team === s.team) continue;
        const d = Math.hypot(tg.pos.x - s.pos.x, tg.pos.z - s.pos.z);
        if (d < bestDist) {
          bestDist = d;
          nearest = tg;
        }
      }

      if (nearest) {
        this._dir.set(nearest.pos.x - s.pos.x, 0, nearest.pos.z - s.pos.z);
        const d = this._dir.length();
        if (d > 1.4) {
          this._dir.divideScalar(d);
          s.pos.x += this._dir.x * 11 * dt;
          s.pos.z += this._dir.z * 11 * dt;
        } else if (s.pulseTimer <= 0) {
          s.pulseTimer = 1.1;
          this.vfx.spawnShockwave(s.pos.x, s.pos.y, s.pos.z, s.colorHex, 0.3, 3.5, 0.32);
          applyDamageFn(nearest.id, s.damage, this._dir, 2.5, 'none', false, s.ownerId, s.team);
        }
      }

      s.pos.y = this.terrain.getHeightAt(s.pos.x, s.pos.z);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.y += dt * 4.5;
    }
  }

  private readonly _defaultMoveInput: MovementStepInput = {
    moveX: 0,
    moveZ: 0,
    hasInput: false,
    sprintHeld: false,
    ascendHeld: false,
    descendHeld: false,
  };
  private readonly _yawRef = { yaw: 0 };

  public stepFighterPhysics(
    f: FighterRuntime,
    dt: number,
    elapsed: number,
    arenaRadius: number,
    obstacles: SolidObstacle[],
    moveSpeedNorm: number,
    moveInput?: MovementStepInput,
    allTargets?: DamageableTarget[],
    applyDamageFn?: (
      targetId: string,
      rawAmount: number,
      knockDir: THREE.Vector3,
      knockForce: number,
      effect: SkillEffectType,
      isCrit: boolean,
      attacker: FighterRuntime,
    ) => boolean,
  ) {
    // Cooldowns & Regen
    for (let i = 0; i < f.cooldowns.length; i++) {
      if (f.cooldowns[i] > 0) f.cooldowns[i] = Math.max(0, f.cooldowns[i] - dt);
    }
    for (const k in f.combatMoveCooldowns) {
      if (f.combatMoveCooldowns[k] > 0) {
        f.combatMoveCooldowns[k] = Math.max(0, f.combatMoveCooldowns[k] - dt);
      }
    }
    if (f.dodgeCounterTimer > 0) f.dodgeCounterTimer = Math.max(0, f.dodgeCounterTimer - dt);
    if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
    if (f.armorBreakTimer > 0) f.armorBreakTimer = Math.max(0, f.armorBreakTimer - dt);
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
    if (f.hitStunTimer > 0) f.hitStunTimer = Math.max(0, f.hitStunTimer - dt);
    if (f.heatScore > 0) f.heatScore = Math.max(0, f.heatScore - 5.5 * dt);
    f.lastMoveHadInput = Boolean(moveInput?.hasInput);

    if (f.shieldTimer > 0) {
      f.shieldTimer = Math.max(0, f.shieldTimer - dt);
      if (f.shieldTimer <= 0 && f.counterTimer <= 0) f.rig.setShieldVisible(false);
    }
    if (f.counterTimer > 0) {
      f.counterTimer = Math.max(0, f.counterTimer - dt);
      if (f.counterTimer <= 0 && f.shieldTimer <= 0) f.rig.setShieldVisible(false);
    }
    if (f.stealthTimer > 0) {
      f.stealthTimer = Math.max(0, f.stealthTimer - dt);
      if (f.stealthTimer <= 0) f.rig.setStealth(false);
    }
    if (f.berserkTimer > 0) {
      f.berserkTimer = Math.max(0, f.berserkTimer - dt);
      if (Math.random() < 0.35) {
        this.vfx.spawnBurst(f.pos.x, f.pos.y + 0.9, f.pos.z, 0xf97316, 1, 2.5, 0.65, 2);
      }
      if (f.berserkTimer <= 0) {
        f.rig.setTeamRingColor(f.isPlayer ? 0x38bdf8 : f.team === 'teamA' ? 0x22d3ee : 0xf43f5e);
      }
    }

    if (!f.dead) {
      f.mp = Math.min(f.maxMp, f.mp + 8.5 * dt);
      if (f.hp < f.maxHp) {
        f.hp = Math.min(f.maxHp, f.hp + f.charDef.regenRate * dt);
      }
    }

    if (f.transformTimer > 0) {
      f.transformTimer = Math.max(0, f.transformTimer - dt);
      if (Math.random() < 0.4) {
        const aCol = f.transformKind === 'dark' ? 0xa855f7 : f.transformKind === 'berserk' ? 0xf97316 : 0xfacc15;
        this.vfx.spawnBurst(f.pos.x, f.pos.y + 1.1, f.pos.z, aCol, 1, 3.2, 0.85, 2.5);
      }
      if (f.transformTimer <= 0) {
        f.transformKind = 'none';
        f.rig.setTransformAura('none');
      }
    }

    if (f.slideTimer > 0) {
      f.slideTimer = Math.max(0, f.slideTimer - dt);
      f.movement.slideTimer = Math.max(f.movement.slideTimer, f.slideTimer);
    }

    if (f.flyTimer > 0) {
      f.flyTimer -= dt;
      f.movement.vy = Math.max(f.movement.vy, 11.5);
      if (f.flyTimer <= 0 && f.divePending) {
        f.animState = 'dive';
        f.animTimer = 0;
        f.movement.vy = -34;
        f.movement.meteorPhase = 'dive';
        f.movement.meteorImpactRadius = 6.8;
        f.movement.meteorDamageMult = 0.85;
        const dx = f.pendingTargetPos.x - f.pos.x;
        const dz = f.pendingTargetPos.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          f.movement.vx = (dx / d) * Math.min(24, d * 3.5);
          f.movement.vz = (dz / d) * Math.min(24, d * 3.5);
        }
        f.divePending = false;
      }
    }

    if (f.satelliteTimer > 0) {
      f.satelliteTimer = Math.max(0, f.satelliteTimer - dt);
      f.satelliteFireTimer -= dt;
      const orbX = f.pos.x + Math.cos(elapsed * 4.5) * 1.8;
      const orbZ = f.pos.z + Math.sin(elapsed * 4.5) * 1.8;
      if (Math.random() < 0.5) {
        this.vfx.spawnBurst(orbX, f.pos.y + 1.9, orbZ, 0x38bdf8, 1, 1.2, 0.55, 0);
      }
      if (f.satelliteFireTimer <= 0) {
        f.satelliteFireTimer = 0.85;
        this.vfx.spawnProjectile(
          orbX,
          f.pos.y + 1.9,
          orbZ,
          Math.sin(f.yaw) * 26,
          0,
          Math.cos(f.yaw) * 26,
          0x38bdf8,
          Math.round(f.attackPower * 0.9),
          f.team !== 'teamA',
          f.id,
          f.team,
          2.8,
        );
      }
    }

    // Step Dynamic Combat Move Timer & Synchronized Impact
    const prevAirborne = !f.movement.grounded;
    if (f.combatMove) {
      f.combatMoveTimer += dt;
      const dur = Math.max(0.08, f.combatMoveDuration);
      const progress = Math.min(1, f.combatMoveTimer / dur);

      if (!f.combatMoveHitFired && allTargets && applyDamageFn) {
        const hitTriggered =
          f.combatMove.id === 'dive_attack'
            ? f.movement.grounded || progress >= f.combatMove.hitTimeNorm
            : progress >= f.combatMove.hitTimeNorm;
        if (hitTriggered) {
          f.combatMoveHitFired = true;
          this.executeCombatMoveImpact(f, f.combatMove, allTargets, applyDamageFn);
        }
      }

      if (f.combatMoveTimer >= dur) {
        f.combatMove = null;
        f.combatMoveAnim = 'none';
      }
    }

    // Enforce Boss-only physical hit impact: Heroes remain completely immune to hit knockback/stun displacement
    if (ENGINE_TUNING_100.heroesImmuneToHitPhysics) {
      f.vel.set(0, 0, 0);
      f.hitStunTimer = 0;
      f.stunTimer = 0;
      f.slowTimer = 0;
      f.ragdoll.wasLaunched = false;
      f.ragdoll.knockdownTimer = 0;
      f.ragdoll.getUpTimer = 0;
      f.ragdoll.impulsePitch = 0;
      f.ragdoll.impulseRoll = 0;
      f.ragdoll.impulseYaw = 0;
    }

    // Rhythmic ethereal ghost afterimages while spinning/casting skills or flying in spirals
    if (f.afterimageTimer > 0) f.afterimageTimer -= dt;
    if (
      !f.dead &&
      f.afterimageTimer <= 0 &&
      ((f.pendingSkill && f.pendingSkill.slot > 1) || f.movement.spiralTimer > 0 || f.combatMove)
    ) {
      f.afterimageTimer = 0.085;
      const ghostCol = f.pendingSkill?.colorHex || f.combatMove?.colorHex || f.movement.profile.accentColorHex;
      this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, ghostCol);
    }

    // Unified Movement Physics Solver (Acceleration, Momentum, Friction, Air Drag, Slope, Water Run, Wall Run, Grapple, Flight)
    this._yawRef.yaw = f.yaw;
    const solver = this.movementEngine;
    let effectiveSpeedNorm = moveSpeedNorm;
    if (solver) {
      const mRes = solver.stepFighterMovementPhysics(
        f.movement,
        f.pos,
        this._yawRef,
        moveInput || this._defaultMoveInput,
        dt,
        elapsed,
        arenaRadius,
        obstacles,
        f.vel,
        {
          dead: f.dead,
          stunned: f.stunTimer > 0,
          slowed: f.slowTimer > 0,
          berserk: f.berserkTimer > 0,
          speedScale: f.moveSpeed / 8.5,
        },
      );
      f.yaw = this._yawRef.yaw;
      f.velY = f.movement.vy;
      f.grounded = f.movement.grounded;
      f.wasAirborne = f.movement.wasAirborne;

      // Aerial Combo -> Landing Attack / Landing -> Sprint transition
      if (prevAirborne && f.grounded) {
        if (f.aerialComboStep >= 2 && allTargets && applyDamageFn && !f.combatMove) {
          this.startDynamicCombatMove(f, 'ground_slam', f.pendingTargetPos, 3);
        } else if (moveInput?.hasInput) {
          f.movement.vx *= 1.15;
          f.movement.vz *= 1.15;
        }
        f.aerialComboStep = 0;
      }

      // Only hard overrides (death, stun, dodge roll, defensive block) suppress locomotion legs!
      // All weapon swings & skills run on the Upper-Body Layer while legs keep running/jumping/flying!
      const lockFullBodyAnim =
        f.dead ||
        f.stunTimer > 0 ||
        f.animState === 'dodge' ||
        f.animState === 'roll' ||
        f.animState === 'block' ||
        f.animState === 'parry' ||
        f.animState === 'death' ||
        f.animState === 'stun';
      if (!lockFullBodyAnim) {
        if (
          mRes.animState !== f.animState &&
          (mRes.animState === 'double_jump' ||
            mRes.animState === 'triple_jump' ||
            mRes.animState === 'jump' ||
            mRes.animState === 'takeoff')
        ) {
          f.animTimer = 0;
        }
        f.animState = mRes.animState;
      }
      effectiveSpeedNorm = Math.max(moveSpeedNorm, mRes.moveNorm);
    }

    // Intentional acrobatic states or Hero physics immunity override passive ragdoll launch/knockdown
    const isAcrobaticActive =
      ENGINE_TUNING_100.heroesImmuneToHitPhysics ||
      Boolean(
        f.combatMove ||
          f.pendingSkill ||
          f.movement.isFlying ||
          f.movement.spiralTimer > 0 ||
          f.movement.aerialSpinTimer > 0 ||
          f.movement.meteorPhase !== 'none' ||
          f.movement.grappleActive ||
          f.flyTimer > 0 ||
          f.divePending ||
          f.movement.jumpCount > 0 ||
          f.invulnTimer > 0,
      );
    if (isAcrobaticActive) {
      f.ragdoll.wasLaunched = false;
    }

    // Active Ragdoll Spring-Damper, Wall Bounce, Ground Slam & Recovery Solver
    const groundY = this.terrain.getHeightAt(f.pos.x, f.pos.z);
    const ragRes = stepRagdollSolver(
      f.ragdoll,
      f.pos,
      f.vel,
      f.movement.vy,
      f.grounded,
      f.radius,
      dt,
      groundY,
      obstacles,
      arenaRadius,
      (wallEv) => {
        this.vfx.spawnBurst(wallEv.x, wallEv.y, wallEv.z, 0xfbbf24, 9, 6.5, 0.72);
        this.vfx.spawnDebrisDust(wallEv.x, groundY, wallEv.z, 2.2, 6);
        this.callbacks.onPlaySfx('hit', f.pos);
        if (f.isPlayer) this.callbacks.onShake(0.24, 0.2);
      },
      (slamEv) => {
        this.vfx.spawnGroundCrack(slamEv.x, slamEv.y, slamEv.z, 3.6, false);
        this.vfx.spawnDebrisDust(slamEv.x, slamEv.y, slamEv.z, 3.2, 8);
        this.vfx.spawnShockwave(slamEv.x, slamEv.y, slamEv.z, 0x94a3b8, 0.4, 3.8, 0.36);
        this.callbacks.onPlaySfx('pillar', f.pos);
        if (f.isPlayer) this.callbacks.onShake(0.26, 0.22);
      },
      isAcrobaticActive,
    );
    f.movement.vy = ragRes.newVelY;
    f.velY = ragRes.newVelY;
    f.grounded = ragRes.newGrounded;
    f.movement.grounded = ragRes.newGrounded;

    // Layer Hit Reaction / Knockdown / Get-Up / Airborne onto Fighter animState without suppressing active acrobatics
    if (!f.dead && !ENGINE_TUNING_100.heroesImmuneToHitPhysics) {
      if (ragRes.activeAnimOverride && !isAcrobaticActive) {
        if (ragRes.activeAnimOverride !== f.animState && ragRes.activeAnimOverride === 'get_up') {
          f.animTimer = 0;
        }
        f.animState = ragRes.activeAnimOverride;
      } else if (f.hitStunTimer > 0 && f.stunTimer <= 0 && !isAcrobaticActive && f.grounded) {
        f.animState =
          f.ragdoll.lastSeverity === 'heavy'
            ? 'knockback'
            : f.ragdoll.lastSeverity === 'medium'
              ? 'stagger'
              : 'hit_reaction';
      } else if (f.counterTimer > 0 && f.animState === 'block') {
        f.animState = 'parry';
      }
    } else if (!f.dead && f.counterTimer > 0 && f.animState === 'block') {
      f.animState = 'parry';
    }

    // Foot Placement IK on Slopes
    const footIk = computeFootPlacementIK(
      f.pos,
      f.yaw,
      f.movement.speedHoriz,
      f.grounded && !f.movement.isFlying && !f.combatMove?.isAerial,
      this.terrain,
    );

    // Build Upper-Body Weapon Combat Layer for HeroRig (never suppressed by minor chip hits!)
    let combatLayer: CombatAnimLayer | undefined;
    const hardDowned =
      f.dead ||
      f.stunTimer > 0 ||
      ragRes.activeAnimOverride === 'knockdown' ||
      ragRes.activeAnimOverride === 'get_up';
    if (!hardDowned) {
      if (f.combatMove && f.combatMoveAnim !== 'none') {
        combatLayer = {
          style: f.combatMoveAnim,
          weaponStyle: f.charDef.weapon,
          progress: Math.min(1, f.combatMoveTimer / Math.max(0.08, f.combatMoveDuration)),
          comboStep: f.combatMoveComboStep,
          isAirborne: !f.grounded,
          isMoving: f.lastMoveHadInput || f.movement.speedHoriz > 1.0,
        };
      } else if (f.pendingSkill) {
        const wp = getWeaponCombatProfile(f.charDef.weapon);
        const skAnim = f.pendingSkill.animType || 'auto';
        let style: CombatAnimStyle = wp.runningAnim;
        if (skAnim === 'kick') style = 'flying_kick';
        else if (skAnim === 'flurry') style = 'dual_slash';
        else if (skAnim === 'ranged') style = 'staff_cast';
        else if (skAnim === 'vortex') style = wp.spinAnim;
        else if (skAnim === 'flyDive') style = wp.diveAnim;
        else if (skAnim === 'slash') style = wp.groundMoves[0];
        else if (f.pendingSkill.category === 'ultimate') style = wp.spinAnim;
        combatLayer = {
          style,
          weaponStyle: f.charDef.weapon,
          progress: Math.min(1, f.castTimer / Math.max(0.18, f.pendingSkill.castTime + 0.2)),
          comboStep: 1,
          isAirborne: !f.grounded,
          isMoving: f.lastMoveHadInput || f.movement.speedHoriz > 1.0,
        };
      }
    }

    f.rig.root.position.copy(f.pos);
    f.rig.root.rotation.y = f.yaw;
    f.rig.updateAnimation(
      dt,
      elapsed,
      f.animState,
      f.animTimer,
      effectiveSpeedNorm,
      f.movement.turnLean,
      f.movement.slopePitch,
      combatLayer,
      ragRes.pose,
      footIk,
    );
  }

  public setFighterEvolutionTier(f: FighterRuntime, tier: EvolutionTier) {
    const eff = getEffectiveCharacterStats(f.charDef, tier);
    const hpRatio = f.maxHp > 0 ? f.hp / f.maxHp : 1;
    f.evolutionTier = tier;
    f.maxHp = eff.maxHp;
    f.hp = Math.min(eff.maxHp, Math.max(1, Math.round(eff.maxHp * hpRatio)));
    f.maxMp = eff.maxMp;
    f.mp = Math.min(eff.maxMp, f.mp);
    f.attackPower = eff.attackPower;
    f.defense = eff.defense;
    f.moveSpeed = eff.moveSpeed;
    f.critChance = eff.critChance;
    f.skillPowerMult = eff.skillPowerMult;
    f.rig.setEvolutionTier(tier);
  }

  public dispose() {
    this.summons.forEach((s) => {
      this.summonGroup.remove(s.mesh);
      s.mesh.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).geometry.dispose();
          ((o as THREE.Mesh).material as THREE.Material).dispose();
        }
      });
    });
    this.summons.length = 0;
  }
}
