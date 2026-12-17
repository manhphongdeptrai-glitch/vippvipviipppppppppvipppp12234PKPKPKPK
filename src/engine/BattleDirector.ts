import * as THREE from 'three';
import { BOSS_BY_ID } from './BossDatabase';
import { EnemyManager } from './enemies';
import { MonsterInvasionManager } from './MonsterInvasion';
import { SCENARIO_BY_ID, ScenarioDefinition } from './ScenarioDatabase';
import { TerrainSystem } from './terrain';
import { VfxSystem } from './vfx';

export interface ScenarioObjectiveNode {
  id: string;
  label: string;
  kind: 'pillar' | 'core' | 'relic' | 'escort' | 'goal';
  pos: THREE.Vector3;
  radius: number;
  progress: number; // 0..100 or HP
  completed: boolean;
  mesh: THREE.Group;
}

export interface ScenarioHudSnapshot {
  active: boolean;
  id: string;
  title: string;
  categoryLabel: string;
  movementModeLabel: string;
  objectiveLabel: string;
  progressPct: number;
  timeRemainingSec: number;
  twistTriggered: boolean;
  twistLabel: string;
  completed: boolean;
  featuredBossName: string;
}

export interface BattleDirectorCallbacks {
  onToast?: (msg: string) => void;
  onScenarioComplete: (scenario: ScenarioDefinition) => void;
  onTwistTrigger: (scenario: ScenarioDefinition) => void;
  onRequestBossSpawn: (bossId: string, x: number, z: number) => void;
}

export class BattleDirector {
  public readonly group = new THREE.Group();
  private activeScenario: ScenarioDefinition | null = null;
  private nodes: ScenarioObjectiveNode[] = [];
  private timeRemaining = 0;
  private totalDuration = 180;
  private twistTriggered = false;
  private completed = false;
  private progressPct = 0;
  private escortDest = new THREE.Vector3();
  private waveCooldown = 14;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor(private terrain: TerrainSystem, private vfx: VfxSystem) {
    this.group.name = 'CollectiveBattleDirector';
  }

  public setTerrain(terrain: TerrainSystem) {
    this.terrain = terrain;
  }

  public startScenario(
    scenarioId: string,
    playerPos: THREE.Vector3,
    enemies: EnemyManager,
    invasion: MonsterInvasionManager,
    callbacks: BattleDirectorCallbacks,
  ): ScenarioDefinition | null {
    const scenario = SCENARIO_BY_ID[scenarioId];
    if (!scenario) return null;

    this.clearNodes();
    this.activeScenario = scenario;
    this.totalDuration = scenario.durationSec;
    this.timeRemaining = scenario.durationSec;
    this.twistTriggered = false;
    this.completed = false;
    this.progressPct = 0;
    this.waveCooldown = 12;

    const [cx, cz] = scenario.terrain.center;
    const cy = this.terrain.getHeightAt(cx, cz);

    // Move player cleanly to scenario front line
    playerPos.set(cx, cy, cz + 28);

    // Spawn objective interactive beacons around the scenario center
    const kind = scenario.objective.kind;
    if (kind === 'capture_pillars' || kind === 'siege_cores' || kind === 'relic_capture') {
      const count = Math.max(2, scenario.objective.targetCount);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const dist = 24 + (i % 2) * 10;
        const nx = cx + Math.sin(ang) * dist;
        const nz = cz + Math.cos(ang) * dist;
        this.spawnNode(
          `obj-node-${i}`,
          kind === 'siege_cores'
            ? `Lõi Thành #${i + 1}`
            : kind === 'relic_capture'
              ? `Bảo Vật #${i + 1}`
              : `Trụ Cổ Ngữ #${i + 1}`,
          kind === 'siege_cores' ? 'core' : kind === 'relic_capture' ? 'relic' : 'pillar',
          nx,
          nz,
          kind === 'siege_cores' ? 0xf43f5e : kind === 'relic_capture' ? 0xfacc15 : 0x38bdf8,
        );
      }
    } else if (kind === 'escort_core') {
      this.spawnNode('escort-carrier', 'Chiến Xa Ngọc Thần', 'escort', cx, cz + 14, 0x22d3ee);
      this.escortDest.set(cx, this.terrain.getHeightAt(cx, cz - 72), cz - 72);
      this.spawnNode('escort-goal', 'Đàn Tế Đích', 'goal', cx, cz - 72, 0xfacc15);
    }

    // Spawn featured Boss or wave monsters depending on scenario type
    if (kind === 'slay_boss' || scenario.category === 'all_vs_boss' || scenario.category === 'alliance_betrayal') {
      callbacks.onRequestBossSpawn(scenario.featuredBossId, cx, cz - 24);
    } else {
      enemies.spawnLegendaryBoss(scenario.featuredBossId, cx, cz - 48, true);
    }
    invasion.spawnWave();

    this.vfx.spawnMagicCircle(cx, cy, cz, 0x38bdf8, 12, 1.5);
    return scenario;
  }

  private spawnNode(
    id: string,
    label: string,
    kind: ScenarioObjectiveNode['kind'],
    x: number,
    z: number,
    colorHex: number,
  ) {
    const y = this.terrain.getHeightAt(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);

    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.5,
      metalness: 0.5,
      roughness: 0.25,
    });
    this.mats.push(mat);

    const pillarGeo =
      kind === 'relic' || kind === 'escort'
        ? new THREE.OctahedronGeometry(1.4, 1)
        : new THREE.CylinderGeometry(0.65, 1.0, 5.4, 8);
    this.geos.push(pillarGeo);
    const coreMesh = new THREE.Mesh(pillarGeo, mat);
    coreMesh.position.y = kind === 'relic' || kind === 'escort' ? 2.2 : 2.7;
    grp.add(coreMesh);

    const ringGeo = new THREE.RingGeometry(4.2, 4.7, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.geos.push(ringGeo);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.mats.push(ringMat);
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.14;
    grp.add(ring);

    this.group.add(grp);
    this.nodes.push({
      id,
      label,
      kind,
      pos: new THREE.Vector3(x, y, z),
      radius: 6.0,
      progress: 0,
      completed: false,
      mesh: grp,
    });
  }

  public stopScenario() {
    this.clearNodes();
    this.activeScenario = null;
    this.completed = false;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    isPlayerAttacking: boolean,
    enemies: EnemyManager,
    invasion: MonsterInvasionManager,
    callbacks: BattleDirectorCallbacks,
  ) {
    const scn = this.activeScenario;
    if (!scn || this.completed) return;

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);

    // Animate 3D objective beacons
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.mesh.children[0]) {
        n.mesh.children[0].rotation.y = elapsed * 1.4;
      }
      if (n.completed) continue;

      const dist = Math.hypot(playerPos.x - n.pos.x, playerPos.z - n.pos.z);

      if (n.kind === 'pillar' || n.kind === 'relic') {
        if (dist <= n.radius) {
          n.progress = Math.min(100, n.progress + dt * 34);
          if (n.progress >= 100) {
            n.completed = true;
            this.vfx.spawnShockwave(n.pos.x, n.pos.y, n.pos.z, 0x22c55e, 0.6, 8.0, 0.55);
            callbacks.onToast?.(`Đã hoàn thành ${n.label}!`);
          }
        }
      } else if (n.kind === 'core') {
        if (dist <= n.radius + 2.5 && isPlayerAttacking) {
          n.progress = Math.min(100, n.progress + dt * 42);
          if (n.progress >= 100) {
            n.completed = true;
            this.vfx.spawnChiExplosion(n.pos.x, n.pos.y + 1.5, n.pos.z, 0xf97316, 7.5);
            callbacks.onToast?.(`Đã phá hủy ${n.label}!`);
          }
        }
      } else if (n.kind === 'escort') {
        if (dist <= 11) {
          const dx = this.escortDest.x - n.pos.x;
          const dz = this.escortDest.z - n.pos.z;
          const rem = Math.hypot(dx, dz);
          if (rem > 2.2) {
            n.pos.x += (dx / rem) * 8.5 * dt;
            n.pos.z += (dz / rem) * 8.5 * dt;
            n.pos.y = this.terrain.getHeightAt(n.pos.x, n.pos.z);
            n.mesh.position.copy(n.pos);
            n.progress = Math.min(100, Math.max(0, (1 - rem / 86) * 100));
          } else {
            n.progress = 100;
            n.completed = true;
          }
        }
      }
    }

    // Compute overall scenario progress
    const kind = scn.objective.kind;
    if (kind === 'slay_boss') {
      const boss = enemies.getActiveBoss() || enemies.enemies.find((e) => e.kind === 'boss');
      if (!boss || boss.state === 'dead') {
        this.progressPct = 100;
      } else {
        this.progressPct = Math.round(((boss.maxHp - boss.hp) / Math.max(1, boss.maxHp)) * 100);
      }
    } else if (kind === 'hunt_waves') {
      this.waveCooldown -= dt;
      if (this.waveCooldown <= 0) {
        this.waveCooldown = 14;
        invasion.spawnWave();
      }
      const elapsedPct = ((this.totalDuration - this.timeRemaining) / Math.max(1, this.totalDuration)) * 100;
      const alive = invasion.getActiveCount();
      this.progressPct = Math.min(100, Math.round(elapsedPct * 0.7 + Math.max(0, 16 - alive) * 2.5));
    } else if (kind === 'escort_core') {
      const carrier = this.nodes.find((n) => n.kind === 'escort');
      this.progressPct = carrier ? Math.round(carrier.progress) : 100;
    } else if (this.nodes.length > 0) {
      const sum = this.nodes.reduce((acc, n) => acc + n.progress, 0);
      this.progressPct = Math.round(sum / this.nodes.length);
    }

    // Trigger Mid-Match Dynamic Twist Event once threshold passed
    if (!this.twistTriggered && this.progressPct >= scn.twistEvent.triggerAtPct) {
      this.twistTriggered = true;
      callbacks.onTwistTrigger(scn);
      this.vfx.spawnMagicCircle(playerPos.x, playerPos.y, playerPos.z, 0xe879f9, 10, 1.4);
      if (scn.twistEvent.id === 'tw-boss-ambush') {
        const altBoss = BOSS_BY_ID[scn.featuredBossId];
        if (altBoss) {
          callbacks.onRequestBossSpawn(altBoss.id, playerPos.x + 18, playerPos.z - 22);
        }
      } else if (scn.twistEvent.id === 'tw-portal') {
        invasion.spawnWave();
      }
    }

    if (this.progressPct >= 100) {
      this.completed = true;
      callbacks.onScenarioComplete(scn);
    }
  }

  public getHudSnapshot(): ScenarioHudSnapshot | null {
    if (!this.activeScenario) return null;
    return {
      active: true,
      id: this.activeScenario.id,
      title: this.activeScenario.title,
      categoryLabel: this.activeScenario.categoryLabel,
      movementModeLabel: this.activeScenario.movementMode.labelVi,
      objectiveLabel: this.activeScenario.objective.labelVi,
      progressPct: Math.min(100, Math.max(0, this.progressPct)),
      timeRemainingSec: Math.ceil(this.timeRemaining),
      twistTriggered: this.twistTriggered,
      twistLabel: this.activeScenario.twistEvent.labelVi,
      completed: this.completed,
      featuredBossName: this.activeScenario.featuredBossName,
    };
  }

  private clearNodes() {
    for (let i = 0; i < this.nodes.length; i++) {
      this.group.remove(this.nodes[i].mesh);
    }
    this.nodes = [];
    for (let i = 0; i < this.geos.length; i++) this.geos[i].dispose();
    for (let i = 0; i < this.mats.length; i++) this.mats[i].dispose();
    this.geos = [];
    this.mats = [];
  }

  public dispose() {
    this.clearNodes();
  }
}
