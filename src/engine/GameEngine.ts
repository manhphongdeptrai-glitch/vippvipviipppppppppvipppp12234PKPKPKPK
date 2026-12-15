import * as THREE from 'three';
import {
  CameraAnglePreset,
  CameraMode,
  FloatingDamage,
  GraphicsQuality,
  HeroAppearance,
  HudSnapshot,
  QuickSkillSnapshot,
  RadarDot,
  SceneNodeSummary,
  SkillCooldowns,
  SkillGroupKey,
  SpeechBubble,
  StreamSlotInfo,
  TargetFrameInfo,
  TimeOfDay,
  WeatherMode,
} from '../types/game';
import { AIController } from './AIController';
import { ProceduralAudio } from './audio';
import { BanterSystem, BanterTrigger } from './BanterSystem';
import {
  CHARACTER_BY_ID,
  CHARACTER_DATABASE,
  CharacterDefinition,
} from './CharacterDatabase';
import { createHeroRig, FighterAppearance } from './characterRig';
import {
  CombatSystem,
  DamageableTarget,
  FactionTeam,
  FighterRuntime,
} from './CombatSystem';
import { EnemyEntity, EnemyManager } from './enemies';
import { createWorldEnvironment, WorldEnvironment } from './environment';
import { LegionSystem } from './LegionSystem';
import { BattlefieldMapConfig, BattlefieldMapId, getMapConfig } from './MapManager';
import { createMaterialLibrary, MaterialLibrary } from './materials';
import { MonsterInvasionManager } from './MonsterInvasion';
import { createRenderPipeline, MultiStreamView, RenderPipeline } from './renderer';
import { SKILL_GROUPS, SkillEffectType } from './SkillDatabase';
import {
  ARENA_CENTER,
  CITADEL_CENTER,
  createTerrainSystem,
  EAST_SANCTUARY_CENTER,
  TerrainSystem,
  WEST_FORTRESS_CENTER,
} from './terrain';
import { createProceduralTextures, disposeProceduralTextures, ProceduralTextureSet } from './textures';
import { AudioKind } from './types_bridge';
import { VfxSystem } from './vfx';
import { VoiceSystem } from './VoiceSystem';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFloatingDamage: (dmg: FloatingDamage) => void;
  onSpeechBubbles?: (bubbles: SpeechBubble[]) => void;
  onEnemyDefeated: (kind: EnemyEntity['kind'], xp: number, gold: number, name: string) => void;
  onWebGLContextLost: (lost: boolean) => void;
}

const STREAM_COUNT = 10;

const CAMERA_ANGLE_ORDER: CameraAnglePreset[] = [
  'thirdPerson',
  'wide',
  'closeup',
  'lowAngle',
  'highAngle',
  'orbit',
  'tracking',
  'skill',
  'ultimate',
  'impact',
];

const CAMERA_ANGLE_CFG: Record<
  CameraAnglePreset,
  { label: string; yawOffset: number; pitch: number; dist: number; fov: number; orbitSpeed: number; lookYOffset: number }
> = {
  thirdPerson: { label: 'Vai Nhân Vật (TPS)', yawOffset: 0, pitch: 0.32, dist: 8.6, fov: 58, orbitSpeed: 0, lookYOffset: 1.65 },
  wide: { label: 'Toàn Cảnh Sử Thi', yawOffset: 0.35, pitch: 0.52, dist: 22.0, fov: 64, orbitSpeed: 0.04, lookYOffset: 2.0 },
  closeup: { label: 'Cận Cảnh Anh Hùng', yawOffset: -0.45, pitch: 0.18, dist: 6.2, fov: 46, orbitSpeed: 0.08, lookYOffset: 1.75 },
  lowAngle: { label: 'Góc Thấp Điện Ảnh', yawOffset: 0.55, pitch: 0.08, dist: 8.4, fov: 60, orbitSpeed: 0.06, lookYOffset: 1.9 },
  highAngle: { label: 'Chiến Thuật Trên Cao', yawOffset: 0.0, pitch: 0.92, dist: 24.5, fov: 58, orbitSpeed: 0, lookYOffset: 1.2 },
  orbit: { label: 'Xoay Quỹ Đạo 360°', yawOffset: 0.0, pitch: 0.34, dist: 12.2, fov: 58, orbitSpeed: 0.38, lookYOffset: 1.65 },
  tracking: { label: 'Bám Đuổi Tốc Độ', yawOffset: 0.28, pitch: 0.24, dist: 9.2, fov: 63, orbitSpeed: 0, lookYOffset: 1.6 },
  skill: { label: 'Góc Thi Triển Chiêu', yawOffset: -0.75, pitch: 0.28, dist: 12.6, fov: 62, orbitSpeed: 0.25, lookYOffset: 1.8 },
  ultimate: { label: 'Góc Tuyệt Kỹ Vũ Trụ', yawOffset: 0.9, pitch: 0.42, dist: 16.5, fov: 68, orbitSpeed: 0.48, lookYOffset: 2.2 },
  impact: { label: 'Góc Va Chạm Chấn Động', yawOffset: 0.65, pitch: 0.22, dist: 8.8, fov: 64, orbitSpeed: -0.22, lookYOffset: 1.5 },
};

const WEATHER_ORDER: WeatherMode[] = ['clear', 'ash', 'storm', 'eclipse'];

export class GameEngine {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly streamCameras: THREE.PerspectiveCamera[] = [];
  private readonly pipeline: RenderPipeline;
  private readonly textures: ProceduralTextureSet;
  private readonly materials: MaterialLibrary;
  private terrain: TerrainSystem;
  private environment: WorldEnvironment;
  private readonly vfx: VfxSystem;
  private readonly legion: LegionSystem;
  private readonly banter = new BanterSystem();
  private enemies: EnemyManager;
  private combat: CombatSystem;
  private readonly ai = new AIController();
  private invasion: MonsterInvasionManager;
  public readonly audio = new ProceduralAudio();
  public readonly voice = new VoiceSystem();

  private currentMap: BattlefieldMapConfig;
  private readonly fightersGroup = new THREE.Group();
  private fighters: FighterRuntime[] = [];
  private playerFighter!: FighterRuntime;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Player Progression & Mode
  private autoBattle = false;
  private playerImmortal = true;
  private level = 1;
  private xp = 0;
  private xpToNext = 120;
  private gold = 120;
  private stamina = 100;
  private maxStamina = 100;
  private bonusPower = 0;
  private bonusMaxHp = 0;
  private coyoteTimer = 0;
  private dodgeCooldown = 0;
  private comboStep = 0;
  private comboResetTimer = 0;
  private victoryBannerTimer = 0;
  private activeSkillGroup: SkillGroupKey = 'core';
  private activeSkillBanner: { name: string; group: SkillGroupKey; isUltimate: boolean } | null = null;
  private activeSkillBannerTimer = 0;
  private voiceLineText: string | null = null;

  // Camera Director State (Manual | Auto-Hotspot | Per-Character | 10-Stream + 10 Angles)
  private cameraMode: CameraMode = 'manual';
  private baseCameraAngle: CameraAnglePreset = 'thirdPerson';
  private transientCamAngle: CameraAnglePreset | null = null;
  private transientCamTimer = 0;
  private slowMoTimer = 0;
  private slowMoCooldown = 0;
  private focusedFighterId = 'player';
  private hotspotSwitchTimer = 0;
  private hotspotEvalTimer = 0;
  private streamSlotsCache: StreamSlotInfo[] = [];

  // Camera Rig State
  private camYaw = Math.PI;
  private camPitch = 0.34;
  private camDist = 9.0;
  private camCurrentPos = new THREE.Vector3(0, 10, 148);
  private camLookTarget = new THREE.Vector3(0, 3.2, 120);
  private shakeTimer = 0;
  private shakeIntensity = 0;

  // Input State
  private readonly keys: Record<string, boolean> = {};
  private pointerDown = false;
  private pointerMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Metrics & Throttled UI Sync
  private hudSyncTimer = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private dmgSeq = 1;
  private currentQuality: GraphicsQuality = 'high';

  // Reusable math & target pool (Zero GC in render loop)
  private readonly _moveDir = new THREE.Vector3();
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _desiredCam = new THREE.Vector3();
  private readonly _projVec = new THREE.Vector3();
  private readonly _tipPos = new THREE.Vector3();
  private readonly _basePos = new THREE.Vector3();
  private readonly _knockVec = new THREE.Vector3();
  private readonly _targetsCache: DamageableTarget[] = [];
  private readonly _targetPool: DamageableTarget[] = [];
  private readonly _multiViews: MultiStreamView[] = [];

  constructor(
    private readonly mount: HTMLElement,
    _initialAppearance: HeroAppearance,
    private readonly callbacks: EngineCallbacks,
  ) {
    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.25, 5200);

    for (let i = 0; i < STREAM_COUNT; i++) {
      this.streamCameras.push(new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 3600));
    }

    this.currentMap = getMapConfig('ancient_citadel');
    this.pipeline = createRenderPipeline(mount, this.scene, this.camera);
    this.pipeline.lighting.applyMapTheme(this.currentMap);

    this.textures = createProceduralTextures(this.pipeline.renderer.capabilities.getMaxAnisotropy());
    this.materials = createMaterialLibrary(this.textures, this.pipeline.isSoftwareGl);

    this.terrain = createTerrainSystem(this.currentMap.seed, this.materials, this.currentMap);
    this.scene.add(this.terrain.mesh, this.terrain.waterMesh);

    this.environment = createWorldEnvironment(this.terrain, this.materials, this.pipeline.isSoftwareGl);
    this.scene.add(this.environment.group);

    this.vfx = new VfxSystem();
    this.vfx.setSoftwareGl(this.pipeline.isSoftwareGl);
    this.scene.add(this.vfx.group);

    this.legion = new LegionSystem(this.terrain, this.vfx);
    this.scene.add(this.legion.group);

    this.combat = this.createCombatSystem();
    this.scene.add(this.combat.summonGroup);

    this.fightersGroup.name = 'ContinentalCommanders30';
    this.scene.add(this.fightersGroup);
    this.spawn30Fighters(CHARACTER_DATABASE[0].id);

    this.enemies = new EnemyManager(this.terrain, this.textures, this.vfx);
    this.scene.add(this.enemies.group);

    this.invasion = new MonsterInvasionManager(
      this.terrain,
      this.textures,
      this.vfx,
      this.environment.obstacles,
      this.currentMap.dropZoneRadius,
    );
    this.scene.add(this.invasion.group);
    this.invasion.spawnWave();

    if (!this.pipeline.isSoftwareGl) {
      this.pipeline.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  private triggerBanterWithVoice(
    fighter: FighterRuntime,
    trigger: BanterTrigger,
    priority: number,
    force = false,
  ) {
    const line = this.banter.trySpeak(fighter, trigger, this.clock.elapsedTime, force);
    if (!line) return;
    if (fighter.isPlayer || fighter.id === this.focusedFighterId || priority >= 4) {
      this.voice.speak(line, fighter.charDef.voiceProfile, priority, (activeLine) => {
        this.voiceLineText = activeLine;
      });
    }
  }

  private createCombatSystem(): CombatSystem {
    return new CombatSystem(this.terrain, this.vfx, {
      onFloatingDamage: (pos, amount, kind, yOffset) => this.emitFloatingNumber(pos, amount, kind, yOffset),
      onShake: (intensity, duration) => this.triggerShake(intensity, duration),
      onPlaySfx: (kind) => this.dispatchSfx(kind),
      onFighterKill: (killer, victimName) => {
        killer.heatScore += 28;
        this.triggerBanterWithVoice(killer, 'kill', 4, true);
        if (killer.isPlayer) {
          this.grantRewards(65, 45);
          this.callbacks.onEnemyDefeated('wraith', 65, 45, victimName);
        }
      },
      onFighterBanter: (fighter, trigger) => {
        const prio = trigger === 'ultimate' ? 5 : trigger === 'berserk' ? 4 : 2;
        this.triggerBanterWithVoice(fighter, trigger, prio, trigger === 'berserk' || trigger === 'ultimate');
      },
      onSkillCastFeedback: (caster, skill) => {
        if (caster.isPlayer || caster.id === this.focusedFighterId) {
          this.activeSkillBanner = {
            name: skill.name,
            group: skill.group,
            isUltimate: skill.category === 'ultimate',
          };
          this.activeSkillBannerTimer = skill.category === 'ultimate' ? 2.4 : 1.55;
        }
      },
      onCameraEvent: (hint, duration, slowMo) => {
        if (this.cameraMode !== 'multistream') {
          this.transientCamAngle = hint;
          this.transientCamTimer = duration;
        }
        if (slowMo && this.slowMoCooldown <= 0) {
          this.slowMoTimer = 0.26;
          this.slowMoCooldown = 2.6;
        }
      },
    });
  }

  private toFighterAppearance(charDef: CharacterDefinition): FighterAppearance {
    return {
      helm: charDef.helm,
      armor: charDef.armor,
      weapon: charDef.weapon,
      boots: charDef.boots,
      capeEnabled: charDef.capeEnabled,
      backAccessory: charDef.backAccessory,
      primaryColor: charDef.primaryColor,
      accentColor: charDef.accentColor,
      auraColor: charDef.auraColor,
      skinColor: charDef.skinColor,
      scale: charDef.scale,
    };
  }

  private spawn30Fighters(playerCharId: string) {
    for (let i = 0; i < this.fighters.length; i++) {
      this.fightersGroup.remove(this.fighters[i].rig.root);
      this.fighters[i].rig.dispose();
    }
    this.fighters = [];

    const playerChar = CHARACTER_BY_ID[playerCharId] || CHARACTER_DATABASE[0];
    const spawns = this.currentMap.pairSpawns;

    // Pick 29 distinct commanders spread across all 5,000 characters
    const pool = CHARACTER_DATABASE.filter((c) => c.id !== playerChar.id);
    const step = Math.max(1, Math.floor(pool.length / 29));

    for (let p = 0; p < 15; p++) {
      const pair = spawns[p % spawns.length];

      const defA = p === 0 ? playerChar : pool[(p * step) % pool.length];
      const rigA = createHeroRig(this.toFighterAppearance(defA), this.textures, p === 0);
      const fighterA = this.combat.createFighterRuntime(
        p === 0 ? 'player' : `ally-${p}`,
        defA,
        'teamA',
        p === 0,
        rigA,
        pair.a[0],
        pair.a[1],
      );
      if (p === 0) {
        this.applyPlayerBonusStats(fighterA);
        this.playerFighter = fighterA;
        this.camLookTarget.set(fighterA.pos.x, fighterA.pos.y + 1.65, fighterA.pos.z);
        this.camCurrentPos.set(fighterA.pos.x, fighterA.pos.y + 5.6, fighterA.pos.z + 11.0);
      }
      this.fightersGroup.add(rigA.root);
      this.fighters.push(fighterA);

      const defB = pool[((p + 15) * step) % pool.length];
      const rigB = createHeroRig(this.toFighterAppearance(defB), this.textures, false);
      const fighterB = this.combat.createFighterRuntime(
        `rival-${p}`,
        defB,
        'teamB',
        false,
        rigB,
        pair.b[0],
        pair.b[1],
      );
      this.fightersGroup.add(rigB.root);
      this.fighters.push(fighterB);
    }

    this.focusedFighterId = 'player';
  }

  private applyPlayerBonusStats(f: FighterRuntime) {
    f.maxHp = f.charDef.maxHp + (this.level - 1) * 35 + this.bonusMaxHp;
    f.hp = f.maxHp;
    f.maxMp = f.charDef.maxMp + (this.level - 1) * 15;
    f.mp = f.maxMp;
    f.attackPower = f.charDef.attackPower + (this.level - 1) * 6 + this.bonusPower;
  }

  private dispatchSfx(kind: string) {
    this.audio.playEffect(kind as AudioKind);
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);

    const dom = this.pipeline.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onContextMenu = (e: MouseEvent) => e.preventDefault();
  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost(true);
  };
  private onContextRestored = () => {
    this.callbacks.onWebGLContextLost(false);
  };

  private onResize = () => {
    this.pipeline.resize(this.mount.clientWidth, this.mount.clientHeight, this.camera);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys[e.code] = true;
    if (e.code === 'Space') {
      this.tryJump();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.tryDodge();
    } else if (e.code === 'KeyF' || e.code === 'KeyJ') {
      this.triggerPrimaryAttack();
    } else if (e.code === 'KeyB') {
      this.setAutoBattle(!this.autoBattle);
    } else if (e.code === 'KeyI') {
      this.setPlayerImmortal(!this.playerImmortal);
    } else if (e.code === 'KeyG') {
      this.triggerInvasionWave();
    } else if (e.code === 'KeyC') {
      const order: CameraMode[] = ['manual', 'hotspot', 'character', 'multistream'];
      const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
      this.setCameraMode(next);
    } else if (e.code === 'KeyN') {
      this.cycleCameraAngle();
    } else if (e.code === 'KeyV') {
      this.cycleWeather();
    } else if (e.code === 'KeyM') {
      this.setCameraMode(this.cameraMode === 'multistream' ? 'manual' : 'multistream');
    } else if (e.code === 'BracketLeft') {
      this.cycleCameraTarget(-1);
    } else if (e.code === 'BracketRight') {
      this.cycleCameraTarget(1);
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.activateBerserk();
    } else if (e.code === 'KeyQ') {
      this.triggerSkillSlot(31);
    } else if (e.code === 'KeyE') {
      this.triggerSkillSlot(38);
    } else if (e.code === 'KeyR') {
      this.triggerSkillSlot(45);
    } else if (e.code === 'KeyT') {
      this.triggerSkillSlot(60);
    } else if (e.code === 'Digit1') {
      this.triggerQuickIndex(0);
    } else if (e.code === 'Digit2') {
      this.triggerQuickIndex(1);
    } else if (e.code === 'Digit3') {
      this.triggerQuickIndex(2);
    } else if (e.code === 'Digit4') {
      this.triggerQuickIndex(3);
    } else if (e.code === 'Digit5') {
      this.triggerQuickIndex(4);
    } else if (e.code === 'Digit6') {
      this.triggerQuickIndex(5);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDown = true;
    this.pointerMoved = false;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    if (Math.abs(dx) + Math.abs(dy) > 3) {
      this.pointerMoved = true;
    }
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0055, 0.14, 1.25);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.pointerDown && !this.pointerMoved && e.button === 0 && e.target === this.pipeline.renderer.domElement) {
      this.triggerPrimaryAttack();
    }
    this.pointerDown = false;
  };

  private onWheel = (e: WheelEvent) => {
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.006, 4.5, 22);
  };

  // =========================================================================
  // PUBLIC CONTROLS FOR REACT UI & VIDEO RECORDING
  // =========================================================================
  public getCanvasElement(): HTMLCanvasElement {
    return this.pipeline.renderer.domElement;
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    if (mode !== 'multistream' && this.streamSlotsCache.length > 0) {
      this.streamSlotsCache = [];
    }
    if (mode === 'manual') {
      this.focusedFighterId = 'player';
      const targetFov = CAMERA_ANGLE_CFG[this.baseCameraAngle].fov;
      if (this.camera.fov !== targetFov) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
    } else if (mode === 'hotspot') {
      this.hotspotSwitchTimer = 0; // Pick fiercest battle right away
    }
  }

  public setCameraAngle(angle: CameraAnglePreset) {
    this.baseCameraAngle = angle;
    this.transientCamAngle = null;
    this.transientCamTimer = 0;
    if (this.cameraMode === 'multistream') {
      this.setCameraMode('manual');
    }
  }

  public cycleCameraAngle() {
    const next = CAMERA_ANGLE_ORDER[(CAMERA_ANGLE_ORDER.indexOf(this.baseCameraAngle) + 1) % CAMERA_ANGLE_ORDER.length];
    this.setCameraAngle(next);
  }

  public setWeather(mode: WeatherMode) {
    this.pipeline.lighting.setWeather(mode);
  }

  public cycleWeather() {
    const cur = this.pipeline.lighting.getWeather();
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(cur) + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
  }

  public setActiveSkillGroup(group: SkillGroupKey) {
    this.activeSkillGroup = group;
  }

  public triggerQuickIndex(index: number) {
    const grp = SKILL_GROUPS.find((g) => g.key === this.activeSkillGroup) || SKILL_GROUPS[0];
    const slot = grp.slots[Math.max(0, Math.min(grp.slots.length - 1, index))];
    if (slot) this.triggerSkillSlot(slot);
  }

  public cycleCameraTarget(dir: 1 | -1) {
    if (this.fighters.length === 0) return;
    const living = this.fighters.filter((f) => !f.dead);
    const list = living.length > 0 ? living : this.fighters;
    const curIdx = list.findIndex((f) => f.id === this.focusedFighterId);
    const nextIdx = curIdx < 0 ? 0 : (curIdx + dir + list.length) % list.length;
    this.focusedFighterId = list[nextIdx].id;
    this.cameraMode = 'character';
  }

  public focusFighterById(fighterId: string) {
    const found = this.fighters.find((f) => f.id === fighterId);
    if (!found) return;
    this.focusedFighterId = found.id;
    this.cameraMode = found.isPlayer ? 'manual' : 'character';
  }

  public switchCharacter(charId: string) {
    const def = CHARACTER_BY_ID[charId];
    if (!def) return;

    const prevPos = this.playerFighter.pos.clone();
    const prevYaw = this.playerFighter.yaw;
    this.fightersGroup.remove(this.playerFighter.rig.root);
    this.playerFighter.rig.dispose();

    const newRig = createHeroRig(this.toFighterAppearance(def), this.textures, true);
    const updated = this.combat.createFighterRuntime(
      'player',
      def,
      'teamA',
      true,
      newRig,
      prevPos.x,
      prevPos.z,
    );
    updated.pos.copy(prevPos);
    updated.yaw = prevYaw;
    this.applyPlayerBonusStats(updated);

    const idx = this.fighters.findIndex((f) => f.isPlayer);
    if (idx >= 0) this.fighters[idx] = updated;
    this.playerFighter = updated;
    this.fightersGroup.add(newRig.root);

    const hex = parseInt(def.auraColor.replace('#', ''), 16) || 0x38bdf8;
    this.vfx.spawnMagicCircle(updated.pos.x, updated.pos.y, updated.pos.z, hex, 4.5, 1.0);
    this.vfx.spawnShockwave(updated.pos.x, updated.pos.y, updated.pos.z, hex, 0.5, 5.5, 0.5);
    this.audio.playSpell('aegis');
  }

  public switchMap(mapId: BattlefieldMapId) {
    this.currentMap = getMapConfig(mapId);
    this.pipeline.lighting.applyMapTheme(this.currentMap);
    this.regenerateWorld(this.currentMap.seed, this.currentMap);
  }

  public setAutoBattle(enabled: boolean) {
    this.autoBattle = enabled;
    if (!enabled && this.playerFighter) {
      this.playerFighter.aiState = 'IDLE';
    }
  }

  public setPlayerImmortal(enabled: boolean) {
    this.playerImmortal = enabled;
    const p = this.playerFighter;
    if (enabled && p) {
      if (p.dead || p.hp < p.maxHp) {
        p.dead = false;
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        p.stunTimer = 0;
        if (p.animState === 'death') p.animState = 'idle';
      }
      this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 0.5, 4.4, 0.42);
      this.emitFloatingNumber(p.pos, 'BẤT TỬ BẬT', 'heal', 2.6);
    }
  }

  public triggerInvasionWave() {
    this.invasion.spawnWave();
    this.audio.playBossRoar();
  }

  public activateBerserk(): boolean {
    const p = this.playerFighter;
    if (!p || p.dead || p.berserkTimer > 0 || p.berserkOrbs < 5) return false;
    p.berserkOrbs = 0;
    p.berserkTimer = 12.0;
    p.heatScore += 45;
    p.rig.setTeamRingColor(0xf97316);
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, 0xf97316, 6.2, 1.4);
    this.vfx.spawnEnergyDome(p.pos.x, p.pos.y, p.pos.z, 0xf97316, 6.5, 0.7);
    this.vfx.spawnChiExplosion(p.pos.x, p.pos.y, p.pos.z, 0xf97316, 6.5);
    this.vfx.spawnBeamStreak(p.pos.x, p.pos.y, p.pos.z, p.pos.x, p.pos.y + 14, p.pos.z, 0xfacc15, 2.2, 0.45);
    this.banter.trySpeak(p, 'berserk', this.clock.elapsedTime, true);
    this.emitFloatingNumber(p.pos, 'CUỒNG NỘ!', 'crit', 2.8);
    this.triggerShake(0.32, 0.25);
    this.audio.playBossRoar();
    return true;
  }

  public triggerSkillSlot(slot: number) {
    const f = this.playerFighter;
    if (!f || f.dead) return;
    const skill = f.skills[Math.max(0, Math.min(f.skills.length - 1, slot - 1))];
    if (!skill) return;

    const nearest = this.findNearestHostileForPlayer(skill.castRange + 6);
    const targetPos = nearest ? nearest.pos : null;
    this.combat.startSkillCast(f, skill, targetPos);
  }

  public setHeroAppearance(appearance: HeroAppearance) {
    if (!this.playerFighter) return;
    this.playerFighter.rig.applyAppearance({
      ...appearance,
      scale: this.playerFighter.charDef.scale,
      auraColor: this.playerFighter.charDef.auraColor,
      backAccessory: this.playerFighter.charDef.backAccessory,
    });
  }

  public setEquipmentStats(bonusPower: number, bonusMaxHp: number) {
    this.bonusPower = bonusPower;
    this.bonusMaxHp = bonusMaxHp;
    if (!this.playerFighter) return;
    const prevMax = this.playerFighter.maxHp;
    this.applyPlayerBonusStats(this.playerFighter);
    if (this.playerFighter.maxHp > prevMax) {
      this.playerFighter.hp = Math.min(
        this.playerFighter.maxHp,
        this.playerFighter.hp + (this.playerFighter.maxHp - prevMax),
      );
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality) {
    this.currentQuality = quality;
    this.pipeline.setQuality(quality);
    this.environment.setQuality(quality);
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.pipeline.lighting.applyTimeOfDay(tod);
    this.terrain.waterUniforms.uSkyColor.value.copy(this.pipeline.lighting.skyUniforms.uHorizonColor.value);
    this.terrain.waterUniforms.uSunDir.value.copy(this.pipeline.lighting.skyUniforms.uSunDir.value);
  }

  public teleportTo(zone: 'citadel' | 'forest' | 'arena' | 'east' | 'west') {
    const p = this.playerFighter;
    if (!p) return;
    if (zone === 'citadel') {
      p.pos.set(CITADEL_CENTER.x, 0, CITADEL_CENTER.y);
      p.yaw = Math.PI;
    } else if (zone === 'forest') {
      p.pos.set(-16, 0, -260);
      p.yaw = Math.PI * 0.75;
    } else if (zone === 'east') {
      p.pos.set(EAST_SANCTUARY_CENTER.x, 0, EAST_SANCTUARY_CENTER.y + 18);
      p.yaw = Math.PI;
    } else if (zone === 'west') {
      p.pos.set(WEST_FORTRESS_CENTER.x, 0, WEST_FORTRESS_CENTER.y + 18);
      p.yaw = Math.PI;
    } else {
      p.pos.set(ARENA_CENTER.x, 0, ARENA_CENTER.y + 24);
      p.yaw = Math.PI;
    }
    p.pos.y = this.terrain.getHeightAt(p.pos.x, p.pos.z);
    p.velY = 0;
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, 0x38bdf8, 4.0, 0.8);
    this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0x38bdf8, 0.4, 4.5, 0.45);
    this.audio.playSpell('aegis');
  }

  public regenerateWorld(newSeed: number, mapCfg?: BattlefieldMapConfig) {
    const activeCharId = this.playerFighter?.charDef.id || CHARACTER_DATABASE[0].id;
    this.scene.remove(this.terrain.mesh, this.terrain.waterMesh);
    this.terrain.dispose();
    this.scene.remove(this.environment.group);
    this.environment.dispose();
    this.scene.remove(this.enemies.group);
    this.enemies.dispose();
    this.scene.remove(this.combat.summonGroup);
    this.combat.dispose();
    this.banter.clear();

    const cfg = mapCfg || this.currentMap;
    this.terrain = createTerrainSystem(newSeed, this.materials, cfg);
    this.scene.add(this.terrain.mesh, this.terrain.waterMesh);
    this.environment = createWorldEnvironment(this.terrain, this.materials, this.pipeline.isSoftwareGl);
    this.environment.setQuality(this.currentQuality);
    this.scene.add(this.environment.group);

    this.legion.reconfigureTerrain(this.terrain);
    this.enemies = new EnemyManager(this.terrain, this.textures, this.vfx);
    this.scene.add(this.enemies.group);

    this.combat = this.createCombatSystem();
    this.scene.add(this.combat.summonGroup);

    this.spawn30Fighters(activeCharId);
    this.invasion.reconfigureWorld(this.terrain, this.environment.obstacles, cfg.dropZoneRadius);
    this.invasion.spawnWave();
  }

  public respawnPlayer() {
    const p = this.playerFighter;
    if (!p) return;
    p.dead = false;
    p.hp = p.maxHp;
    p.mp = p.maxMp;
    this.stamina = this.maxStamina;
    p.animState = 'idle';
    p.pendingSkill = null;
    p.stunTimer = 0;
    this.teleportTo('citadel');
  }

  public usePotion(kind: 'hp' | 'mp'): boolean {
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    if (kind === 'hp' && p.hp < p.maxHp) {
      const heal = Math.round(p.maxHp * 0.45);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.emitFloatingNumber(p.pos, `+${heal}`, 'heal');
      this.vfx.spawnBurst(p.pos.x, p.pos.y + 1.2, p.pos.z, 0x22c55e, 18, 4.5, 0.9);
      this.audio.playSpell('aegis');
      return true;
    }
    if (kind === 'mp' && p.mp < p.maxMp) {
      const restore = Math.round(p.maxMp * 0.5);
      p.mp = Math.min(p.maxMp, p.mp + restore);
      this.emitFloatingNumber(p.pos, `+${restore} MP`, 'magic');
      this.vfx.spawnBurst(p.pos.x, p.pos.y + 1.2, p.pos.z, 0x38bdf8, 18, 4.5, 0.9);
      this.audio.playSpell('frost');
      return true;
    }
    return false;
  }

  public getSceneSummary(): SceneNodeSummary[] {
    const out: SceneNodeSummary[] = [];
    this.scene.children.forEach((child) => {
      out.push({
        name: child.name || child.type,
        type: child.type,
        childrenCount: child.children.length,
      });
    });
    return out;
  }

  // =========================================================================
  // PLAYER COMBAT & SKILLS
  // =========================================================================
  private tryJump() {
    const p = this.playerFighter;
    if (!p || p.dead || p.animState === 'dodge') return;
    if (p.grounded || this.coyoteTimer > 0) {
      p.velY = 10.8;
      p.grounded = false;
      this.coyoteTimer = 0;
      p.animState = 'jump';
      p.animTimer = 0;
    }
  }

  public tryDodge() {
    const p = this.playerFighter;
    if (!p || p.dead || this.dodgeCooldown > 0 || this.stamina < 24) return;
    this.stamina -= 24;
    this.dodgeCooldown = 0.85;
    p.invulnTimer = 0.42;
    p.pendingSkill = null;
    p.animState = 'dodge';
    p.animTimer = 0;

    if (this._moveDir.lengthSq() > 0.01) {
      p.dodgeDir.copy(this._moveDir).normalize();
      p.yaw = Math.atan2(p.dodgeDir.x, p.dodgeDir.z);
    } else {
      p.dodgeDir.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    }
    this.vfx.spawnAfterimage(p.pos.x, p.pos.y, p.pos.z, p.yaw, 0x38bdf8);
    this.vfx.spawnBurst(p.pos.x, p.pos.y + 0.5, p.pos.z, 0x7dd3fc, 12, 4, 0.7);
    this.triggerBanterWithVoice(p, 'dodge', 2);
    this.audio.playSwing(2);
  }

  public triggerPrimaryAttack() {
    const p = this.playerFighter;
    if (!p || p.dead || p.animState === 'dodge' || p.pendingSkill) return;
    this.comboStep = this.comboResetTimer > 0 ? (this.comboStep % 3) + 1 : 1;
    this.comboResetTimer = 1.05;
    const nearest = this.findNearestHostileForPlayer(p.skills[0].castRange + 2.5);
    this.combat.startSkillCast(p, p.skills[0], nearest ? nearest.pos : null);
  }

  public castSkill(skill: 'flame' | 'frost' | 'storm' | 'aegis') {
    const mapSlot = skill === 'flame' ? 14 : skill === 'frost' ? 13 : skill === 'storm' ? 11 : 18;
    this.triggerSkillSlot(mapSlot);
  }

  private findNearestHostileForPlayer(maxRange: number): DamageableTarget | null {
    const p = this.playerFighter;
    let best: DamageableTarget | null = null;
    let bestDist = maxRange;
    for (let i = 0; i < this._targetsCache.length; i++) {
      const t = this._targetsCache[i];
      if (t.dead || t.team === 'teamA') continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best;
  }

  private grantRewards(xpAmount: number, goldAmount: number) {
    this.xp += xpAmount;
    this.gold += goldAmount;
    const p = this.playerFighter;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.xpToNext = Math.round(this.xpToNext * 1.35);
      if (p) {
        this.applyPlayerBonusStats(p);
        this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 0.6, 6.5, 0.6);
      }
      this.audio.playVictoryFanfare();
    }
  }

  private handleLegacyEnemyKilled(enemy: EnemyEntity) {
    this.grantRewards(enemy.xpReward, enemy.goldReward);
    if (enemy.kind === 'boss') {
      this.victoryBannerTimer = 5.5;
      this.audio.playVictoryFanfare();
    }
    this.callbacks.onEnemyDefeated(enemy.kind, enemy.xpReward, enemy.goldReward, enemy.name);
  }

  private triggerShake(intensity: number, duration: number) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private emitFloatingNumber(
    worldPos: THREE.Vector3,
    amount: number | string,
    kind: FloatingDamage['kind'],
    yOffset = 2.0,
  ) {
    if (this.cameraMode === 'multistream') return;
    this._projVec.set(worldPos.x, worldPos.y + yOffset, worldPos.z).project(this.camera);
    if (this._projVec.z > 1) return;
    const x = ((this._projVec.x + 1) * 0.5) * this.mount.clientWidth;
    const y = ((-this._projVec.y + 1) * 0.5) * this.mount.clientHeight;
    this.callbacks.onFloatingDamage({
      id: this.dmgSeq++,
      x,
      y,
      amount,
      kind,
      createdAt: performance.now(),
    });
  }

  // =========================================================================
  // UNIFIED TARGET & DAMAGE DISPATCH
  // =========================================================================
  private allocPooledTarget(
    idx: number,
    id: string,
    name: string,
    team: FactionTeam,
    pos: THREE.Vector3,
    radius: number,
    hp: number,
    maxHp: number,
    dead: boolean,
    isStealthed: boolean,
    isBoss: boolean,
  ): DamageableTarget {
    let slot = this._targetPool[idx];
    if (!slot) {
      slot = { id, name, team, pos, radius, hp, maxHp, dead, isStealthed, isBoss };
      this._targetPool.push(slot);
    } else {
      slot.id = id;
      slot.name = name;
      slot.team = team;
      slot.pos = pos;
      slot.radius = radius;
      slot.hp = hp;
      slot.maxHp = maxHp;
      slot.dead = dead;
      slot.isStealthed = isStealthed;
      slot.isBoss = isBoss;
    }
    return slot;
  }

  private rebuildTargetsCache() {
    this._targetsCache.length = 0;
    let poolIdx = 0;

    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      this._targetsCache.push(
        this.allocPooledTarget(
          poolIdx++,
          f.id,
          f.charDef.name,
          f.team,
          f.pos,
          f.radius,
          f.hp,
          f.maxHp,
          f.dead,
          f.stealthTimer > 0,
          false,
        ),
      );
    }

    for (let i = 0; i < this.invasion.monsters.length; i++) {
      const m = this.invasion.monsters[i];
      if (m.state === 'falling') continue;
      this._targetsCache.push(
        this.allocPooledTarget(
          poolIdx++,
          m.id,
          m.name,
          'monster',
          m.pos,
          m.radius,
          m.hp,
          m.maxHp,
          m.state === 'dead',
          false,
          m.isBoss,
        ),
      );
    }

    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const e = this.enemies.enemies[i];
      this._targetsCache.push(
        this.allocPooledTarget(
          poolIdx++,
          e.id,
          e.name,
          'monster',
          e.pos,
          e.radius,
          e.hp,
          e.maxHp,
          e.state === 'dead',
          false,
          e.kind === 'boss',
        ),
      );
    }
  }

  private applyDamageToAnyTarget(
    targetId: string,
    rawAmount: number,
    knockDir: THREE.Vector3,
    knockForce: number,
    effect: SkillEffectType,
    isCrit: boolean,
    attackerFighter: FighterRuntime | null,
    attackerTeam: FactionTeam,
  ): boolean {
    const fighter = this.fighters.find((f) => f.id === targetId);
    if (fighter) {
      if (fighter.dead || fighter.invulnTimer > 0) return false;
      const armorScale = fighter.armorBreakTimer > 0 ? 1.0 : 100 / (100 + fighter.defense * 2.1);
      const shieldMult = fighter.shieldTimer > 0 ? 0.42 : 1.0;
      const dmg = Math.max(1, Math.round(rawAmount * armorScale * shieldMult));
      const immortalPlayer = fighter.isPlayer && this.playerImmortal;

      let triggeredImmortalSurge = false;
      if (immortalPlayer) {
        const minSafeHp = Math.max(1, Math.round(fighter.maxHp * 0.25));
        if (fighter.hp - dmg <= minSafeHp) {
          fighter.hp = fighter.maxHp;
          fighter.invulnTimer = 0.75;
          fighter.stunTimer = 0;
          fighter.dead = false;
          triggeredImmortalSurge = true;
          this.vfx.spawnShockwave(fighter.pos.x, fighter.pos.y, fighter.pos.z, 0xfacc15, 0.5, 4.8, 0.42);
        } else {
          fighter.hp = Math.max(minSafeHp, fighter.hp - dmg);
        }
      } else {
        fighter.hp = Math.max(0, fighter.hp - dmg);
      }

      fighter.hitFlashTimer = 0.16;
      fighter.hitStunTimer = Math.max(fighter.hitStunTimer, immortalPlayer ? 0.08 : 0.18);
      fighter.heatScore += isCrit ? 12 : 6;
      if (attackerFighter) attackerFighter.heatScore += isCrit ? 12 : 5;
      const pushScale = immortalPlayer ? 0.45 : 1.0;
      fighter.vel.x += knockDir.x * knockForce * pushScale;
      fighter.vel.z += knockDir.z * knockForce * pushScale;

      if (fighter.shieldTimer > 0 || fighter.counterTimer > 0) {
        fighter.rig.triggerShieldImpact();
      }

      if (Math.random() < 0.18) {
        this.triggerBanterWithVoice(fighter, knockForce >= 7.5 ? 'knockback' : 'hit', 2);
      }

      if (effect === 'stun') fighter.stunTimer = Math.max(fighter.stunTimer, 1.5);
      if (effect === 'timeFreeze') fighter.stunTimer = Math.max(fighter.stunTimer, 2.8);
      if (effect === 'slow') fighter.slowTimer = Math.max(fighter.slowTimer, 3.2);
      if (effect === 'armorBreak') fighter.armorBreakTimer = Math.max(fighter.armorBreakTimer, 4.5);
      if (immortalPlayer) {
        fighter.stunTimer = Math.min(fighter.stunTimer, 0.35);
      }
      if (effect === 'reverseGravity') {
        fighter.velY = immortalPlayer ? 10.5 : 17.5;
        fighter.grounded = false;
      } else if (effect === 'airborne' && fighter.grounded) {
        fighter.velY = 8.5;
      }

      if (fighter.counterTimer > 0 && attackerFighter && !attackerFighter.dead) {
        const refl = Math.round(dmg * 0.7);
        attackerFighter.hp = Math.max(1, attackerFighter.hp - refl);
        this.vfx.spawnShockwave(fighter.pos.x, fighter.pos.y, fighter.pos.z, 0x38bdf8, 0.4, 3.6, 0.35);
      }

      if (fighter.isPlayer || attackerFighter?.isPlayer || fighter.id === this.focusedFighterId) {
        if (triggeredImmortalSurge) {
          this.emitFloatingNumber(fighter.pos, 'BẤT TỬ!', 'heal', 2.6);
        } else {
          this.emitFloatingNumber(
            fighter.pos,
            fighter.isPlayer ? `-${dmg}` : dmg,
            fighter.isPlayer ? 'playerHit' : isCrit ? 'crit' : 'normal',
            2.2,
          );
        }
        if (fighter.isPlayer || attackerFighter?.isPlayer) {
          this.audio.playHit(isCrit);
          if (fighter.isPlayer) this.triggerShake(0.16, 0.14);
        }
      }

      if (fighter.hp <= 0 && !immortalPlayer) {
        fighter.dead = true;
        fighter.respawnTimer = 5.5;
        fighter.pendingSkill = null;
        fighter.animState = 'death';
        this.vfx.spawnShockwave(fighter.pos.x, fighter.pos.y, fighter.pos.z, 0xf43f5e, 0.4, 4.6, 0.45);
        if (attackerFighter) {
          attackerFighter.kills += 1;
          attackerFighter.heatScore += 28;
          this.triggerBanterWithVoice(attackerFighter, 'kill', 4, true);
          if (attackerFighter.isPlayer) {
            this.grantRewards(70, 50);
          }
        }
      }
      return true;
    }

    const invM = this.invasion.monsters.find((m) => m.id === targetId);
    if (invM) {
      const res = this.invasion.damageMonster(invM, rawAmount, knockDir, knockForce, effect, isCrit);
      if (attackerFighter) attackerFighter.heatScore += isCrit ? 10 : 5;
      if (res.dealt > 0 && (attackerFighter?.isPlayer || attackerTeam === 'teamA')) {
        this.emitFloatingNumber(invM.pos, res.dealt, isCrit ? 'crit' : 'normal', invM.isBoss ? 3.4 : 2.1);
        if (attackerFighter?.isPlayer) this.audio.playHit(isCrit);
      }
      if (res.killed) {
        if (attackerFighter) this.banter.trySpeak(attackerFighter, 'kill', this.clock.elapsedTime);
        if (attackerFighter?.isPlayer || attackerTeam === 'teamA') {
          this.grantRewards(invM.xpReward, invM.goldReward);
          this.callbacks.onEnemyDefeated(invM.isBoss ? 'boss' : 'golem', invM.xpReward, invM.goldReward, invM.name);
        }
      }
      return res.dealt > 0;
    }

    const legacy = this.enemies.enemies.find((e) => e.id === targetId);
    if (legacy) {
      const res = this.enemies.damageEnemy(legacy, rawAmount, knockDir, isCrit);
      if (attackerFighter) attackerFighter.heatScore += isCrit ? 11 : 5;
      if (res.dealt > 0 && attackerFighter?.isPlayer) {
        this.emitFloatingNumber(legacy.pos, res.dealt, isCrit ? 'crit' : 'normal', legacy.kind === 'boss' ? 3.8 : 2.1);
        this.audio.playHit(isCrit);
      }
      if (res.killed) {
        this.handleLegacyEnemyKilled(legacy);
      }
      return res.dealt > 0;
    }

    return false;
  }

  // =========================================================================
  // COMBAT CAMERA DIRECTOR & 10-STREAM VIEWPORT RENDERER
  // =========================================================================
  private computeFighterHeat(f: FighterRuntime): number {
    if (f.dead) return -1;
    let nearbyHostiles = 0;
    for (let i = 0; i < this.fighters.length; i++) {
      const o = this.fighters[i];
      if (o.dead || o.team === f.team) continue;
      if (Math.hypot(o.pos.x - f.pos.x, o.pos.z - f.pos.z) < 22) nearbyHostiles++;
    }
    const skillBoost = f.pendingSkill ? (f.pendingSkill.category === 'ultimate' ? 28 : 12) : 0;
    const berserkBoost = f.berserkTimer > 0 ? 25 : 0;
    return f.heatScore + nearbyHostiles * 9 + skillBoost + berserkBoost;
  }

  private getFocusedFighter(): FighterRuntime {
    const found = this.fighters.find((f) => f.id === this.focusedFighterId);
    if (found && !found.dead) return found;
    return this.playerFighter;
  }

  private updateCameraDirector(dt: number, elapsed: number) {
    // 1. Auto-Hotspot Director: periodically jumps to fiercest battle across the 7,000m world
    if (this.cameraMode === 'hotspot') {
      this.hotspotSwitchTimer -= dt;
      this.hotspotEvalTimer -= dt;

      if (this.hotspotEvalTimer <= 0) {
        this.hotspotEvalTimer = 0.35;
        let hottest: FighterRuntime | null = null;
        let maxHeat = -Infinity;
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          const h = this.computeFighterHeat(f);
          if (h > maxHeat) {
            maxHeat = h;
            hottest = f;
          }
        }
        const cur = this.getFocusedFighter();
        const curHeat = this.computeFighterHeat(cur);
        if (
          hottest &&
          (this.hotspotSwitchTimer <= 0 || (hottest.id !== cur.id && maxHeat > curHeat + 26))
        ) {
          this.focusedFighterId = hottest.id;
          this.hotspotSwitchTimer = 5.2;
        }
      }
    }

    // 2. Single-Screen Camera Positioning (10 Cinematic Angles + Terrain/Obstacle Clamping)
    if (this.cameraMode !== 'multistream') {
      if (this.streamSlotsCache.length > 0) this.streamSlotsCache = [];
      const focus = this.cameraMode === 'manual' ? this.playerFighter : this.getFocusedFighter();
      if (!focus) return;

      const activeAngle: CameraAnglePreset =
        this.transientCamTimer > 0 && this.transientCamAngle ? this.transientCamAngle : this.baseCameraAngle;
      const angleCfg = CAMERA_ANGLE_CFG[activeAngle];

      const lookY = focus.pos.y + angleCfg.lookYOffset;
      // Fast catch-up snap on teleports / Space Portals / high-speed dashes so the hero never leaves frame
      const lookGapSq =
        (this.camLookTarget.x - focus.pos.x) ** 2 +
        (this.camLookTarget.y - lookY) ** 2 +
        (this.camLookTarget.z - focus.pos.z) ** 2;
      if (lookGapSq > 144) {
        this.camLookTarget.lerp(this._desiredCam.set(focus.pos.x, lookY, focus.pos.z), 0.85);
      } else {
        const dampRate = this.cameraMode === 'manual' || focus.isPlayer ? 24 : 14;
        this.camLookTarget.x = THREE.MathUtils.damp(this.camLookTarget.x, focus.pos.x, dampRate, dt);
        this.camLookTarget.y = THREE.MathUtils.damp(this.camLookTarget.y, lookY, dampRate, dt);
        this.camLookTarget.z = THREE.MathUtils.damp(this.camLookTarget.z, focus.pos.z, dampRate, dt);
      }

      let useYaw = this.camYaw;
      let usePitch = this.camPitch;
      let useDist = this.camDist;
      let targetFov = angleCfg.fov;

      if (this.cameraMode !== 'manual') {
        const preset = focus.charDef.camPreset;
        useYaw = focus.yaw + preset.yawOffset + angleCfg.yawOffset + elapsed * (preset.orbitSpeed + angleCfg.orbitSpeed);
        usePitch = activeAngle === 'thirdPerson' ? preset.pitch : angleCfg.pitch;
        useDist = activeAngle === 'thirdPerson' ? Math.min(preset.dist, 10.5) : angleCfg.dist;
        targetFov = activeAngle === 'thirdPerson' ? preset.fov : angleCfg.fov;
      } else if (activeAngle !== 'thirdPerson') {
        useYaw = this.camYaw + angleCfg.yawOffset + elapsed * angleCfg.orbitSpeed;
        usePitch = angleCfg.pitch;
        useDist = angleCfg.dist;
      }

      if (focus.slideTimer > 0 || focus.flyTimer > 0 || focus.animState === 'dodge') {
        targetFov += 4.5;
      }

      if (Math.abs(this.camera.fov - targetFov) > 0.25) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
        this.camera.updateProjectionMatrix();
      }

      const horizDist = Math.cos(usePitch) * useDist;
      const vertDist = Math.sin(usePitch) * useDist;
      this._desiredCam.set(
        this.camLookTarget.x + Math.sin(useYaw) * horizDist,
        this.camLookTarget.y + vertDist,
        this.camLookTarget.z + Math.cos(useYaw) * horizDist,
      );

      // Terrain & Solid Obstacle Camera Collision Clamping along ray
      for (let s = 1; s <= 3; s++) {
        const frac = s / 3;
        const sx = THREE.MathUtils.lerp(this.camLookTarget.x, this._desiredCam.x, frac);
        const sz = THREE.MathUtils.lerp(this.camLookTarget.z, this._desiredCam.z, frac);
        const floorY = this.terrain.getHeightAt(sx, sz) + 1.25;
        if (s === 3 && this._desiredCam.y < floorY) {
          this._desiredCam.y = floorY;
        }
      }
      for (let i = 0; i < this.environment.obstacles.length; i++) {
        const ob = this.environment.obstacles[i];
        const dx = this._desiredCam.x - ob.x;
        const dz = this._desiredCam.z - ob.z;
        const minR = ob.radius + 0.9;
        const dSq = dx * dx + dz * dz;
        if (dSq < minR * minR && dSq > 0.001 && this._desiredCam.y < this.terrain.getHeightAt(ob.x, ob.z) + ob.height) {
          const d = Math.sqrt(dSq);
          this._desiredCam.x = ob.x + (dx / d) * minR;
          this._desiredCam.z = ob.z + (dz / d) * minR;
        }
      }

      if (this.camCurrentPos.distanceToSquared(this._desiredCam) > 225) {
        this.camCurrentPos.lerp(this._desiredCam, 0.8);
      } else {
        const posRate = this.cameraMode === 'manual' || focus.isPlayer ? 20 : 12;
        this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, this._desiredCam.x, posRate, dt);
        this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, this._desiredCam.y, posRate, dt);
        this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, this._desiredCam.z, posRate, dt);
      }

      this.camera.position.copy(this.camCurrentPos);
      if (this.shakeTimer > 0) {
        this.shakeTimer -= dt;
        this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      } else {
        this.shakeIntensity = 0;
      }
      this.camera.lookAt(this.camLookTarget);
      this.pipeline.lighting.updateSunTarget(this.camLookTarget.x, this.camLookTarget.z);
    } else {
      // 3. 10-Stream Mode: pick Player + 9 hottest active fighters across the 5 warzones
      const scored = this.fighters
        .filter((f) => !f.isPlayer)
        .map((f) => ({ f, heat: this.computeFighterHeat(f) }))
        .sort((a, b) => b.heat - a.heat);

      const top10: FighterRuntime[] = [this.playerFighter];
      for (let i = 0; i < scored.length && top10.length < STREAM_COUNT; i++) {
        top10.push(scored[i].f);
      }

      const w = Math.max(1, this.mount.clientWidth);
      const h = Math.max(1, this.mount.clientHeight);
      const cellW = Math.floor(w / 5);
      const cellH = Math.floor(h / 2);

      this._multiViews.length = 0;
      this.streamSlotsCache = [];

      for (let i = 0; i < STREAM_COUNT; i++) {
        const fighter = top10[i % top10.length];
        const col = i % 5;
        const row = Math.floor(i / 5);
        const vx = col * cellW;
        const vw = col === 4 ? w - vx : cellW;
        // WebGL viewport origin is bottom-left; HTML grid row 0 is top!
        const vy = row === 0 ? cellH : 0;
        const vh = row === 0 ? h - cellH : cellH;

        const cam = this.streamCameras[i];
        const preset = fighter.charDef.camPreset;
        const aspect = vw / Math.max(1, vh);
        if (Math.abs(cam.aspect - aspect) > 0.01 || Math.abs(cam.fov - preset.fov) > 0.5) {
          cam.aspect = aspect;
          cam.fov = preset.fov;
          cam.updateProjectionMatrix();
        }

        const yaw = fighter.yaw + preset.yawOffset + elapsed * preset.orbitSpeed;
        const horiz = Math.cos(preset.pitch) * preset.dist;
        const vert = Math.sin(preset.pitch) * preset.dist;
        const cx = fighter.pos.x + Math.sin(yaw) * horiz;
        const cz = fighter.pos.z + Math.cos(yaw) * horiz;
        const minY = this.terrain.getHeightAt(cx, cz) + 1.2;
        const cy = Math.max(fighter.pos.y + 1.6 + vert, minY);

        cam.position.set(cx, cy, cz);
        cam.lookAt(fighter.pos.x, fighter.pos.y + 1.5, fighter.pos.z);

        this._multiViews.push({ camera: cam, x: vx, y: vy, width: vw, height: vh });
        this.streamSlotsCache.push({
          index: i + 1,
          fighterId: fighter.id,
          name: fighter.charDef.name,
          charClass: fighter.charDef.charClass,
          team: fighter.team,
          hpPct: Math.max(0, Math.round((fighter.hp / fighter.maxHp) * 100)),
          activeSkill: fighter.activeSkillName,
          heat: Math.round(this.computeFighterHeat(fighter)),
        });
      }

      // Anchor shadow map near primary focus
      this.pipeline.lighting.updateSunTarget(this.playerFighter.pos.x, this.playerFighter.pos.z);
    }
  }

  // =========================================================================
  // MAIN GAME LOOP (Software-WebGL Safe + Zero-GC)
  // =========================================================================
  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const elapsed = this.clock.elapsedTime;

      if (this.slowMoCooldown > 0) this.slowMoCooldown = Math.max(0, this.slowMoCooldown - dt);
      if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      if (this.transientCamTimer > 0) {
        this.transientCamTimer = Math.max(0, this.transientCamTimer - dt);
        if (this.transientCamTimer <= 0) this.transientCamAngle = null;
      }
      if (this.activeSkillBannerTimer > 0) {
        this.activeSkillBannerTimer = Math.max(0, this.activeSkillBannerTimer - dt);
        if (this.activeSkillBannerTimer <= 0) this.activeSkillBanner = null;
      }

      const timeScale = this.slowMoTimer > 0 ? 0.38 : 1.0;
      this.stepSimulation(dt * timeScale, dt, elapsed);

      if (this.cameraMode === 'multistream') {
        this.pipeline.renderMultiStreamViews(this.scene, this._multiViews);
      } else {
        this.pipeline.renderFrame(this.scene, this.camera);
      }

      this.fpsSamples++;
      this.fpsAccum += rawDt;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
        this.fpsSamples = 0;
        this.fpsAccum = 0;
      }

      if (this.pipeline.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.pipeline.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.pipeline.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (sync && state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number, realDt: number, elapsed: number) {
    this.materials.windShaderUniforms.uTime.value = elapsed;
    this.terrain.waterUniforms.uTime.value = elapsed;
    this.pipeline.lighting.skyUniforms.uTime.value = elapsed;
    this.environment.update(elapsed);

    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.comboResetTimer > 0) this.comboResetTimer -= dt;
    if (this.victoryBannerTimer > 0) this.victoryBannerTimer -= dt;

    const p = this.playerFighter;
    if (p && this.playerImmortal && p.dead) {
      p.dead = false;
      p.hp = p.maxHp;
      p.stunTimer = 0;
      if (p.animState === 'death') p.animState = 'idle';
    }
    if (p && !p.dead) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 18 * dt);
    }

    this.rebuildTargetsCache();

    // Step Player Manual Input OR Auto Battle AI
    if (p) {
      if (this.autoBattle) {
        this.ai.updateFighterAI(
          p,
          dt,
          elapsed,
          this._targetsCache,
          this.combat,
          this.currentMap.arenaRadius,
          this.environment.obstacles,
          (tId, dmg, kDir, kForce, eff, crit, atk) =>
            this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team),
        );
      } else {
        this.stepManualPlayer(p, dt, elapsed);
      }

      const swingActive =
        p.animState === 'attack1' ||
        p.animState === 'attack2' ||
        p.animState === 'attack3' ||
        p.animState === 'skill';
      p.rig.getWeaponBaseWorld(this._basePos);
      p.rig.getWeaponTipWorld(this._tipPos);
      this.vfx.pushTrailSample(
        this._basePos,
        this._tipPos,
        swingActive,
        parseInt(p.charDef.auraColor.replace('#', ''), 16) || 0x38bdf8,
      );
    }

    // Step 29 AI Hero Commanders across 5 warzones + Respawn dead AIs
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.isPlayer) continue;
      if (f.dead) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          f.dead = false;
          f.hp = f.maxHp;
          f.mp = f.maxMp;
          f.pos.copy(f.spawnPos);
          f.vel.set(0, 0, 0);
          f.animState = 'idle';
          f.aiState = 'SEARCH_TARGET';
          this.vfx.spawnShockwave(
            f.pos.x,
            f.pos.y,
            f.pos.z,
            f.team === 'teamA' ? 0x38bdf8 : 0xf43f5e,
            0.4,
            3.8,
            0.4,
          );
        }
      }
      this.ai.updateFighterAI(
        f,
        dt,
        elapsed,
        this._targetsCache,
        this.combat,
        this.currentMap.arenaRadius,
        this.environment.obstacles,
        (tId, dmg, kDir, kForce, eff, crit, atk) =>
          this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team),
      );
    }

    // Step 120 Instanced Continental Legion Soldiers
    this.legion.update(dt, elapsed);

    // Step Spirit Beast Summons
    this.combat.updateSummons(dt, this._targetsCache, (tId, dmg, kDir, kForce, eff, crit, ownerId, team) => {
      const owner = this.fighters.find((f) => f.id === ownerId) || null;
      this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, owner, team);
    });

    // Step Sky-Drop Monster Invasion Waves
    this.invasion.update(dt, elapsed, this._targetsCache, this.currentMap.arenaRadius, {
      onDamageTarget: (tId, dmg, kDir, kForce, eff, crit, _name, team) =>
        this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, null, team),
      onMonsterKilled: () => {},
      onPlaySfx: (k) => this.dispatchSfx(k),
      onLandImpact: (x, _y, z, isBoss) => {
        if (isBoss) {
          this.triggerShake(0.32, 0.25);
          this.audio.playBossRoar();
        } else if (p && Math.hypot(p.pos.x - x, p.pos.z - z) < 34) {
          this.audio.playHit(false);
        }
      },
    });

    // Step Legacy Roaming Enemies & Boss Ignis Rex
    if (p) {
      this.enemies.update(dt, elapsed, p.pos, !p.dead, {
        onDamagePlayer: (amount, knockDir) =>
          this.applyDamageToAnyTarget(p.id, amount, knockDir, 4.5, 'none', false, null, 'monster'),
        onEnemyKilled: (enemy) => this.handleLegacyEnemyKilled(enemy),
        onPlaySfx: (kind) => this.dispatchSfx(kind),
      });
    }

    // Unified Projectile Collision Check
    for (let i = 0; i < this.vfx.projectiles.length; i++) {
      const pr = this.vfx.projectiles[i];
      if (!pr.active) continue;
      for (let t = 0; t < this._targetsCache.length; t++) {
        const tg = this._targetsCache[t];
        if (tg.dead || tg.team === pr.team) continue;
        const dx = pr.mesh.position.x - tg.pos.x;
        const dy = pr.mesh.position.y - (tg.pos.y + 1.2);
        const dz = pr.mesh.position.z - tg.pos.z;
        const hitR = pr.radius + tg.radius;
        if (dx * dx + dy * dy + dz * dz < hitR * hitR) {
          pr.active = false;
          pr.mesh.visible = false;
          this._knockVec.set(dx, 0, dz).normalize();
          const attacker = this.fighters.find((f) => f.id === pr.ownerId) || null;
          this.applyDamageToAnyTarget(tg.id, pr.damage, this._knockVec, pr.knockback, 'none', false, attacker, pr.team);
          break;
        }
      }
    }

    this.vfx.update(dt, this.camera.position, elapsed);

    const camFocus = this.cameraMode === 'manual' ? p : this.getFocusedFighter();
    if (camFocus) {
      this.pipeline.lighting.updateAtmosphere(
        realDt,
        elapsed,
        camFocus.pos.x,
        camFocus.pos.y,
        camFocus.pos.z,
        () => this.audio.playEffect('thunder'),
      );
    }

    // Update Camera Director (Manual / Hotspot / Per-Character / 10-Stream + 10 Angles)
    this.updateCameraDirector(realDt, elapsed);

    // Throttled React HUD & Projected Speech Bubbles (~8 Hz for smooth FPS)
    this.hudSyncTimer += realDt;
    if (this.hudSyncTimer >= 0.12 && p) {
      this.hudSyncTimer = 0;

      const bubbles = this.banter.updateAndProject(
        0.12,
        this.camera,
        this.mount.clientWidth,
        this.mount.clientHeight,
        this.cameraMode === 'multistream',
      );
      this.callbacks.onSpeechBubbles?.(bubbles);

      const focus = this.cameraMode === 'manual' ? p : this.getFocusedFighter();
      const boss = this.enemies.enemies.find((e) => e.kind === 'boss');
      const bossDist = boss ? Math.hypot(boss.pos.x - focus.pos.x, boss.pos.z - focus.pos.z) : 999;
      const biome = this.terrain.getBiomeAt(focus.pos.x, focus.pos.z);

      let aliveTeamA = 0;
      let aliveTeamB = 0;
      for (let i = 0; i < this.fighters.length; i++) {
        if (this.fighters[i].dead) continue;
        if (this.fighters[i].team === 'teamA') aliveTeamA++;
        else aliveTeamB++;
      }

      const activeGroupCfg = SKILL_GROUPS.find((g) => g.key === this.activeSkillGroup) || SKILL_GROUPS[0];
      const quickSkills: QuickSkillSnapshot[] = activeGroupCfg.slots.map((slot) => {
        const sk = p.skills[slot - 1];
        return {
          slot,
          name: sk.archetypeName,
          cd: p.cooldowns[slot - 1],
          maxCd: sk.cooldown,
          mpCost: sk.mpCost,
          group: sk.group,
          vfxType: sk.vfxType,
        };
      });

      const legacyCooldowns: SkillCooldowns = {
        flame: p.cooldowns[13],
        frost: p.cooldowns[12],
        storm: p.cooldowns[10],
        aegis: p.cooldowns[17],
        dodge: this.dodgeCooldown,
      };

      let targetFrame: TargetFrameInfo | null = null;
      const locked = focus.targetId
        ? this._targetsCache.find((t) => t.id === focus.targetId && !t.dead && t.team !== focus.team)
        : null;
      const lockedOrNearest = locked || this.findNearestHostileForPlayer(30);
      if (lockedOrNearest) {
        const fighterMatch = this.fighters.find((f) => f.id === lockedOrNearest.id);
        targetFrame = {
          name: lockedOrNearest.name,
          subtitle: fighterMatch
            ? `${fighterMatch.charDef.charClass} · Đối Thủ`
            : lockedOrNearest.isBoss
              ? 'Boss Huyền Thoại'
              : 'Quái Vật Xâm Lăng',
          hp: Math.round(lockedOrNearest.hp),
          maxHp: lockedOrNearest.maxHp,
          kind: lockedOrNearest.isBoss ? 'boss' : fighterMatch ? 'rival' : 'monster',
        };
      }

      const radarDots: RadarDot[] = [];
      for (let i = 0; i < this.fighters.length; i++) {
        const f = this.fighters[i];
        if (f.dead || f.isPlayer) continue;
        radarDots.push({ x: f.pos.x, z: f.pos.z, kind: f.team === 'teamA' ? 'ally' : 'rival' });
      }
      for (let i = 0; i < this.invasion.monsters.length; i++) {
        const m = this.invasion.monsters[i];
        if (m.state === 'dead') continue;
        radarDots.push({ x: m.pos.x, z: m.pos.z, kind: m.isBoss ? 'boss' : 'monster' });
      }
      for (let i = 0; i < this.enemies.enemies.length; i++) {
        const e = this.enemies.enemies[i];
        if (e.state === 'dead') continue;
        radarDots.push({ x: e.pos.x, z: e.pos.z, kind: e.kind === 'boss' ? 'boss' : 'monster' });
      }

      const activeAngle: CameraAnglePreset =
        this.transientCamTimer > 0 && this.transientCamAngle ? this.transientCamAngle : this.baseCameraAngle;

      this.callbacks.onHudUpdate({
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        mp: Math.round(p.mp),
        maxMp: p.maxMp,
        stamina: Math.round(this.stamina),
        maxStamina: this.maxStamina,
        level: this.level,
        xp: this.xp,
        xpToNext: this.xpToNext,
        gold: this.gold,
        attackPower: p.berserkTimer > 0 ? Math.round(p.attackPower * 1.35) : p.attackPower,
        biome,
        biomeLabel: this.terrain.getBiomeLabel(biome),
        fps: this.currentFps,
        drawCalls: this.pipeline.renderer.info.render.calls,
        triangles: this.pipeline.renderer.info.render.triangles,
        isSoftwareGl: this.pipeline.isSoftwareGl,
        comboStep: this.comboStep,
        cooldowns: legacyCooldowns,
        characterId: p.charDef.id,
        characterName: p.charDef.name,
        characterClass: p.charDef.charClass,
        weaponLabel: p.charDef.weapon,
        autoBattle: this.autoBattle,
        aiState: this.autoBattle ? p.aiState : p.dead ? 'DEFEAT' : p.pendingSkill ? 'CAST_SKILL' : 'MANUAL',
        activeSkillName: p.activeSkillName,
        aliveTeamA,
        aliveTeamB,
        invasionWave: this.invasion.wave,
        aliveMonsters: this.invasion.getActiveCount(),
        mapId: this.currentMap.id,
        mapName: this.currentMap.name,
        quickSkills,
        activeSkillGroup: this.activeSkillGroup,
        activeSkillBanner: this.activeSkillBanner,
        totalSkillsPerHero: p.skills.length,
        hpScalePercent: 520,
        regenPerSec: Math.round(p.charDef.regenRate),
        berserkOrbs: p.berserkOrbs,
        berserkActive: p.berserkTimer > 0,
        berserkRemaining: Math.ceil(p.berserkTimer),
        targetFrame,
        radarDots,
        camYaw: this.camYaw,
        cameraMode: this.cameraMode,
        cameraAngle: activeAngle,
        weather: this.pipeline.lighting.getWeather(),
        slowMoActive: this.slowMoTimer > 0,
        voiceLineText: this.voiceLineText,
        camFocusName: focus.charDef.name,
        camAngleLabel:
          this.cameraMode === 'manual'
            ? CAMERA_ANGLE_CFG[activeAngle].label
            : `${focus.charDef.camPreset.label} · ${CAMERA_ANGLE_CFG[activeAngle].label}`,
        camHotspotHeat: Math.round(this.computeFighterHeat(focus)),
        activeFighterCount: this.fighters.length,
        legionSoldierCount: this.legion.units.length,
        streamSlots: this.streamSlotsCache,
        boss: {
          active: Boolean(boss && boss.state !== 'dead' && bossDist < 85),
          name: boss ? boss.name : 'Ignis Rex',
          title: boss?.phase === 2 ? 'Giai Đoạn II · Cuồng Nộ' : 'Giai Đoạn I · Hắc Diện Vương',
          hp: boss ? Math.round(boss.hp) : 0,
          maxHp: boss ? boss.maxHp : 12500,
          phase: boss ? boss.phase : 1,
          defeated: boss ? boss.state === 'dead' : false,
        },
        playerPos: {
          x: Math.round(focus.pos.x),
          y: Math.round(focus.pos.y),
          z: Math.round(focus.pos.z),
        },
        playerImmortal: this.playerImmortal,
        dead: p.dead,
        victoryBanner: this.victoryBannerTimer > 0,
      });
    }
  }

  private stepManualPlayer(p: FighterRuntime, dt: number, elapsed: number) {
    const fwdIn =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
    const sideIn =
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);

    this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    this._moveDir.set(0, 0, 0).addScaledVector(this._forward, fwdIn).addScaledVector(this._right, sideIn);

    const hasInput = this._moveDir.lengthSq() > 0.001;
    if (hasInput) this._moveDir.normalize();

    let moveNorm = hasInput ? 1 : 0;

    if (p.dead) {
      p.animState = 'death';
      moveNorm = 0;
    } else if (p.stunTimer > 0) {
      p.animState = 'stun';
      p.animTimer += dt;
    } else if (p.animState === 'dodge') {
      p.animTimer += dt;
      p.pos.x += p.dodgeDir.x * 18.5 * dt;
      p.pos.z += p.dodgeDir.z * 18.5 * dt;
      if (p.animTimer >= 0.36) p.animState = 'idle';
    } else if (p.pendingSkill) {
      p.castTimer += dt;
      p.animTimer += dt;
      if (p.castTimer < 0.14 && p.pendingSkill.category === 'melee') {
        p.pos.x += Math.sin(p.yaw) * 4.0 * dt;
        p.pos.z += Math.cos(p.yaw) * 4.0 * dt;
      }
      if (!p.castHitFired && p.castTimer >= p.pendingSkill.castTime) {
        p.castHitFired = true;
        this.combat.executeSkillImpact(p, p.pendingSkill, this._targetsCache, (tId, dmg, kDir, kForce, eff, crit, atk) =>
          this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team),
        );
      }
      if (p.castTimer >= p.pendingSkill.castTime + 0.24) {
        p.pendingSkill = null;
        p.animState = 'idle';
      }
    } else {
      if (hasInput) {
        const spd = p.moveSpeed * (p.slowTimer > 0 ? 0.55 : 1.0) * (p.berserkTimer > 0 ? 1.22 : 1.0);
        p.pos.x += this._moveDir.x * spd * dt;
        p.pos.z += this._moveDir.z * spd * dt;
        const targetYaw = Math.atan2(this._moveDir.x, this._moveDir.z);
        let diff = targetYaw - p.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.yaw += diff * Math.min(1, 14 * dt);
      }
      if (!p.grounded) p.animState = 'jump';
      else if (hasInput) p.animState = 'run';
      else p.animState = 'idle';
      p.animTimer += dt;
    }

    this.combat.stepFighterPhysics(p, dt, elapsed, this.currentMap.arenaRadius, this.environment.obstacles, moveNorm);
    if (p.grounded) this.coyoteTimer = 0.14;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.pipeline.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.fighters.forEach((f) => f.rig.dispose());
    this.combat.dispose();
    this.legion.dispose();
    this.invasion.dispose();
    this.enemies.dispose();
    this.vfx.dispose();
    this.environment.dispose();
    this.terrain.dispose();
    this.materials.dispose();
    disposeProceduralTextures(this.textures);
    this.audio.dispose();
    this.voice.dispose();
    this.pipeline.dispose();
  }
}
