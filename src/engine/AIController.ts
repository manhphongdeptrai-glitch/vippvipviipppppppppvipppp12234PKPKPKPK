import * as THREE from 'three';
import { CombatMoveId } from './CombatLocomotion';
import {
  CombatSystem,
  DamageableTarget,
  FighterRuntime,
} from './CombatSystem';
import { SolidObstacle } from './environment';
import { MovementEngine, MovementStepInput } from './MovementEngine';
import { SkillConfig, SkillEffectType } from './SkillDatabase';

export class AIController {
  private readonly _steer = new THREE.Vector3();
  private readonly _yawRef = { yaw: 0 };
  private movementEngine: MovementEngine | null = null;

  public setMovementEngine(mgr: MovementEngine) {
    this.movementEngine = mgr;
  }

  private buildCombatStrafeInput(
    f: FighterRuntime,
    target: DamageableTarget | null,
    dist: number,
    elapsed: number,
    sprint = false,
  ): MovementStepInput {
    if (!target) {
      return { moveX: 0, moveZ: 0, hasInput: false, sprintHeld: false, ascendHeld: false, descendHeld: false };
    }
    const dx = target.pos.x - f.pos.x;
    const dz = target.pos.z - f.pos.z;
    const len = Math.max(0.01, dist);
    const nx = dx / len;
    const nz = dz / len;

    // Orbit direction switches periodically per fighter so duels look alive and fluid
    const orbitPhase = Math.floor(elapsed * 0.55 + f.charDef.index * 0.7) % 2 === 0 ? 1 : -1;
    const strafeX = -nz * orbitPhase;
    const strafeZ = nx * orbitPhase;

    const isRanged = f.charDef.combatStyle === 'ranged' || f.charDef.combatStyle === 'magic';
    const pref = isRanged ? Math.max(5.5, f.charDef.preferredRange) : Math.max(2.2, f.charDef.preferredRange);
    let radialWeight = 0;
    if (dist < pref * 0.78) radialWeight = -0.65;
    else if (dist > pref * 1.15) radialWeight = 0.75;
    else radialWeight = 0.15;

    const mx = nx * radialWeight + strafeX * 0.85;
    const mz = nz * radialWeight + strafeZ * 0.85;
    const mLen = Math.max(0.01, Math.hypot(mx, mz));
    return {
      moveX: mx / mLen,
      moveZ: mz / mLen,
      hasInput: true,
      sprintHeld: sprint || f.berserkTimer > 0,
      ascendHeld: target.pos.y - f.pos.y > 2.4,
      descendHeld: false,
    };
  }

  private tryPickDynamicCombatMove(
    f: FighterRuntime,
    target: DamageableTarget,
    dist: number,
    combat: CombatSystem,
  ): boolean {
    if (f.combatMove || f.pendingSkill) return false;
    const targetAirborne = target.pos.y - f.pos.y > 2.2;
    const selfAirborne = !f.grounded;
    const hpRatio = f.hp / f.maxHp;
    const combo = ((f.combatMoveComboStep || 1) % 3) + 1;

    // 1. Instant Counter after dodging!
    if (f.dodgeCounterTimer > 0 && dist < 6.2 && (f.combatMoveCooldowns['counter_attack'] || 0) <= 0) {
      return combat.startDynamicCombatMove(f, 'counter_attack', target.pos, combo);
    }

    // 2. Airborne 3D Combat & Air Chase
    if (f.movement.isFlying && dist < 6.5) {
      return combat.startDynamicCombatMove(f, 'flying_attack', target.pos, combo);
    }
    if (targetAirborne && dist < 24 && (f.combatMoveCooldowns['air_chase'] || 0) <= 0) {
      return combat.startDynamicCombatMove(f, 'air_chase', target.pos, combo);
    }
    if (selfAirborne) {
      if (f.aerialComboStep >= 2 && dist < 7.0 && (f.combatMoveCooldowns['dive_attack'] || 0) <= 0) {
        return combat.startDynamicCombatMove(f, 'dive_attack', target.pos, combo);
      }
      if (dist < 6.0) {
        return combat.startDynamicCombatMove(f, 'aerial_combo', target.pos, combo);
      }
    }

    // 3. Gap Closers & Ranged Throws (6m - 20m)
    if (dist > 6.0 && dist < 20.0) {
      const gapMoves: CombatMoveId[] = ['dash_slash', 'grapple_attack', 'teleport_strike', 'sliding_attack', 'weapon_throw'];
      const avail = gapMoves.filter((id) => (f.combatMoveCooldowns[id] || 0) <= 0);
      if (avail.length > 0 && Math.random() < 0.55) {
        const picked = avail[Math.floor(Math.random() * avail.length)];
        return combat.startDynamicCombatMove(f, picked, target.pos, combo);
      }
    }

    // 4. Close-Quarters Agile Combat (<= 5.8m)
    if (dist <= 5.8) {
      const closePool: CombatMoveId[] = [
        'running_slash',
        'running_slash',
        'jump_attack',
        'spin_attack',
        'side_dodge_strike',
        'multi_dir_attack',
        'ground_slam',
      ];
      if (hpRatio < 0.55) closePool.push('backflip_attack');
      if (f.berserkTimer > 0 || f.heatScore > 25) closePool.push('ultimate_movement_combo');
      const avail = closePool.filter((id) => (f.combatMoveCooldowns[id] || 0) <= 0);
      if (avail.length > 0) {
        const picked = avail[Math.floor(Math.random() * avail.length)];
        return combat.startDynamicCombatMove(f, picked, target.pos, combo);
      }
    }

    return false;
  }

  public chooseBestSkill(fighter: FighterRuntime, target: DamageableTarget, dist: number): SkillConfig {
    const hpRatio = fighter.hp / fighter.maxHp;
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

    if (dist < 6.0 && Math.random() < 0.38) {
      const ccPool = ready.filter(
        (s) =>
          s.category9 === 'cc_support' ||
          s.effect === 'timeFreeze' ||
          s.effect === 'reverseGravity' ||
          s.effect === 'counter',
      );
      if (ccPool.length > 0) return ccPool[Math.floor(Math.random() * ccPool.length)];
    }

    if (dist > fighter.charDef.preferredRange + 2.4) {
      const gap = ready.filter(
        (s) =>
          (s.category9 === 'teleportation' ||
            s.effect === 'teleport' ||
            s.animType === 'flyDive' ||
            s.animType === 'slide') &&
          dist <= s.castRange + 2,
      );
      if (gap.length > 0) return gap[Math.floor(Math.random() * gap.length)];

      const rangedPool = ready.filter(
        (s) => (s.category === 'ranged' || s.category9 === 'aoe') && dist <= s.castRange,
      );
      if (rangedPool.length > 0) {
        return rangedPool[Math.floor(Math.random() * rangedPool.length)];
      }
    }

    const ults = ready.filter((s) => (s.category9 === 'ultimate' || s.category === 'ultimate') && dist <= s.castRange);
    if (ults.length > 0 && (target.hp > fighter.attackPower * 1.5 || target.isBoss) && Math.random() < 0.45) {
      return ults[Math.floor(Math.random() * ults.length)];
    }

    const inRange = ready.filter(
      (s) => s.slot > 1 && dist <= s.castRange && s.category !== 'defense' && s.effect !== 'stealth',
    );
    if (inRange.length > 0) {
      const aoeOrSpecial = inRange.filter((s) => s.slot > 30);
      const pool = aoeOrSpecial.length > 0 && Math.random() < 0.72 ? aoeOrSpecial : inRange;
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
    ) => boolean,
  ) {
    if (f.dead) {
      f.aiState = 'DEFEAT';
      f.animState = 'death';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn);
      return;
    }

    if (f.stunTimer > 0) {
      f.animState = 'stun';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn);
      return;
    }

    // Find valid living opponent
    let target = f.targetId ? allTargets.find((t) => t.id === f.targetId && !t.dead) || null : null;
    f.aiDecisionTimer -= dt;
    if (!target || f.aiDecisionTimer <= 0) {
      f.aiDecisionTimer = 0.45 + Math.random() * 0.25;
      let bestScore = Infinity;
      let chosen: DamageableTarget | null = null;
      for (let i = 0; i < allTargets.length; i++) {
        const cand = allTargets[i];
        if (cand.dead || cand.team === f.team) continue;
        const d = Math.hypot(cand.pos.x - f.pos.x, cand.pos.z - f.pos.z);
        if (cand.isStealthed && d > 4.5) continue;
        const score = d + (cand.team === 'monster' ? -2.0 : 0);
        if (score < bestScore) {
          bestScore = score;
          chosen = cand;
        }
      }
      if (chosen && chosen.id !== f.targetId && Math.random() < 0.22) {
        combat['callbacks']?.onFighterBanter?.(f, 'engage');
      }
      target = chosen;
      f.targetId = chosen ? chosen.id : null;
    }

    const distToTarget = target ? Math.hypot(target.pos.x - f.pos.x, target.pos.z - f.pos.z) : 999;

    // Reactive Agile Evasion (Backflip / Side Dodge / Aerial Evasion / Dodge Roll)
    if (f.hitStunTimer > 0 && !f.pendingSkill && !f.combatMove && f.aiState !== 'DODGE' && Math.random() < 0.14) {
      if (target && !f.grounded && (f.combatMoveCooldowns['aerial_evasion'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'aerial_evasion', target.pos, 1);
      } else if (target && (f.combatMoveCooldowns['backflip_attack'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'backflip_attack', target.pos, 1);
      } else if (target && (f.combatMoveCooldowns['side_dodge_strike'] || 0) <= 0) {
        combat.startDynamicCombatMove(f, 'side_dodge_strike', target.pos, 1);
      } else {
        f.aiState = 'DODGE';
        f.aiTimer = 0.3;
        f.invulnTimer = 0.32;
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
      }
      if (f.castTimer >= f.pendingSkill.castTime + 0.24 && f.flyTimer <= 0 && !f.divePending) {
        f.pendingSkill = null;
      }
      const strafeInput = this.buildCombatStrafeInput(f, target, distToTarget, elapsed, false);
      combat.stepFighterPhysics(
        f,
        dt,
        elapsed,
        arenaRadius,
        obstacles,
        strafeInput.hasInput ? 0.9 : 0,
        strafeInput,
        allTargets,
        applyDamageFn,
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
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, dodgeMove, allTargets, applyDamageFn);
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
      const strafeInput = this.buildCombatStrafeInput(f, target, distToTarget, elapsed, false);
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0.4, strafeInput, allTargets, applyDamageFn);
      return;
    }

    if (!target) {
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
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0.55, homeInput, allTargets, applyDamageFn);
      } else {
        f.aiState = 'VICTORY';
        f.animState = 'victory';
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0, undefined, allTargets, applyDamageFn);
      }
      return;
    }

    const dx = target.pos.x - f.pos.x;
    const dz = target.pos.z - f.pos.z;
    const dist = distToTarget;

    // Smoothly turn toward target
    const desiredYaw = Math.atan2(dx, dz);
    let yawDiff = desiredYaw - f.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    f.yaw += yawDiff * Math.min(1, 12 * dt);

    const hpRatio = f.hp / f.maxHp;

    // Tactical Retreat / Kite for Low HP
    if (hpRatio < 0.24 && dist < 5.5) {
      f.aiState = 'RETREAT';
      const len = Math.max(0.01, dist);
      if (Math.random() < 0.08 && !f.combatMove) {
        combat.startDynamicCombatMove(f, 'backflip_attack', target.pos, 1);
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
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, retreatInput, allTargets, applyDamageFn);
      return;
    }

    // Active Combat: mix 20 Dynamic Combat Movement techniques + 220+ Skills while ALWAYS strafing/moving!
    const strafeInput = this.buildCombatStrafeInput(f, target, dist, elapsed, dist > 6);
    const chosenSkill = this.chooseBestSkill(f, target, dist);
    const engageRange = Math.max(chosenSkill.castRange, f.charDef.preferredRange);

    if (!f.combatMove && dist <= Math.max(6.2, chosenSkill.castRange + target.radius * 0.6)) {
      // 58% chance for agile dynamic combat move (or always when basic slot 1 is chosen), 42% for signature RPG skill!
      if (chosenSkill.slot === 1 || Math.random() < 0.58) {
        if (this.tryPickDynamicCombatMove(f, target, dist, combat)) {
          f.aiState = 'ATTACK';
          f.animTimer += dt;
          combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, strafeInput, allTargets, applyDamageFn);
          return;
        }
      }

      if (dist <= chosenSkill.castRange + target.radius * 0.6) {
        f.aiState = chosenSkill.slot === 1 ? 'ATTACK' : 'CAST_SKILL';
        combat.startSkillCast(f, chosenSkill, target.pos);
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, strafeInput, allTargets, applyDamageFn);
        return;
      }
    }

    // Mid-range dynamic gap-closers even while pursuing
    if (dist > 6.5 && dist < 20 && !f.combatMove && Math.random() < 0.08) {
      this.tryPickDynamicCombatMove(f, target, dist, combat);
    }

    // Approach or Chase toward engageRange using Smart Pursuit System
    f.aiState = dist > engageRange * 1.5 ? 'CHASE' : 'APPROACH';
    let moveInput: MovementStepInput | undefined;
    if (this.movementEngine) {
      this._yawRef.yaw = f.yaw;
      moveInput = this.movementEngine.computePursuitSteering(
        f.movement,
        f.pos,
        this._yawRef,
        { id: target.id, name: target.name, pos: target.pos, radius: target.radius },
        obstacles,
        dt,
        dist > engageRange * 1.15,
      );
      f.yaw = this._yawRef.yaw;
      if (f.movement.isFlying && dist < engageRange * 0.9 && target.pos.y - f.pos.y < 1.5) {
        f.movement.isFlying = false;
      }
      if (dist > 18 && f.movement.cooldowns[14] <= 0 && Math.random() < 0.015) {
        this.movementEngine.executeMovementSkill(f.movement, 'spiral_flight', f.pos, this._yawRef, obstacles, {
          id: target.id,
          name: target.name,
          pos: target.pos,
          radius: target.radius,
        });
      }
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
        ascendHeld: false,
        descendHeld: false,
      };
    }

    f.animTimer += dt;
    combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1, moveInput, allTargets, applyDamageFn);
  }
}

