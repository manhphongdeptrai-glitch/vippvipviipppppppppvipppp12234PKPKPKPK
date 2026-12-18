import * as THREE from 'three';
import { AIController } from './src/engine/AIController';
import { BOSS_DATABASE } from './src/engine/BossDatabase';
import type { BossHitZone, BossWorldHitboxes } from './src/engine/BossRig';
import { CHARACTER_DATABASE } from './src/engine/CharacterDatabase';
import { createHeroRig } from './src/engine/characterRig';
import { CombatSystem, DamageableTarget, FighterRuntime, TacticalRole } from './src/engine/CombatSystem';
import { EnemyManager } from './src/engine/enemies';
import { createWorldEnvironment } from './src/engine/environment';
import { getMapConfig } from './src/engine/MapManager';
import { createMaterialLibrary } from './src/engine/materials';
import { MonsterInvasionManager } from './src/engine/MonsterInvasion';
import { MovementEngine } from './src/engine/MovementEngine';
import { createTerrainSystem } from './src/engine/terrain';
import type { ProceduralTextureSet } from './src/engine/textures';
import { VfxSystem } from './src/engine/vfx';

function makeDummyTextures(): ProceduralTextureSet {
  const mk = () => new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  return {
    grass: mk(),
    stone: mk(),
    rock: mk(),
    bark: mk(),
    sand: mk(),
    steel: mk(),
    fabric: mk(),
    dispose: () => {},
  } as unknown as ProceduralTextureSet;
}

function assignRole(idx: number): TacticalRole {
  const m = idx % 20;
  if (m < 8) return 'duelist';
  if (m < 13) return 'guardian';
  if (m < 17) return 'boss_hunter';
  return 'objective';
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes('THREE.Material')) return;
    origWarn(...args);
  };
  const textures = makeDummyTextures();
  const mapCfg = getMapConfig('ancient_citadel');
  const materials = createMaterialLibrary(textures, true);
  const terrain = createTerrainSystem(mapCfg.seed, materials, mapCfg);
  const env = createWorldEnvironment(terrain, materials, true);
  const vfx = new VfxSystem();
  vfx.setSoftwareGl(true);

  const movement = new MovementEngine(terrain, vfx, {
    onPlaySfx: () => {},
    onCameraShake: () => {},
    onComboTrigger: () => {},
    onAoeImpact: () => {},
  });
  const combat = new CombatSystem(terrain, vfx, {
    onFloatingDamage: () => {},
    onShake: () => {},
    onPlaySfx: () => {},
  });
  combat.setMovementEngine(movement);

  const ai = new AIController();
  ai.setMovementEngine(movement);

  const enemies = new EnemyManager(terrain, textures, vfx);
  const invasion = new MonsterInvasionManager(terrain, textures, vfx, env.obstacles, mapCfg.dropZoneRadius);
  invasion.spawnWave();

  // TEST 1: Spawn 100 real independent FighterRuntime heroes across 50 continental pairs
  assert(mapCfg.pairSpawns.length >= 50, `Expected >=50 pairSpawns, got ${mapCfg.pairSpawns.length}`);
  const fighters: FighterRuntime[] = [];
  const step = Math.max(1, Math.floor(CHARACTER_DATABASE.length / 100));
  for (let p = 0; p < 50; p++) {
    const pair = mapCfg.pairSpawns[p];
    const defA = CHARACTER_DATABASE[(p * step) % CHARACTER_DATABASE.length];
    const rigA = createHeroRig(
      {
        helm: defA.helm,
        armor: defA.armor,
        weapon: defA.weapon,
        boots: defA.boots,
        capeEnabled: defA.capeEnabled,
        backAccessory: defA.backAccessory,
        outfitStyle: defA.outfitStyle,
        race: defA.race,
        bodyMorph: defA.bodyMorph,
        evolutionTier: defA.defaultEvolutionTier,
        primaryColor: defA.primaryColor,
        accentColor: defA.accentColor,
        auraColor: defA.auraColor,
        skinColor: defA.skinColor,
        scale: defA.scale,
      },
      textures,
      false,
    );
    const fA = combat.createFighterRuntime(`hero-a-${p}`, defA, 'teamA', p === 0, rigA, pair.a[0], pair.a[1]);
    fA.tacticalRole = assignRole(p * 2);
    fA.squadId = Math.floor(p / 10);
    fighters.push(fA);

    const defB = CHARACTER_DATABASE[((p + 50) * step) % CHARACTER_DATABASE.length];
    const rigB = createHeroRig(
      {
        helm: defB.helm,
        armor: defB.armor,
        weapon: defB.weapon,
        boots: defB.boots,
        capeEnabled: defB.capeEnabled,
        backAccessory: defB.backAccessory,
        outfitStyle: defB.outfitStyle,
        race: defB.race,
        bodyMorph: defB.bodyMorph,
        evolutionTier: defB.defaultEvolutionTier,
        primaryColor: defB.primaryColor,
        accentColor: defB.accentColor,
        auraColor: defB.auraColor,
        skinColor: defB.skinColor,
        scale: defB.scale,
      },
      textures,
      false,
    );
    const fB = combat.createFighterRuntime(`hero-b-${p}`, defB, 'teamB', false, rigB, pair.b[0], pair.b[1]);
    fB.tacticalRole = assignRole(p * 2 + 1);
    fB.squadId = Math.floor(p / 10);
    fighters.push(fB);
  }
  assert(fighters.length === 100, `TEST 1 failed: fighters=${fighters.length}`);

  const targets: DamageableTarget[] = [];
  const hbMap = new Map<string, BossWorldHitboxes>();
  const rebuild = () => {
    targets.length = 0;
    for (const f of fighters) {
      targets.push({
        id: f.id,
        name: f.charDef.name,
        team: f.team,
        pos: f.pos,
        radius: f.radius,
        hp: f.hp,
        maxHp: f.maxHp,
        dead: f.dead,
        isBoss: false,
      });
    }
    for (const e of enemies.enemies) {
      let hb: BossWorldHitboxes | undefined;
      let headPos: THREE.Vector3 | undefined;
      if (e.kind === 'boss' && e.bossRig) {
        hb = hbMap.get(e.id) || e.bossRig.getHitboxesWorld();
        e.bossRig.getHitboxesWorld(hb);
        hbMap.set(e.id, hb);
        headPos = hb.head.pos;
      }
      targets.push({
        id: e.id,
        name: e.name,
        team: 'monster',
        pos: e.pos,
        headPos,
        hitboxes: hb,
        radius: e.radius,
        hp: e.hp,
        maxHp: e.maxHp,
        dead: e.state === 'dead',
        isBoss: e.kind === 'boss',
      });
    }
  };

  // TEST 2: Strictly 2 Bosses, 180s interval, no instant competing boss in MonsterInvasion
  assert(invasion.allowAutoBoss === false, 'TEST 2 failed: MonsterInvasion allowAutoBoss should be false');
  for (let i = 0; i < 120; i++) {
    invasion.update(0.05, i * 0.05, targets, mapCfg.arenaRadius, {
      onDamageTarget: () => false,
      onMonsterKilled: () => {},
      onPlaySfx: () => {},
      onLandImpact: () => {},
    });
  }
  assert(invasion.monsters.filter((m) => m.isBoss).length === 0, 'TEST 2 failed: unexpected invasion boss');

  const initSched = enemies.getBossScheduleState();
  assert(initSched.activeBossCount === 1 && !initSched.boss2Spawned, `TEST 2 failed at t=0: ${JSON.stringify(initSched)}`);

  // Step 100 fighters for 30 frames & benchmark CPU cost (TEST 1, 6, 7, 8, 10)
  const initialPos = fighters.map((f) => f.pos.clone());
  const observedStates = new Set<string>();
  const t0 = performance.now();
  const simFrames = 30;
  for (let frame = 0; frame < simFrames; frame++) {
    const dt = 0.033;
    const elapsed = frame * dt;
    rebuild();
    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      ai.updateFighterAI(
        f,
        dt,
        elapsed,
        targets,
        combat,
        mapCfg.arenaRadius,
        env.obstacles,
        (tId, dmg, kDir, _kf, _eff, crit, _atk, hitZone, hitWorldPos) => {
          const e = enemies.enemies.find((en) => en.id === tId);
          if (e) enemies.damageEnemy(e, dmg, kDir, crit, hitZone, hitWorldPos);
          return true;
        },
        undefined,
        { skipRigAnim: i % 2 !== frame % 2, skipParticles: true, animDt: dt * 2 },
      );
      observedStates.add(f.aiState);
      observedStates.add(f.animState);
    }
  }
  const avgCpuMs = (performance.now() - t0) / simFrames;
  let movedCount = 0;
  let targetingRivalHero = 0;
  let targetingBoss = 0;
  for (let i = 0; i < fighters.length; i++) {
    if (fighters[i].pos.distanceTo(initialPos[i]) > 0.25) movedCount++;
    const tg = targets.find((t) => t.id === fighters[i].targetId);
    if (tg?.isBoss) targetingBoss++;
    else if (tg && (tg.team === 'teamA' || tg.team === 'teamB')) targetingRivalHero++;
  }
  assert(movedCount >= 90, `TEST 1 failed: only ${movedCount}/100 heroes moved actively`);
  assert(targetingRivalHero >= 45 && targetingBoss <= 45, `TEST 6/7 failed: heroDuel=${targetingRivalHero}, boss=${targetingBoss}`);
  assert(observedStates.size >= 5, `TEST 8 failed: limited states ${Array.from(observedStates).join(',')}`);

  // TEST 3 & 4: Surround Boss #1 with opposing targets + verify smooth yaw & multi-skill casting + 180s Boss #2 arrival
  const boss1 = enemies.enemies.find((e) => e.kind === 'boss')!;
  const bossSkillsCast = new Set<string>();
  const surroundTargets: DamageableTarget[] = [
    { id: 'sur-n', name: 'N', team: 'teamA', pos: new THREE.Vector3(boss1.pos.x, boss1.pos.y, boss1.pos.z + 10), radius: 0.7, hp: 1000, maxHp: 1000, dead: false },
    { id: 'sur-s', name: 'S', team: 'teamB', pos: new THREE.Vector3(boss1.pos.x, boss1.pos.y, boss1.pos.z - 10), radius: 0.7, hp: 1000, maxHp: 1000, dead: false },
    { id: 'sur-e', name: 'E', team: 'teamA', pos: new THREE.Vector3(boss1.pos.x + 12, boss1.pos.y + 8, boss1.pos.z), radius: 0.7, hp: 1000, maxHp: 1000, dead: false },
    { id: 'sur-w', name: 'W', team: 'teamB', pos: new THREE.Vector3(boss1.pos.x - 14, boss1.pos.y, boss1.pos.z), radius: 0.7, hp: 1000, maxHp: 1000, dead: false },
    { id: 'sur-far', name: 'Far', team: 'teamA', pos: new THREE.Vector3(boss1.pos.x + 38, boss1.pos.y, boss1.pos.z), radius: 0.7, hp: 1000, maxHp: 1000, dead: false },
  ];

  let maxYawDeltaPerStep = 0;
  let boss2CallbackFired = false;
  let prevYaw = boss1.yaw;
  // Advance 185 seconds at 0.25s steps (740 steps) cleanly
  for (let s = 0; s < 740; s++) {
    const dt = 0.25;
    enemies.update(
      dt,
      s * dt,
      surroundTargets[0].pos,
      true,
      {
        onDamagePlayer: () => false,
        onDamageTarget: () => false,
        onEnemyKilled: () => {},
        onPlaySfx: () => {},
        onSecondBossSpawn: () => {
          boss2CallbackFired = true;
        },
      },
      new THREE.Vector3(0, 20, 60),
      surroundTargets,
      mapCfg.arenaRadius,
      true,
    );
    let dy = Math.abs(boss1.yaw - prevYaw);
    if (dy > Math.PI) dy = Math.PI * 2 - dy;
    if (dy > maxYawDeltaPerStep) maxYawDeltaPerStep = dy;
    prevYaw = boss1.yaw;
    if (boss1.pendingSkill) bossSkillsCast.add(boss1.pendingSkill.kind);
    if (s === 700) {
      // At t = 175s, Boss #2 must NOT have spawned yet!
      assert(!enemies.getBossScheduleState().boss2Spawned, 'TEST 2 failed: Boss #2 spawned early before 180s');
    }
  }
  const endSched = enemies.getBossScheduleState();
  assert(endSched.boss2Spawned && boss2CallbackFired && endSched.activeBossCount === 2, `TEST 2 failed at t=185s: ${JSON.stringify(endSched)}`);
  assert(maxYawDeltaPerStep <= 2.75 * 0.25 + 0.08, `TEST 3 failed: Boss yaw jump ${maxYawDeltaPerStep.toFixed(3)} rad`);
  for (const b of BOSS_DATABASE) {
    assert(b.skills.length >= 8, `TEST 4 failed: ${b.id} has ${b.skills.length} skills`);
  }
  assert(bossSkillsCast.size >= 3, `TEST 4 failed: boss only cast ${bossSkillsCast.size} unique skills`);

  // TEST 5: Boss Head vs Body vs Legs Hitbox Weak-Point + Smart Targeting
  const hb = boss1.bossRig!.getHitboxesWorld();
  assert(hb.head.pos.y > hb.body.pos.y && hb.body.pos.y > hb.legs.pos.y, 'TEST 5 failed: hitbox hierarchy invalid');
  const hpBeforeHead = boss1.hp;
  const headDmgRes = enemies.damageEnemy(boss1, 1000, new THREE.Vector3(0, 0, 1), false, 'head', hb.head.pos);
  const bodyDmgRes = enemies.damageEnemy(boss1, 1000, new THREE.Vector3(0, 0, 1), false, 'body', hb.body.pos);
  const legsDmgRes = enemies.damageEnemy(boss1, 1000, new THREE.Vector3(0, 0, 1), false, 'legs', hb.legs.pos);
  assert(
    headDmgRes.dealt > bodyDmgRes.dealt && bodyDmgRes.dealt > legsDmgRes.dealt && boss1.hp < hpBeforeHead,
    `TEST 5 failed: dmg head=${headDmgRes.dealt}, body=${bodyDmgRes.dealt}, legs=${legsDmgRes.dealt}`,
  );
  // Airborne fighter aims at Head; Grounded melee with jump CDs busy aims Body when Head > 7.5m high
  const bossTg: DamageableTarget = {
    id: boss1.id,
    name: boss1.name,
    team: 'monster',
    pos: boss1.pos.clone(),
    headPos: hb.head.pos.clone(),
    hitboxes: hb,
    radius: boss1.radius,
    hp: boss1.hp,
    maxHp: boss1.maxHp,
    dead: false,
    isBoss: true,
  };
  const testHero = fighters[0];
  testHero.pos.set(boss1.pos.x, terrain.getHeightAt(boss1.pos.x, boss1.pos.z + 4), boss1.pos.z + 4);
  testHero.grounded = false;
  testHero.movement.isFlying = true;
  const airAim = ai.getSmartTargetAimPos(testHero, bossTg, 4.0);
  assert(airAim.distanceTo(hb.head.pos) < 0.01, 'TEST 5 failed: airborne fighter should target Boss head');
  testHero.grounded = true;
  testHero.movement.isFlying = false;
  testHero.movement.cooldowns[1] = 10;
  testHero.movement.cooldowns[2] = 10;
  testHero.movement.cooldowns[3] = 10;
  if (hb.head.pos.y - testHero.pos.y > 7.5) {
    const groundFallbackAim = ai.getSmartTargetAimPos(testHero, bossTg, 4.0);
    assert(groundFallbackAim.distanceTo(hb.body.pos) < 0.01, 'TEST 5 failed: grounded fallback should aim Boss body');
  }

  // TEST 9: Boss knockback -> AI enters PURSUIT to re-engage
  testHero.knockSlideTimer = 0.6;
  testHero.aiPhase = 'CLASH';
  ai.updateFighterAI(testHero, 0.033, 1.0, [bossTg], combat, mapCfg.arenaRadius, env.obstacles, () => true);
  assert(testHero.aiPhase === 'PURSUIT' && testHero.movement.pursuitActive, 'TEST 9 failed: hero did not re-engage after knockback');

  console.log(
    JSON.stringify(
      {
        TEST_1_100_HEROES: { count: fighters.length, movedCount },
        TEST_2_TWO_BOSSES_180S: { init: initSched, end: endSched, boss2CallbackFired },
        TEST_3_NO_SPIN: { maxYawDeltaPerStepRad: Number(maxYawDeltaPerStep.toFixed(3)) },
        TEST_4_BOSS_SKILLS: { minSkillsPerBoss: Math.min(...BOSS_DATABASE.map((b) => b.skills.length)), skillsCastCount: bossSkillsCast.size },
        TEST_5_HEAD_HITBOX: { headY: Number(hb.head.pos.y.toFixed(2)), bodyY: Number(hb.body.pos.y.toFixed(2)), legsY: Number(hb.legs.pos.y.toFixed(2)), dmg: { head: headDmgRes.dealt, body: bodyDmgRes.dealt, legs: legsDmgRes.dealt } },
        TEST_6_7_MULTI_FACTION: { targetingRivalHero, targetingBoss },
        TEST_8_9_MOVEMENT_REENGAGE: { statesCount: observedStates.size, postKnockbackPhase: testHero.aiPhase },
        TEST_10_CPU_PERF: { avgCpuMsPer100HeroFrame: Number(avgCpuMs.toFixed(2)) },
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
