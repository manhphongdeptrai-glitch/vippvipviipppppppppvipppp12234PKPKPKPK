import * as THREE from 'three';
import { CameraAnglePreset, FloatingDamage } from '../types/game';
import { CharacterDefinition } from './CharacterDatabase';
import { HeroAnimState, HeroRig } from './characterRig';
import { SolidObstacle } from './environment';
import { SkillConfig, SkillEffectType, getCharacterSkills } from './SkillDatabase';
import { TerrainSystem, WATER_LEVEL } from './terrain';
import { AudioKind } from './types_bridge';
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
  onPlaySfx: (kind: AudioKind | 'swing' | 'hit' | 'crit' | 'victory') => void;
  onFighterKill?: (killer: FighterRuntime, victimName: string, victimTeam: FactionTeam) => void;
  onFighterBanter?: (fighter: FighterRuntime, trigger: 'engage' | 'cast' | 'hit' | 'kill' | 'berserk' | 'ultimate') => void;
  onSkillCastFeedback?: (caster: FighterRuntime, skill: SkillConfig) => void;
  onCameraEvent?: (hint: CameraAnglePreset, duration: number, slowMo?: boolean) => void;
}

export class CombatSystem {
  private readonly _knock = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  public readonly summons: SpiritSummon[] = [];
  public readonly summonGroup = new THREE.Group();

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly vfx: VfxSystem,
    private readonly callbacks: CombatCallbacks,
  ) {
    this.summonGroup.name = 'SpiritBeastSummons';
  }

  public createFighterRuntime(
    id: string,
    charDef: CharacterDefinition,
    team: 'teamA' | 'teamB',
    isPlayer: boolean,
    rig: HeroRig,
    spawnX: number,
    spawnZ: number,
  ): FighterRuntime {
    const y = this.terrain.getHeightAt(spawnX, spawnZ);
    const skills = getCharacterSkills(charDef.id);
    rig.root.position.set(spawnX, y, spawnZ);
    rig.setTeamRingColor(isPlayer ? 0x38bdf8 : team === 'teamA' ? 0x22d3ee : 0xf43f5e);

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

      hp: charDef.maxHp,
      maxHp: charDef.maxHp,
      mp: charDef.maxMp,
      maxMp: charDef.maxMp,
      attackPower: charDef.attackPower,
      defense: charDef.defense,
      moveSpeed: charDef.moveSpeed,
      critChance: charDef.critChance,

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
    };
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
    caster.cooldowns[idx] = skill.cooldown;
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
      this.callbacks.onPlaySfx('swing');
    } else if (anim === 'flyDive' || skill.effect === 'airborne') {
      caster.animState = 'fly';
      caster.velY = 18.5;
      caster.grounded = false;
      caster.flyTimer = 0.42;
      caster.divePending = true;
      this.callbacks.onPlaySfx('fly');
      this.vfx.spawnBurst(caster.pos.x, caster.pos.y + 0.3, caster.pos.z, skill.colorHex, 14, 7.5, 1.0);
    } else if (anim === 'slide') {
      caster.animState = 'slide';
      caster.slideTimer = 0.42;
      caster.vel.x += Math.sin(caster.yaw) * 16;
      caster.vel.z += Math.cos(caster.yaw) * 16;
      this.vfx.spawnAfterimage(caster.pos.x, caster.pos.y, caster.pos.z, caster.yaw, skill.colorHex);
      this.callbacks.onPlaySfx('slide');
    } else if (anim === 'kick') {
      caster.animState = 'kick';
      this.callbacks.onPlaySfx('swing');
    } else if (anim === 'flurry') {
      caster.animState = 'flurry';
      this.callbacks.onPlaySfx('swing');
    } else if (anim === 'transform' || skill.effect === 'transform') {
      caster.animState = 'transform';
      this.callbacks.onPlaySfx('charge');
    } else if (anim === 'teleport' || skill.effect === 'teleport') {
      caster.animState = 'cast';
      this.callbacks.onPlaySfx('teleport');
    } else if (anim === 'pillar') {
      caster.animState = 'cast';
      this.callbacks.onPlaySfx('charge');
    } else if (anim === 'vortex') {
      caster.animState = 'cast';
      this.callbacks.onPlaySfx('storm');
    } else if (anim === 'counter' || skill.category === 'defense') {
      caster.animState = 'block';
      this.callbacks.onPlaySfx('aegis');
    } else if (anim === 'ranged' || skill.category === 'ranged') {
      caster.animState = 'ranged';
      this.callbacks.onPlaySfx('frost');
    } else if (skill.category === 'ultimate' || skill.category === 'summon' || skill.vfxType === 'meteor') {
      caster.animState = 'cast';
      this.callbacks.onPlaySfx('storm');
    } else if (anim === 'slash') {
      caster.animState = 'attack3';
      this.callbacks.onPlaySfx('swing');
    } else {
      caster.animState = skill.slot % 2 === 0 ? 'skill' : 'attack3';
      this.callbacks.onPlaySfx('swing');
    }
    caster.animTimer = 0;

    if (skill.slot > 1) {
      this.vfx.spawnChargeInward(caster.pos.x, caster.pos.y, caster.pos.z, skill.colorHex, 16, 2.5);
    }

    this.callbacks.onSkillCastFeedback?.(caster, skill);
    if (skill.cameraHint && skill.cameraHint !== 'none') {
      this.callbacks.onCameraEvent?.(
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

    // 1. Self Buffs / Defense / Mobility / Transform / Supernatural Space-Time
    if (skill.effect === 'transform') {
      const mode: 'god' | 'dark' | 'berserk' =
        skill.slot === 58 ? 'dark' : skill.slot === 56 ? 'berserk' : 'god';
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
      this.callbacks.onPlaySfx('roar');
      if (caster.isPlayer) {
        this.callbacks.onFloatingDamage(caster.pos, `+${heal}`, 'heal', 2.4);
        this.callbacks.onShake(0.36, 0.3);
      }
      // Also blast nearby foes below
    }

    if (skill.effect === 'shield') {
      caster.shieldTimer = skill.slot === 50 ? 6.0 : 4.5;
      caster.rig.setShieldVisible(true);
      const heal = Math.round(caster.maxHp * (skill.slot === 50 ? 0.16 : 0.14));
      caster.hp = Math.min(caster.maxHp, caster.hp + heal);
      this.vfx.spawnShockwave(caster.pos.x, caster.pos.y, caster.pos.z, 0xfacc15, 0.5, 4.5, 0.45);
      if (skill.slot === 50) {
        this.spawnSpiritBeast(caster, 0xfef08a);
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
      this.vfx.spawnBurst(caster.pos.x, caster.pos.y + 1.0, caster.pos.z, 0x94a3b8, 16, 4.5, 0.9);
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
      this.callbacks.onPlaySfx('teleport');
    }

    if (skill.effect === 'summon') {
      if (skill.slot === 54) {
        caster.satelliteTimer = 14.0;
        caster.satelliteFireTimer = 0.25;
        this.vfx.spawnShockwave(caster.pos.x, caster.pos.y, caster.pos.z, 0x38bdf8, 0.4, 5.2, 0.42);
      } else {
        const count = skill.slot === 37 || skill.slot === 51 ? 2 : 1;
        for (let s = 0; s < count; s++) {
          this.spawnSpiritBeast(caster, color);
        }
      }
    }

    // 2. Projectile Skills
    if (skill.projectileSpeed > 0) {
      const count = skill.slot === 10 ? 3 : 1;
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.2;
        const ang = caster.yaw + spread;
        const dmg = Math.round((caster.attackPower * skill.damageMultiplier) / (count > 1 ? 1.8 : 1));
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
      this.vfx.spawnBurst(
        caster.pos.x + Math.sin(caster.yaw) * 1.0,
        caster.pos.y + 1.3,
        caster.pos.z + Math.cos(caster.yaw) * 1.0,
        color,
        10,
        5,
        0.8,
      );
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
            skill.slot === 20 ||
            skill.slot === 38
          ? caster.pendingTargetPos.x
          : caster.pos.x;
    const cz =
      skill.category === 'melee'
        ? caster.pos.z + Math.cos(caster.yaw) * 1.75
        : skill.vfxType === 'meteor' ||
            skill.vfxType === 'lightning' ||
            skill.vfxType === 'lava' ||
            skill.vfxType === 'water' ||
            skill.slot === 20 ||
            skill.slot === 38
          ? caster.pendingTargetPos.z
          : caster.pos.z;
    const cy = this.terrain.getHeightAt(cx, cz);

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

    // 4. Supernatural & AAA Visual FX Dispatch
    if (skill.effect === 'timeFreeze') {
      this.vfx.spawnTimeFreezeDome(cx, cy, cz, skill.hitboxRadius);
      this.vfx.spawnMagicCircle(cx, cy, cz, 0x67e8f9, skill.hitboxRadius, 1.4);
      this.callbacks.onPlaySfx('timeFreeze');
    } else if (skill.effect === 'reverseGravity') {
      this.vfx.spawnVortex(cx, cy, cz, 0xa855f7, skill.hitboxRadius * 0.72, 13, 1.35);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.85, false);
      this.callbacks.onPlaySfx('storm');
    } else if (skill.animType === 'pillar' || skill.vfxType === 'lava') {
      const pillarCol = skill.vfxType === 'lava' ? 0xff5a1f : color;
      this.vfx.spawnElementalPillar(cx, cy, cz, pillarCol, 2.0, 17, 1.0);
      if (skill.hitboxRadius > 6.5) {
        this.vfx.spawnElementalPillar(cx - 2.6, cy, cz + 2.2, pillarCol, 1.3, 13, 0.85);
        this.vfx.spawnElementalPillar(cx + 2.6, cy, cz - 2.2, pillarCol, 1.3, 13, 0.85);
      }
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.9, skill.vfxType === 'lava');
      this.vfx.spawnDebrisDust(cx, cy, cz, skill.hitboxRadius * 0.7, 12);
      this.callbacks.onPlaySfx('pillar');
    } else if (skill.animType === 'vortex' || skill.vfxType === 'tornado' || skill.vfxType === 'galaxy') {
      this.vfx.spawnVortex(cx, cy, cz, color, Math.max(3.6, skill.hitboxRadius * 0.65), skill.slot === 60 ? 16 : 11, 1.4);
      this.vfx.spawnMagicCircle(cx, cy, cz, color, skill.hitboxRadius, 1.25);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.75, false);
      if (skill.slot === 60) {
        this.vfx.spawnEnergyDome(cx, cy, cz, 0xa855f7, skill.hitboxRadius * 1.15, 0.85);
        this.vfx.spawnSkyDragon(caster.pos.x, caster.pos.y, caster.pos.z, cx, cy, cz, 0x38bdf8, false);
      }
      this.callbacks.onPlaySfx('storm');
    } else if (skill.vfxType === 'dragon' || skill.vfxType === 'water' || skill.slot === 49 || skill.slot === 52 || skill.slot === 32) {
      const isPhoenix = skill.slot === 52;
      const dragonCol = skill.slot === 32 ? 0x67e8f9 : skill.vfxType === 'water' ? 0x0ea5e9 : isPhoenix ? 0xf97316 : color;
      this.vfx.spawnSkyDragon(caster.pos.x, caster.pos.y, caster.pos.z, cx, cy, cz, dragonCol, isPhoenix);
      this.vfx.spawnMagicCircle(cx, cy, cz, dragonCol, skill.hitboxRadius * 1.15, 1.2);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.7, isPhoenix);
      this.callbacks.onPlaySfx('roar');
      if (caster.isPlayer) this.callbacks.onShake(0.32, 0.28);
    } else if (skill.vfxType === 'slash' || skill.vfxType === 'beam') {
      this.vfx.spawnSlashArc(
        caster.pos.x,
        caster.pos.y,
        caster.pos.z,
        caster.yaw,
        (Math.random() - 0.5) * 0.45,
        color,
        1.5,
        skill.slot >= 20 ? 5.8 : 4.2,
        18,
        0.44,
      );
      if (skill.slot >= 12) {
        this.vfx.spawnSlashArc(
          caster.pos.x,
          caster.pos.y + 0.35,
          caster.pos.z,
          caster.yaw,
          0.65,
          0xffffff,
          1.2,
          4.0,
          20,
          0.36,
        );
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
      this.callbacks.onPlaySfx('storm');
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
      this.callbacks.onPlaySfx('explosion');
      if (caster.isPlayer) this.callbacks.onShake(0.35, 0.3);
    } else if (skill.category === 'ultimate') {
      this.vfx.spawnMagicCircle(cx, cy, cz, 0xfacc15, skill.hitboxRadius * 1.35, 1.35);
      this.vfx.spawnEnergyDome(cx, cy, cz, color, skill.hitboxRadius * 1.15, 0.72);
      this.vfx.spawnChiExplosion(cx, cy, cz, 0xfacc15, skill.hitboxRadius * 1.15);
      this.vfx.spawnShockwave(cx, cy, cz, color, 0.4, skill.hitboxRadius, 0.48);
      this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.85, false);
      this.vfx.spawnLightningBolt(cx, cy, cz, 0xfacc15);
      this.callbacks.onPlaySfx('roar');
      if (caster.isPlayer) this.callbacks.onShake(0.38, 0.32);
    } else if (skill.vfxType === 'fire' || skill.vfxType === 'ice' || skill.vfxType === 'shockwave' || skill.vfxType === 'void' || skill.vfxType === 'holy' || skill.vfxType === 'portal') {
      this.vfx.spawnMagicCircle(cx, cy, cz, color, Math.max(2.8, skill.hitboxRadius), 0.9);
      this.vfx.spawnChiExplosion(cx, cy, cz, color, skill.hitboxRadius);
      if (skill.hitboxRadius >= 5.5) {
        this.vfx.spawnGroundCrack(cx, cy, cz, skill.hitboxRadius * 0.7, skill.vfxType === 'fire');
        this.vfx.spawnDebrisDust(cx, cy, cz, skill.hitboxRadius * 0.6, 8);
      }
      this.callbacks.onPlaySfx(skill.vfxType === 'fire' ? 'flame' : 'frost');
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
      if (dist <= skill.hitboxRadius + target.radius) {
        hitCount++;
        const isCrit = skill.category === 'ultimate' || Math.random() < caster.critChance;
        const armorFactor = caster.armorBreakTimer > 0 ? 1.2 : 1.0;
        const dmg = Math.round(
          caster.attackPower *
            skill.damageMultiplier *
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

  public stepFighterPhysics(
    f: FighterRuntime,
    dt: number,
    elapsed: number,
    arenaRadius: number,
    obstacles: SolidObstacle[],
    moveSpeedNorm: number,
  ) {
    // Cooldowns & Regen
    for (let i = 0; i < f.cooldowns.length; i++) {
      if (f.cooldowns[i] > 0) f.cooldowns[i] = Math.max(0, f.cooldowns[i] - dt);
    }
    if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
    if (f.armorBreakTimer > 0) f.armorBreakTimer = Math.max(0, f.armorBreakTimer - dt);
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.hitFlashTimer > 0) f.hitFlashTimer = Math.max(0, f.hitFlashTimer - dt);
    if (f.hitStunTimer > 0) f.hitStunTimer = Math.max(0, f.hitStunTimer - dt);
    if (f.heatScore > 0) f.heatScore = Math.max(0, f.heatScore - 5.5 * dt);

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
      f.pos.x += Math.sin(f.yaw) * 14.5 * dt;
      f.pos.z += Math.cos(f.yaw) * 14.5 * dt;
      f.afterimageTimer -= dt;
      if (f.afterimageTimer <= 0) {
        f.afterimageTimer = 0.11;
        this.vfx.spawnAfterimage(f.pos.x, f.pos.y, f.pos.z, f.yaw, parseInt(f.charDef.auraColor.replace('#', ''), 16) || 0x38bdf8);
      }
    }

    if (f.flyTimer > 0) {
      f.flyTimer -= dt;
      f.velY += 16 * dt; // Hover & gain altitude
      if (f.flyTimer <= 0 && f.divePending) {
        f.animState = 'dive';
        f.animTimer = 0;
        f.velY = -32;
        const dx = f.pendingTargetPos.x - f.pos.x;
        const dz = f.pendingTargetPos.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          f.vel.x = (dx / d) * Math.min(22, d * 3.5);
          f.vel.z = (dz / d) * Math.min(22, d * 3.5);
        }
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

    // Apply knockback velocity & decay
    f.pos.x += f.vel.x * dt;
    f.pos.z += f.vel.z * dt;
    f.vel.multiplyScalar(Math.exp(-8.5 * dt));

    // Clamp to map arena radius
    const radial = Math.hypot(f.pos.x, f.pos.z);
    if (radial > arenaRadius) {
      f.pos.x = (f.pos.x / radial) * arenaRadius;
      f.pos.z = (f.pos.z / radial) * arenaRadius;
    }

    // Solid obstacle pushout
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      const dx = f.pos.x - ob.x;
      const dz = f.pos.z - ob.z;
      const minD = ob.radius + f.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const push = (minD - d) / d;
        f.pos.x += dx * push;
        f.pos.z += dz * push;
      }
    }

    // Gravity & Grounding
    const groundY = Math.max(this.terrain.getHeightAt(f.pos.x, f.pos.z), WATER_LEVEL - 0.85);
    f.velY -= 26 * dt;
    f.pos.y += f.velY * dt;
    if (f.pos.y <= groundY) {
      f.pos.y = groundY;
      if (f.wasAirborne) {
        if (f.divePending) {
          f.divePending = false;
          this.vfx.spawnShockwave(f.pos.x, groundY, f.pos.z, 0x38bdf8, 0.5, 6.8, 0.5);
          this.vfx.spawnGroundCrack(f.pos.x, groundY, f.pos.z, 5.2, false);
          this.vfx.spawnDebrisDust(f.pos.x, groundY, f.pos.z, 4.4, 12);
          this.callbacks.onPlaySfx('dive');
          if (f.isPlayer) {
            this.callbacks.onShake(0.32, 0.24);
            this.callbacks.onCameraEvent?.('impact', 0.55, false);
          }
        } else if (f.velY < -9) {
          this.vfx.spawnDebrisDust(f.pos.x, groundY, f.pos.z, 2.2, 5);
        }
      }
      f.velY = 0;
      f.grounded = true;
      f.wasAirborne = false;
    } else {
      f.grounded = false;
      if (f.pos.y - groundY > 0.6) {
        f.wasAirborne = true;
      }
    }

    f.rig.root.position.copy(f.pos);
    f.rig.root.rotation.y = f.yaw;
    f.rig.updateAnimation(dt, elapsed, f.animState, f.animTimer, moveSpeedNorm);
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
