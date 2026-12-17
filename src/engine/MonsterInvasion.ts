import * as THREE from 'three';
import { BossAudioStage } from './AudioTypes';
import { DamageableTarget, FactionTeam } from './CombatSystem';
import { SolidObstacle } from './environment';
import { SkillEffectType } from './SkillDatabase';
import { TerrainSystem, WATER_LEVEL } from './terrain';
import { ProceduralTextureSet } from './textures';
import { AudioKind } from './types_bridge';
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';
import { VfxSystem } from './vfx';

export type InvasionMonsterKind =
  | 'goblin'
  | 'skeleton'
  | 'dark_knight'
  | 'demon'
  | 'dragon'
  | 'shadow_beast'
  | 'stone_golem'
  | 'fire_monster'
  | 'ice_monster'
  | 'ancient_boss';

export type MonsterState =
  | 'falling'
  | 'standing_up'
  | 'hunt'
  | 'windup'
  | 'attack'
  | 'cast_skill'
  | 'dead';

export interface InvasionMonster {
  id: string;
  kind: InvasionMonsterKind;
  name: string;
  isBoss: boolean;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  limbs: THREE.Object3D[];
  wings?: [THREE.Object3D, THREE.Object3D];
  coreMat: THREE.MeshStandardMaterial;

  pos: THREE.Vector3;
  vel: THREE.Vector3;
  velY: number;
  yaw: number;
  radius: number;

  hp: number;
  maxHp: number;
  attackDamage: number;
  moveSpeed: number;
  attackRange: number;

  state: MonsterState;
  stateTimer: number;
  attackCooldown: number;
  specialCooldown: number;
  hitFlash: number;
  stunTimer: number;
  slowTimer: number;
  deathFadeTimer: number;
  xpReward: number;
  goldReward: number;
  skyWhistlePlayed?: boolean;
}

interface MonsterSpec {
  kind: InvasionMonsterKind;
  name: string;
  isBoss: boolean;
  hp: number;
  atk: number;
  speed: number;
  range: number;
  radius: number;
  primaryHex: number;
  accentHex: number;
  glowHex: number;
  scale: number;
  xp: number;
  gold: number;
}

export const MONSTER_SPECS: MonsterSpec[] = [
  { kind: 'goblin', name: 'Goblin Đột Kích', isBoss: false, hp: 580, atk: 24, speed: 7.4, range: 2.3, radius: 0.75, primaryHex: 0x3f6212, accentHex: 0x78350f, glowHex: 0xfacc15, scale: 0.85, xp: 40, gold: 25 },
  { kind: 'skeleton', name: 'Chiến Binh Xương', isBoss: false, hp: 780, atk: 30, speed: 6.4, range: 2.6, radius: 0.85, primaryHex: 0xe2e8f0, accentHex: 0x475569, glowHex: 0x38bdf8, scale: 1.0, xp: 55, gold: 32 },
  { kind: 'dark_knight', name: 'Kỵ Sĩ Hắc Ám', isBoss: false, hp: 1380, atk: 42, speed: 6.0, range: 3.1, radius: 1.05, primaryHex: 0x1e1b2e, accentHex: 0x7f1d1d, glowHex: 0xef4444, scale: 1.15, xp: 85, gold: 55 },
  { kind: 'demon', name: 'Ác Quỷ Địa Ngục', isBoss: false, hp: 1520, atk: 48, speed: 6.8, range: 3.2, radius: 1.1, primaryHex: 0x7f1d1d, accentHex: 0x18181b, glowHex: 0xff4500, scale: 1.18, xp: 100, gold: 65 },
  { kind: 'dragon', name: 'Rồng Ma Cổ Đại', isBoss: false, hp: 1950, atk: 54, speed: 7.2, range: 9.5, radius: 1.35, primaryHex: 0x991b1b, accentHex: 0xf59e0b, glowHex: 0xfb923c, scale: 1.32, xp: 140, gold: 90 },
  { kind: 'shadow_beast', name: 'Quái Thú Bóng Đêm', isBoss: false, hp: 1120, atk: 40, speed: 8.4, range: 2.7, radius: 1.0, primaryHex: 0x18181b, accentHex: 0x581c87, glowHex: 0xc084fc, scale: 1.05, xp: 80, gold: 50 },
  { kind: 'stone_golem', name: 'Người Đá Khổng Lồ', isBoss: false, hp: 2200, atk: 52, speed: 4.5, range: 3.4, radius: 1.45, primaryHex: 0x57534e, accentHex: 0x292524, glowHex: 0xf59e0b, scale: 1.35, xp: 120, gold: 75 },
  { kind: 'fire_monster', name: 'Quái Vật Lửa', isBoss: false, hp: 1320, atk: 46, speed: 6.5, range: 8.5, radius: 1.1, primaryHex: 0x9a3412, accentHex: 0x450a0a, glowHex: 0xff6b2b, scale: 1.15, xp: 95, gold: 60 },
  { kind: 'ice_monster', name: 'Quái Vật Băng', isBoss: false, hp: 1440, atk: 44, speed: 5.8, range: 8.5, radius: 1.15, primaryHex: 0x0369a1, accentHex: 0xe0f2fe, glowHex: 0x7dd3fc, scale: 1.18, xp: 95, gold: 60 },
  { kind: 'ancient_boss', name: 'Ancient Boss · Chúa Tể Vực Thẳm', isBoss: true, hp: 12000, atk: 68, speed: 5.6, range: 4.6, radius: 2.1, primaryHex: 0x18181b, accentHex: 0xf59e0b, glowHex: 0xe11d48, scale: 1.9, xp: 600, gold: 450 },
];

export interface InvasionCallbacks {
  onDamageTarget: (
    targetId: string,
    rawAmount: number,
    knockDir: THREE.Vector3,
    knockForce: number,
    effect: SkillEffectType,
    isCrit: boolean,
    attackerName: string,
    attackerTeam: FactionTeam,
  ) => void;
  onMonsterKilled: (monster: InvasionMonster) => void;
  onPlaySfx: (kind: AudioKind | 'hit' | 'crit', worldPos?: THREE.Vector3) => void;
  onLandImpact: (x: number, y: number, z: number, isBoss: boolean) => void;
  onBossAudio?: (stage: BossAudioStage, kind: InvasionMonsterKind, isBoss: boolean, worldPos: THREE.Vector3) => void;
}

export class MonsterInvasionManager {
  public readonly group = new THREE.Group();
  public readonly monsters: InvasionMonster[] = [];
  public wave = 0;
  private nextWaveTimer = 2.0;
  private idSeq = 1;

  private readonly geosToDispose: THREE.BufferGeometry[] = [];
  private readonly matsToDispose: THREE.Material[] = [];
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly _tmpDir = new THREE.Vector3();

  constructor(
    private terrain: TerrainSystem,
    private readonly textures: ProceduralTextureSet,
    private readonly vfx: VfxSystem,
    private obstacles: SolidObstacle[],
    private dropRadius: number,
  ) {
    this.group.name = 'SkyDropMonsterInvasion';
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.matsToDispose.push(this.shadowMat);
  }

  public reconfigureWorld(terrain: TerrainSystem, obstacles: SolidObstacle[], dropRadius: number) {
    this.clearAll();
    this.terrain = terrain;
    this.obstacles = obstacles;
    this.dropRadius = dropRadius;
    this.wave = 0;
    this.nextWaveTimer = 1.5;
  }

  public clearAll() {
    for (let i = 0; i < this.monsters.length; i++) {
      this.group.remove(this.monsters[i].root);
    }
    this.monsters.length = 0;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geosToDispose.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.matsToDispose.push(m);
    return m;
  }

  private findSafeDropSpot(preferCenter = false): { x: number; z: number } {
    const anchors = [
      { x: 0, z: 118 },
      { x: 0, z: -260 },
      { x: 680, z: -140 },
      { x: -680, z: -160 },
      { x: 0, z: -680 },
    ];
    for (let attempt = 0; attempt < 28; attempt++) {
      const anchor = preferCenter
        ? anchors[0]
        : anchors[Math.floor(Math.random() * anchors.length)];
      const ang = Math.random() * Math.PI * 2;
      const spread = Math.min(72, Math.max(24, this.dropRadius * 0.14));
      const r = 10 + Math.random() * spread;
      const x = anchor.x + Math.cos(ang) * r;
      const z = anchor.z + Math.sin(ang) * r;
      if (this.terrain.isWaterAt(x, z)) continue;
      let blocked = false;
      for (let i = 0; i < this.obstacles.length; i++) {
        const ob = this.obstacles[i];
        if (Math.hypot(x - ob.x, z - ob.z) < ob.radius + 2.4) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, z };
    }
    return { x: (Math.random() - 0.5) * 24, z: 110 + (Math.random() - 0.5) * 24 };
  }

  public spawnWave() {
    this.wave += 1;
    const scaleMult = 1 + (this.wave - 1) * 0.16;

    const nonBoss = MONSTER_SPECS.filter((m) => !m.isBoss);
    const count = Math.min(14, 9 + Math.floor(this.wave * 0.9));

    for (let i = 0; i < count; i++) {
      const spec = nonBoss[(this.wave * 3 + i) % nonBoss.length];
      this.spawnSkyDropMonster(spec, scaleMult, i * 0.2, i < 3);
    }

    if (this.wave === 1 || this.wave % 2 === 0) {
      const bossSpec = MONSTER_SPECS.find((m) => m.isBoss)!;
      this.spawnSkyDropMonster(bossSpec, scaleMult, 0.9, this.wave === 1);
    }
  }

  private spawnSkyDropMonster(
    spec: MonsterSpec,
    scaleMult: number,
    heightStagger: number,
    preferCenter = false,
  ) {
    const spot = this.findSafeDropSpot(preferCenter);
    const groundY = Math.max(this.terrain.getHeightAt(spot.x, spot.z), WATER_LEVEL);
    const startY = groundY + 26 + heightStagger * 8;

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(spec.radius * 2.2, spec.radius * 2.2));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    shadow.position.y = 0.04;
    root.add(shadow);

    const primaryMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.primaryHex,
        roughness: spec.kind === 'ice_monster' ? 0.22 : 0.78,
        metalness: spec.kind === 'dark_knight' || spec.kind === 'ancient_boss' ? 0.72 : 0.12,
      }),
    );
    const accentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.accentHex,
        roughness: 0.55,
        metalness: 0.35,
      }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: spec.glowHex,
        emissive: spec.glowHex,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );

    const limbs: THREE.Object3D[] = [];
    let wings: [THREE.Object3D, THREE.Object3D] | undefined;

    // Distinct multi-part organic procedural silhouettes per monster archetype (Zero BoxGeometry!)
    if (spec.kind === 'shadow_beast') {
      const torsoGeo = this.trackGeo(new THREE.CapsuleGeometry(0.36, 1.05, 6, 12));
      torsoGeo.rotateX(Math.PI / 2);
      const torso = new THREE.Mesh(torsoGeo, primaryMat);
      torso.position.y = 0.72;
      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.3, 10, 8)), accentMat);
      head.scale.set(0.92, 0.88, 1.2);
      head.position.set(0, 0.92, 0.92);
      const eyeL = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.055, 6, 5)), coreMat);
      eyeL.position.set(-0.14, 0.96, 1.21);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.14;
      bodyGroup.add(torso, head, eyeL, eyeR);

      for (let s = 0; s < 3; s++) {
        const spine = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.11, 0.36, 5)), coreMat);
        spine.position.set(0, 1.12, 0.4 - s * 0.45);
        spine.rotation.x = -0.35;
        bodyGroup.add(spine);
      }

      const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.095, 0.42, 4, 8));
      legGeo.translate(0, -0.28, 0);
      for (const [lx, lz] of [[-0.26, 0.52], [0.26, 0.52], [-0.26, -0.52], [0.26, -0.52]]) {
        const leg = new THREE.Mesh(legGeo, primaryMat);
        leg.position.set(lx, 0.58, lz);
        bodyGroup.add(leg);
        limbs.push(leg);
      }
    } else if (spec.kind === 'dragon' || spec.kind === 'demon' || spec.kind === 'ancient_boss') {
      const torsoGeo = this.trackGeo(
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.02, -0.62),
            new THREE.Vector2(0.46, -0.45),
            new THREE.Vector2(0.4, -0.1),
            new THREE.Vector2(0.66, 0.32),
            new THREE.Vector2(0.58, 0.55),
            new THREE.Vector2(0.02, 0.65),
          ],
          12,
        ),
      );
      torsoGeo.scale(1.05, 1.0, 0.72);
      const torso = new THREE.Mesh(torsoGeo, primaryMat);
      torso.position.y = 1.55;
      torso.castShadow = spec.isBoss;
      const core = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.28, 1)), coreMat);
      core.position.set(0, 1.6, 0.42);
      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.36, 10, 8)), primaryMat);
      head.scale.set(0.92, 0.88, 1.18);
      head.position.set(0, 2.45, 0.14);
      const snout = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.18, 0.44, 7)), accentMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 2.38, 0.48);
      const hornGeo = this.trackGeo(new THREE.ConeGeometry(0.11, 0.72, 6));
      const hornL = new THREE.Mesh(hornGeo, accentMat);
      hornL.position.set(-0.28, 2.85, 0);
      hornL.rotation.z = 0.42;
      const hornR = hornL.clone();
      hornR.position.x = 0.28;
      hornR.rotation.z = -0.42;
      const eyeGeo = this.trackGeo(new THREE.SphereGeometry(0.065, 6, 5));
      const eyeL = new THREE.Mesh(eyeGeo, coreMat);
      eyeL.position.set(-0.14, 2.5, 0.42);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.14;
      bodyGroup.add(torso, core, head, snout, hornL, hornR, eyeL, eyeR);

      // Swept Sculpted Wing Pinions + Membrane Wedges
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, 0);
      wingShape.quadraticCurveTo(0.85, 0.55, 1.45, 0.42);
      wingShape.lineTo(1.3, -0.32);
      wingShape.quadraticCurveTo(0.7, -0.15, 0, -0.35);
      wingShape.closePath();
      const wingGeo = this.trackGeo(new THREE.ShapeGeometry(wingShape, 6));
      const wingMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: spec.accentHex,
          emissive: spec.glowHex,
          emissiveIntensity: 0.35,
          side: THREE.DoubleSide,
          roughness: 0.5,
        }),
      );
      const wL = new THREE.Group();
      wL.position.set(-0.4, 1.85, -0.35);
      const wLm = new THREE.Mesh(wingGeo, wingMat);
      wLm.scale.x = -1;
      wLm.rotation.y = 0.35;
      wL.add(wLm);
      const wR = new THREE.Group();
      wR.position.set(0.4, 1.85, -0.35);
      const wRm = new THREE.Mesh(wingGeo, wingMat);
      wRm.rotation.y = -0.35;
      wR.add(wRm);
      bodyGroup.add(wL, wR);
      wings = [wL, wR];

      const limbGeo = this.trackGeo(new THREE.CapsuleGeometry(0.16, 0.68, 4, 8));
      limbGeo.translate(0, -0.45, 0);
      const legL = new THREE.Mesh(limbGeo, primaryMat);
      legL.position.set(-0.34, 0.98, 0);
      const legR = new THREE.Mesh(limbGeo, primaryMat);
      legR.position.set(0.34, 0.98, 0);
      const armL = new THREE.Mesh(limbGeo, accentMat);
      armL.position.set(-0.75, 1.95, 0);
      const armR = new THREE.Mesh(limbGeo, accentMat);
      armR.position.set(0.75, 1.95, 0);
      if (spec.kind === 'ancient_boss') {
        const blade = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.16, 1.85, 5)), coreMat);
        blade.position.set(0, -0.85, 0.78);
        blade.rotation.x = Math.PI / 2;
        armR.add(blade);
      }
      bodyGroup.add(legL, legR, armL, armR);
      limbs.push(legL, legR, armL, armR);
    } else {
      // Humanoid / Elemental / Golem / Goblin / Skeleton / Dark Knight (Sculpted Capsules & Dodecahedrons)
      const torsoGeo =
        spec.kind === 'stone_golem'
          ? this.trackGeo(new THREE.DodecahedronGeometry(0.68, 0))
          : this.trackGeo(new THREE.CylinderGeometry(0.42, 0.28, 0.9, 10));
      const torso = new THREE.Mesh(torsoGeo, primaryMat);
      torso.scale.set(1.0, 1.0, 0.68);
      torso.position.y = 1.32;

      const head = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.24, 9, 8)),
        spec.kind === 'skeleton' ? primaryMat : accentMat,
      );
      head.scale.set(0.95, 1.08, 0.98);
      head.position.set(0, 2.04, 0);

      const eye = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 6)), coreMat);
      eye.rotation.z = Math.PI / 2;
      eye.position.set(0, 2.06, 0.2);
      bodyGroup.add(torso, head, eye);

      if (spec.kind === 'goblin') {
        const earGeo = this.trackGeo(new THREE.ConeGeometry(0.08, 0.34, 5));
        const eL = new THREE.Mesh(earGeo, primaryMat);
        eL.position.set(-0.3, 2.1, 0);
        eL.rotation.z = 1.1;
        const eR = eL.clone();
        eR.position.x = 0.3;
        eR.rotation.z = -1.1;
        bodyGroup.add(eL, eR);
      } else if (spec.kind === 'ice_monster' || spec.kind === 'fire_monster') {
        const crystal = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.3, 0)), coreMat);
        crystal.position.set(0, 1.38, 0.32);
        const shardL = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.16, 0.65, 5)), coreMat);
        shardL.position.set(-0.62, 1.85, 0);
        shardL.rotation.z = 0.4;
        const shardR = shardL.clone();
        shardR.position.x = 0.62;
        shardR.rotation.z = -0.4;
        bodyGroup.add(crystal, shardL, shardR);
      }

      const legGeo = this.trackGeo(new THREE.CapsuleGeometry(0.12, 0.56, 4, 8));
      legGeo.translate(0, -0.41, 0);
      const armGeo = this.trackGeo(new THREE.CapsuleGeometry(0.11, 0.54, 4, 8));
      armGeo.translate(0, -0.38, 0);

      const legL = new THREE.Mesh(legGeo, accentMat);
      legL.position.set(-0.22, 0.84, 0);
      const legR = new THREE.Mesh(legGeo, accentMat);
      legR.position.set(0.22, 0.84, 0);
      const armL = new THREE.Mesh(armGeo, primaryMat);
      armL.position.set(-0.52, 1.68, 0);
      const armR = new THREE.Mesh(armGeo, primaryMat);
      armR.position.set(0.52, 1.68, 0);

      if (spec.kind === 'goblin' || spec.kind === 'skeleton' || spec.kind === 'dark_knight') {
        const wpn = new THREE.Mesh(
          this.trackGeo(new THREE.ConeGeometry(0.085, 1.12, 4)),
          spec.kind === 'dark_knight' ? coreMat : accentMat,
        );
        wpn.position.set(0, -0.65, 0.45);
        wpn.rotation.x = Math.PI / 2;
        armR.add(wpn);
      }
      bodyGroup.add(legL, legR, armL, armR);
      limbs.push(legL, legR, armL, armR);
    }

    root.scale.setScalar(spec.scale);
    root.position.set(spot.x, startY, spot.z);
    this.group.add(root);

    // Warning telegraph on ground before sky drop lands
    this.vfx.spawnTelegraph(spot.x, groundY, spot.z, spec.radius * 1.4, 1.15, spec.glowHex);

    const maxHp = Math.round(spec.hp * scaleMult);
    this.monsters.push({
      id: `inv-${this.idSeq++}-${spec.kind}`,
      kind: spec.kind,
      name: spec.name,
      isBoss: spec.isBoss,
      root,
      bodyGroup,
      limbs,
      wings,
      coreMat,
      pos: new THREE.Vector3(spot.x, startY, spot.z),
      vel: new THREE.Vector3(),
      velY: -8.0,
      yaw: Math.random() * Math.PI * 2,
      radius: spec.radius,
      hp: maxHp,
      maxHp,
      attackDamage: Math.round(spec.atk * scaleMult),
      moveSpeed: spec.speed,
      attackRange: spec.range,
      state: 'falling',
      stateTimer: 0,
      attackCooldown: 0,
      specialCooldown: 3.5 + Math.random() * 2,
      hitFlash: 0,
      stunTimer: 0,
      slowTimer: 0,
      deathFadeTimer: 0,
      xpReward: Math.round(spec.xp * scaleMult),
      goldReward: Math.round(spec.gold * scaleMult),
    });
  }

  public damageMonster(
    m: InvasionMonster,
    rawAmount: number,
    knockDir: THREE.Vector3,
    knockForce: number,
    effect: SkillEffectType,
    isCrit: boolean,
  ): { dealt: number; killed: boolean } {
    if (m.state === 'dead') return { dealt: 0, killed: false };

    const dmg = Math.max(1, Math.round(rawAmount));
    m.hp = Math.max(0, m.hp - dmg);
    m.hitFlash = 0.16;

    const resist =
      (m.isBoss ? 0.58 : m.kind === 'stone_golem' ? 0.72 : 1.25) *
      ENGINE_TUNING_100.monsterKnockbackMultiplier;
    const effectiveForce = Math.max(knockForce, isCrit ? 7.5 : 4.2);
    m.vel.x += knockDir.x * effectiveForce * resist;
    m.vel.z += knockDir.z * effectiveForce * resist;
    m.bodyGroup.rotation.x = THREE.MathUtils.clamp(m.bodyGroup.rotation.x - (isCrit ? 0.34 : 0.18), -0.55, 0.55);
    m.bodyGroup.rotation.z = THREE.MathUtils.clamp(m.bodyGroup.rotation.z + (Math.random() - 0.5) * 0.35, -0.45, 0.45);

    if (effect === 'stun') m.stunTimer = Math.max(m.stunTimer, m.isBoss ? 0.9 : 1.9);
    if (effect === 'timeFreeze') m.stunTimer = Math.max(m.stunTimer, m.isBoss ? 1.4 : 2.8);
    if (effect === 'slow') m.slowTimer = Math.max(m.slowTimer, 3.6);
    if (
      (effect === 'airborne' || effect === 'reverseGravity' || isCrit || knockForce >= 6.5) &&
      m.state !== 'falling'
    ) {
      const launchBase = effect === 'reverseGravity' ? 14.5 : effect === 'airborne' ? 9.8 : isCrit ? 7.2 : 5.0;
      m.velY = Math.max(m.velY, launchBase * Math.min(1.0, resist));
    }

    this.vfx.spawnBurst(m.pos.x, m.pos.y + 1.2, m.pos.z, isCrit ? 0xfacc15 : 0xff6b2b, isCrit ? 14 : 8, 6, 0.9);
    this.vfx.spawnDebrisDust(m.pos.x, m.pos.y, m.pos.z, m.isBoss ? 3.2 : 1.8, m.isBoss ? 8 : 4);

    let killed = false;
    if (m.hp <= 0) {
      killed = true;
      m.state = 'dead';
      m.deathFadeTimer = 1.4;
      this.vfx.spawnShockwave(m.pos.x, m.pos.y, m.pos.z, m.isBoss ? 0xfacc15 : 0x38bdf8, 0.5, m.isBoss ? 10 : 4.2, 0.45);
      this.vfx.spawnBurst(m.pos.x, m.pos.y + 1.2, m.pos.z, 0xfbbf24, m.isBoss ? 36 : 16, 7.5, 1.1);
    }

    return { dealt: dmg, killed };
  }

  public getActiveCount(): number {
    let n = 0;
    for (let i = 0; i < this.monsters.length; i++) {
      if (this.monsters[i].state !== 'dead') n++;
    }
    return n;
  }

  public update(
    dt: number,
    elapsed: number,
    targets: DamageableTarget[],
    arenaRadius: number,
    cb: InvasionCallbacks,
  ) {
    // Check wave completion & trigger next Sky-Drop Invasion wave
    const alive = this.getActiveCount();
    if (alive === 0) {
      this.nextWaveTimer -= dt;
      if (this.nextWaveTimer <= 0) {
        this.spawnWave();
        this.nextWaveTimer = 5.0;
        cb.onPlaySfx('roar');
      }
    }

    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];

      // Death collapse & cleanup
      if (m.state === 'dead') {
        m.deathFadeTimer -= dt;
        m.bodyGroup.rotation.x = THREE.MathUtils.damp(m.bodyGroup.rotation.x, -Math.PI * 0.46, 10, dt);
        m.bodyGroup.position.y = THREE.MathUtils.damp(m.bodyGroup.position.y, -0.5, 10, dt);
        if (m.deathFadeTimer <= 0) {
          this.group.remove(m.root);
          this.monsters.splice(i, 1);
        }
        continue;
      }

      if (m.hitFlash > 0) {
        m.hitFlash -= dt;
        m.coreMat.emissiveIntensity = m.hitFlash > 0 ? 5.2 : 2.2;
      }
      if (m.slowTimer > 0) m.slowTimer -= dt;
      if (m.attackCooldown > 0) m.attackCooldown -= dt;
      if (m.specialCooldown > 0) m.specialCooldown -= dt;

      const groundY = Math.max(this.terrain.getHeightAt(m.pos.x, m.pos.z), WATER_LEVEL - 0.5);

      // 1. Sky-Drop Falling State
      if (m.state === 'falling') {
        m.velY -= 26 * dt;
        m.pos.y += m.velY * dt;
        m.bodyGroup.rotation.x = 0.25;
        if (!m.skyWhistlePlayed && m.pos.y - groundY < 18) {
          m.skyWhistlePlayed = true;
          cb.onBossAudio?.('sky_drop', m.kind, m.isBoss, m.pos);
        }
        if (m.pos.y <= groundY) {
          m.pos.y = groundY;
          m.velY = 0;
          m.state = 'standing_up';
          m.stateTimer = 0.48;
          this.vfx.spawnShockwave(m.pos.x, groundY, m.pos.z, m.isBoss ? 0xff4500 : 0x94a3b8, 0.5, m.isBoss ? 11 : 4.6, 0.5);
          this.vfx.spawnGroundCrack(m.pos.x, groundY, m.pos.z, m.isBoss ? 6.5 : 3.2, m.isBoss);
          this.vfx.spawnDebrisDust(m.pos.x, groundY, m.pos.z, m.isBoss ? 4.8 : 2.5, m.isBoss ? 14 : 7);
          this.vfx.spawnBurst(m.pos.x, groundY + 0.4, m.pos.z, m.isBoss ? 0xf97316 : 0xcbd5e1, m.isBoss ? 32 : 16, 7.5, 1.15);
          cb.onLandImpact(m.pos.x, groundY, m.pos.z, m.isBoss);
        }
        m.root.position.copy(m.pos);
        continue;
      }

      // 2. Standing Up Animation
      if (m.state === 'standing_up') {
        m.stateTimer -= dt;
        m.bodyGroup.rotation.x = THREE.MathUtils.damp(m.bodyGroup.rotation.x, 0, 14, dt);
        m.pos.y = groundY;
        m.root.position.copy(m.pos);
        if (m.stateTimer <= 0) {
          m.bodyGroup.rotation.x = 0;
          m.state = 'hunt';
        }
        continue;
      }

      // Stun check
      if (m.stunTimer > 0) {
        m.stunTimer -= dt;
        m.bodyGroup.rotation.z = Math.sin(elapsed * 26) * 0.1;
        m.root.position.copy(m.pos);
        continue;
      } else {
        m.bodyGroup.rotation.z = THREE.MathUtils.damp(m.bodyGroup.rotation.z, 0, 12, dt);
      }

      // Apply knockback & arena clamping
      m.pos.x += m.vel.x * dt;
      m.pos.z += m.vel.z * dt;
      m.vel.multiplyScalar(Math.exp(-8 * dt));

      const rad = Math.hypot(m.pos.x, m.pos.z);
      if (rad > arenaRadius) {
        m.pos.x = (m.pos.x / rad) * arenaRadius;
        m.pos.z = (m.pos.z / rad) * arenaRadius;
      }

      // Airborne / Ground physics with recoil damping
      m.bodyGroup.rotation.x = THREE.MathUtils.damp(m.bodyGroup.rotation.x, 0, 10, dt);
      if (m.pos.y > groundY || m.velY > 0) {
        m.velY -= 26 * dt;
        m.pos.y += m.velY * dt;
        if (m.pos.y <= groundY) {
          const impactVy = m.velY;
          m.pos.y = groundY;
          m.velY = 0;
          if (impactVy < -3.5) {
            this.vfx.spawnDebrisDust(m.pos.x, groundY, m.pos.z, m.isBoss ? 3.5 : 2.0, m.isBoss ? 8 : 5);
          }
        }
      } else {
        m.pos.y = groundY;
      }

      // Find Nearest Living Warrior Target
      let nearest: DamageableTarget | null = null;
      let bestDist = Infinity;
      for (let t = 0; t < targets.length; t++) {
        const tg = targets[t];
        if (tg.dead || tg.team === 'monster' || tg.isStealthed) continue;
        const d = Math.hypot(tg.pos.x - m.pos.x, tg.pos.z - m.pos.z);
        if (d < bestDist) {
          bestDist = d;
          nearest = tg;
        }
      }

      if (nearest) {
        const dx = nearest.pos.x - m.pos.x;
        const dz = nearest.pos.z - m.pos.z;
        m.yaw = Math.atan2(dx, dz);

        if (m.state === 'hunt') {
          if (m.specialCooldown <= 0 && bestDist < 12) {
            m.state = 'cast_skill';
            m.stateTimer = 0.55;
            m.specialCooldown = m.isBoss ? 4.5 : 7.0;
            this.vfx.spawnTelegraph(m.pos.x, m.pos.y, m.pos.z, m.isBoss ? 6.8 : 4.0, 0.55, 0xef4444);
            cb.onBossAudio?.('charge', m.kind, m.isBoss, m.pos);
          } else if (bestDist <= m.attackRange + nearest.radius * 0.5) {
            if (m.attackCooldown <= 0) {
              m.state = 'windup';
              m.stateTimer = 0.38;
              cb.onBossAudio?.('attack', m.kind, m.isBoss, m.pos);
            }
          } else {
            const spd = m.moveSpeed * (m.slowTimer > 0 ? 0.5 : 1.0);
            m.pos.x += (dx / bestDist) * spd * dt;
            m.pos.z += (dz / bestDist) * spd * dt;
          }
        } else if (m.state === 'windup') {
          m.stateTimer -= dt;
          if (m.stateTimer <= 0) {
            m.state = 'attack';
            m.stateTimer = 0.25;
            m.attackCooldown = m.isBoss ? 1.25 : 1.45;
            if (m.kind === 'dragon' || m.kind === 'fire_monster' || m.kind === 'ice_monster') {
              const spd = 17;
              this.vfx.spawnProjectile(
                m.pos.x + Math.sin(m.yaw) * 1.1,
                m.pos.y + 1.6,
                m.pos.z + Math.cos(m.yaw) * 1.1,
                Math.sin(m.yaw) * spd,
                0,
                Math.cos(m.yaw) * spd,
                m.kind === 'ice_monster' ? 0x38bdf8 : 0xff5722,
                m.attackDamage,
                true,
                m.id,
                'monster',
                3.5,
              );
            } else if (bestDist <= m.attackRange + nearest.radius + 0.9) {
              this._tmpDir.set(dx / Math.max(0.01, bestDist), 0, dz / Math.max(0.01, bestDist));
              cb.onDamageTarget(
                nearest.id,
                m.attackDamage,
                this._tmpDir,
                m.isBoss ? 6.5 : 3.2,
                m.kind === 'shadow_beast' ? 'slow' : 'none',
                m.isBoss && Math.random() < 0.25,
                m.name,
                'monster',
              );
            }
          }
        } else if (m.state === 'cast_skill') {
          m.stateTimer -= dt;
          if (m.stateTimer <= 0) {
            m.state = 'hunt';
            const radius = m.isBoss ? 6.8 : 4.2;
            this.vfx.spawnShockwave(m.pos.x, m.pos.y, m.pos.z, m.isBoss ? 0xe11d48 : 0xf97316, 0.8, radius, 0.5);
            this.vfx.spawnBurst(m.pos.x, m.pos.y + 1.0, m.pos.z, 0xff5722, 22, 8, 1.1);
            cb.onBossAudio?.(m.isBoss ? 'ultimate' : 'special', m.kind, m.isBoss, m.pos);
            cb.onPlaySfx(m.kind === 'ice_monster' ? 'frost' : 'flame', m.pos);
            for (let t = 0; t < targets.length; t++) {
              const tg = targets[t];
              if (tg.dead || tg.team === 'monster') continue;
              const tdx = tg.pos.x - m.pos.x;
              const tdz = tg.pos.z - m.pos.z;
              const td = Math.hypot(tdx, tdz);
              if (td <= radius + tg.radius) {
                this._tmpDir.set(tdx / Math.max(0.01, td), 0, tdz / Math.max(0.01, td));
                cb.onDamageTarget(
                  tg.id,
                  Math.round(m.attackDamage * 1.35),
                  this._tmpDir,
                  6.2,
                  m.isBoss ? 'stun' : 'none',
                  true,
                  m.name,
                  'monster',
                );
              }
            }
          }
        } else if (m.state === 'attack') {
          m.stateTimer -= dt;
          if (m.stateTimer <= 0) m.state = 'hunt';
        }
      }

      // Sync Transform & Procedural Limb/Wing Animation
      m.root.position.copy(m.pos);
      m.root.rotation.y = m.yaw;
      const walkSwing = m.state === 'hunt' ? Math.sin(elapsed * 8.5 + i) * 0.58 : 0;
      if (m.limbs.length >= 4) {
        m.limbs[0].rotation.x = walkSwing;
        m.limbs[1].rotation.x = -walkSwing;
        m.limbs[2].rotation.x = m.state === 'windup' ? -1.1 : -walkSwing * 0.7;
        m.limbs[3].rotation.x = m.state === 'windup' ? -1.35 : walkSwing * 0.7;
      }
      if (m.wings) {
        const flap = Math.sin(elapsed * 6.5 + i) * 0.35;
        m.wings[0].rotation.y = flap;
        m.wings[1].rotation.y = -flap;
      }
    }
  }

  public dispose() {
    this.clearAll();
    this.geosToDispose.forEach((g) => g.dispose());
    this.matsToDispose.forEach((m) => m.dispose());
  }
}
