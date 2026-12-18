import * as THREE from 'three';
import { AI_TACTICS_20, AITacticSpec } from './AIBehaviorDatabase';
import type { BossHitZone } from './BossRig';
import { CombatMoveId } from './CombatLocomotion';
import {
  CombatSystem,
  DamageableTarget,
  FighterRuntime,
} from './CombatSystem';
import { SolidObstacle } from './environment';
import { InteractiveBattlefield } from './InteractiveBattlefield';
import { MovementEngine, MovementStepInput } from './MovementEngine';
import { SkillConfig, SkillEffectType } from './SkillDatabase';
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';

export interface AILodOptions {
  skipRigAnim?: boolean;
  skipParticles?: boolean;
  animDt?: number;
}

export class AIController {
  private readonly _steer = new THREE.Vector3();
  private readonly _yawRef = { yaw: 0 };
  private movementEngine: MovementEngine | null = null;
  private readonly fighterTactics = new WeakMap<FighterRuntime, AITacticSpec>();
  private readonly _bossCrowderCounts = new Map<string, number>();

  public setMovementEngine(mgr: MovementEngine) {
    this.movementEngine = mgr;
  }

  public getTacticForFighter(f: FighterRuntime): AITacticSpec {
    return this.fighterTactics.get(f) || AI_TACTICS_20[f.charDef.index % AI_TACTICS_20.length];
  }

  /**
   * Smart hitbox target selector:
   * - Non-bosses -> target.pos
   * - Bosses -> prioritize Head hitbox whenever airborne, ranged, or head is reachable / leap-capable;
   *   fall back cleanly to Body/Chest or Legs hitbox only when grounded melee cannot reach >7.5m overhead yet.
   */
  public getSmartTargetAimPos(f: FighterRuntime, target: DamageableTarget, dist?: number): THREE.Vector3 {
    if (!target.isBoss) return target.pos;
    const headPos = target.hitboxes?.head.pos || target.headPos || target.pos;
    const isRanged = f.charDef.combatStyle === 'ranged' || f.charDef.combatStyle === 'magic';
    const selfAirborne = !f.grounded || f.movement.isFlying;
    const headHeightDelta = headPos.y - f.pos.y;
    const hasVerticalMobility =
      (f.movement.cooldowns[2] || 0) <= 0 || // SKY_ROCKET
      (f.movement.cooldowns[3] || 0) <= 0 || // PHANTOM_LEAP
      (f.movement.cooldowns[1] || 0) <= 0;   // HYPER_FLIGHT

    if (isRanged || selfAirborne || headHeightDelta <= 7.5 || hasVerticalMobility || (dist !== undefined && dist > 6.5)) {
      return headPos;
    }
    return target.hitboxes?.body.pos || target.hitboxes?.legs.pos || target.pos;
  }

  private selectTacticForSituation(
    f: FighterRuntime,
    target: DamageableTarget | null,
    dist: number,
    allTargets: DamageableTarget[],
    battlefield?: InteractiveBattlefield,
  ): AITacticSpec {
    const hpRatio = f.hp / Math.max(1, f.maxHp);

    // 1. Ally Rescue when a nearby teammate is critical (< 35% HP)
    for (let i = 0; i < allTargets.length; i++) {
      const a = allTargets[i];
      if (a.dead || a.team !== f.team || a.id === f.id) continue;
      if (a.hp / Math.max(1, a.maxHp) < 0.35) {
        const dAlly = Math.hypot(a.pos.x - f.pos.x, a.pos.z - f.pos.z);
        if (dAlly < 28) {
          return AI_TACTICS_20[9]; // ally_rescue
        }
      }
    }

    // 2. Trap-Breaker / Evasion when near hazards or traps
    if (battlefield && battlefield.getNearestHazardWarning(f.pos)) {
      return AI_TACTICS_20[16]; // trap_breaker
    }

    // 3. Boss Pack Hunt when engaging a giant Boss
    if (target?.isBoss) {
      return AI_TACTICS_20[12]; // boss_pack_hunt
    }

    // 4. Feigned Retreat or Last Stand Counter when wounded
    if (hpRatio < 0.28 && dist < 12) {
      return hpRatio < 0.16 ? AI_TACTICS_20[19] : AI_TACTICS_20[7]; // last_stand_counter or feigned_retreat
    }

    // 5. Mounted Cavalry Flank when riding a mount/vehicle
    if ((f as FighterRuntime & { activeMountKind?: string | null }).activeMountKind) {
      return AI_TACTICS_20[13]; // mounted_cavalry_flank
    }

    // 6. Ranged / Flying Weapon Kite or Aerial Dive
    const isRanged = f.charDef.combatStyle === 'ranged' || f.charDef.combatStyle === 'magic';
    if (isRanged && dist < 24) {
      return dist < 8 ? AI_TACTICS_20[15] : AI_TACTICS_20[17]; // zigzag_evasion or flying_weapon_kite
    }
    if (!f.grounded || f.movement.isFlying) {
      return AI_TACTICS_20[5]; // aerial_dive_pursuit
    }

    // 7. Squad tactical rotation across Encirclement / Intercept / Pincer / Ambush
    const poolIndices = [0, 1, 2, 3, 4, 6, 8, 10, 11, 14, 18];
    const pickedIdx = poolIndices[(f.charDef.index + Math.floor(f.charDef.index / 2)) % poolIndices.length];
    return AI_TACTICS_20[pickedIdx];
  }

  private buildCombatStrafeInput(
    f: FighterRuntime,
    target: DamageableTarget | null,
    dist: number,
    elapsed: number,
    tactic: AITacticSpec,
    sprint = false,
  ): MovementStepInput {
    if (!target) {
      return { moveX: 0, moveZ: 0, hasInput: false, sprintHeld: false, ascendHeld: false, descendHeld: false };
    }
    const aimPos = this.getSmartTargetAimPos(f, target, dist);
    const dx = aimPos.x - f.pos.x;
    const dz = aimPos.z - f.pos.z;
    const len = Math.max(0.01, dist);
    const nx = dx / len;
    const nz = dz / len;

    // Smooth, wide tactical flank without tight spinning in place
    const baseSign = f.charDef.index % 2 === 0 ? 1 : -1;
    const flankCadence = Math.floor(elapsed * 0.35 + f.charDef.index * 0.5) % 2 === 0 ? baseSign : -baseSign;
    const flankScale = tactic.id === 'zigzag_evasion' ? Math.sin(elapsed * 1.4 + f.charDef.index) * 0.72 : flankCadence * 0.6;
    const strafeX = -nz * flankScale;
    const strafeZ = nx * flankScale;

    const isRanged = f.charDef.combatStyle === 'ranged' || f.charDef.combatStyle === 'magic';
    const pref = isRanged
      ? Math.max(6.2, f.charDef.preferredRange)
      : target.isBoss
        ? Math.max(4.6, target.radius + 2.4)
        : Math.max(2.3, f.charDef.preferredRange);
    let radialWeight = 0;
    if (dist < pref * 0.78) radialWeight = -0.68;
    else if (dist > pref * 1.15) radialWeight = 0.88;
    else radialWeight = 0.32;

    if (tactic.id === 'feigned_retreat') radialWeight = -0.78;
    if (tactic.id === 'breakthrough_charge') radialWeight = 0.96;

    const mx = nx * radialWeight + strafeX * 0.32;
    const mz = nz * radialWeight + strafeZ * 0.32;
    const mLen = Math.max(0.01, Math.hypot(mx, mz));
    return {
      moveX: mx / mLen,
      moveZ: mz / mLen,
      hasInput: true,
      sprintHeld: sprint || dist > 2.4 || f.berserkTimer > 0 || f.movement.superSpeedTimer > 0 || tactic.id === 'breakthrough_charge',
      ascendHeld: (aimPos.y - f.pos.y > 3.6 && dist > 4.5) || (target.isBoss === true && f.movement.isFlying && f.pos.y < aimPos.y - 1.5),
      descendHeld: false,
      faceTargetYaw: Math.atan2(dx, dz),
    };
  }

  private tryPickDynamicCombatMove(
    f: FighterRuntime,
    target: DamageableTarget,
    dist: number,
    combat: CombatSystem,
  ): boolean {
    if (f.combatMove || f.pendingSkill) return false;
    const aimPos = this.getSmartTargetAimPos(f, target, dist);
    const targetAirborne = aimPos.y - f.pos.y > 2.6;
    const selfAirborne = !f.grounded;
    const hpRatio = f.hp / Math.max(1, f.maxHp);
    const combo = ((f.combatMoveComboStep || 1) % 3) + 1;

    // 0. Leaping Boss Head-Stomp when approaching or leaping up toward Boss Head
    if (target.isBoss && dist > 4.2 && dist < 18 && (f.combatMoveCooldowns['head_stomp'] || 0) <= 0 && Math.random() < 0.28) {
      return combat.startDynamicCombatMove(f, 'head_stomp', aimPos, combo);
    }

    // 1. Instant Counter after dodging!
    if (f.dodgeCounterTimer > 0 && dist < 6.8 && (f.combatMoveCooldowns['counter_attack'] || 0) <= 0) {
      return combat.startDynamicCombatMove(f, 'counter_attack', aimPos, combo);
    }

    // 2. Airborne 3D Combat & Air Chase (attacks upward toward Boss Head or airborne enemy)
    if ((f.movement.isFlying || selfAirborne) && dist < 13.5) {
      return combat.startDynamicCombatMove(
        f,
        f.movement.isFlying ? 'flying_attack' : 'aerial_combo',
        aimPos,
        combo,
      );
    }
    if ((targetAirborne || (!f.grounded && dist > 8)) && dist < 36 && (f.combatMoveCooldowns['air_chase'] || 0) <= 0) {
      return combat.startDynamicCombatMove(f, 'air_chase', aimPos, combo);
    }

    // 3. Horizontal Gap Closers & Throwing Weapon Throws (5.8m - 36m)
    if (dist > 5.8 && dist < 36.0) {
      const gapMoves: CombatMoveId[] = ['dash_slash', 'sliding_attack', 'flying_attack', 'grapple_attack', 'weapon_throw'];
      const avail = gapMoves.filter((id) => (f.combatMoveCooldowns[id] || 0) <= 0);
      if (avail.length > 0 && Math.random() < 0.8) {
        const picked = avail[Math.floor(Math.random() * avail.length)];
        return combat.startDynamicCombatMove(f, picked, aimPos, combo);
      }
    }

    // 4. Close-Quarters Horizontal & Sweeping Combat (<= 6.4m) — always pass smart aimPos!
    if (dist <= 6.4) {
      const closePool: CombatMoveId[] = [
        'running_slash',
        'dual_side_sweep',
        'overhead_flurry_5',
        'dash_slash',
        'spin_attack',
        'side_dodge_strike',
        'multi_dir_attack',
        'sliding_attack',
      ];
      if (f.berserkTimer > 0 || f.heatScore > 20 || hpRatio < 0.65) {
        closePool.push('ultimate_movement_combo');
      }
      const avail = closePool.filter((id) => (f.combatMoveCooldowns[id] || 0) <= 0);
      if (avail.length > 0) {
        const picked = avail[Math.floor(Math.random() * avail.length)];
        return combat.startDynamicCombatMove(f, picked, aimPos, combo);
      }
    }

    return false;
  }

  public chooseBestSkill(fighter: FighterRuntime, target: DamageableTarget, dist: number): SkillConfig {
    const hpRatio = fighter.hp / Math.max(1, fighter.maxHp);
    const ready: SkillConfig[] = [];

    for (let i = 0; i < fighter.skills.length; i++) {
      const sk = fighter.skills[i];
      if (fighter.cooldowns[i] <= 0 && fighter.mp >= sk.mpCost) {
        ready.push(sk);
      }
    }

    if (hpRatio < 0.38) {
      const shield = ready.find((s) => s.effect === 'shield' || s.category9 === 'defensive');
      if (shield && fighter.shieldTimer <= 0) return shield;
      const drain = ready.find((s) => s.effect === 'lifesteal' && dist <= s.castRange);
      if (drain) return drain;
      const counter = ready.find((s) => s.effect === 'counter');
      if (counter && fighter.counterTimer <= 0 && dist < 5.5) return counter;
      const stealth = ready.find((s) => s.effect === 'stealth');
      if (stealth && fighter.stealthTimer <= 0) return stealth;
    }

    if ((hpRatio < 0.65 || target.isBoss) && fighter.transformTimer <= 0) {
      const transforms = ready.filter((s) => s.category9 === 'transformation' || s.effect === 'transform');
      if (transforms.length > 0 && Math.random() < 0.48) {
        return transforms[Math.floor(Math.random() * transforms.length)];
      }
    }

    const summons = ready.filter(
      (s) => (s.category9 === 'summoning' || s.category9 === 'internal_energy') && dist <= s.castRange + 3,
    );
    if (summons.length > 0 && Math.random() < 0.28) {
      return summons[Math.floor(Math.random() * summons.length)];
    }

    if (dist < 6.5 && Math.random() < 0.38) {
      const ccPool = ready.filter(
        (s) =>
          s.category9 === 'cc_support' ||
          s.effect === 'timeFreeze' ||
          s.effect === 'reverseGravity' ||
          s.effect === 'counter',
      );
      if (ccPool.length > 0) return ccPool[Math.floor(Math.random() * ccPool.length)];
    }

    if (dist > 8.5 || dist > fighter.charDef.preferredRange + 2.4) {
      const rangedPool = ready.filter(
        (s) =>
          (s.category === 'ranged' || s.projectileSpeed > 0 || s.castRange >= 12 || s.category9 === 'aoe') &&
          dist <= s.castRange + 2.5,
      );
      if (rangedPool.length > 0 && (dist > 9.5 || Math.random() < 0.78)) {
        const longRange = rangedPool.filter((s) => s.slot > 220 || s.projectileSpeed > 0);
        const pool = longRange.length > 0 && Math.random() < 0.72 ? longRange : rangedPool;
        return pool[Math.floor(Math.random() * pool.length)];
      }

      const gap = ready.filter(
        (s) => (s.animType === 'flyDive' || s.animType === 'slide') && dist <= s.castRange + 3,
      );
      if (gap.length > 0) return gap[Math.floor(Math.random() * gap.length)];
    }

    const ults = ready.filter((s) => (s.category9 === 'ultimate' || s.category === 'ultimate') && dist <= s.castRange);
    if (ults.length > 0 && (target.hp > fighter.attackPower * 1.5 || target.isBoss) && Math.random() < 0.45) {
      return ults[Math.floor(Math.random() * ults.length)];
    }

    const inRange = ready.filter(
      (s) => s.slot > 1 && dist <= s.castRange && s.category !== 'defense' && s.effect !== 'stealth',
    );
    if (inRange.length > 0) {
      const aoeOrSpecial = inRange.filter((s) => s.slot > 220 || s.slot > 30);
      const pool = aoeOrSpecial.length > 0 && Math.random() < 0.78 ? aoeOrSpecial : inRange;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    return fighter.skills[0];
  }

  public updateFighterAI(
    f: FighterRuntime,
    dt: number,
    elapsed: number,
    allTargets: DamageableTarget[],
    combat: CombatSystem,
    arenaRadius: number,
    obstacles: SolidObstacle[],
    applyDamageFn: (
      targetId: string,
      rawAmount: number,
      knockDir: THREE.Vector3,
      knockForce: number,
      effect: SkillEffectType,
      isCrit: boolean,
      attacker: FighterRuntime,
      hitZone?: BossHitZone,
      hitWorldPos?: THREE.Vector3,
    ) => boolean,
    battlefield?: InteractiveBattlefield,
    lodOptions?: AILodOptions,
  ) {
    if (f.dead) {
      f.aiState = 'DEFEAT';
      f.animState = 'death';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn, lodOptions);
      return;
    }

    if (f.stunTimer > 0) {
      f.pendingSkill = null;
      f.combatMove = null;
      f.animState = 'stun';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn, lodOptions);
      return;
    }

    // Current target resolution + ally anti-clumping + Boss crowd tracking + injured ally scan
    let target: DamageableTarget | null = null;
    if (f.targetId) {
      for (let i = 0; i < allTargets.length; i++) {
        const cand = allTargets[i];
        if (cand.id === f.targetId && !cand.dead) {
          target = cand;
          break;
        }
      }
    }
    if (f.targetId && !target) {
      f.movement.pursuitActive = false;
      f.movement.pursuitTimer = 0;
      f.aiPhase = 'CLASH';
    }

    let allySepX = 0;
    let allySepZ = 0;
    const sepRadiusSq = 11.56; // 3.4 * 3.4
    let endangeredAllyPos: THREE.Vector3 | null = null;
    let endangeredAllyDistSq = 48 * 48;
    let nearbyBoss: DamageableTarget | null = null;
    let nearbyBossDist = 999;

    this._bossCrowderCounts.clear();
    for (let i = 0; i < allTargets.length; i++) {
      const cand = allTargets[i];
      if (cand.dead) continue;
      const dx = f.pos.x - cand.pos.x;
      const dz = f.pos.z - cand.pos.z;
      const dSq = dx * dx + dz * dz;

      if (cand.team === f.team) {
        if (cand.id !== f.id) {
          if (dSq < sepRadiusSq && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            const push = (3.4 - d) / 3.4;
            allySepX += (dx / d) * push;
            allySepZ += (dz / d) * push;
          }
          if (cand.hp / Math.max(1, cand.maxHp) < 0.42 && dSq < endangeredAllyDistSq) {
            endangeredAllyDistSq = dSq;
            endangeredAllyPos = cand.pos;
          }
        }
      } else if (cand.isBoss) {
        const d = Math.sqrt(dSq);
        if (d < nearbyBossDist) {
          nearbyBossDist = d;
          nearbyBoss = cand;
        }
        // Estimate crowders around Boss from living nearby heroes within 28m
        let crowders = 0;
        for (let k = 0; k < allTargets.length; k++) {
          const h = allTargets[k];
          if (h.dead || h.isBoss || h.team === 'monster') continue;
          const bdx = h.pos.x - cand.pos.x;
          const bdz = h.pos.z - cand.pos.z;
          if (bdx * bdx + bdz * bdz < 28 * 28) crowders++;
        }
        this._bossCrowderCounts.set(cand.id, crowders);
      }
    }

    // Multi-Faction 40 / 25 / 20 / 15 Target Selection (prevents all 100 heroes crowding one Boss!)
    f.aiDecisionTimer -= dt;
    const needTargetPick = !target || f.aiDecisionTimer <= 0;
    if (needTargetPick) {
      f.aiDecisionTimer = 0.72 + Math.random() * 0.45;
      let bestScore = Infinity;
      let chosen: DamageableTarget | null = null;
      const role = f.tacticalRole || 'duelist';

      for (let i = 0; i < allTargets.length; i++) {
        const cand = allTargets[i];
        if (cand.dead || cand.team === f.team) continue;
        const dx = f.pos.x - cand.pos.x;
        const dz = f.pos.z - cand.pos.z;
        const dSq = dx * dx + dz * dz;
        if (cand.isStealthed && dSq > 42.25) continue;
        const d = Math.sqrt(dSq);
        const hpRatioCand = cand.hp / Math.max(1, cand.maxHp);
        const woundedBias = hpRatioCand < 0.38 ? -8.5 : 0;
        const stickyBonus = cand.id === f.targetId ? -8.0 : 0;
        const isRivalHero = cand.team === 'teamA' || cand.team === 'teamB';

        let roleBias = 0;
        if (cand.isBoss) {
          const crowders = this._bossCrowderCounts.get(cand.id) ?? 0;
          if (role === 'boss_hunter') {
            roleBias = d <= 300 ? -36.0 : -18.0;
            if (crowders > 22) roleBias += (crowders - 22) * 1.4;
          } else if (role === 'guardian') {
            roleBias = d < 24 ? -8.0 : 28.0 + crowders * 2.2;
          } else if (role === 'objective') {
            roleBias = d < 20 ? 6.0 : 32.0 + crowders * 2.4;
          } else {
            // 'duelist' (40%): actively fights opposing faction heroes rather than swarming Boss!
            roleBias = d < 18 && crowders < 8 ? 2.0 : 36.0 + crowders * 2.8;
          }
        } else if (isRivalHero) {
          if (role === 'duelist') {
            roleBias = -28.0;
          } else if (role === 'guardian') {
            let protectBonus = 0;
            if (endangeredAllyPos) {
              const dThreat = Math.hypot(cand.pos.x - endangeredAllyPos.x, cand.pos.z - endangeredAllyPos.z);
              if (dThreat < 24) protectBonus -= 32.0;
            }
            const dHome = Math.hypot(cand.pos.x - f.spawnPos.x, cand.pos.z - f.spawnPos.z);
            if (dHome < 75) protectBonus -= 14.0;
            roleBias = -14.0 + protectBonus;
          } else if (role === 'objective') {
            roleBias = hpRatioCand < 0.55 ? -26.0 : -16.0;
          } else {
            // 'boss_hunter' still duels opposing heroes if nearby when Boss is far
            roleBias = d < 26 ? -10.0 : 6.0;
          }
        } else {
          // Non-boss monster / invader
          roleBias = role === 'objective' ? -22.0 : role === 'boss_hunter' ? -4.0 : -11.0;
        }

        const score = d + roleBias + woundedBias + stickyBonus;
        if (score < bestScore) {
          bestScore = score;
          chosen = cand;
        }
      }
      target = chosen;
      f.targetId = chosen ? chosen.id : null;
    }

    const distToTarget = target ? Math.hypot(target.pos.x - f.pos.x, target.pos.z - f.pos.z) : 999;
    const tactic = this.selectTacticForSituation(f, target, distToTarget, allTargets, battlefield);
    this.fighterTactics.set(f, tactic);

    // Trap-Breaker & Reactive Hazard Avoidance
    let trapAvoidX = 0;
    let trapAvoidZ = 0;
    if (battlefield) {
      const warn = battlefield.getNearestHazardWarning(f.pos);
      if (warn) {
        if (Math.random() < 0.35) {
          battlefield.hitTrapOrStructureAt(f.pos, f.attackPower * 0.9, f.team);
        }
        const sideSign = f.charDef.index % 2 === 0 ? 1 : -1;
        trapAvoidX = sideSign * 0.85;
        trapAvoidZ = -sideSign * 0.55;
      }
    }

    // Reactive Agile Evasion against Boss Shockwaves / Heavy Incoming Blows
    const bossDangerClose = Boolean(nearbyBoss && nearbyBossDist < nearbyBoss.radius + 9.5 && (f.hitFlashTimer > 0.04 || Math.random() < 0.04));
    if ((f.hitStunTimer > 0 || bossDangerClose) && !f.pendingSkill && !f.combatMove && f.aiState !== 'DODGE' && Math.random() < 0.22) {
      const threatTarget = target || nearbyBoss;
      const evadeAim = threatTarget ? this.getSmartTargetAimPos(f, threatTarget, distToTarget) : f.pos;
      if (threatTarget && !f.grounded && (f.combatMoveCooldowns['aerial_evasion'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'aerial_evasion', evadeAim, 1);
      } else if (threatTarget && (f.combatMoveCooldowns['backflip_attack'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'backflip_attack', evadeAim, 1);
      } else if (threatTarget && (f.combatMoveCooldowns['side_dodge_strike'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'side_dodge_strike', evadeAim, 1);
      } else {
        f.aiState = 'DODGE';
        f.aiTimer = 0.3;
        f.invulnTimer = 0.34;
        combat.notifyDodgeWindow(f, 0.95);
        f.dodgeDir.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
      }
    }

    // Active Skill Cast Execution (NEVER freezes leg movement — keeps strafing while casting!)
    if (f.pendingSkill) {
      f.castTimer += dt;
      f.animTimer += dt;
      if (!f.castHitFired && f.castTimer >= f.pendingSkill.castTime && f.flyTimer <= 0) {
        f.castHitFired = true;
        combat.executeSkillImpact(f, f.pendingSkill, allTargets, applyDamageFn);
        if (battlefield) {
          battlefield.hitTrapOrStructureAt(f.pos, f.attackPower * 1.3, f.team);
        }
      }
      if (f.castTimer >= f.pendingSkill.castTime + 0.24 && f.flyTimer <= 0 && !f.divePending) {
        f.pendingSkill = null;
      }
      const strafeInput = this.buildCombatStrafeInput(f, target, distToTarget, elapsed, tactic, distToTarget > 3.5);
      combat.stepFighterPhysics(
        f,
        dt,
        elapsed,
        arenaRadius,
        obstacles,
        strafeInput.hasInput ? 1.0 : 0,
        strafeInput,
        allTargets,
        applyDamageFn,
        lodOptions,
      );
      return;
    }

    // Dodge Roll Execution
    if (f.aiState === 'DODGE') {
      f.aiTimer -= dt;
      f.animState = 'dodge';
      f.animTimer += dt;
      if (f.aiTimer <= 0) {
        f.aiState = 'SEARCH_TARGET';
      }
      const dodgeMove: MovementStepInput = {
        moveX: f.dodgeDir.x,
        moveZ: f.dodgeDir.z,
        hasInput: true,
        sprintHeld: true,
        ascendHeld: false,
        descendHeld: false,
      };
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, dodgeMove, allTargets, applyDamageFn, lodOptions);
      return;
    }

    // Block Stance
    if (f.aiState === 'BLOCK') {
      f.aiTimer -= dt;
      f.animState = 'block';
      f.animTimer += dt;
      if (f.aiTimer <= 0) {
        f.aiState = 'SEARCH_TARGET';
      }
      const strafeInput = this.buildCombatStrafeInput(f, target, distToTarget, elapsed, tactic, false);
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0.4, strafeInput, allTargets, applyDamageFn, lodOptions);
      return;
    }

    if (!target) {
      f.movement.pursuitActive = false;
      f.movement.pursuitTimer = 0;
      f.movement.isFlying = false;
      const distHome = Math.hypot(f.spawnPos.x - f.pos.x, f.spawnPos.z - f.pos.z);
      if (distHome > 6) {
        f.aiState = 'IDLE';
        const dx = f.spawnPos.x - f.pos.x;
        const dz = f.spawnPos.z - f.pos.z;
        f.yaw = Math.atan2(dx, dz);
        const homeInput: MovementStepInput = {
          moveX: dx / distHome,
          moveZ: dz / distHome,
          hasInput: true,
          sprintHeld: false,
          ascendHeld: false,
          descendHeld: false,
        };
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0.55, homeInput, allTargets, applyDamageFn, lodOptions);
      } else {
        f.aiState = 'VICTORY';
        f.animState = 'victory';
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn, lodOptions);
      }
      return;
    }

    const aimPos = this.getSmartTargetAimPos(f, target, distToTarget);
    const dx = aimPos.x - f.pos.x;
    const dz = aimPos.z - f.pos.z;
    const dist = distToTarget;
    const desiredYaw = Math.atan2(dx, dz);
    const hpRatio = f.hp / Math.max(1, f.maxHp);

    // -------------------------------------------------------------------------
    // Autonomous COMBAT RE-ENGAGEMENT Loop: CLASH <-> RECOVER_REENGAGE <-> PURSUIT
    // -------------------------------------------------------------------------
    const wasKnockedOrRecovering =
      f.knockSlideTimer > 0.05 ||
      f.hitStunTimer > 0.08 ||
      f.ragdoll.knockdownTimer > 0 ||
      f.ragdoll.getUpTimer > 0;

    if (wasKnockedOrRecovering) {
      f.aiPhase = 'PURSUIT';
      f.aiPhaseTimer = 5.5;
      f.movement.pursuitActive = true;
      f.movement.pursuitTimer = 3.5;
      f.movement.lockedTargetId = target.id;
    }

    f.aiPhaseTimer -= dt;
    if (f.aiPhase === 'CLASH') {
      if (f.aiPhaseTimer <= 0 && !wasKnockedOrRecovering) {
        f.aiPhase = 'BREAKAWAY';
        f.aiPhaseTimer = 2.4 + Math.random() * 1.6;
        const awayX = -dx / Math.max(0.01, dist);
        const awayZ = -dz / Math.max(0.01, dist);
        const radial = Math.hypot(f.pos.x, f.pos.z);
        const angle = (Math.random() - 0.5) * 1.35;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        let dirX = awayX * cosA - awayZ * sinA;
        let dirZ = awayX * sinA + awayZ * cosA;
        if (radial > arenaRadius * 0.72) {
          dirX = dirX * 0.35 - (f.pos.x / Math.max(1, radial)) * 0.65;
          dirZ = dirZ * 0.35 - (f.pos.z / Math.max(1, radial)) * 0.65;
        }
        const dLen = Math.max(0.01, Math.hypot(dirX, dirZ));
        f.dodgeDir.set(dirX / dLen, 0, dirZ / dLen);
        f.yaw = Math.atan2(f.dodgeDir.x, f.dodgeDir.z);
        if (this.movementEngine) {
          this._yawRef.yaw = f.yaw;
          const skillName = f.movement.cooldowns[3] <= 0 ? 'PHANTOM_LEAP' : f.movement.cooldowns[0] <= 0 ? 'SUPER_DASH' : 'SONIC_EVADE';
          this.movementEngine.executeSupermanSkill(f.movement, skillName, f.pos, this._yawRef, obstacles);
          this.movementEngine.executeMovementSkill(f.movement, 'world_travel', f.pos, this._yawRef, obstacles);
        }
      } else if (dist > 14.0) {
        f.aiPhase = 'PURSUIT';
        f.aiPhaseTimer = 5.2;
      }
    } else if (f.aiPhase === 'BREAKAWAY') {
      if (f.aiPhaseTimer <= 0 || dist >= 135) {
        f.aiPhase = 'PURSUIT';
        f.aiPhaseTimer = 5.6;
        f.yaw = desiredYaw;
        f.movement.pursuitActive = true;
        f.movement.pursuitTimer = 4.2;
      } else {
        f.aiState = 'RETREAT';
        const escX = f.dodgeDir.x;
        const escZ = f.dodgeDir.z;
        f.yaw = Math.atan2(escX, escZ);
        if (this.movementEngine && Math.random() < 0.16) {
          this._yawRef.yaw = f.yaw;
          if (f.movement.cooldowns[0] <= 0) {
            this.movementEngine.executeSupermanSkill(f.movement, 'SUPER_DASH', f.pos, this._yawRef, obstacles);
          } else if (f.movement.grounded && f.movement.cooldowns[2] <= 0) {
            this.movementEngine.executeSupermanSkill(f.movement, 'SKY_ROCKET', f.pos, this._yawRef, obstacles);
          } else if (f.movement.cooldowns[16] <= 0) {
            this.movementEngine.executeMovementSkill(f.movement, 'world_travel', f.pos, this._yawRef, obstacles);
          }
        }
        const breakawayInput: MovementStepInput = {
          moveX: escX,
          moveZ: escZ,
          hasInput: true,
          sprintHeld: true,
          ascendHeld: false,
          descendHeld: false,
        };
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, breakawayInput, allTargets, applyDamageFn, lodOptions);
        return;
      }
    } else if (f.aiPhase === 'PURSUIT') {
      f.aiState = f.movement.isFlying || !f.grounded ? 'CHASE' : 'APPROACH';
      if (dist <= 6.2 || f.aiPhaseTimer <= 0) {
        f.aiPhase = 'CLASH';
        f.aiPhaseTimer =
          ENGINE_TUNING_100.breakawayMinIntervalSec +
          Math.random() * (ENGINE_TUNING_100.breakawayMaxIntervalSec - ENGINE_TUNING_100.breakawayMinIntervalSec);
      }
    }

    // Tactical Retreat / Feigned Kite for Critical Low HP
    if (hpRatio < 0.2 && dist < 5.5) {
      f.aiState = 'RETREAT';
      const len = Math.max(0.01, dist);
      if (Math.random() < 0.08 && !f.combatMove) {
        combat.startDynamicCombatMove(f, 'backflip_attack', aimPos, 1);
      }
      const retreatInput: MovementStepInput = {
        moveX: -dx / len,
        moveZ: -dz / len,
        hasInput: true,
        sprintHeld: true,
        ascendHeld: false,
        descendHeld: false,
      };
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, retreatInput, allTargets, applyDamageFn, lodOptions);
      return;
    }

    // Active Combat: mix Dynamic Combat Moves + Skills + Superman Mobility while fast-strafing
    const strafeInput = this.buildCombatStrafeInput(f, target, dist, elapsed, tactic, dist > 3.2);
    const chosenSkill = this.chooseBestSkill(f, target, dist);
    const engageRange = Math.max(chosenSkill.castRange, f.charDef.preferredRange);
    const headElevation = target.isBoss ? Math.max(0, aimPos.y - f.pos.y) : 0;

    // Trigger agile Superman dashes, leaps, upward head-vaults, and slides during live duels
    if (this.movementEngine && Math.random() < 0.30) {
      this._yawRef.yaw = f.yaw;
      const tHint = { id: target.id, name: target.name, pos: aimPos, radius: target.radius };
      if (target.isBoss && headElevation > 4.2 && f.movement.grounded && f.movement.cooldowns[2] <= 0 && dist < 24) {
        this.movementEngine.executeSupermanSkill(f.movement, 'SKY_ROCKET', f.pos, this._yawRef, obstacles, tHint);
      } else if (target.isBoss && headElevation > 4.2 && !f.movement.isFlying && f.movement.cooldowns[1] <= 0 && dist < 34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'HYPER_FLIGHT', f.pos, this._yawRef, obstacles, tHint);
        if (f.movement.isFlying) f.movement.flightBurstTimer = 4.2;
      } else if (dist > 10 && f.movement.cooldowns[0] <= 0 && Math.random() < 0.42) {
        this.movementEngine.executeSupermanSkill(f.movement, 'SUPER_DASH', f.pos, this._yawRef, obstacles, tHint);
      } else if (f.grounded && dist > 6.0 && f.movement.cooldowns[5] <= 0 && Math.random() < 0.38) {
        this.movementEngine.executeSupermanSkill(f.movement, 'TURBO_SLIDE', f.pos, this._yawRef, obstacles, tHint);
      } else if (f.movement.cooldowns[8] <= 0 && Math.random() < 0.34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'SONIC_EVADE', f.pos, this._yawRef, obstacles, tHint);
      } else if (f.grounded && dist > 9.0 && f.movement.cooldowns[3] <= 0 && Math.random() < 0.32) {
        this.movementEngine.executeSupermanSkill(f.movement, 'PHANTOM_LEAP', f.pos, this._yawRef, obstacles, tHint);
      }
      f.yaw = this._yawRef.yaw;
    }

    if (f.aiPhase !== 'PURSUIT' && !f.combatMove && dist <= Math.max(6.4, chosenSkill.castRange + target.radius * 0.6)) {
      if (chosenSkill.slot === 1 || Math.random() < 0.58) {
        if (this.tryPickDynamicCombatMove(f, target, dist, combat)) {
          f.aiState = 'ATTACK';
          f.animTimer += dt;
          if (battlefield) battlefield.hitTrapOrStructureAt(f.pos, f.attackPower * 0.85, f.team);
          combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, strafeInput, allTargets, applyDamageFn, lodOptions);
          return;
        }
      }

      if (dist <= chosenSkill.castRange + target.radius * 0.6) {
        f.aiState = chosenSkill.slot === 1 ? 'ATTACK' : 'CAST_SKILL';
        combat.startSkillCast(f, chosenSkill, aimPos);
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, strafeInput, allTargets, applyDamageFn, lodOptions);
        return;
      }
    }

    // Mid-range dynamic gap-closers & aerial leaps while pursuing back into combat
    if (dist > 5.8 && dist < 36 && !f.combatMove && Math.random() < 0.38) {
      this.tryPickDynamicCombatMove(f, target, dist, combat);
    }

    // Approach or High-Speed Long-Range Pursuit with Tactic Flanking Angle & All 10 Superman Skills
    f.aiState = dist > engageRange * 1.25 ? 'CHASE' : 'APPROACH';
    let moveInput: MovementStepInput | undefined;
    if (this.movementEngine) {
      this._yawRef.yaw = f.yaw;
      const tHint = { id: target.id, name: target.name, pos: aimPos, radius: target.radius };
      moveInput = this.movementEngine.computePursuitSteering(
        f.movement,
        f.pos,
        this._yawRef,
        tHint,
        obstacles,
        dt,
        true,
      );
      f.yaw = this._yawRef.yaw;

      // Dispatch horizontal-first Superman & high-speed traversal skills across distance bands
      if (dist > 10 && f.movement.cooldowns[15] <= 0 && !f.movement.pursuitActive) {
        this.movementEngine.executeMovementSkill(f.movement, 'hunter_pursuit', f.pos, this._yawRef, obstacles, tHint);
      }
      if (dist > 34 && f.movement.cooldowns[19] <= 0 && Math.random() < 0.34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'GODSPEED_CHARGE', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 22 && f.movement.cooldowns[16] <= 0 && Math.random() < 0.36) {
        this.movementEngine.executeMovementSkill(f.movement, 'world_travel', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 16 && f.movement.cooldowns[4] <= 0 && Math.random() < 0.34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'FLASH_BLINK', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 12 && f.movement.cooldowns[0] <= 0 && f.movement.superSpeedTimer <= 0) {
        this.movementEngine.executeSupermanSkill(f.movement, 'SUPER_DASH', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 15 && f.movement.grounded && f.movement.cooldowns[2] <= 0 && Math.random() < 0.24) {
        this.movementEngine.executeSupermanSkill(f.movement, 'SKY_ROCKET', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 20 && f.movement.cooldowns[1] <= 0 && !f.movement.isFlying && Math.random() < 0.2) {
        this.movementEngine.executeSupermanSkill(f.movement, 'HYPER_FLIGHT', f.pos, this._yawRef, obstacles, tHint);
        if (f.movement.isFlying) {
          f.movement.flightBurstTimer = 4.6;
        }
      } else if (dist > 9 && f.movement.grounded && f.movement.cooldowns[3] <= 0 && Math.random() < 0.34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'PHANTOM_LEAP', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 7 && f.movement.grounded && f.movement.cooldowns[5] <= 0 && Math.random() < 0.34) {
        this.movementEngine.executeSupermanSkill(f.movement, 'TURBO_SLIDE', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 9 && f.movement.cooldowns[7] <= 0 && Math.random() < 0.26) {
        this.movementEngine.executeMovementSkill(f.movement, 'grappling_hook', f.pos, this._yawRef, obstacles, tHint);
      } else if (dist > 8 && f.movement.cooldowns[17] <= 0 && Math.random() < 0.28) {
        this.movementEngine.executeMovementSkill(f.movement, 'shadow_movement', f.pos, this._yawRef, obstacles, tHint);
      }
      f.yaw = this._yawRef.yaw;
    } else {
      this._steer.set(dx / Math.max(0.01, dist), 0, dz / Math.max(0.01, dist));
      const sideAngle = ((f.charDef.index % 3) - 1) * 0.28;
      const cosA = Math.cos(sideAngle);
      const sinA = Math.sin(sideAngle);
      const sx = this._steer.x * cosA - this._steer.z * sinA;
      const sz = this._steer.x * sinA + this._steer.z * cosA;
      moveInput = {
        moveX: sx,
        moveZ: sz,
        hasInput: true,
        sprintHeld: dist > engageRange * 1.3,
        ascendHeld: headElevation > 3.6 && dist > 4.5,
        descendHeld: false,
      };
    }

    // Apply Encirclement / Pincer / Zigzag lateral flank vector + ally anti-clumping + trap avoidance
    if (moveInput) {
      let flankAngle = 0;
      if (tactic.id === 'encirclement_4dir' || tactic.id === 'boss_pack_hunt') {
        flankAngle = ((f.charDef.index % 4) - 1.5) * 0.48;
      } else if (tactic.id === 'rear_ambush' || tactic.id === 'squad_pincer' || tactic.id === 'mounted_cavalry_flank') {
        flankAngle = (f.charDef.index % 2 === 0 ? 1 : -1) * 0.55;
      } else if (tactic.id === 'zigzag_evasion') {
        flankAngle = Math.sin(elapsed * 4.5 + f.charDef.index) * 0.65;
      }
      if (flankAngle !== 0 && dist > 6) {
        const c = Math.cos(flankAngle);
        const s = Math.sin(flankAngle);
        const rx = moveInput.moveX * c - moveInput.moveZ * s;
        const rz = moveInput.moveX * s + moveInput.moveZ * c;
        moveInput.moveX = rx;
        moveInput.moveZ = rz;
      }
      const mx = moveInput.moveX + allySepX * 0.65 + trapAvoidX;
      const mz = moveInput.moveZ + allySepZ * 0.65 + trapAvoidZ;
      const mLen = Math.hypot(mx, mz);
      if (mLen > 0.01) {
        moveInput.moveX = mx / mLen;
        moveInput.moveZ = mz / mLen;
        moveInput.hasInput = true;
      }
    }

    f.animTimer += dt;
    combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, moveInput, allTargets, applyDamageFn, lodOptions);
  }
}

