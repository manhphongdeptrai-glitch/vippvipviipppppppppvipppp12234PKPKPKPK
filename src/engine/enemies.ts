import * as THREE from 'three';
import { BossAudioStage } from './AudioTypes';
import { AudioKind } from './types_bridge';
import { ARENA_CENTER, TerrainSystem } from './terrain';
import { ProceduralTextureSet } from './textures';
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
  phase: 1 | 2;
  specialCooldown: number;
  pendingSkill: 'cleave' | 'slam' | 'volley' | 'lightning' | null;
  pendingTarget: THREE.Vector3;
  xpReward: number;
  goldReward: number;
}

export interface EnemyCallbacks {
  onDamagePlayer: (amount: number, knockDir: THREE.Vector3) => void;
  onEnemyKilled: (enemy: EnemyEntity) => void;
  onPlaySfx: (kind: AudioKind, worldPos?: THREE.Vector3) => void;
  onBossAudio?: (stage: BossAudioStage, kind: EnemyKind, isBoss: boolean, worldPos: THREE.Vector3) => void;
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

    // 4. Giant Titan Boss at Obsidian Coliseum Center
    this.createBoss('boss-ignis-rex', ARENA_CENTER.x, ARENA_CENTER.y);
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

    const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.62, 0.52, 1.35)), furMat);
    torso.position.y = 0.68;
    bodyGroup.add(torso);

    const mane = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.74, 0.56, 0.52)), bellyMat);
    mane.position.set(0, 0.74, 0.45);
    bodyGroup.add(mane);

    const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.44, 0.4, 0.54)), furMat);
    head.position.set(0, 0.9, 0.86);
    bodyGroup.add(head);

    const snout = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.2, 0.34)), bellyMat);
    snout.position.set(0, 0.83, 1.18);
    bodyGroup.add(snout);

    const earGeo = this.trackGeo(new THREE.ConeGeometry(0.09, 0.24, 4));
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.15, 1.18, 0.78);
    const earR = earL.clone();
    earR.position.x = 0.15;
    bodyGroup.add(earL, earR);

    const eyeGeo = this.trackGeo(new THREE.BoxGeometry(0.07, 0.05, 0.05));
    const eyeL = new THREE.Mesh(eyeGeo, coreMat);
    eyeL.position.set(-0.12, 0.94, 1.12);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.12;
    bodyGroup.add(eyeL, eyeR);

    const tail = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 0.65, 5)), furMat);
    tail.position.set(0, 0.72, -0.82);
    tail.rotation.x = -0.85;
    bodyGroup.add(tail);

    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.52, 0.16));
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

    const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.56, 0.48, 0.56)), rockMat);
    head.position.set(0, 2.65, 0.12);
    bodyGroup.add(head);

    const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.1, 0.06)), coreMat);
    visor.position.set(0, 2.68, 0.41);
    bodyGroup.add(visor);

    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.48, 1.35, 0.48));
    armGeo.translate(0, -0.58, 0);
    const armL = new THREE.Mesh(armGeo, rockMat);
    armL.position.set(-1.18, 2.05, 0);
    const armR = new THREE.Mesh(armGeo, rockMat);
    armR.position.set(1.18, 2.05, 0);

    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.95, 0.48));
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

    const hood = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.45, 0.44)), cloakMat);
    hood.position.set(0, 2.15, 0);
    bodyGroup.add(hood);

    const faceGlow = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.14, 0)), coreMat);
    faceGlow.position.set(0, 2.15, 0.2);
    bodyGroup.add(faceGlow);

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(0.55, 1.5, 0.2);
    const blade = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.12, 1.35, 0.04)), coreMat);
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

  private createBoss(id: string, x: number, z: number) {
    const root = new THREE.Group();
    root.name = 'Boss_IgnisRex';
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    this.addContactShadow(root, 5.2);

    const armorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1c1e26,
        map: this.textures.metalAlbedo,
        roughnessMap: this.textures.metalRoughness,
        metalness: 0.85,
        roughness: 0.28,
      }),
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.9,
        roughness: 0.24,
      }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff7b29,
        emissive: 0xff3d00,
        emissiveIntensity: 2.5,
        roughness: 0.2,
      }),
    );

    // Massive Titan Torso
    const chest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.1, 1.9, 1.35)), armorMat);
    chest.position.y = 2.85;
    chest.castShadow = true;
    bodyGroup.add(chest);

    const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.55, 0)), coreMat);
    core.position.set(0, 2.9, 0.68);
    bodyGroup.add(core);

    // Horned Dragon Helm
    const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.95, 1.05)), armorMat);
    head.position.set(0, 4.35, 0.15);
    head.castShadow = true;
    bodyGroup.add(head);

    const hornGeo = this.trackGeo(new THREE.ConeGeometry(0.18, 1.15, 6));
    const hornL = new THREE.Mesh(hornGeo, goldMat);
    hornL.position.set(-0.55, 4.95, 0);
    hornL.rotation.z = 0.45;
    const hornR = new THREE.Mesh(hornGeo, goldMat);
    hornR.position.set(0.55, 4.95, 0);
    hornR.rotation.z = -0.45;
    const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.7, 0.14, 0.08)), coreMat);
    visor.position.set(0, 4.38, 0.69);
    bodyGroup.add(hornL, hornR, visor);

    // Pauldrons
    const pauldronGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.85, 1.1));
    const pL = new THREE.Mesh(pauldronGeo, goldMat);
    pL.position.set(-1.45, 3.55, 0);
    pL.rotation.z = 0.25;
    pL.castShadow = true;
    const pR = pL.clone();
    pR.position.x = 1.45;
    pR.rotation.z = -0.25;
    bodyGroup.add(pL, pR);

    // Articulated Dragon Wings
    const wingGeo = this.trackGeo(new THREE.BoxGeometry(2.2, 1.4, 0.12));
    const wingL = new THREE.Group();
    wingL.position.set(-0.7, 3.3, -0.75);
    const wingLMesh = new THREE.Mesh(wingGeo, armorMat);
    wingLMesh.position.set(-1.1, 0.4, -0.2);
    wingLMesh.rotation.y = 0.35;
    wingLMesh.castShadow = true;
    wingL.add(wingLMesh);

    const wingR = new THREE.Group();
    wingR.position.set(0.7, 3.3, -0.75);
    const wingRMesh = new THREE.Mesh(wingGeo, armorMat);
    wingRMesh.position.set(1.1, 0.4, -0.2);
    wingRMesh.rotation.y = -0.35;
    wingRMesh.castShadow = true;
    wingR.add(wingRMesh);
    bodyGroup.add(wingL, wingR);

    // Arms + Titan Greatsword
    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.58, 1.65, 0.58));
    armGeo.translate(0, -0.75, 0);
    const armL = new THREE.Mesh(armGeo, armorMat);
    armL.position.set(-1.45, 3.25, 0);
    armL.castShadow = true;

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(1.45, 3.25, 0);
    const armR = new THREE.Mesh(armGeo, armorMat);
    armR.castShadow = true;
    weaponPivot.add(armR);

    const swordBlade = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 3.2, 0.08)), coreMat);
    swordBlade.position.set(0, -1.5, 1.45);
    swordBlade.rotation.x = Math.PI / 2;
    swordBlade.castShadow = true;
    weaponPivot.add(swordBlade);
    bodyGroup.add(armL, weaponPivot);

    // Heavy Legs
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.7, 1.75, 0.72));
    legGeo.translate(0, -0.88, 0);
    const legL = new THREE.Mesh(legGeo, armorMat);
    legL.position.set(-0.62, 1.85, 0);
    legL.castShadow = true;
    const legR = new THREE.Mesh(legGeo, armorMat);
    legR.position.set(0.62, 1.85, 0);
    legR.castShadow = true;
    bodyGroup.add(legL, legR);

    const y = this.terrain.getHeightAt(x, z);
    root.position.set(x, y, z);
    this.group.add(root);

    this.enemies.push({
      id,
      kind: 'boss',
      name: 'Ignis Rex — Chúa Tể Hắc Diện',
      root,
      bodyGroup,
      limbs: [legL, legR, armL, weaponPivot],
      wings: [wingL, wingR],
      weaponPivot,
      coreMat,
      hp: 12500,
      maxHp: 12500,
      attackDamage: 56,
      moveSpeed: 4.3,
      aggroRange: 68,
      attackRange: 4.6,
      radius: 2.1,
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
      specialCooldown: 5.5,
      pendingSkill: null,
      pendingTarget: new THREE.Vector3(),
      xpReward: 550,
      goldReward: 400,
    });
  }

  public damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    knockDir: THREE.Vector3,
    isCrit: boolean,
  ): { dealt: number; killed: boolean } {
    if (enemy.state === 'dead') return { dealt: 0, killed: false };
    enemy.hp = Math.max(0, enemy.hp - amount);
    enemy.hitFlash = 0.16;

    const knockStrength = enemy.kind === 'boss' ? 1.2 : enemy.kind === 'golem' ? 3.0 : 5.5;
    enemy.vel.x += knockDir.x * knockStrength;
    enemy.vel.z += knockDir.z * knockStrength;

    this.vfx.spawnBurst(
      enemy.pos.x,
      enemy.pos.y + (enemy.kind === 'boss' ? 2.6 : 1.1),
      enemy.pos.z,
      isCrit ? 0xfacc15 : 0xff6b2b,
      isCrit ? 18 : 10,
      6.5,
      enemy.kind === 'boss' ? 1.4 : 0.9,
    );

    if (enemy.kind === 'boss' && enemy.phase === 1 && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.55) {
      enemy.phase = 2;
      enemy.moveSpeed = 5.4;
      enemy.coreMat.emissive.setHex(0xef4444);
      enemy.coreMat.emissiveIntensity = 3.4;
      this.vfx.spawnShockwave(enemy.pos.x, enemy.pos.y, enemy.pos.z, 0xff4500, 1.5, 16, 0.75);
      // Wake nearby wraiths to assist Phase 2
      this.enemies.forEach((other) => {
        if (other.kind === 'wraith' && other.state === 'dead') {
          this.respawnEnemy(other);
        }
      });
    }

    let killed = false;
    if (enemy.hp <= 0) {
      killed = true;
      enemy.state = 'dead';
      enemy.respawnTimer = enemy.kind === 'boss' ? 45 : 18;
      this.vfx.spawnShockwave(
        enemy.pos.x,
        enemy.pos.y,
        enemy.pos.z,
        enemy.kind === 'boss' ? 0xf59e0b : 0x38bdf8,
        0.8,
        enemy.kind === 'boss' ? 14 : 4.5,
        0.55,
      );
      this.vfx.spawnBurst(
        enemy.pos.x,
        enemy.pos.y + 1.4,
        enemy.pos.z,
        0xfbbf24,
        enemy.kind === 'boss' ? 48 : 22,
        8.5,
        1.2,
      );
      enemy.root.visible = false;
    }

    return { dealt: amount, killed };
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
    enemy.root.visible = true;
    if (enemy.kind === 'boss') {
      enemy.moveSpeed = 4.3;
      enemy.coreMat.emissive.setHex(0xff3d00);
      enemy.coreMat.emissiveIntensity = 2.5;
    }
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    cb: EnemyCallbacks,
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
        e.coreMat.emissiveIntensity = e.hitFlash > 0 ? 5.0 : e.kind === 'boss' && e.phase === 2 ? 3.4 : 2.2;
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

      // Apply knockback decay
      e.pos.x += e.vel.x * dt;
      e.pos.z += e.vel.z * dt;
      e.vel.multiplyScalar(Math.exp(-8 * dt));

      const dx = playerPos.x - e.pos.x;
      const dz = playerPos.z - e.pos.z;
      const distToPlayer = Math.hypot(dx, dz);
      const distToSpawn = Math.hypot(e.pos.x - e.spawnPos.x, e.pos.z - e.spawnPos.z);

      const speedMult = e.slowTimer > 0 ? 0.45 : 1.0;

      // State Machine
      if (!playerAlive || distToSpawn > e.aggroRange * 1.9) {
        e.state = 'patrol';
      }

      if (e.state === 'patrol') {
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
            cb.onBossAudio?.('awakening', e.kind, true, e.pos);
            cb.onPlaySfx('roar', e.pos);
          }
        }
      } else if (e.state === 'chase') {
        e.yaw = Math.atan2(dx, dz);

        // Boss special attacks
        if (e.kind === 'boss' && e.specialCooldown <= 0 && distToPlayer < 20) {
          const roll = Math.random();
          e.pendingSkill = e.phase === 2 && roll > 0.55 ? 'lightning' : roll > 0.35 ? 'slam' : 'volley';
          e.pendingTarget.copy(playerPos);
          e.state = 'windup';
          e.stateTimer = e.pendingSkill === 'volley' ? 0.65 : 1.1;
          e.specialCooldown = e.phase === 2 ? 4.2 : 6.0;
          cb.onBossAudio?.('charge', e.kind, true, e.pos);

          if (e.pendingSkill === 'slam') {
            this.vfx.spawnTelegraph(e.pos.x, e.pos.y, e.pos.z, 8.5, e.stateTimer, 0xef4444);
          } else if (e.pendingSkill === 'lightning') {
            this.vfx.spawnTelegraph(playerPos.x, playerPos.y, playerPos.z, 4.2, e.stateTimer, 0xa855f7);
          }
        } else if (distToPlayer <= e.attackRange) {
          if (e.attackCooldown <= 0) {
            e.state = 'windup';
            e.stateTimer = e.kind === 'wolf' ? 0.32 : e.kind === 'boss' ? 0.68 : 0.48;
            e.pendingSkill = 'cleave';
            e.pendingTarget.copy(playerPos);
            cb.onBossAudio?.('attack', e.kind, e.kind === 'boss', e.pos);
            if (e.kind === 'boss') {
              this.vfx.spawnTelegraph(
                e.pos.x + Math.sin(e.yaw) * 2.5,
                e.pos.y,
                e.pos.z + Math.cos(e.yaw) * 2.5,
                4.2,
                e.stateTimer,
                0xf97316,
              );
            }
          }
        } else {
          const spd = e.moveSpeed * speedMult;
          e.pos.x += (dx / distToPlayer) * spd * dt;
          e.pos.z += (dz / distToPlayer) * spd * dt;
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

          if (e.kind === 'wraith' || e.pendingSkill === 'volley') {
            const count = e.kind === 'boss' ? 3 : 1;
            cb.onBossAudio?.('special', e.kind, e.kind === 'boss', e.pos);
            for (let k = 0; k < count; k++) {
              const spread = (k - (count - 1) / 2) * 0.24;
              const ang = e.yaw + spread;
              this.vfx.spawnProjectile(
                e.pos.x,
                e.pos.y + (e.kind === 'boss' ? 2.8 : 1.6),
                e.pos.z,
                Math.sin(ang) * 14,
                0,
                Math.cos(ang) * 14,
                e.kind === 'boss' ? 0xff5722 : 0xa855f7,
                e.attackDamage * 0.85,
                true,
              );
            }
          } else if (e.pendingSkill === 'slam') {
            this.vfx.spawnShockwave(e.pos.x, e.pos.y, e.pos.z, 0xff4500, 1.2, 9.0, 0.55);
            this.vfx.spawnGroundCrack(e.pos.x, e.pos.y, e.pos.z, 7.5, true);
            this.vfx.spawnDebrisDust(e.pos.x, e.pos.y, e.pos.z, 5.5, 14);
            this.vfx.spawnBurst(e.pos.x, e.pos.y + 0.5, e.pos.z, 0xff6b2b, 28, 9, 1.4);
            cb.onBossAudio?.(e.phase === 2 ? 'ultimate' : 'special', e.kind, true, e.pos);
            cb.onPlaySfx('flame', e.pos);
            if (distToPlayer < 8.5) {
              this.tmpVec.set(dx, 0, dz).normalize();
              cb.onDamagePlayer(e.attackDamage * 1.35, this.tmpVec);
            }
          } else if (e.pendingSkill === 'lightning') {
            const tx = e.pendingTarget.x;
            const tz = e.pendingTarget.z;
            const ty = this.terrain.getHeightAt(tx, tz);
            this.vfx.spawnLightningBolt(tx, ty, tz, 0xc084fc);
            this.vfx.spawnShockwave(tx, ty, tz, 0xc084fc, 0.5, 4.5, 0.4);
            cb.onBossAudio?.('ultimate', e.kind, true, e.pendingTarget);
            cb.onPlaySfx('storm', e.pendingTarget);
            if (Math.hypot(playerPos.x - tx, playerPos.z - tz) < 4.2) {
              this.tmpVec.set(playerPos.x - tx, 0, playerPos.z - tz).normalize();
              cb.onDamagePlayer(e.attackDamage * 1.4, this.tmpVec);
            }
          } else {
            // Melee Cleave
            if (distToPlayer <= e.attackRange + 1.1) {
              this.tmpVec.set(dx, 0, dz).normalize();
              cb.onDamagePlayer(e.attackDamage, this.tmpVec);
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
          e.stateTimer = e.kind === 'boss' ? 0.55 : 0.4;
          e.attackCooldown = e.kind === 'wolf' ? 1.1 : e.kind === 'boss' ? 1.3 : 1.5;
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

      // Grounding & Walk/Wing Procedural Animation
      e.pos.y = this.terrain.getHeightAt(e.pos.x, e.pos.z);
      e.root.position.copy(e.pos);
      e.root.rotation.y = e.yaw;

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

      if (e.wings) {
        const flap = Math.sin(elapsed * (e.phase === 2 ? 7 : 4.2)) * 0.28;
        e.wings[0].rotation.y = flap;
        e.wings[1].rotation.y = -flap;
      }
    }
  }

  public dispose() {
    this.geosToDispose.forEach((g) => g.dispose());
    this.matsToDispose.forEach((m) => m.dispose());
  }
}
