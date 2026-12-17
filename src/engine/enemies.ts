import * as THREE from 'three';
import { BossAnimState } from './AnimationDatabase';
import { BossAudioStage } from './AudioTypes';
import { BOSS_BY_ID, BOSS_DATABASE, BossDefinition, BossSkillMove } from './BossDatabase';
import { BossRig, createBossRig } from './BossRig';
import { AudioKind } from './types_bridge';
import { ARENA_CENTER, TerrainSystem } from './terrain';
import { ProceduralTextureSet } from './textures';
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';
import { VfxSystem } from './vfx';

export type EnemyKind = 'wolf' | 'golem' | 'wraith' | 'boss';

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  name: string;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  limbs: THREE.Object3D[];
  wings?: [THREE.Object3D, THREE.Object3D];
  weaponPivot?: THREE.Object3D;
  coreMat: THREE.MeshStandardMaterial;
  hp: number;
  maxHp: number;
  attackDamage: number;
  defense: number;
  moveSpeed: number;
  aggroRange: number;
  attackRange: number;
  radius: number;
  spawnPos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  state: 'patrol' | 'chase' | 'windup' | 'attack' | 'recover' | 'dead';
  stateTimer: number;
  attackCooldown: number;
  respawnTimer: number;
  hitFlash: number;
  slowTimer: number;
  stunTimer: number;
  phase: 1 | 2 | 3;
  specialCooldown: number;
  pendingSkill: BossSkillMove['kind'] | null;
  pendingSkillMeta?: BossSkillMove;
  pendingTarget: THREE.Vector3;
  xpReward: number;
  goldReward: number;
  bossDef?: BossDefinition;
  bossRig?: BossRig;
  bossAnimState?: BossAnimState;
  skillCursor?: number;
  velY?: number;
  hitReactionTimer?: number;
}

export interface EnemyCallbacks {
  onDamagePlayer: (amount: number, knockDir: THREE.Vector3) => void;
  onEnemyKilled: (enemy: EnemyEntity) => void;
  onPlaySfx: (kind: AudioKind, worldPos?: THREE.Vector3) => void;
  onBossAudio?: (stage: BossAudioStage, kind: EnemyKind, isBoss: boolean, worldPos: THREE.Vector3) => void;
  onBossPhaseChange?: (boss: BossDefinition, phase: 1 | 2 | 3) => void;
}

export class EnemyManager {
  public readonly group = new THREE.Group();
  public readonly enemies: EnemyEntity[] = [];
  private readonly geosToDispose: THREE.BufferGeometry[] = [];
  private readonly matsToDispose: THREE.Material[] = [];
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly tmpVec = new THREE.Vector3();

  constructor(
    private readonly terrain: TerrainSystem,
    private readonly textures: ProceduralTextureSet,
    private readonly vfx: VfxSystem,
  ) {
    this.group.name = 'EnemyAndBossGroup';
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.matsToDispose.push(this.shadowMat);

    this.spawnWorldPopulation();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geosToDispose.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.matsToDispose.push(m);
    return m;
  }

  private addContactShadow(parent: THREE.Group, scale: number) {
    const geo = this.trackGeo(new THREE.PlaneGeometry(scale, scale));
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, this.shadowMat);
    mesh.position.y = 0.04;
    parent.add(mesh);
  }

  private spawnWorldPopulation() {
    // 1. Dire Wolves patrolling Citadel Woods & East Sanctuary approaches
    const wolfSpawns: [number, number][] = [
      [-65, 88],
      [68, 92],
      [-55, -80],
      [62, -95],
      [620, -90],
      [-620, -110],
    ];
    wolfSpawns.forEach(([x, z], idx) => this.createWolf(`wolf-${idx}`, x, z));

    // 2. Obsidian Golems guarding Ancient Ruins & Western Fortress flanks
    const golemSpawns: [number, number][] = [
      [-60, -440],
      [60, -440],
      [0, -510],
      [-640, -230],
      [640, -210],
    ];
    golemSpawns.forEach(([x, z], idx) => this.createGolem(`golem-${idx}`, x, z));

    // 3. Shadow Wraiths guarding Boss Coliseum flanks
    const wraithSpawns: [number, number][] = [
      [-115, -620],
      [115, -620],
      [-110, -740],
      [110, -740],
    ];
    wraithSpawns.forEach(([x, z], idx) => this.createWraith(`wraith-${idx}`, x, z));

    // 4. Giant Flagship Boss at Coliseum Center (uses 100-Boss Rig System!)
    this.spawnLegendaryBoss('boss-012', ARENA_CENTER.x, ARENA_CENTER.y, false);
  }

  public spawnLegendaryBoss(
    bossId: string,
    x: number,
    z: number,
    replaceExistingBoss = true,
  ): EnemyEntity {
    const bossDef = BOSS_BY_ID[bossId] || BOSS_DATABASE[0];

    if (replaceExistingBoss) {
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        if (this.enemies[i].kind === 'boss') {
          const old = this.enemies[i];
          this.group.remove(old.root);
          old.bossRig?.dispose();
          this.enemies.splice(i, 1);
        }
      }
    }

    const bossRig = createBossRig(bossDef, this.textures);
    const y = this.terrain.getHeightAt(x, z);
    bossRig.root.position.set(x, y, z);
    this.group.add(bossRig.root);

    this.vfx.spawnShockwave(x, y, z, parseInt(bossDef.coreColor.replace('#', ''), 16) || 0xf59e0b, 1.5, 18, 0.85);
    this.vfx.spawnBurst(x, y + 3.0, z, parseInt(bossDef.coreColor.replace('#', ''), 16) || 0xf59e0b, 38, 12, 1.6);

    const entity: EnemyEntity = {
      id: `active-${bossDef.id}`,
      kind: 'boss',
      name: `${bossDef.name} — ${bossDef.title}`,
      root: bossRig.root,
      bodyGroup: bossRig.bodyGroup,
      limbs: bossRig.limbs,
      weaponPivot: bossRig.weaponPivot,
      coreMat: bossRig.coreMat,
      hp: bossDef.maxHp,
      maxHp: bossDef.maxHp,
      attackDamage: bossDef.attackDamage,
      defense: bossDef.defense,
      moveSpeed: bossDef.moveSpeed,
      aggroRange: bossDef.aggroRange,
      attackRange: bossDef.attackRange,
      radius: Math.max(2.0, bossDef.anatomy.widthMeters * 0.28),
      spawnPos: new THREE.Vector3(x, y, z),
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: 0,
      state: 'patrol',
      stateTimer: 0,
      attackCooldown: 0,
      respawnTimer: 0,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      phase: 1,
      specialCooldown: 3.5,
      pendingSkill: null,
      pendingTarget: new THREE.Vector3(),
      xpReward: bossDef.xpReward,
      goldReward: bossDef.goldReward,
      bossDef,
      bossRig,
      bossAnimState: 'appear',
      skillCursor: 0,
      velY: 0,
      hitReactionTimer: 0,
    };

    this.enemies.push(entity);
    return entity;
  }

  public getActiveBoss(): EnemyEntity | null {
    return this.enemies.find((e) => e.kind === 'boss') || null;
  }

  private createWolf(id: string, x: number, z: number) {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    this.addContactShadow(root, 1.8);

    const furMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.85, metalness: 0.05 }),
    );
    const bellyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9, metalness: 0.02 }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.8,
        roughness: 0.25,
      }),
    );

    const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.32, 0.92, 6, 12));
    torsoGeo.rotateX(Math.PI / 2);
    const torso = new THREE.Mesh(torsoGeo, furMat);
    torso.position.y = 0.68;
    bodyGroup.add(torso);

    const mane = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.42, 10, 8)), bellyMat);
    mane.scale.set(0.95, 0.88, 1.15);
    mane.position.set(0, 0.76, 0.45);
    bodyGroup.add(mane);

    const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), furMat);
    head.scale.set(0.88, 0.85, 1.15);
    head.position.set(0, 0.9, 0.86);
    bodyGroup.add(head);

    const snout = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.15, 0.42, 8)), bellyMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, 0.83, 1.18);
    bodyGroup.add(snout);

    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.09, 0.24, 5));
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.15, 1.18, 0.78);
    const earR = earL.clone();
    earR.position.x = 0.15;
    bodyGroup.add(earL, earR);

    const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.048, 6, 5));
    const eyeL = new THREE.Mesh(eyeGeo, coreMat);
    eyeL.position.set(-0.12, 0.94, 1.12);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    bodyGroup.add(eyeL, eyeR);

    const tail = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 0.65, 6)), furMat);
    tail.position.set(0, 0.72, -0.82);
    tail.rotation.x = -0.85;
    bodyGroup.add(tail);

    const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.085, 0.36, 4, 8));
    legGeo.translate(0, -0.26, 0);
    const limbs: THREE.Object3D[] = [];
    for (const [lx, lz] of [
      [-0.22, 0.48],
      [0.22, 0.48],
      [-0.22, -0.48],
      [0.22, -0.48],
    ]) {
      const leg = new THREE.Mesh(legGeo, furMat);
      leg.position.set(lx, 0.52, lz);
      bodyGroup.add(leg);
      limbs.push(leg);
    }

    const y = this.terrain.getHeightAt(x, z);
    root.position.set(x, y, z);
    this.group.add(root);

    this.enemies.push({
      id,
      kind: 'wolf',
      name: 'Sói Hoang Rừng Ngọc',
      root,
      bodyGroup,
      limbs,
      coreMat,
      hp: 550,
      maxHp: 550,
      attackDamage: 24,
      defense: 5,
      moveSpeed: 6.2,
      aggroRange: 17,
      attackRange: 2.3,
      radius: 0.85,
      spawnPos: new THREE.Vector3(x, y, z),
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      state: 'patrol',
      stateTimer: 0,
      attackCooldown: 0,
      respawnTimer: 0,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      phase: 1,
      specialCooldown: 4,
      pendingSkill: null,
      pendingTarget: new THREE.Vector3(),
      xpReward: 45,
      goldReward: 25,
    });
  }

  private createGolem(id: string, x: number, z: number) {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    this.addContactShadow(root, 2.8);

    const rockMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x333945,
        map: this.textures.stoneAlbedo,
        roughness: 0.88,
        metalness: 0.12,
      }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff7b39,
        emissive: 0xff4500,
        emissiveIntensity: 2.1,
        roughness: 0.3,
      }),
    );

    const torso = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(0.95, 0)), rockMat);
    torso.position.y = 1.65;
    torso.scale.set(1.15, 1.05, 0.9);
    bodyGroup.add(torso);

    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.38, 0)), coreMat);
    core.position.set(0, 1.65, 0.72);
    bodyGroup.add(core);

    const head = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(0.36, 0)), rockMat);
    head.position.set(0, 2.65, 0.12);
    bodyGroup.add(head);

    const visor = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.44, 6)), coreMat);
    visor.rotation.z = Math.PI / 2;
    visor.position.set(0, 2.68, 0.41);
    bodyGroup.add(visor);

    const armGeo = this.trackGeo(new THREE.CapsuleGeometry(0.24, 0.92, 4, 8));
    armGeo.translate(0, -0.58, 0);
    const armL = new THREE.Mesh(armGeo, rockMat);
    armL.position.set(-1.18, 2.05, 0);
    const armR = new THREE.Mesh(armGeo, rockMat);
    armR.position.set(1.18, 2.05, 0);

    const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.24, 0.56, 4, 8));
    legGeo.translate(0, -0.48, 0);
    const legL = new THREE.Mesh(legGeo, rockMat);
    legL.position.set(-0.48, 0.96, 0);
    const legR = new THREE.Mesh(legGeo, rockMat);
    legR.position.set(0.48, 0.96, 0);

    bodyGroup.add(armL, armR, legL, legR);

    const y = this.terrain.getHeightAt(x, z);
    root.position.set(x, y, z);
    this.group.add(root);

    this.enemies.push({
      id,
      kind: 'golem',
      name: 'Vệ Binh Hắc Diện Thạch',
      root,
      bodyGroup,
      limbs: [legL, legR, armL, armR],
      coreMat,
      hp: 1200,
      maxHp: 1200,
      attackDamage: 38,
      defense: 14,
      moveSpeed: 3.4,
      aggroRange: 18,
      attackRange: 3.0,
      radius: 1.35,
      spawnPos: new THREE.Vector3(x, y, z),
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: 0,
      state: 'patrol',
      stateTimer: 0,
      attackCooldown: 0,
      respawnTimer: 0,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      phase: 1,
      specialCooldown: 5,
      pendingSkill: null,
      pendingTarget: new THREE.Vector3(),
      xpReward: 95,
      goldReward: 60,
    });
  }

  private createWraith(id: string, x: number, z: number) {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    this.addContactShadow(root, 1.9);

    const cloakMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e1b3a, roughness: 0.78, metalness: 0.2 }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0xa855f7,
        emissiveIntensity: 2.2,
        roughness: 0.25,
      }),
    );

    const robe = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.62, 1.85, 6)), cloakMat);
    robe.position.y = 1.1;
    robe.castShadow = true;
    bodyGroup.add(robe);

    const hood = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 8, 7)), cloakMat);
    hood.scale.set(1.0, 1.15, 1.1);
    hood.position.set(0, 2.15, 0);
    bodyGroup.add(hood);

    const faceGlow = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.14, 0)), coreMat);
    faceGlow.position.set(0, 2.15, 0.2);
    bodyGroup.add(faceGlow);

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0.55, 1.5, 0.2);
    const blade = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 1.45, 4)), coreMat);
    blade.position.y = 0.55;
    weaponPivot.add(blade);
    bodyGroup.add(weaponPivot);

    const y = this.terrain.getHeightAt(x, z);
    root.position.set(x, y, z);
    this.group.add(root);

    this.enemies.push({
      id,
      kind: 'wraith',
      name: 'Bóng Ma Hư Không',
      root,
      bodyGroup,
      limbs: [robe],
      weaponPivot,
      coreMat,
      hp: 820,
      maxHp: 820,
      attackDamage: 30,
      defense: 8,
      moveSpeed: 4.8,
      aggroRange: 21,
      attackRange: 9.5,
      radius: 0.9,
      spawnPos: new THREE.Vector3(x, y, z),
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: 0,
      state: 'patrol',
      stateTimer: 0,
      attackCooldown: 0,
      respawnTimer: 0,
      hitFlash: 0,
      slowTimer: 0,
      stunTimer: 0,
      phase: 1,
      specialCooldown: 3.5,
      pendingSkill: null,
      pendingTarget: new THREE.Vector3(),
      xpReward: 75,
      goldReward: 50,
    });
  }

  public damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    knockDir: THREE.Vector3,
    isCrit: boolean,
  ): { dealt: number; killed: boolean; phaseChanged?: 2 | 3 } {
    if (enemy.state === 'dead') return { dealt: 0, killed: false };
    const effectiveAmt = Math.max(1, Math.round(amount * (100 / (100 + enemy.defense * 1.4))));
    enemy.hp = Math.max(0, enemy.hp - effectiveAmt);
    enemy.hitFlash = 0.16;

    const bossKnock = ENGINE_TUNING_100.bossKnockbackMultiplier * (isCrit ? 1.75 : 1.1);
    const knockStrength =
      enemy.kind === 'boss' ? bossKnock : enemy.kind === 'golem' ? 4.2 : 7.0;
    enemy.vel.x += knockDir.x * knockStrength;
    enemy.vel.z += knockDir.z * knockStrength;

    if (enemy.kind === 'boss') {
      const heavyHit = isCrit || effectiveAmt >= enemy.maxHp * ENGINE_TUNING_100.bossStaggerThresholdRatio;
      if (isCrit) {
        enemy.velY = Math.max(enemy.velY ?? 0, ENGINE_TUNING_100.bossCritLaunchVy);
      } else if (heavyHit) {
        enemy.velY = Math.max(enemy.velY ?? 0, ENGINE_TUNING_100.bossHeavyLaunchVy);
      }
      enemy.hitReactionTimer = isCrit ? 0.44 : heavyHit ? 0.28 : 0.16;

      if (enemy.bossRig) {
        const pitchImp = isCrit ? -3.4 : heavyHit ? -2.1 : -1.35;
        const rollImp = (Math.random() - 0.5) * (isCrit ? 3.0 : 1.6);
        const yawImp = (Math.random() - 0.5) * (isCrit ? 2.6 : 1.3);
        enemy.bossRig.triggerHitImpulse(pitchImp, rollImp, yawImp);
        if (heavyHit && enemy.state !== 'windup') {
          enemy.bossAnimState = isCrit ? 'stagger' : 'hit_reaction';
        }
      }
      this.vfx.spawnDebrisDust(enemy.pos.x, enemy.pos.y, enemy.pos.z, isCrit ? 4.5 : 2.6, isCrit ? 10 : 5);
    } else if (isCrit) {
      enemy.velY = Math.max(enemy.velY ?? 0, 5.2);
    }

    this.vfx.spawnBurst(
      enemy.pos.x,
      enemy.pos.y + (enemy.kind === 'boss' ? 2.8 : 1.1),
      enemy.pos.z,
      isCrit ? 0xfacc15 : 0xff6b2b,
      isCrit ? 18 : 10,
      6.5,
      enemy.kind === 'boss' ? 1.45 : 0.9,
    );

    let phaseChanged: 2 | 3 | undefined;

    if (enemy.kind === 'boss' && enemy.hp > 0 && enemy.bossDef) {
      const ratio = enemy.hp / enemy.maxHp;
      if (enemy.phase === 1 && ratio <= enemy.bossDef.phases[1].hpThreshold) {
        enemy.phase = 2;
        phaseChanged = 2;
        enemy.moveSpeed = enemy.bossDef.moveSpeed * enemy.bossDef.phases[1].speedMultiplier;
        enemy.bossAnimState = 'enrage';
        enemy.bossRig?.applyPhaseTransform(2);
        this.vfx.spawnShockwave(
          enemy.pos.x,
          enemy.pos.y,
          enemy.pos.z,
          parseInt(enemy.bossDef.secondaryColor.replace('#', ''), 16) || 0xff4500,
          1.5,
          18,
          0.8,
        );
      } else if (enemy.phase === 2 && ratio <= enemy.bossDef.phases[2].hpThreshold) {
        enemy.phase = 3;
        phaseChanged = 3;
        enemy.moveSpeed = enemy.bossDef.moveSpeed * enemy.bossDef.phases[2].speedMultiplier;
        enemy.bossAnimState = 'transform';
        enemy.bossRig?.applyPhaseTransform(3);
        const coreHex = parseInt(enemy.bossDef.coreColor.replace('#', ''), 16) || 0xfacc15;
        this.vfx.spawnShockwave(enemy.pos.x, enemy.pos.y, enemy.pos.z, coreHex, 2.0, 26, 1.0);
        this.vfx.spawnBurst(enemy.pos.x, enemy.pos.y + 3.0, enemy.pos.z, coreHex, 46, 14, 1.8);
        // Wake wraith minions on Phase 3 Awakening
        this.enemies.forEach((other) => {
          if (other.kind === 'wraith' && other.state === 'dead') {
            this.respawnEnemy(other);
          }
        });
      }
    }

    let killed = false;
    if (enemy.hp <= 0) {
      killed = true;
      enemy.state = 'dead';
      enemy.bossAnimState = 'death';
      enemy.respawnTimer = enemy.kind === 'boss' ? 42 : 18;
      this.vfx.spawnShockwave(
        enemy.pos.x,
        enemy.pos.y,
        enemy.pos.z,
        enemy.kind === 'boss' ? 0xf59e0b : 0x38bdf8,
        0.8,
        enemy.kind === 'boss' ? 18 : 4.5,
        0.6,
      );
      this.vfx.spawnBurst(
        enemy.pos.x,
        enemy.pos.y + 1.4,
        enemy.pos.z,
        0xfbbf24,
        enemy.kind === 'boss' ? 56 : 22,
        9.0,
        1.3,
      );
      enemy.root.visible = false;
    }

    return { dealt: effectiveAmt, killed, phaseChanged };
  }

  public respawnEnemy(enemy: EnemyEntity) {
    enemy.hp = enemy.maxHp;
    enemy.phase = 1;
    enemy.state = 'patrol';
    enemy.stateTimer = 0;
    enemy.stunTimer = 0;
    enemy.slowTimer = 0;
    enemy.pos.copy(enemy.spawnPos);
    enemy.vel.set(0, 0, 0);
    enemy.velY = 0;
    enemy.hitReactionTimer = 0;
    enemy.root.visible = true;
    if (enemy.kind === 'boss' && enemy.bossDef) {
      enemy.moveSpeed = enemy.bossDef.moveSpeed;
      enemy.bossAnimState = 'appear';
      enemy.bossRig?.applyPhaseTransform(1);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    cb: EnemyCallbacks,
    cameraPos?: THREE.Vector3,
  ) {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === 'dead') {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          this.respawnEnemy(e);
        }
        continue;
      }

      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.coreMat.emissiveIntensity = e.hitFlash > 0 ? 5.2 : e.phase === 3 ? 4.8 : e.phase === 2 ? 3.5 : 2.3;
      }
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.bodyGroup.rotation.z = Math.sin(elapsed * 28) * 0.08;
        continue;
      } else {
        e.bodyGroup.rotation.z = THREE.MathUtils.damp(e.bodyGroup.rotation.z, 0, 12, dt);
      }

      if (e.attackCooldown > 0) e.attackCooldown -= dt;
      if (e.specialCooldown > 0) e.specialCooldown -= dt;
      if (e.hitReactionTimer && e.hitReactionTimer > 0) {
        e.hitReactionTimer = Math.max(0, e.hitReactionTimer - dt);
      }

      // Apply knockback decay (Bosses & monsters slide realistically with mass)
      e.pos.x += e.vel.x * dt;
      e.pos.z += e.vel.z * dt;
      e.vel.multiplyScalar(Math.exp((e.kind === 'boss' ? -5.8 : -7.5) * dt));

      const dx = playerPos.x - e.pos.x;
      const dz = playerPos.z - e.pos.z;
      const distToPlayer = Math.hypot(dx, dz);
      const distToSpawn = Math.hypot(e.pos.x - e.spawnPos.x, e.pos.z - e.spawnPos.z);

      const speedMult = e.slowTimer > 0 ? 0.45 : 1.0;

      if (!playerAlive || distToSpawn > e.aggroRange * (e.kind === 'boss' ? 3.5 : 2.1)) {
        e.state = 'patrol';
      }

      if (e.state === 'patrol') {
        e.bossAnimState = 'idle';
        const patrolAngle = elapsed * 0.45 + i * 1.8;
        const px = e.spawnPos.x + Math.cos(patrolAngle) * 3.5;
        const pz = e.spawnPos.z + Math.sin(patrolAngle) * 3.5;
        const pdx = px - e.pos.x;
        const pdz = pz - e.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd > 0.4) {
          e.pos.x += (pdx / pd) * (e.moveSpeed * 0.35) * dt;
          e.pos.z += (pdz / pd) * (e.moveSpeed * 0.35) * dt;
          e.yaw = Math.atan2(pdx, pdz);
        }
        if (playerAlive && distToPlayer < e.aggroRange) {
          e.state = 'chase';
          if (e.kind === 'boss') {
            e.bossAnimState = 'roar';
            cb.onBossAudio?.('awakening', e.kind, true, e.pos);
            cb.onPlaySfx('roar', e.pos);
          }
        }
      } else if (e.state === 'chase') {
        const prevYaw = e.yaw;
        const nextYaw = Math.atan2(dx, dz);
        let yawDelta = nextYaw - prevYaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
        e.yaw = nextYaw;
        e.bossAnimState =
          Math.abs(yawDelta) > 0.35
            ? 'turn'
            : e.phase >= 2 || distToPlayer > 14
              ? 'run'
              : 'walk';

        // Unique 100-Boss Multi-Skill Kit Execution
        if (e.kind === 'boss' && e.bossDef && e.specialCooldown <= 0 && distToPlayer < 26) {
          const skills = e.bossDef.skills;
          const cursor = (e.skillCursor ?? 0) % skills.length;
          e.skillCursor = cursor + 1;
          const chosen = skills[cursor];
          e.pendingSkill = chosen.kind;
          e.pendingSkillMeta = chosen;
          e.pendingTarget.copy(playerPos);
          e.state = 'windup';
          e.stateTimer = Math.max(0.45, chosen.windupSec * (e.phase === 3 ? 0.72 : 1.0));
          e.specialCooldown = chosen.cooldownSec * (e.phase === 3 ? 0.65 : e.phase === 2 ? 0.8 : 1.0);
          e.bossAnimState = e.phase === 3 ? 'roar' : 'skill_cast';
          cb.onBossAudio?.('charge', e.kind, true, e.pos);

          if (chosen.kind === 'slam' || chosen.kind === 'freeze_field') {
            this.vfx.spawnTelegraph(e.pos.x, e.pos.y, e.pos.z, chosen.radius, e.stateTimer, chosen.colorHex);
          } else if (chosen.kind === 'lightning' || chosen.kind === 'chaos_meteor') {
            this.vfx.spawnTelegraph(playerPos.x, playerPos.y, playerPos.z, chosen.radius * 0.65, e.stateTimer, chosen.colorHex);
          }
        } else if (distToPlayer <= e.attackRange) {
          if (e.attackCooldown <= 0) {
            e.state = 'windup';
            e.stateTimer = e.kind === 'wolf' ? 0.32 : e.kind === 'boss' ? 0.62 : 0.48;
            e.pendingSkill = 'cleave';
            e.pendingSkillMeta = undefined;
            e.pendingTarget.copy(playerPos);
            e.bossAnimState = e.phase >= 2 ? 'heavy_attack' : 'attack';
            cb.onBossAudio?.('attack', e.kind, e.kind === 'boss', e.pos);
          }
        } else {
          const spd = e.moveSpeed * speedMult;
          e.pos.x += (dx / Math.max(0.01, distToPlayer)) * spd * dt;
          e.pos.z += (dz / Math.max(0.01, distToPlayer)) * spd * dt;
        }
      } else if (e.state === 'windup') {
        e.stateTimer -= dt;
        e.yaw = Math.atan2(dx, dz);
        if (e.weaponPivot) {
          e.weaponPivot.rotation.x = THREE.MathUtils.damp(e.weaponPivot.rotation.x, -1.35, 10, dt);
        }
        if (e.stateTimer <= 0) {
          e.state = 'attack';
          e.stateTimer = 0.28;
          if (e.kind === 'boss') {
            e.bossAnimState = e.pendingSkill && e.pendingSkill !== 'cleave' ? 'skill_cast' : 'heavy_attack';
          }
          const phaseDmgMult = e.bossDef ? e.bossDef.phases[e.phase - 1].damageMultiplier : 1.0;
          const skMult = e.pendingSkillMeta?.damageMult ?? 1.0;
          const skColor = e.pendingSkillMeta?.colorHex ?? (e.kind === 'boss' ? 0xff5722 : 0xa855f7);
          const dmg = Math.round(e.attackDamage * phaseDmgMult * skMult);

          if (e.kind === 'wraith' || e.pendingSkill === 'volley' || e.pendingSkill === 'breath_cone') {
            const count = e.pendingSkill === 'breath_cone' ? 5 : e.kind === 'boss' ? 3 : 1;
            cb.onBossAudio?.('special', e.kind, e.kind === 'boss', e.pos);
            for (let k = 0; k < count; k++) {
              const spread = (k - (count - 1) / 2) * (e.pendingSkill === 'breath_cone' ? 0.22 : 0.26);
              const ang = e.yaw + spread;
              this.vfx.spawnProjectile(
                e.pos.x,
                e.pos.y + (e.kind === 'boss' ? 3.2 : 1.6),
                e.pos.z,
                Math.sin(ang) * 15,
                0,
                Math.cos(ang) * 15,
                skColor,
                dmg * 0.65,
                true,
              );
            }
          } else if (e.pendingSkill === 'slam' || e.pendingSkill === 'freeze_field') {
            const rad = e.pendingSkillMeta?.radius ?? 9.0;
            this.vfx.spawnShockwave(e.pos.x, e.pos.y, e.pos.z, skColor, 1.2, rad, 0.6);
            this.vfx.spawnGroundCrack(e.pos.x, e.pos.y, e.pos.z, rad * 0.85, true);
            this.vfx.spawnDebrisDust(e.pos.x, e.pos.y, e.pos.z, 6.0, 16);
            this.vfx.spawnBurst(e.pos.x, e.pos.y + 0.6, e.pos.z, skColor, 30, 10, 1.5);
            cb.onBossAudio?.(e.phase >= 2 ? 'ultimate' : 'special', e.kind, true, e.pos);
            cb.onPlaySfx(e.pendingSkill === 'freeze_field' ? 'frost' : 'flame', e.pos);
            if (distToPlayer < rad) {
              this.tmpVec.set(dx, 0, dz).normalize();
              cb.onDamagePlayer(dmg, this.tmpVec);
            }
          } else if (e.pendingSkill === 'lightning' || e.pendingSkill === 'chaos_meteor') {
            const tx = e.pendingTarget.x;
            const tz = e.pendingTarget.z;
            const ty = this.terrain.getHeightAt(tx, tz);
            const hitRad = (e.pendingSkillMeta?.radius ?? 7.5) * 0.68;
            this.vfx.spawnLightningBolt(tx, ty, tz, skColor);
            this.vfx.spawnShockwave(tx, ty, tz, skColor, 0.6, hitRad, 0.48);
            this.vfx.spawnBurst(tx, ty + 1.2, tz, skColor, 26, 9, 1.4);
            cb.onBossAudio?.('ultimate', e.kind, true, e.pendingTarget);
            cb.onPlaySfx('storm', e.pendingTarget);
            if (Math.hypot(playerPos.x - tx, playerPos.z - tz) < hitRad) {
              this.tmpVec.set(playerPos.x - tx, 0, playerPos.z - tz).normalize();
              cb.onDamagePlayer(dmg, this.tmpVec);
            }
          } else if (e.pendingSkill === 'void_ambush') {
            // Void Serpent / Fallen Seraph teleport ambush near player
            const ang = Math.random() * Math.PI * 2;
            e.pos.x = playerPos.x + Math.cos(ang) * 4.5;
            e.pos.z = playerPos.z + Math.sin(ang) * 4.5;
            e.pos.y = this.terrain.getHeightAt(e.pos.x, e.pos.z);
            this.vfx.spawnShockwave(e.pos.x, e.pos.y, e.pos.z, skColor, 0.8, 7.5, 0.45);
            cb.onBossAudio?.('special', e.kind, true, e.pos);
            this.tmpVec.set(playerPos.x - e.pos.x, 0, playerPos.z - e.pos.z).normalize();
            cb.onDamagePlayer(dmg, this.tmpVec);
          } else if (e.pendingSkill === 'clone_summon') {
            // Cửu Vĩ Ma Hồ & Illusion Bosses revive/summon illusory wraiths near target
            this.vfx.spawnBurst(e.pos.x, e.pos.y + 2.2, e.pos.z, skColor, 28, 9, 1.2);
            cb.onBossAudio?.('special', e.kind, true, e.pos);
            let revived = 0;
            for (const other of this.enemies) {
              if (other.kind === 'wraith' && other.state === 'dead' && revived < 2) {
                other.spawnPos.set(
                  e.pos.x + (revived === 0 ? -4 : 4),
                  e.pos.y,
                  e.pos.z + 3,
                );
                this.respawnEnemy(other);
                revived++;
              }
            }
          } else {
            if (distToPlayer <= e.attackRange + 1.4) {
              this.tmpVec.set(dx, 0, dz).normalize();
              cb.onDamagePlayer(dmg, this.tmpVec);
            }
          }
        }
      } else if (e.state === 'attack') {
        e.stateTimer -= dt;
        if (e.weaponPivot) {
          e.weaponPivot.rotation.x = THREE.MathUtils.damp(e.weaponPivot.rotation.x, 0.9, 18, dt);
        }
        if (e.stateTimer <= 0) {
          e.state = 'recover';
          e.stateTimer = e.kind === 'boss' ? 0.52 : 0.4;
          e.attackCooldown = e.kind === 'wolf' ? 1.1 : e.kind === 'boss' ? (e.phase === 3 ? 0.95 : 1.25) : 1.5;
        }
      } else if (e.state === 'recover') {
        e.stateTimer -= dt;
        if (e.weaponPivot) {
          e.weaponPivot.rotation.x = THREE.MathUtils.damp(e.weaponPivot.rotation.x, 0, 8, dt);
        }
        if (e.stateTimer <= 0) {
          e.state = 'chase';
        }
      }

      // Grounding, Airborne Launch Integration & Walk/Wing Procedural Animation
      const groundY = this.terrain.getHeightAt(e.pos.x, e.pos.z);
      if ((e.velY ?? 0) > 0 || e.pos.y > groundY + 0.05) {
        e.velY = (e.velY ?? 0) - 28 * dt;
        e.pos.y += e.velY * dt;
        if (e.pos.y <= groundY) {
          const impactVy = e.velY;
          e.pos.y = groundY;
          e.velY = 0;
          if (impactVy < -4.0) {
            this.vfx.spawnDebrisDust(e.pos.x, groundY, e.pos.z, e.kind === 'boss' ? 4.8 : 2.4, e.kind === 'boss' ? 12 : 6);
            if (e.kind === 'boss') {
              this.vfx.spawnShockwave(e.pos.x, groundY, e.pos.z, 0x94a3b8, 0.7, 7.2, 0.42);
            }
          }
        }
      } else {
        e.pos.y = groundY;
        e.velY = 0;
      }

      if (e.kind === 'boss' && e.hitReactionTimer && e.hitReactionTimer > 0 && e.state !== 'windup') {
        e.bossAnimState = e.pos.y > groundY + 0.35 ? 'knockback' : 'hit_reaction';
      }

      e.root.position.copy(e.pos);
      e.root.rotation.y = e.yaw;

      if (e.kind === 'boss' && e.bossRig) {
        const camDist = cameraPos ? e.pos.distanceTo(cameraPos) : distToPlayer;
        e.bossRig.updateAnimation(dt, elapsed, e.bossAnimState || 'idle', e.phase, camDist, (strength) => {
          if (camDist < 70) {
            this.vfx.spawnDebrisDust(e.pos.x, e.pos.y, e.pos.z, 2.2 * strength, 4);
          }
        });
      } else {
        const moving = e.state === 'patrol' || e.state === 'chase';
        const walkSwing = moving ? Math.sin(elapsed * (e.kind === 'wolf' ? 12 : 6.5)) * 0.55 : 0;

        if (e.kind === 'wraith') {
          e.bodyGroup.position.y = 0.25 + Math.sin(elapsed * 3.2 + i) * 0.16;
        } else if (e.limbs.length >= 4) {
          e.limbs[0].rotation.x = walkSwing;
          e.limbs[1].rotation.x = -walkSwing;
          if (e.kind === 'wolf') {
            e.limbs[2].rotation.x = -walkSwing;
            e.limbs[3].rotation.x = walkSwing;
          } else {
            e.limbs[2].rotation.x = -walkSwing * 0.65;
            if (!e.weaponPivot) e.limbs[3].rotation.x = walkSwing * 0.65;
          }
        }
      }
    }
  }

  public dispose() {
    this.enemies.forEach((e) => e.bossRig?.dispose());
    this.geosToDispose.forEach((g) => g.dispose());
    this.matsToDispose.forEach((m) => m.dispose());
  }
}
