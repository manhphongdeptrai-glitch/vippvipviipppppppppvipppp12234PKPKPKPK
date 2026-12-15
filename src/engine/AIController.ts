import * as THREE from 'three';
import {
  CombatSystem,
  DamageableTarget,
  FighterRuntime,
} from './CombatSystem';
import { SolidObstacle } from './environment';
import { SkillConfig, SkillEffectType } from './SkillDatabase';

export class AIController {
  private readonly _steer = new THREE.Vector3();

  public chooseBestSkill(fighter: FighterRuntime, target: DamageableTarget, dist: number): SkillConfig {
    const hpRatio = fighter.hp / fighter.maxHp;
    const ready: SkillConfig[] = [];

    for (let i = 0; i < fighter.skills.length; i++) {
      const sk = fighter.skills[i];
      if (fighter.cooldowns[i] <= 0 && fighter.mp >= sk.mpCost) {
        ready.push(sk);
      }
    }

    // 1. Low HP Survival Priority (Shield, Lifesteal, Stealth, Perfect Counter)
    if (hpRatio < 0.38) {
      const shield = ready.find((s) => s.effect === 'shield');
      if (shield && fighter.shieldTimer <= 0) return shield;
      const drain = ready.find((s) => s.effect === 'lifesteal' && dist <= s.castRange);
      if (drain) return drain;
      const counter = ready.find((s) => s.slot === 46 || s.effect === 'counter');
      if (counter && fighter.counterTimer <= 0 && dist < 5.5) return counter;
      const stealth = ready.find((s) => s.effect === 'stealth');
      if (stealth && fighter.stealthTimer <= 0) return stealth;
    }

    // 2. Supernatural Transformation when HP < 65% or fighting Boss
    if ((hpRatio < 0.65 || target.isBoss) && fighter.berserkTimer <= 0) {
      const transforms = ready.filter((s) => s.effect === 'transform' && dist <= s.castRange + 2);
      if (transforms.length > 0 && Math.random() < 0.48) {
        return transforms[Math.floor(Math.random() * transforms.length)];
      }
    }

    // 3. Summons early in engagement
    const summons = ready.filter((s) => s.category === 'summon' && dist <= s.castRange + 2);
    if (summons.length > 0 && Math.random() < 0.28) {
      return summons[Math.floor(Math.random() * summons.length)];
    }

    // 4. Close Danger Counter, Time Freeze, Reverse Gravity, or Pushback
    if (dist < 5.2 && Math.random() < 0.38) {
      const control = ready.find((s) => s.effect === 'timeFreeze' || s.effect === 'reverseGravity' || s.effect === 'counter');
      if (control) return control;
      const push = ready.find((s) => s.slot === 6 || s.slot === 15 || s.slot === 48);
      if (push) return push;
    }

    // 5. Gap Closer (Teleport / Space Portal / Sky Dive / Speed Slide) or Ranged Poke
    if (dist > fighter.charDef.preferredRange + 2.4) {
      const gap = ready.filter(
        (s) =>
          (s.effect === 'teleport' || s.animType === 'flyDive' || s.animType === 'slide') &&
          dist <= s.castRange + 1.5,
      );
      if (gap.length > 0) return gap[Math.floor(Math.random() * gap.length)];

      const rangedPool = ready.filter((s) => (s.category === 'ranged' || s.group === 'elemental') && dist <= s.castRange);
      if (rangedPool.length > 0) {
        return rangedPool[Math.floor(Math.random() * rangedPool.length)];
      }
    }

    // 6. Ultimate / High-Impact Supernatural Finisher
    const ults = ready.filter((s) => s.category === 'ultimate' && dist <= s.castRange);
    if (ults.length > 0 && (target.hp > fighter.attackPower * 1.5 || target.isBoss) && Math.random() < 0.45) {
      return ults[Math.floor(Math.random() * ults.length)];
    }

    // 7. Varied Supernatural & Core Rotation (prefer slots 31..60 + top core skills)
    const inRange = ready.filter(
      (s) => s.slot > 1 && dist <= s.castRange && s.category !== 'defense' && s.effect !== 'stealth',
    );
    if (inRange.length > 0) {
      const supernatural = inRange.filter((s) => s.slot > 30);
      const pool = supernatural.length > 0 && Math.random() < 0.72 ? supernatural : inRange;
      pool.sort((a, b) => b.damageMultiplier - a.damageMultiplier);
      const topSlice = pool.slice(0, Math.min(7, pool.length));
      return topSlice[Math.floor(Math.random() * topSlice.length)];
    }

    // 8. Fallback Basic Attack (Slot 1)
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
    // Handle Defeat / Respawn State
    if (f.dead) {
      f.aiState = 'DEFEAT';
      f.animState = 'death';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      return;
    }

    // Stunned
    if (f.stunTimer > 0) {
      f.animState = 'stun';
      f.animTimer += dt;
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      return;
    }

    // Reactive Evasion when taking heavy combo hits
    if (f.hitStunTimer > 0 && !f.pendingSkill && f.aiState !== 'DODGE' && Math.random() < 0.08) {
      f.aiState = 'DODGE';
      f.aiTimer = 0.3;
      f.invulnTimer = 0.3;
      f.dodgeDir.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1);
      return;
    }

    // Active Cast Execution
    if (f.pendingSkill) {
      f.castTimer += dt;
      f.animTimer += dt;
      if (!f.castHitFired && f.castTimer >= f.pendingSkill.castTime && f.flyTimer <= 0) {
        f.castHitFired = true;
        combat.executeSkillImpact(f, f.pendingSkill, allTargets, applyDamageFn);
      }
      if (f.castTimer >= f.pendingSkill.castTime + 0.28 && f.flyTimer <= 0 && !f.divePending) {
        f.pendingSkill = null;
        f.animState = 'idle';
      }
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      return;
    }

    // Dodge Roll Execution
    if (f.aiState === 'DODGE') {
      f.aiTimer -= dt;
      f.animState = 'dodge';
      f.animTimer += dt;
      f.pos.x += f.dodgeDir.x * (f.moveSpeed * 1.75) * dt;
      f.pos.z += f.dodgeDir.z * (f.moveSpeed * 1.75) * dt;
      if (f.aiTimer <= 0) {
        f.aiState = 'SEARCH_TARGET';
      }
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1);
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
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      return;
    }

    // Find valid living opponent (never target dead or stealthed unless very close)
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

    if (!target) {
      const distHome = Math.hypot(f.spawnPos.x - f.pos.x, f.spawnPos.z - f.pos.z);
      if (distHome > 6) {
        f.aiState = 'IDLE';
        const dx = f.spawnPos.x - f.pos.x;
        const dz = f.spawnPos.z - f.pos.z;
        f.yaw = Math.atan2(dx, dz);
        f.pos.x += (dx / distHome) * (f.moveSpeed * 0.55) * dt;
        f.pos.z += (dz / distHome) * (f.moveSpeed * 0.55) * dt;
        f.animState = 'walk';
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0.55);
      } else {
        f.aiState = 'VICTORY';
        f.animState = 'victory';
        f.animTimer += dt;
        combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      }
      return;
    }

    const dx = target.pos.x - f.pos.x;
    const dz = target.pos.z - f.pos.z;
    const dist = Math.hypot(dx, dz);
    const speedMult =
      (f.slowTimer > 0 ? 0.52 : 1.0) *
      (f.stealthTimer > 0 ? 1.25 : 1.0) *
      (f.berserkTimer > 0 ? 1.22 : 1.0);
    const moveSpd = f.moveSpeed * speedMult;

    // Smoothly turn toward target
    const desiredYaw = Math.atan2(dx, dz);
    let yawDiff = desiredYaw - f.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    f.yaw += yawDiff * Math.min(1, 12 * dt);

    const hpRatio = f.hp / f.maxHp;

    // Tactical Retreat / Kite for Ranged/Low HP
    if (hpRatio < 0.24 && dist < 5.5) {
      f.aiState = 'RETREAT';
      const len = Math.max(0.01, dist);
      f.pos.x -= (dx / len) * moveSpd * dt;
      f.pos.z -= (dz / len) * moveSpd * dt;
      f.animState = 'run';
      f.animTimer += dt;
      if (Math.random() < 0.04) {
        f.aiState = 'DODGE';
        f.aiTimer = 0.34;
        f.invulnTimer = 0.35;
        f.dodgeDir.set(-dx / len, 0, -dz / len);
      }
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1);
      return;
    }

    // Ranged Kiting: if ranged/magic and enemy gets too close (< 4.5m), backpedal while firing
    const isRangedClass = f.charDef.combatStyle === 'ranged' || f.charDef.combatStyle === 'magic';
    if (isRangedClass && dist < 4.5 && dist > 0.2) {
      f.pos.x -= (dx / dist) * (moveSpd * 0.72) * dt;
      f.pos.z -= (dz / dist) * (moveSpd * 0.72) * dt;
    }

    // Select & Execute Appropriate Skill or Approach/Chase
    const chosenSkill = this.chooseBestSkill(f, target, dist);
    const engageRange = Math.max(chosenSkill.castRange, f.charDef.preferredRange);

    if (dist <= chosenSkill.castRange + target.radius * 0.6) {
      f.aiState = chosenSkill.slot === 1 ? 'ATTACK' : 'CAST_SKILL';
      const started = combat.startSkillCast(f, chosenSkill, target.pos);
      if (!started) {
        // Brief defensive block or reposition while waiting on cooldown
        if (Math.random() < 0.04 && dist < 4.5) {
          f.aiState = 'BLOCK';
          f.aiTimer = 0.45;
          f.animState = 'block';
        } else {
          f.animState = 'idle';
        }
      }
      combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 0);
      return;
    }

    // Approach or Chase toward engageRange
    f.aiState = dist > engageRange * 1.5 ? 'CHASE' : 'APPROACH';
    this._steer.set(dx / Math.max(0.01, dist), 0, dz / Math.max(0.01, dist));
    // Slight lateral weave so fighters don't clump on one line
    const sideAngle = ((f.charDef.index % 3) - 1) * 0.28;
    const cosA = Math.cos(sideAngle);
    const sinA = Math.sin(sideAngle);
    const sx = this._steer.x * cosA - this._steer.z * sinA;
    const sz = this._steer.x * sinA + this._steer.z * cosA;

    f.pos.x += sx * moveSpd * dt;
    f.pos.z += sz * moveSpd * dt;
    f.animState = 'run';
    f.animTimer += dt;
    combat.stepFighterPhysics(f, dt, elapsed, arenaRadius, obstacles, 1);
  }
}
