import * as THREE from 'three';
import {
  CameraAnglePreset,
  CameraMode,
  FloatingDamage,
  GraphicsQuality,
  HeroAppearance,
  HudSnapshot,
  OverheadRankTag,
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
import { resolveWeaponFamily } from './AudioDirector';
import { AudioSettings } from './AudioTypes';
import { BanterSystem, BanterTrigger } from './BanterSystem';
import {
  BattleDialogueDirector,
  DialogueGender,
  DialogueSubtitleItem,
  DialogueTriggerEvent,
} from './BattleDialogueDirector';
import { BattleDirector } from './BattleDirector';
import { BenchmarkEngine, BenchmarkResult, BenchmarkScenarioId } from './BenchmarkEngine';
import type { BossHitZone, BossWorldHitboxes } from './BossRig';
import {
  CHARACTER_BY_ID,
  CHARACTER_DATABASE,
  CharacterDefinition,
} from './CharacterDatabase';
import { createHeroRig, FighterAppearance } from './characterRig';
import { getClassCounterMultiplier } from './ClassDatabase';
import {
  CombatMoveId,
  getCombatCancelWindow,
  getWeaponCombatProfile,
} from './CombatLocomotion';
import { applyHitPhysics, mapSkillElementToPhysics, resetRagdollState, resolveFighterCollisions } from './CombatPhysics';
import {
  CombatSystem,
  DamageableTarget,
  FactionTeam,
  FighterRuntime,
  TacticalRole,
} from './CombatSystem';
import { CommentatorLine, CommentatorSettings, CommentatorSystem } from './CommentatorSystem';
import { CrowdInstancer } from './CrowdInstancer';
import { EnemyEntity, EnemyManager, getEnemyHeadHeight } from './enemies';
import { getWeaponById, OUTFIT_CATALOG, WEAPON_CATALOG } from './EquipmentDatabase';
import { EVOLUTION_TIERS, EvolutionTier, getEvolutionTier } from './EvolutionDatabase';
import { createWorldEnvironment, WorldEnvironment } from './environment';
import { HeroImpostorBatch } from './HeroImpostorBatch';
import { InteractiveBattlefield } from './InteractiveBattlefield';
import { LegionSystem } from './LegionSystem';
import { BattlefieldMapConfig, BattlefieldMapId, getMapConfig, WARZONE_CENTERS } from './MapManager';
import { createMaterialLibrary, MaterialLibrary } from './materials';
import { InvasionMonster, MonsterInvasionManager } from './MonsterInvasion';
import { MountKind, MountSystem } from './MountSystem';
import { OverheadHpBarBatch } from './OverheadHpBarBatch';
import {
  DEFAULT_MOVEMENT_KEYBINDS,
  MovementActionKey,
  MovementArchetypeId,
  MovementCategoryId,
  MovementKeybinds,
  readGamepadMovementInput,
} from './MovementCore';
import {
  MovementEngine,
  MovementStepInput,
  MovementTargetHint,
  SUPERMAN_10_SKILLS,
  SupermanSkillId,
} from './MovementEngine';
import { createRenderPipeline, MultiStreamView, RenderPipeline } from './renderer';
import {
  hydrateRpgSaveFromIndexedDb,
  loadRpgSaveState,
  persistRpgSaveState,
  PlayerRpgSaveState,
} from './SaveSystem';
import { SCENARIO_BY_ID } from './ScenarioDatabase';
import { SkillSoundSignature } from './SkillAudioEngine';
import { SkillRegistry } from './SkillCore';
import { SKILL_GROUPS, SkillEffectType } from './SkillDatabase';
import {
  STORY_MISSION_BY_ID,
  STORY_MISSIONS_200,
  StoryMissionDefinition,
} from './StoryMissionDatabase';
import { SkillVFXManager } from './SkillVFXManager';
import { SpatialHashGrid } from './SpatialHashGrid';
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
import { ENGINE_TUNING_100 } from './UpgradeCatalog100';
import { runVerificationSuite, VerificationSuiteReport } from './VerificationSuite';
import { VfxSystem } from './vfx';
import {
  AvSyncProbeReport,
  OfflineAudioCue,
  OfflineHudFloatingCallout,
  OfflineHudFrameData,
  VideoExportConfig,
  VideoExportEngine,
  VideoExportStatus,
} from './VideoExportEngine';
import type { OfflineTtsConfig, TtsSynthesisResult } from './OfflineTtsMixer';
import { VoiceSystem } from './VoiceSystem';
import { WeaponManager } from './WeaponManager';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFloatingDamage: (dmg: FloatingDamage) => void;
  onSpeechBubbles?: (bubbles: SpeechBubble[]) => void;
  onEnemyDefeated: (kind: EnemyEntity['kind'], xp: number, gold: number, name: string) => void;
  onToast?: (message: string) => void;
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
  thirdPerson: { label: 'Vai Nhân Vật (TPS)', yawOffset: 0, pitch: 0.30, dist: 9.8, fov: 54, orbitSpeed: 0.0, lookYOffset: 1.55 },
  wide: { label: 'Toàn Cảnh Sử Thi', yawOffset: 0.25, pitch: 0.46, dist: 20.0, fov: 58, orbitSpeed: 0.08, lookYOffset: 1.8 },
  closeup: { label: 'Cận Cảnh Anh Hùng', yawOffset: -0.38, pitch: 0.24, dist: 6.8, fov: 49, orbitSpeed: 0.07, lookYOffset: 1.7 },
  lowAngle: { label: 'Góc Thấp Điện Ảnh', yawOffset: 0.45, pitch: 0.19, dist: 8.8, fov: 55, orbitSpeed: 0.08, lookYOffset: 1.75 },
  highAngle: { label: 'Chiến Thuật Trên Cao', yawOffset: 0.0, pitch: 0.84, dist: 22.0, fov: 55, orbitSpeed: 0.05, lookYOffset: 1.2 },
  orbit: { label: 'Xoay Quỹ Đạo 360°', yawOffset: 0.0, pitch: 0.33, dist: 11.8, fov: 55, orbitSpeed: 0.24, lookYOffset: 1.6 },
  tracking: { label: 'Bám Đuổi Tốc Độ', yawOffset: 0.22, pitch: 0.27, dist: 9.8, fov: 56, orbitSpeed: 0.05, lookYOffset: 1.55 },
  skill: { label: 'Góc Thi Triển Chiêu', yawOffset: -0.52, pitch: 0.30, dist: 11.4, fov: 56, orbitSpeed: 0.11, lookYOffset: 1.65 },
  ultimate: { label: 'Góc Tuyệt Kỹ Vũ Trụ', yawOffset: 0.62, pitch: 0.38, dist: 14.4, fov: 59, orbitSpeed: 0.16, lookYOffset: 1.85 },
  impact: { label: 'Góc Va Chạm Chấn Động', yawOffset: 0.44, pitch: 0.28, dist: 9.9, fov: 56, orbitSpeed: 0.10, lookYOffset: 1.55 },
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
  private readonly skillVfx: SkillVFXManager;
  private readonly legion: LegionSystem;
  private readonly banter = new BanterSystem();
  public readonly dialogueDirector = new BattleDialogueDirector();
  private onBattleDialogueSub?: (item: DialogueSubtitleItem | null) => void;
  private lastDialogueCtxAt = 0;
  private enemies: EnemyManager;
  private combat: CombatSystem;
  private battleDirector: BattleDirector;
  private saveState: PlayerRpgSaveState = loadRpgSaveState();
  private movementEngine!: MovementEngine;
  private readonly ai = new AIController();
  private invasion: MonsterInvasionManager;
  private crowd!: CrowdInstancer;
  private readonly weaponManager = new WeaponManager();
  private readonly mountSystem = new MountSystem();
  private battlefield!: InteractiveBattlefield;
  private mountSkillCooldown = 0;
  private readonly _fighterGrid = new SpatialHashGrid<FighterRuntime>(7.5);
  public readonly audio = new ProceduralAudio();
  public readonly voice = new VoiceSystem();
  public readonly commentator = new CommentatorSystem();
  private readonly videoExport = new VideoExportEngine();
  private benchmark!: BenchmarkEngine;
  private activeCommentatorLine: CommentatorLine | null = null;
  private lastArmyClashNoticeAt = 0;
  private commentatorIntroSent = false;
  private resizeObserver: ResizeObserver | null = null;
  private dprMediaQuery: MediaQueryList | null = null;
  private movementKeybinds: MovementKeybinds = {
    ...DEFAULT_MOVEMENT_KEYBINDS,
    sprint: 'ShiftLeft',
  };
  private sprintToggle = false;
  private gamepadConnected = false;
  private lastMovementBannerText = '';

  private currentMap: BattlefieldMapConfig;
  private readonly fightersGroup = new THREE.Group();
  private readonly heroImpostors = new HeroImpostorBatch();
  private readonly hpBars = new OverheadHpBarBatch();
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMat = new THREE.Matrix4();
  private readonly _cullSphere = new THREE.Sphere(new THREE.Vector3(), 2.8);
  private readonly _trapKnockVec = new THREE.Vector3(0, 0, 1);
  private readonly _zeroVec = new THREE.Vector3();
  private readonly _heroColorCache = new WeakMap<FighterRuntime, { primary: number; accent: number; aura: number }>();
  private readonly _lodOrder: Array<{ f: FighterRuntime; distSq: number }> = [];
  private fighters: FighterRuntime[] = [];
  private playerFighter!: FighterRuntime;

  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  // Player Progression & Mode
  private autoBattle = false;
  private playerImmortal = false;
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
  private activeFinisherBanner: string | null = null;
  private activeFinisherBannerTimer = 0;
  private activeSkillGroup: SkillGroupKey = 'core';
  private customHotbar: Record<SkillGroupKey, number[]> = {
    core: [...(SKILL_GROUPS.find((g) => g.key === 'core')?.slots || [2, 8, 14, 18, 25, 30])],
    elemental: [...(SKILL_GROUPS.find((g) => g.key === 'elemental')?.slots || [31, 32, 33, 34, 35, 36])],
    spacetime: [...(SKILL_GROUPS.find((g) => g.key === 'spacetime')?.slots || [136, 142, 201, 202, 119, 125])],
    martial: [...(SKILL_GROUPS.find((g) => g.key === 'martial')?.slots || [181, 184, 190, 117, 122, 200])],
    summon: [...(SKILL_GROUPS.find((g) => g.key === 'summon')?.slots || [71, 72, 75, 86, 96, 97])],
    ultimate: [...(SKILL_GROUPS.find((g) => g.key === 'ultimate')?.slots || [151, 152, 154, 155, 160, 180])],
  };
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
  private lastFocusedId = 'player';
  private hotspotSwitchTimer = 0;
  private hotspotEvalTimer = 0;
  private streamSlotsCache: StreamSlotInfo[] = [];

  // Camera Rig State
  private camYaw = Math.PI;
  private camPitch = 0.30;
  private camDist = 9.6;
  private directorYaw = Math.PI + 0.55;
  private camStableDuelYaw = Math.PI + 0.55;
  private autoOrbitAngle = 0;
  private camPeriodicOrbitTimer = 6.5;
  private camPeriodicOrbitActive = false;
  private camPeriodicOrbitDir = 1;
  private camPeriodicOrbitSpeed = 0.28;
  private camPeriodicOrbitAngle = 0;
  private camPeriodicOrbitBlend = 0;
  private camSmoothedFov = 54;
  private camSmoothedDist = 9.8;
  private camSmoothedPitch = 0.30;
  private camSmoothedSpeed = 0;
  private smoothedDt = 1 / 60;
  private simElapsed = 0;
  private readonly streamYaws = new Float32Array(STREAM_COUNT).fill(Math.PI + 0.55);
  private camCurrentPos = new THREE.Vector3(0, 10, 148);
  private camLookTarget = new THREE.Vector3(0, 3.2, 120);
  private camFocusAnchor = new THREE.Vector3(0, 1.5, 120);
  private camDuelOffset = new THREE.Vector3(0, 0, 0);
  private camSmoothedFloorY = 0;
  private manualOrbitHoldTimer = 0;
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
  private cpuFrameAccumMs = 0;
  private currentFps = 60;
  private currentFrameTimeMs = 3.5;
  private currentCapacityFps = 285;
  private autoCamTimer = 0;
  private nextAutoCamSwitchSec = 20;
  private autoCamAngleIdx = 0;
  private dmgSeq = 1;
  private currentQuality: GraphicsQuality = 'high';
  private offlineExportPaused = false;
  private offlineGlW = 0;
  private offlineGlH = 0;
  private offlineSimElapsed = 0;
  private offlineAudioCues: OfflineAudioCue[] = [];
  private offlineLastCueAt = -1;
  private offlineFloatingCallouts: Array<OfflineHudFloatingCallout & { ttl: number; maxTtl: number }> = [];

  // Movie Cutscenes (Sky 30m Lineup & Periodic High-Ground Ambush Dive)
  private cutsceneState: {
    kind: 'sky_lineup' | 'high_ground_ambush';
    timer: number;
    duration: number;
    perchTimer: number;
    dived: boolean;
    heroId: string;
    heroName: string;
    heroLine: string;
    targetPos: THREE.Vector3;
    savedSlots: Array<{ id: string; x: number; y: number; z: number; yaw: number }>;
  } | null = null;
  private highGroundCooldown = 295; // ~5 minutes periodic high-ground ambush cutscene

  // Reusable math & target pool (Zero GC + O(1) Map lookups)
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
  private readonly _headPosPool: THREE.Vector3[] = [];
  private readonly _bossHitboxPool: BossWorldHitboxes[] = [];
  private simFrameCounter = 0;
  private readonly _targetById = new Map<string, DamageableTarget>();
  private readonly _fighterById = new Map<string, FighterRuntime>();
  private readonly _invMonsterById = new Map<string, InvasionMonster>();
  private readonly _legacyEnemyById = new Map<string, EnemyEntity>();
  private readonly _multiViews: MultiStreamView[] = [];
  private _cachedAudioHostiles = 0;
  private _cachedAudioHeat = 0;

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
    this.vfx.setEnvironmentImpactCallback((x, y, z, r) => {
      this.environment.triggerFoliageImpulse(x, y, z, Math.min(1.6, r * 0.14));
    });
    this.scene.add(this.vfx.group);

    this.skillVfx = new SkillVFXManager(this.vfx, this.terrain);
    this.scene.add(this.skillVfx.group);

    this.legion = new LegionSystem(this.terrain, this.vfx);
    this.scene.add(this.legion.group);

    this.crowd = new CrowdInstancer(this.terrain, this.vfx);
    this.scene.add(this.crowd.group);

    this.battlefield = new InteractiveBattlefield(this.terrain, this.vfx);
    this.scene.add(this.battlefield.group);
    this.scene.add(this.mountSystem.group);

    this.movementEngine = this.createMovementEngine();
    this.movementEngine.setObstacleGrid(this.environment.obstacleGrid);
    this.ai.setMovementEngine(this.movementEngine);
    this.ai.setVfxSystem(this.vfx);

    this.combat = this.createCombatSystem();
    this.combat.setSkillVfxManager(this.skillVfx);
    this.combat.setMovementEngine(this.movementEngine);
    this.combat.setObstacleGrid(this.environment.obstacleGrid);
    this.scene.add(this.combat.summonGroup);

    this.level = Math.max(1, this.saveState.level || 1);
    this.xp = Math.max(0, this.saveState.xp || 0);
    this.xpToNext = Math.max(50, this.saveState.xpToNext || 120);
    this.gold = Math.max(0, this.saveState.gold ?? 1200);
    this.playerImmortal = Boolean(this.saveState.settings?.playerImmortal);
    this.autoBattle = Boolean(this.saveState.settings?.autoBattle);
    this.currentQuality = this.saveState.settings?.quality || 'high';
    if (this.saveState.settings?.movementKeybinds) {
      this.movementKeybinds = { ...this.saveState.settings.movementKeybinds };
    }
    if (this.saveState.settings?.audioSettings) {
      this.audio.director.updateSettings(this.saveState.settings.audioSettings);
    }

    this.fightersGroup.name = 'ContinentalCommanders30';
    this.scene.add(this.fightersGroup);
    this.scene.add(this.heroImpostors.group);
    this.scene.add(this.hpBars.group);
    this.spawn30Fighters(this.saveState.activeCharacterId);

    this.setGraphicsQuality(this.currentQuality);
    this.setTimeOfDay(this.saveState.settings?.timeOfDay || 'day');

    this.enemies = new EnemyManager(this.terrain, this.textures, this.vfx);
    this.scene.add(this.enemies.group);

    this.battleDirector = new BattleDirector(this.terrain, this.vfx);
    this.scene.add(this.battleDirector.group);

    this.invasion = new MonsterInvasionManager(
      this.terrain,
      this.textures,
      this.vfx,
      this.environment.obstacles,
      this.currentMap.dropZoneRadius,
    );
    this.scene.add(this.invasion.group);
    this.invasion.spawnWave();

    this.voice.attachDirector(this.audio.director);
    this.commentator.attachDirector(this.audio.director);
    this.commentator.setOnLineUpdate((line) => {
      this.activeCommentatorLine = line;
    });
    this.dialogueDirector.attach(
      this.audio.director,
      (sub) => {
        this.onBattleDialogueSub?.(sub);
      },
      () => Boolean(this.commentator.getActiveLine()),
    );
    this.benchmark = new BenchmarkEngine({
      scene: this.scene,
      camera: this.camera,
      pipeline: this.pipeline,
      vfx: this.vfx,
      crowd: this.crowd,
      fighters: this.fighters,
      getTerrain: () => this.terrain,
      getObstacles: () => this.environment.obstacles,
      getPlayerPos: () => (this.playerFighter ? this.playerFighter.pos : this._zeroVec),
      onEnvImpact: (x, y, z, s) => this.environment.triggerFoliageImpulse(x, y, z, s),
    });
    this.audio.director.setWorldGeometry(this.environment.obstacles, (x, z) => this.terrain.getHeightAt(x, z));
    this.skillVfx.setStageAudioCallback((stage, def, targetPos) => {
      const mapped =
        stage === 2
          ? 'charging'
          : stage === 4
            ? 'release'
            : stage === 5
              ? 'impact'
              : stage === 6
                ? 'explosion'
                : stage === 7
                  ? 'shockwave'
                  : stage === 8
                    ? 'dissipation'
                    : null;
      if (mapped) {
        this.audio.director.skills.playSkillDefinitionStage(mapped, def, targetPos);
      }
    });

    if (!this.pipeline.isSoftwareGl) {
      this.pipeline.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();

    // Hydrate IndexedDB mirror silently if primary localStorage was cleared
    void hydrateRpgSaveFromIndexedDb().then((idbSave) => {
      if (this.disposed || !idbSave) return;
      if (idbSave.savedAt > this.saveState.savedAt && idbSave.storyCampaign.completedMissionIds.length >= this.saveState.storyCampaign.completedMissionIds.length) {
        this.saveState = persistRpgSaveState(idbSave);
        this.level = this.saveState.level;
        this.xp = this.saveState.xp;
        this.xpToNext = this.saveState.xpToNext;
        this.gold = this.saveState.gold;
        if (this.playerFighter) this.applyPlayerBonusStats(this.playerFighter);
      }
    });
  }

  private createMovementEngine(): MovementEngine {
    return new MovementEngine(this.terrain, this.vfx, {
      onPlaySfx: (kind, pos) => {
        this.audio.playMovementSfx(kind, pos);
      },
      onCameraShake: (intensity, duration) => this.triggerShake(intensity, duration),
      onComboTrigger: (_label, _colorHex, _pos) => {
        this.lastMovementBannerText = '';
      },
      onAoeImpact: (pos, radius, damageMult, _colorHex) => {
        const p = this.playerFighter;
        if (!p) return;
        for (let i = 0; i < this._targetsCache.length; i++) {
          const t = this._targetsCache[i];
          if (t.dead || t.team === p.team) continue;
          const dx = t.pos.x - pos.x;
          const dz = t.pos.z - pos.z;
          const d = Math.hypot(dx, dz);
          if (d <= radius + t.radius) {
            this._knockVec.set(dx / Math.max(0.1, d), 0, dz / Math.max(0.1, d));
            this.applyDamageToAnyTarget(
              t.id,
              Math.round(p.attackPower * damageMult),
              this._knockVec,
              8.0,
              'stun',
              true,
              p,
              p.team,
            );
          }
        }
      },
    });
  }

  private triggerBanterWithVoice(
    fighter: FighterRuntime,
    trigger: BanterTrigger,
    priority: number,
    force = false,
  ) {
    const line = this.banter.trySpeak(fighter, trigger, this.clock.elapsedTime, force);
    if (!line) return;

    // Route through BATTLE_DIALOGUE_DIRECTOR_AI using 21,500+ line library & 50 Male/Female voices
    const evMap: Record<BanterTrigger, DialogueTriggerEvent> = {
      start: 'MASS_BATTLE_START',
      engage: 'PLAYER_SEE_ENEMY',
      attack: 'PLAYER_ATTACK_START',
      skill: 'PLAYER_SPIN_ATTACK',
      cast: 'PLAYER_ATTACK_START',
      ultimate: 'PLAYER_SPIN_ATTACK',
      hit: 'PLAYER_GET_HIT',
      dodge: 'PLAYER_DODGE',
      knockback: 'PLAYER_ATTACK_HIT',
      kill: 'PLAYER_KILL_ENEMY',
      berserk: 'MASS_BATTLE_CHAOS',
      victory: 'VICTORY',
    };
    const gender: DialogueGender = fighter.charDef.gender === 'Nữ' ? 'female' : 'male';
    const role: 'player' | 'ally' | 'enemy' = fighter.isPlayer
      ? 'player'
      : fighter.team === 'teamA'
        ? 'ally'
        : 'enemy';
    const dist = this.camera.position.distanceTo(fighter.pos);
    this.dialogueDirector.triggerEvent({
      event: evMap[trigger] || 'PLAYER_ATTACK_START',
      speakerId: fighter.id,
      speakerName: fighter.charDef.name,
      role,
      gender,
      distanceToCam: dist,
      force: force && (fighter.isPlayer || dist < 48),
      speakAudio: fighter.isPlayer || fighter.id === this.focusedFighterId || dist < 72,
    });
  }

  private createCombatSystem(): CombatSystem {
    return new CombatSystem(this.terrain, this.vfx, {
      onFloatingDamage: (pos, amount, kind, yOffset) => this.emitFloatingNumber(pos, amount, kind, yOffset),
      onShake: (intensity, duration) => this.triggerShake(intensity, duration),
      onPlaySfx: (kind, worldPos) => this.dispatchSfx(kind, worldPos),
      onWeaponAudio: (caster, event, worldPos, opts) => {
        const family = resolveWeaponFamily(caster.charDef.weapon, caster.charDef.charClass);
        this.audio.director.playWeaponEvent(event, family, {
          worldPos,
          velocity: caster.vel,
          comboStep: opts?.comboStep,
          swingSpeed: opts?.swingSpeed,
          material: opts?.material,
        });
        if (caster.isPlayer && (event === 'heavy_attack' || event === 'ultimate_attack' || event === 'ground_slash')) {
          this.voice.playEffortGrunt(
            caster.charDef.voiceProfile,
            event === 'ultimate_attack' ? 'shout' : 'heavy',
            worldPos,
          );
        }
      },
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
          this.activeSkillBanner = null;
          this.activeSkillBannerTimer = 0;
          if (skill.category === 'ultimate' && caster.isPlayer) {
            this.voice.speakHeroEvent(caster.charDef, 'skill', 4, undefined, caster.pos);
          }
        }
      },
      onCameraEvent: (_caster, _hint, _duration, _slowMo) => {
        // Keep simulation dt and camera dt 1:1 locked to prevent time-scale lurching
      },
      onSkillStageAudio: (stage, skill, pos) => {
        this.audio.playSkillStage(
          stage,
          {
            element: skill.element,
            pattern: skill.definition.vfx.pattern,
            vfxType: skill.vfxType,
            effect: skill.effect,
            isUltimate: skill.category9 === 'ultimate',
            pitchScale: skill.definition.audio.pitchScale,
            skillName: skill.name,
          },
          pos,
        );
      },
    });
  }

  private resolveDefaultWeaponId(charDef: CharacterDefinition): string {
    const matching = WEAPON_CATALOG.filter((w) => w.weaponStyle === charDef.weapon);
    if (matching.length > 0) {
      return matching[charDef.index % matching.length].id;
    }
    return WEAPON_CATALOG[charDef.index % WEAPON_CATALOG.length]?.id || 'eq-wpn-celestial-sword';
  }

  private toFighterAppearance(
    charDef: CharacterDefinition,
    evoOverride?: EvolutionTier,
    weaponIdOverride?: string,
  ): FighterAppearance {
    const resolvedWeaponId = weaponIdOverride || this.resolveDefaultWeaponId(charDef);
    const wSpec = weaponIdOverride ? getWeaponById(weaponIdOverride) : null;
    return {
      helm: charDef.helm,
      armor: charDef.armor,
      weapon: wSpec ? wSpec.weaponStyle : charDef.weapon,
      weaponId: resolvedWeaponId,
      boots: charDef.boots,
      capeEnabled: charDef.capeEnabled,
      backAccessory: charDef.backAccessory,
      outfitStyle: charDef.outfitStyle,
      race: charDef.race,
      bodyMorph: charDef.bodyMorph,
      evolutionTier: evoOverride ?? charDef.defaultEvolutionTier,
      primaryColor: charDef.primaryColor,
      accentColor: wSpec ? wSpec.accentColor : charDef.accentColor,
      auraColor: charDef.auraColor,
      skinColor: charDef.skinColor,
      scale: charDef.scale,
    };
  }

  private assignTacticalRole(teamSlotIndex: number): TacticalRole {
    // Balanced 40% / 25% / 20% / 15% distribution across each 15-hero faction (6/4/3/2)
    const m = teamSlotIndex % 15;
    if (m < 6) return 'duelist';       // 40%
    if (m < 10) return 'guardian';     // ~27%
    if (m < 13) return 'boss_hunter';  // 20%
    return 'objective';                // ~13%
  }

  private spawn30Fighters(playerCharId: string) {
    for (let i = 0; i < this.fighters.length; i++) {
      this.fightersGroup.remove(this.fighters[i].rig.root);
      this.fighters[i].rig.dispose();
    }
    this.fighters.length = 0;

    const playerChar = CHARACTER_BY_ID[playerCharId] || CHARACTER_DATABASE[0];
    const playerEvo = this.saveState.evolutionByCharacter[playerChar.id] ?? playerChar.defaultEvolutionTier;
    const playerWeaponId = this.saveState.equippedWeaponId || undefined;
    const spawns = this.currentMap.pairSpawns;

    // 15 Team A + 15 Team B = 30 active independent heroes clustered tightly to clash immediately
    const pool = CHARACTER_DATABASE.filter((c) => c.id !== playerChar.id);
    const totalPairs = 15;
    const step = Math.max(1, Math.floor(pool.length / (totalPairs * 2)));

    for (let p = 0; p < totalPairs; p++) {
      const pair = spawns[p % spawns.length];
      const squadId = Math.floor(p / 5);

      const defA = p === 0 ? playerChar : pool[(p * step) % pool.length];
      const rigA = createHeroRig(
        this.toFighterAppearance(
          defA,
          p === 0 ? playerEvo : defA.defaultEvolutionTier,
          p === 0 ? playerWeaponId : undefined,
        ),
        this.textures,
        p === 0,
      );
      const fighterA = this.combat.createFighterRuntime(
        p === 0 ? 'player' : `ally-${p}`,
        defA,
        'teamA',
        p === 0,
        rigA,
        pair.a[0],
        pair.a[1],
        p === 0 ? playerEvo : defA.defaultEvolutionTier,
      );
      fighterA.tacticalRole = this.assignTacticalRole(p);
      fighterA.squadId = squadId;
      fighterA.yaw = Math.PI * 0.5;
      if (p === 0) {
        this.applyPlayerBonusStats(fighterA);
        this.playerFighter = fighterA;
        this.camLookTarget.set(fighterA.pos.x, fighterA.pos.y + 1.65, fighterA.pos.z);
        this.camCurrentPos.set(fighterA.pos.x - 10.5, fighterA.pos.y + 6.2, fighterA.pos.z + 9.0);
      }
      this.fightersGroup.add(rigA.root);
      this.fighters.push(fighterA);

      const defB = pool[((p + totalPairs) * step) % pool.length];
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
      fighterB.tacticalRole = this.assignTacticalRole(p);
      fighterB.squadId = squadId;
      fighterB.yaw = -Math.PI * 0.5;
      this.fightersGroup.add(rigB.root);
      this.fighters.push(fighterB);
    }

    this.focusedFighterId = 'player';
  }

  private applyPlayerBonusStats(f: FighterRuntime) {
    f.maxHp = f.maxHp + (this.level - 1) * 45_000_000 + this.bonusMaxHp * 2_500_000;
    f.hp = f.maxHp;
    f.maxMp = f.maxMp + (this.level - 1) * 15;
    f.mp = f.maxMp;
    f.attackPower = f.attackPower + (this.level - 1) * 420_000 + this.bonusPower * 180_000;
  }

  private pickDifferentRespawnSpot(deathPos: THREE.Vector3): { x: number; y: number; z: number } {
    const candidates = WARZONE_CENTERS.filter(([wx, wz]) => {
      const dx = wx - deathPos.x;
      const dz = wz - deathPos.z;
      return dx * dx + dz * dz > 180 * 180;
    });
    const pool = candidates.length > 0 ? candidates : WARZONE_CENTERS;
    const [bx, bz] = pool[Math.floor(Math.random() * pool.length)];
    const ang = Math.random() * Math.PI * 2;
    const rad = 28 + Math.random() * 68;
    const maxR = Math.max(200, this.currentMap.arenaRadius * 0.72);
    let rx = bx + Math.cos(ang) * rad;
    let rz = bz + Math.sin(ang) * rad;
    const distOrigin = Math.hypot(rx, rz);
    if (distOrigin > maxR) {
      const sc = maxR / distOrigin;
      rx *= sc;
      rz *= sc;
    }
    return { x: rx, y: this.terrain.getHeightAt(rx, rz), z: rz };
  }

  private dispatchSfx(kind: string, worldPos?: THREE.Vector3) {
    this.audio.playEffect(kind as AudioKind, worldPos);
  }

  public getAudioSettings(): AudioSettings {
    return this.audio.director.getSettings();
  }

  public updateAudioSettings(patch: Partial<AudioSettings>) {
    this.audio.director.updateSettings(patch);
    this.saveState.settings.audioSettings = this.audio.director.getSettings();
    this.saveState = persistRpgSaveState(this.saveState);
  }

  public getAudioTelemetry() {
    return this.audio.director.getTelemetry();
  }

  public unlockAudio(): boolean {
    return this.audio.unlock();
  }

  public previewSkillSignature(sig: SkillSoundSignature) {
    this.audio.unlock();
    this.audio.previewSkillSignature(sig);
  }

  public getAudioBankIndex() {
    return this.audio.getAudioBankIndex();
  }

  public previewLibraryAsset(assetId: string) {
    this.audio.unlock();
    return this.audio.previewLibraryAsset(assetId);
  }

  public getCommentatorEnabled(): boolean {
    return this.commentator.getSettings().enabled;
  }

  public setCommentatorEnabled(enabled: boolean) {
    this.commentator.updateSettings({ enabled });
  }

  public setOnBattleDialogueSubtitle(cb: (item: DialogueSubtitleItem | null) => void) {
    this.onBattleDialogueSub = cb;
  }

  public previewAudioTest(kind: 'weapon' | 'thunder' | 'boss') {
    this.audio.unlock();
    const pos = this.playerFighter?.pos;
    if (kind === 'weapon') {
      const fam = this.playerFighter
        ? resolveWeaponFamily(this.playerFighter.charDef.weapon, this.playerFighter.charDef.charClass)
        : 'sword';
      this.audio.director.playWeaponEvent('heavy_attack', fam, { worldPos: pos, bypassCulling: true });
    } else if (kind === 'thunder') {
      this.audio.director.playEffect('thunder', pos);
    } else {
      this.audio.director.playBossAudio('roar', 'boss', true, pos);
    }
  }

  private onGlobalAudioUnlock = () => {
    this.audio.unlock();
    if (!this.commentatorIntroSent && !this.disposed) {
      this.commentatorIntroSent = true;
      this.commentator.notifyEvent('match_start', {
        scenarioName: this.currentMap.name,
        factionName: 'Liên Minh Đại Tướng',
      });
    }
  };

  private onDprChange = () => {
    this.onResize();
    this.bindDprMediaListener();
  };

  private bindDprMediaListener() {
    if (this.dprMediaQuery) {
      this.dprMediaQuery.removeEventListener('change', this.onDprChange);
      this.dprMediaQuery = null;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const dpr = window.devicePixelRatio || 1;
      this.dprMediaQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
      this.dprMediaQuery.addEventListener('change', this.onDprChange);
    }
  }

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
    window.addEventListener('pointerdown', this.onGlobalAudioUnlock, { passive: true });
    window.addEventListener('touchstart', this.onGlobalAudioUnlock, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.mount);
    }
    this.bindDprMediaListener();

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
    this.onGlobalAudioUnlock();
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys[e.code] = true;
    // Allow immediate player interruption of any optional cutscene via movement/jump/attack keys
    if (
      this.cutsceneState &&
      (e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'Space' ||
        e.code === 'KeyF' ||
        e.code === 'KeyJ')
    ) {
      this.cutsceneState = null;
    }
    const kb = this.movementKeybinds;
    if (e.altKey && (e.code.startsWith('Digit') || e.code.startsWith('Numpad'))) {
      const n = Number(e.code.replace('Digit', '').replace('Numpad', ''));
      const idx = n === 0 ? 9 : n - 1;
      const spec = SUPERMAN_10_SKILLS[idx];
      if (spec) {
        e.preventDefault();
        this.executeSupermanMovement(spec.id);
        return;
      }
    }
    if (e.code === kb.jump || e.code === 'Space') {
      this.tryJump();
    } else if (e.code === kb.dash || e.code === 'ShiftRight') {
      this.tryDodge();
    } else if (e.code === kb.flight) {
      this.triggerMovementCategory('free_flight');
    } else if (e.code === kb.slide) {
      this.triggerMovementCategory('hyper_slide');
    } else if (e.code === kb.grapple) {
      this.triggerMovementCategory('grappling_hook');
    } else if (e.code === kb.pursuit) {
      this.triggerMovementCategory('hunter_pursuit');
    } else if (e.code === kb.teleport) {
      this.triggerMovementCategory('teleport_dash');
    } else if (e.code === kb.meteor) {
      this.triggerMovementCategory('meteor_drop');
    } else if (e.code === 'Comma') {
      this.executeSupermanMovement('PHANTOM_LEAP');
    } else if (e.code === 'Period') {
      this.executeSupermanMovement('AERIAL_CONTROL');
    } else if (e.code === 'Backquote' || e.code === 'Digit0') {
      this.executeSupermanMovement('GODSPEED_CHARGE');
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
    } else if (e.code === 'F7') {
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
      this.triggerSkillSlot(151);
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
    } else if (e.code === 'Digit7' || e.code === 'Numpad7' || e.key === '7') {
      this.cyclePlayerMount();
    } else if (e.code === 'Digit8') {
      this.triggerWeaponSpecial();
    } else if (e.code === 'Digit9') {
      this.triggerMountSkill();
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

    // Fold any active periodic orbit offset seamlessly into camYaw before dragging so camera never jumps
    if (this.manualOrbitHoldTimer <= 0 && this.camPeriodicOrbitAngle !== 0) {
      this.camYaw += this.camPeriodicOrbitAngle;
      this.camPeriodicOrbitAngle = 0;
    }
    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0055, 0.14, 1.25);
    this.manualOrbitHoldTimer = 6.5;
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
    this.audio.unlock();
    if (this.cameraMode !== mode) {
      this.audio.playUiSfx('camera');
    }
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
      this.hotspotSwitchTimer = 18 + Math.random() * 10; // Enforce calm 15-30s hold before switching
      this.autoCamTimer = 0;
    }
  }

  public setCameraAngle(angle: CameraAnglePreset) {
    this.audio.unlock();
    this.audio.playUiSfx('camera');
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
    this.audio.unlock();
    this.audio.playUiSfx('weather');
    this.pipeline.lighting.setWeather(mode);
  }

  public cycleWeather() {
    const cur = this.pipeline.lighting.getWeather();
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(cur) + 1) % WEATHER_ORDER.length];
    this.setWeather(next);
  }

  public setActiveSkillGroup(group: SkillGroupKey) {
    this.audio.playUiSfx('tab');
    this.activeSkillGroup = group;
  }

  public triggerQuickIndex(index: number) {
    const slots = this.customHotbar[this.activeSkillGroup] || SKILL_GROUPS[0].slots;
    const slot = slots[Math.max(0, Math.min(slots.length - 1, index))];
    if (slot) this.triggerSkillSlot(slot);
  }

  public equipSkillToQuickSlot(groupKey: SkillGroupKey, quickIndex: number, skillSlot: number) {
    const arr = this.customHotbar[groupKey];
    if (!arr || quickIndex < 0 || quickIndex >= arr.length) return;
    arr[quickIndex] = skillSlot;
    this.activeSkillGroup = groupKey;
    this.audio.playUiSfx('equip');
  }

  public upgradeSkill(skillId: string): { ok: boolean; level: number; cost: number; gold: number } {
    const curLv = SkillRegistry.getUpgradeState(skillId).level;
    if (curLv >= 10) {
      return { ok: false, level: curLv, cost: 0, gold: this.gold };
    }
    const cost = curLv * 45;
    if (this.gold < cost) {
      return { ok: false, level: curLv, cost, gold: this.gold };
    }
    this.gold -= cost;
    const nextState = SkillRegistry.upgradeSkill(skillId);
    this.audio.playUiSfx('upgrade');
    return { ok: true, level: nextState.level, cost, gold: this.gold };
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

    const evoTier = this.saveState.evolutionByCharacter[def.id] ?? def.defaultEvolutionTier;
    this.saveState.activeCharacterId = def.id;
    if (!this.saveState.unlockedCharacterIds.includes(def.id)) {
      this.saveState.unlockedCharacterIds.push(def.id);
    }
    persistRpgSaveState(this.saveState);

    const prevPos = this.playerFighter.pos.clone();
    const prevYaw = this.playerFighter.yaw;
    this.fightersGroup.remove(this.playerFighter.rig.root);
    this.playerFighter.rig.dispose();

    const newRig = createHeroRig(
      this.toFighterAppearance(def, evoTier, this.saveState.equippedWeaponId || undefined),
      this.textures,
      true,
    );
    const updated = this.combat.createFighterRuntime(
      'player',
      def,
      'teamA',
      true,
      newRig,
      prevPos.x,
      prevPos.z,
      evoTier,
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
    this.audio.director.playWeaponEvent(
      'draw',
      resolveWeaponFamily(def.weapon, def.charClass),
      { worldPos: updated.pos },
    );
    this.voice.speakHeroEvent(
      def,
      'spawn',
      4,
      (line) => {
        this.voiceLineText = line;
      },
      updated.pos,
    );
    this.commentator.notifyEvent('faction_intro', {
      actorName: def.name,
      factionName: def.charClass,
    });
  }

  public getRpgSaveState(): PlayerRpgSaveState {
    return this.saveState;
  }

  public syncExternalInventoryToSave(inventory: Array<{ id: string; equipped?: boolean; quantity: number }>) {
    this.saveState.inventory = inventory.map((i) => ({
      id: i.id,
      equipped: Boolean(i.equipped),
      quantity: i.quantity,
    }));
    this.saveState = persistRpgSaveState(this.saveState);
  }

  public getStoryCampaignState() {
    const active = STORY_MISSION_BY_ID[this.saveState.storyCampaign.currentMissionId] || STORY_MISSIONS_200[0];
    return {
      currentMission: active,
      completedMissionIds: this.saveState.storyCampaign.completedMissionIds,
      missionProgress: this.saveState.storyCampaign.missionProgress,
      unlockedRegions: this.saveState.unlockedRegions,
    };
  }

  public startStoryMission(missionId: string): boolean {
    this.audio.unlock();
    const mission = STORY_MISSION_BY_ID[missionId];
    if (!mission) return false;

    this.saveState.storyCampaign.currentMissionId = mission.id;
    if (!this.saveState.unlockedRegions.includes(mission.mapId)) {
      this.saveState.unlockedRegions.push(mission.mapId);
    }
    this.saveState = persistRpgSaveState(this.saveState);

    if (this.currentMap.id !== mission.mapId) {
      this.switchMap(mission.mapId);
    }
    const p = this.playerFighter;
    if (p) {
      const [zx, zz] = mission.zoneCoords;
      const startX = zx + 18;
      const startZ = zz + 22;
      p.pos.set(startX, this.terrain.getHeightAt(startX, startZ), startZ);
      p.vel.set(0, 0, 0);
      p.movement.vx = 0;
      p.movement.vy = 0;
      p.movement.vz = 0;
      p.yaw = Math.atan2(zx - startX, zz - startZ);
      this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, 0x38bdf8, 4.8, 0.9);
    }

    if (mission.bossId) {
      const existingBoss = this.enemies.enemies.find(
        (e) => e.kind === 'boss' && e.state !== 'dead' && e.bossDef?.id === mission.bossId,
      );
      if (!existingBoss) {
        const ent = this.enemies.spawnLegendaryBoss(
          mission.bossId,
          mission.zoneCoords[0],
          mission.zoneCoords[1],
          true,
        );
        this.audio.director.playBossAudio('intro', 'boss', true, ent.pos);
        if (ent.bossDef) {
          this.voice.speakBossEvent(
            ent.bossDef,
            'spawn',
            (line) => {
              this.voiceLineText = line;
            },
            ent.pos,
          );
        }
      }
    } else if (mission.objectiveType === 'survive_wave') {
      this.invasion.spawnWave();
    }

    this.commentator.notifyEvent('match_start', {
      scenarioName: `${mission.id} · ${mission.titleVi}`,
      factionName: mission.participantNames.join(' & '),
    });
    this.callbacks.onToast?.(`Nhiệm vụ ${mission.id}: ${mission.objectiveTextVi}`);
    return true;
  }

  private completeStoryMission(mission: StoryMissionDefinition) {
    if (!this.saveState.storyCampaign.completedMissionIds.includes(mission.id)) {
      this.saveState.storyCampaign.completedMissionIds.push(mission.id);
    }
    this.saveState.storyCampaign.missionProgress[mission.id] = mission.requiredCount;
    this.grantRewards(mission.rewards.xp, mission.rewards.gold);
    this.saveState.essence += mission.rewards.essence;
    if (mission.rewards.unlockRegion && !this.saveState.unlockedRegions.includes(mission.rewards.unlockRegion)) {
      this.saveState.unlockedRegions.push(mission.rewards.unlockRegion);
    }
    if (
      mission.rewards.unlockCharacterId &&
      !this.saveState.unlockedCharacterIds.includes(mission.rewards.unlockCharacterId)
    ) {
      this.saveState.unlockedCharacterIds.push(mission.rewards.unlockCharacterId);
    }
    if (mission.nextMissionId) {
      this.saveState.storyCampaign.currentMissionId = mission.nextMissionId;
    }
    this.saveState = persistRpgSaveState(this.saveState);
    this.victoryBannerTimer = 4.2;
    this.audio.playVictoryFanfare();
    this.callbacks.onToast?.(
      `Hoàn thành ${mission.id}! +${mission.rewards.xp} XP · +${mission.rewards.gold} Vàng · +${mission.rewards.essence} Tinh Hoa`,
    );
  }

  private advanceStoryMissionProgress(
    eventKind: 'kill_enemy' | 'kill_champion' | 'kill_boss' | 'kill_monster',
    bossDefId?: string,
  ) {
    const mission = STORY_MISSION_BY_ID[this.saveState.storyCampaign.currentMissionId];
    if (!mission) return;
    if (this.saveState.storyCampaign.completedMissionIds.includes(mission.id)) return;
    if (mission.mapId !== this.currentMap.id) return;

    const kind = mission.objectiveType;
    let delta = 0;
    if (kind === 'slay_boss' && eventKind === 'kill_boss') {
      if (!mission.bossId || mission.bossId === bossDefId) delta = 1;
    } else if (kind === 'duel_champion' && eventKind === 'kill_champion') {
      delta = 1;
    } else if (kind === 'defeat_enemies' && (eventKind === 'kill_enemy' || eventKind === 'kill_champion' || eventKind === 'kill_monster')) {
      delta = 1;
    } else if (kind === 'survive_wave' && (eventKind === 'kill_monster' || eventKind === 'kill_enemy')) {
      delta = 1;
    } else if (kind === 'siege_destroy' && (eventKind === 'kill_enemy' || eventKind === 'kill_monster' || eventKind === 'kill_champion')) {
      delta = 1;
    }
    if (delta <= 0) return;

    const cur = this.saveState.storyCampaign.missionProgress[mission.id] || 0;
    const next = Math.min(mission.requiredCount, cur + delta);
    this.saveState.storyCampaign.missionProgress[mission.id] = next;
    if (next >= mission.requiredCount) {
      this.completeStoryMission(mission);
    } else {
      this.saveState = persistRpgSaveState(this.saveState);
    }
  }

  public spawnBossById(bossId: string) {
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p) return;
    const spawnX = p.pos.x + Math.sin(p.yaw) * 26;
    const spawnZ = p.pos.z + Math.cos(p.yaw) * 26;
    const ent = this.enemies.spawnLegendaryBoss(bossId, spawnX, spawnZ, true);
    this.vfx.spawnMagicCircle(spawnX, this.terrain.getHeightAt(spawnX, spawnZ), spawnZ, 0xf43f5e, 10, 1.6);
    this.triggerShake(0.4, 0.35);
    this.audio.director.playBossAudio('intro', 'boss', true, ent.pos);
    if (ent.bossDef) {
      this.voice.speakBossEvent(
        ent.bossDef,
        'spawn',
        (line) => {
          this.voiceLineText = line;
        },
        ent.pos,
      );
    }
    this.commentator.notifyEvent('boss_intro', { targetName: ent.name });
    this.callbacks.onToast?.(`Đã triệu hồi Boss Huyền Thoại: ${ent.name}!`);
  }

  public startScenarioById(scenarioId: string) {
    this.audio.unlock();
    const scn = SCENARIO_BY_ID[scenarioId];
    if (!scn) return;
    if (this.currentMap.id !== scn.terrain.mapId) {
      this.switchMap(scn.terrain.mapId);
    }
    this.setWeather(scn.terrain.weather);
    const p = this.playerFighter;
    if (!p) return;
    this.battleDirector.startScenario(scenarioId, p.pos, this.enemies, this.invasion, this.battlefield, {
      onToast: (m) => this.callbacks.onToast?.(m),
      onRequestBossSpawn: (bId, x, z) => {
        const ent = this.enemies.spawnLegendaryBoss(bId, x, z, true);
        this.audio.director.playBossAudio('intro', 'boss', true, ent.pos);
        if (ent.bossDef) {
          this.voice.speakBossEvent(
            ent.bossDef,
            'spawn',
            (line) => {
              this.voiceLineText = line;
            },
            ent.pos,
          );
        }
        this.commentator.notifyEvent('boss_spawn', { targetName: ent.name });
      },
      onTwistTrigger: (s) => {
        this.triggerShake(0.36, 0.32);
        this.commentator.notifyEvent('gate_broken', { scenarioName: s.twistEvent.labelVi });
        this.callbacks.onToast?.(`Biến cố giữa trận: ${s.twistEvent.labelVi}!`);
      },
      onScenarioComplete: (s) => {
        this.victoryBannerTimer = 5.5;
        this.audio.playVictoryFanfare();
        this.grantRewards(s.rewardGold, s.rewardGold);
        this.saveState.essence += s.rewardEssence;
        if (!this.saveState.completedScenarioIds.includes(s.id)) {
          this.saveState.completedScenarioIds.push(s.id);
        }
        persistRpgSaveState(this.saveState);
        this.commentator.notifyEvent('scenario_end', { scenarioName: s.id, actorName: p.charDef.name });
        this.voice.speakHeroEvent(
          p.charDef,
          'victory',
          5,
          (line) => {
            this.voiceLineText = line;
          },
          p.pos,
        );
        this.callbacks.onToast?.(`Hoàn thành ${s.id}! +${s.rewardGold} Vàng · +${s.rewardEssence} Tinh Hoa!`);
      },
    });
    this.commentator.notifyEvent('match_start', {
      scenarioName: `${scn.id}: ${scn.objective.labelVi}`,
      factionName: 'Liên Minh Đại Tướng',
    });
    this.callbacks.onToast?.(`Bắt đầu ${scn.id}: ${scn.objective.labelVi}`);
  }

  public stopScenario() {
    this.battleDirector.stopScenario();
  }

  public upgradePlayerEvolution(): { ok: boolean; newTier: EvolutionTier; msg: string } {
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p) return { ok: false, newTier: 1, msg: 'Chưa có nhân vật' };
    if (p.evolutionTier >= 7) {
      return { ok: false, newTier: 7, msg: 'Đã đạt cấp tiến hóa Tối Thượng (7/7)!' };
    }
    const nextSpec = EVOLUTION_TIERS[p.evolutionTier];
    if (this.gold < nextSpec.goldCost || this.saveState.essence < nextSpec.essenceCost) {
      return {
        ok: false,
        newTier: p.evolutionTier,
        msg: `Cần ${nextSpec.goldCost} Vàng và ${nextSpec.essenceCost} Tinh Hoa!`,
      };
    }
    this.gold -= nextSpec.goldCost;
    this.saveState.gold = this.gold;
    this.saveState.essence -= nextSpec.essenceCost;
    const nextTier = nextSpec.tier;
    this.saveState.evolutionByCharacter[p.charDef.id] = nextTier;
    persistRpgSaveState(this.saveState);

    this.combat.setFighterEvolutionTier(p, nextTier);
    this.applyPlayerBonusStats(p);
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 7.5, 1.4);
    this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 0.5, 8.5, 0.55);
    this.triggerShake(0.32, 0.25);
    this.audio.playUiSfx('level_up');
    const msg = `Tiến hóa thành công lên Cấp ${nextTier}: ${nextSpec.nameVi}!`;
    this.callbacks.onToast?.(msg);
    return { ok: true, newTier: nextTier, msg };
  }

  public cyclePlayerMount() {
    this.onGlobalAudioUnlock();
    const p = this.playerFighter;
    if (!p) return;
    if (p.dead) {
      p.dead = false;
      p.hp = p.maxHp;
      p.animState = 'idle';
    }
    const nextSpec = this.mountSystem.cycleMount(p.id);
    (p as FighterRuntime & { activeMountKind?: string | null }).activeMountKind = nextSpec ? nextSpec.id : null;
    if (this.cameraMode === 'hotspot' || this.cameraMode === 'character') {
      this.focusedFighterId = p.id;
      this.hotspotSwitchTimer = Math.max(this.hotspotSwitchTimer, 16);
    }
    if (nextSpec) {
      if (nextSpec.canFly) {
        p.movement.isFlying = true;
        p.pos.y = Math.max(p.pos.y, this.terrain.getHeightAt(p.pos.x, p.pos.z) + nextSpec.cruiseAltitude);
      }
      this.vfx.spawnMagicCircle(p.pos.x, p.pos.y - 0.5, p.pos.z, nextSpec.accentColor, 4.2, 0.85);
      this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, nextSpec.accentColor, 0.4, 5.2, 0.45);
      this.audio.playMovementSfx(nextSpec.canFly ? 'takeoff' : 'sonic', p.pos);
      this.callbacks.onToast?.(`Triệu hồi ${nextSpec.nameVi} (${nextSpec.categoryVi}) — Kỹ năng: ${nextSpec.mountedSkillVi}`);
    } else {
      p.movement.isFlying = false;
      this.callbacks.onToast?.('Đã xuống thú cưỡi — Quay lại bộ chiến');
    }
  }

  public selectPlayerMount(kind: MountKind | null) {
    this.onGlobalAudioUnlock();
    const p = this.playerFighter;
    if (!p) return;
    if (this.cameraMode === 'hotspot' || this.cameraMode === 'character') {
      this.focusedFighterId = p.id;
      this.hotspotSwitchTimer = Math.max(this.hotspotSwitchTimer, 16);
    }
    if (!kind) {
      this.mountSystem.dismountFighter(p.id);
      (p as FighterRuntime & { activeMountKind?: string | null }).activeMountKind = null;
      p.movement.isFlying = false;
      this.callbacks.onToast?.('Đã xuống thú cưỡi');
      return;
    }
    const spec = this.mountSystem.mountFighter(p.id, kind);
    (p as FighterRuntime & { activeMountKind?: string | null }).activeMountKind = spec.id;
    if (spec.canFly) {
      p.movement.isFlying = true;
      p.pos.y = Math.max(p.pos.y, this.terrain.getHeightAt(p.pos.x, p.pos.z) + spec.cruiseAltitude);
    }
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, spec.accentColor, 4.2, 0.85);
    this.callbacks.onToast?.(`Cưỡi ${spec.nameVi} (${spec.mountedSkillVi})`);
  }

  public triggerMountSkill(): boolean {
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    const mount = this.mountSystem.getActiveMount(p.id);
    if (!mount) {
      this.cyclePlayerMount();
      return true;
    }
    if (this.mountSkillCooldown > 0) {
      this.callbacks.onToast?.(`Kỹ năng thú cưỡi đang hồi (${this.mountSkillCooldown.toFixed(1)}s)`);
      return false;
    }
    this.mountSkillCooldown = 4.0;
    const nearest = this.findNearestHostileForPlayer(38);
    if (nearest) {
      p.yaw = this.dampAngle(p.yaw, Math.atan2(nearest.pos.x - p.pos.x, nearest.pos.z - p.pos.z), 10, 0.05);
    }
    p.movement.vx += Math.sin(p.yaw) * 26;
    p.movement.vz += Math.cos(p.yaw) * 26;
    if (mount.canFly) {
      p.movement.isFlying = true;
      p.movement.vy = Math.max(p.movement.vy, 9.5);
    }
    this.vfx.spawnShockwave(p.pos.x, p.pos.y + 0.2, p.pos.z, mount.accentColor, 0.6, 8.5, 0.55);
    this.vfx.spawnBurst(p.pos.x, p.pos.y + 1.0, p.pos.z, mount.accentColor, 20, 12, 1.0);
    for (let i = 0; i < this._targetsCache.length; i++) {
      const t = this._targetsCache[i];
      if (t.dead || t.team === p.team) continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (d <= 12 + t.radius) {
        this._knockVec.set(t.pos.x - p.pos.x, 0, t.pos.z - p.pos.z).normalize();
        this.applyDamageToAnyTarget(t.id, Math.round(p.attackPower * 2.1), this._knockVec, 11.5, 'stun', true, p, p.team);
      }
    }
    this.battlefield.hitTrapOrStructureAt(p.pos, p.attackPower * 2.2, p.team);
    p.activeSkillName = `${mount.nameVi}: ${mount.mountedSkillVi}`;
    this.audio.playMovementSfx(mount.canFly ? 'sonic' : 'meteor', p.pos);
    return true;
  }

  public triggerWeaponSpecial(): boolean {
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    const weaponId = this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id;
    const res = this.weaponManager.triggerWeaponSpecial(p, weaponId, this._targetsCache, this.vfx, this.combat);
    if (res.triggered) {
      this.battlefield.hitTrapOrStructureAt(p.pos, p.attackPower * 1.5, p.team);
      this.audio.director.playWeaponEvent(
        'ultimate_attack',
        resolveWeaponFamily(p.charDef.weapon, p.charDef.charClass),
        { worldPos: p.pos },
      );
      return true;
    }
    return false;
  }

  public upgradeEquippedWeapon(): boolean {
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p) return false;
    const weaponId = this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id;
    const st = this.weaponManager.getState(p.id, weaponId);
    const cost = st.upgradeLevel * 60;
    if (st.upgradeLevel >= 10) {
      this.callbacks.onToast?.('Thần binh đã đạt cấp tối đa (Lv.10)!');
      return false;
    }
    if (this.gold < cost) {
      this.callbacks.onToast?.(`Cần ${cost} Vàng để rèn nâng cấp vũ khí!`);
      return false;
    }
    this.gold -= cost;
    this.saveState.gold = this.gold;
    const res = this.weaponManager.upgradeWeapon(p.id, weaponId);
    const eff = this.weaponManager.getEffectiveStats(weaponId, res.newLevel);
    this.setEquipmentStats(eff.atkBonus + 18, this.bonusMaxHp);
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 4.5, 0.9);
    this.audio.playUiSfx('upgrade');
    this.callbacks.onToast?.(`Rèn thành công ${eff.spec.weaponCode} lên Lv.${res.newLevel} (+${eff.atkBonus} ATK)!`);
    return true;
  }

  public equipVisualWeapon(weaponId: string) {
    const p = this.playerFighter;
    const w = getWeaponById(weaponId);
    if (!p || !w) return;
    this.saveState.equippedWeaponId = w.id;
    persistRpgSaveState(this.saveState);
    this.weaponManager.equipWeapon(p, w.id);
    p.rig.applyAppearance({
      ...this.toFighterAppearance(p.charDef, p.evolutionTier, w.id),
      weapon: w.weaponStyle,
      weaponId: w.id,
      accentColor: w.accentColor,
    });
    const st = this.weaponManager.getState(p.id, w.id);
    const eff = this.weaponManager.getEffectiveStats(w.id, st.upgradeLevel);
    this.setEquipmentStats(eff.atkBonus + 18, this.bonusMaxHp);
    this.audio.playUiSfx('equip');
    this.callbacks.onToast?.(`Đã trang bị ${w.weaponCode}: ${w.nameVi} (${w.specialSkill})`);
  }

  public equipVisualOutfit(outfitStyleId: string) {
    const p = this.playerFighter;
    const o = OUTFIT_CATALOG.find((item) => item.styleId === outfitStyleId);
    if (!p || !o) return;
    this.saveState.equippedOutfitId = o.styleId;
    persistRpgSaveState(this.saveState);
    p.rig.applyAppearance({
      ...this.toFighterAppearance(p.charDef, p.evolutionTier),
      outfitStyle: o.styleId,
      armor: o.armorStyle,
      helm: o.helmStyle,
      boots: o.bootStyle,
      capeEnabled: o.capeEnabled,
      primaryColor: o.primaryColor,
      accentColor: o.accentColor,
    });
    this.setEquipmentStats(this.bonusPower, o.hpBonus);
    this.audio.playUiSfx('equip');
    this.callbacks.onToast?.(`Đã thay giáp 3D: ${o.nameVi}`);
  }

  public switchMap(mapId: BattlefieldMapId) {
    this.currentMap = getMapConfig(mapId);
    this.pipeline.lighting.applyMapTheme(this.currentMap);
    this.regenerateWorld(this.currentMap.seed, this.currentMap);
  }

  public setAutoBattle(enabled: boolean) {
    this.autoBattle = enabled;
    this.autoCamTimer = 0;
    this.saveState.settings.autoBattle = enabled;
    this.saveState = persistRpgSaveState(this.saveState);
    if (enabled) {
      if (this.cameraMode === 'manual') {
        this.setCameraMode('hotspot');
      }
    } else {
      if (this.playerFighter) {
        this.playerFighter.aiState = 'IDLE';
      }
      if (this.cameraMode === 'hotspot') {
        this.setCameraMode('manual');
      }
    }
  }

  public setPlayerImmortal(enabled: boolean) {
    this.audio.unlock();
    this.playerImmortal = enabled;
    this.saveState.settings.playerImmortal = enabled;
    this.saveState = persistRpgSaveState(this.saveState);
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
      this.audio.playUiSfx('immortal');
    }
  }

  public triggerInvasionWave() {
    this.audio.unlock();
    this.invasion.spawnWave();
    this.audio.playBossRoar();
  }

  public activateBerserk(): boolean {
    this.audio.unlock();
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
    this.triggerShake(0.32, 0.25);
    this.audio.playUiSfx('berserk');
    return true;
  }

  public triggerSkillSlot(slot: number) {
    this.audio.unlock();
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
      outfitStyle: this.playerFighter.charDef.outfitStyle,
      race: this.playerFighter.charDef.race,
      bodyMorph: this.playerFighter.charDef.bodyMorph,
      evolutionTier: this.playerFighter.evolutionTier,
    });
    this.audio.playUiSfx('equip');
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
    this.skillVfx.budget.setQuality(quality);
    this.vfx.setQuality(quality);
    this.terrain.waterUniforms.uFastMode.value = quality === 'low' ? 1 : 0;
    this.saveState.settings.quality = quality;
    this.saveState = persistRpgSaveState(this.saveState);
  }

  public setTimeOfDay(tod: TimeOfDay) {
    this.pipeline.lighting.applyTimeOfDay(tod);
    this.terrain.waterUniforms.uSkyColor.value.copy(this.pipeline.lighting.skyUniforms.uHorizonColor.value);
    this.terrain.waterUniforms.uSunDir.value.copy(this.pipeline.lighting.skyUniforms.uSunDir.value);
    this.saveState.settings.timeOfDay = tod;
    this.saveState = persistRpgSaveState(this.saveState);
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
    this.crowd.setTerrain(this.terrain);
    this.skillVfx.setTerrain(this.terrain);
    this.battleDirector.setTerrain(this.terrain);
    this.battlefield.setTerrain(this.terrain);
    this.enemies = new EnemyManager(this.terrain, this.textures, this.vfx);
    this.scene.add(this.enemies.group);

    this.movementEngine = this.createMovementEngine();
    this.movementEngine.setObstacleGrid(this.environment.obstacleGrid);
    this.ai.setMovementEngine(this.movementEngine);
    this.ai.setVfxSystem(this.vfx);

    this.combat = this.createCombatSystem();
    this.combat.setSkillVfxManager(this.skillVfx);
    this.combat.setMovementEngine(this.movementEngine);
    this.combat.setObstacleGrid(this.environment.obstacleGrid);
    this.scene.add(this.combat.summonGroup);

    this.spawn30Fighters(activeCharId);
    this.invasion.reconfigureWorld(this.terrain, this.environment.obstacles, cfg.dropZoneRadius);
    this.invasion.spawnWave();
    this.audio.director.setWorldGeometry(this.environment.obstacles, (x, z) => this.terrain.getHeightAt(x, z));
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
    this.audio.unlock();
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    if (kind === 'hp' && p.hp < p.maxHp) {
      const heal = Math.round(p.maxHp * 0.45);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      this.emitFloatingNumber(p.pos, `+${heal}`, 'heal');
      this.vfx.spawnBurst(p.pos.x, p.pos.y + 1.2, p.pos.z, 0x22c55e, 18, 4.5, 0.9);
      this.audio.playUiSfx('potion_hp');
      return true;
    }
    if (kind === 'mp' && p.mp < p.maxMp) {
      const restore = Math.round(p.maxMp * 0.5);
      p.mp = Math.min(p.maxMp, p.mp + restore);
      this.vfx.spawnBurst(p.pos.x, p.pos.y + 1.2, p.pos.z, 0x38bdf8, 18, 4.5, 0.9);
      this.audio.playUiSfx('potion_mp');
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
  // PLAYER COMBAT, ULTRA MOVEMENT SKILLS & KEYBINDS
  // =========================================================================
  public triggerMovementCategory(categoryOrId: MovementCategoryId | number | string, ignoreCooldown = false): boolean {
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    if (p.combatMove) {
      const prog = p.combatMoveTimer / Math.max(0.08, p.combatMoveDuration);
      const win = getCombatCancelWindow(p.combatMove, prog, p.dodgeCounterTimer);
      const isFlight = categoryOrId === 'free_flight' || categoryOrId === 'spiral_flight';
      const isDash =
        categoryOrId === 'lightning_dash' ||
        categoryOrId === 'teleport_dash' ||
        categoryOrId === 'hyper_slide' ||
        categoryOrId === 'grappling_hook';
      if ((isFlight && win.allowFlight) || (isDash && win.allowDash) || ignoreCooldown) {
        p.combatMove = null;
        p.combatMoveAnim = 'none';
      }
    }
    const nearest = this.findNearestHostileForPlayer(95);
    const targetHint: MovementTargetHint | null = nearest
      ? { id: nearest.id, name: nearest.name, pos: nearest.pos, radius: nearest.radius }
      : null;

    if (categoryOrId === 'world_travel') {
      const yawRef = { yaw: p.yaw };
      const res = this.movementEngine.executeMovementSkill(
        p.movement,
        categoryOrId,
        p.pos,
        yawRef,
        this.environment.obstacles,
        targetHint,
        ignoreCooldown,
      );
      p.yaw = yawRef.yaw;
      return Boolean(res);
    }

    const yawRef = { yaw: p.yaw };
    const fired = this.movementEngine.executeMovementSkill(
      p.movement,
      categoryOrId,
      p.pos,
      yawRef,
      this.environment.obstacles,
      targetHint,
      ignoreCooldown,
    );
    p.yaw = yawRef.yaw;
    if (fired) {
      p.activeSkillName = fired.name;
      this.stamina = Math.max(0, this.stamina - Math.min(18, fired.staminaCost * 0.5));
      if (fired.behavior === 'pursuit_lock' || fired.behavior === 'aerial_chase') {
        p.targetId = targetHint?.id || p.targetId;
      }
      return true;
    }
    return false;
  }

  public executeSupermanMovement(id: SupermanSkillId, ignoreCooldown = false): boolean {
    if (id === 'FLASH_BLINK') return false;
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    const nearest = this.findNearestHostileForPlayer(110);
    const targetHint: MovementTargetHint | null = nearest
      ? { id: nearest.id, name: nearest.name, pos: nearest.pos, radius: nearest.radius }
      : null;
    const yawRef = { yaw: p.yaw };
    const fired = this.movementEngine.executeSupermanSkill(
      p.movement,
      id,
      p.pos,
      yawRef,
      this.environment.obstacles,
      targetHint,
      ignoreCooldown,
    );
    p.yaw = yawRef.yaw;
    if (fired) {
      p.activeSkillName = p.movement.activeSkillName;
      this.stamina = Math.max(0, this.stamina - Math.min(18, fired.staminaCost * 0.45));
      this.audio.director.playWeaponEvent(
        'highspeed_rush',
        resolveWeaponFamily(p.charDef.weapon, p.charDef.charClass),
        { worldPos: p.pos, impactForce: 1.05 },
      );
      return true;
    }
    return false;
  }

  public setPlayerMovementArchetype(archetypeId: MovementArchetypeId) {
    const p = this.playerFighter;
    if (!p) return;
    this.movementEngine.switchArchetype(p.movement, archetypeId);
    this.vfx.spawnMagicCircle(p.pos.x, p.pos.y, p.pos.z, p.movement.profile.accentColorHex, 4.2, 0.85);
    this.audio.playMovementSfx('god', 0);
  }

  public togglePlayerSprintMode() {
    this.sprintToggle = !this.sprintToggle;
    if (this.sprintToggle) {
      this.triggerMovementCategory('super_speed', true);
    }
  }

  public getMovementKeybinds(): MovementKeybinds {
    return { ...this.movementKeybinds };
  }

  public setMovementKeybind(action: MovementActionKey, code: string) {
    this.movementKeybinds = { ...this.movementKeybinds, [action]: code };
    this.saveState.settings.movementKeybinds = { ...this.movementKeybinds };
    this.saveState = persistRpgSaveState(this.saveState);
  }

  public resetMovementKeybinds() {
    this.movementKeybinds = { ...DEFAULT_MOVEMENT_KEYBINDS, sprint: 'ShiftLeft' };
    this.saveState.settings.movementKeybinds = { ...this.movementKeybinds };
    this.saveState = persistRpgSaveState(this.saveState);
  }

  private tryJump() {
    const p = this.playerFighter;
    if (!p || p.dead || p.animState === 'dodge') return;
    if (p.combatMove) {
      const prog = p.combatMoveTimer / Math.max(0.08, p.combatMoveDuration);
      const win = getCombatCancelWindow(p.combatMove, prog, p.dodgeCounterTimer);
      if (!win.allowJump) return;
      p.combatMove = null;
      p.combatMoveAnim = 'none';
    }
    if (p.pendingSkill) {
      p.pendingSkill = null;
    }
    const m = p.movement;
    if (m.isFlying) {
      m.vy = Math.max(m.vy, m.profile.flightClimbSpeed * 0.85);
      return;
    }
    if (m.wallRunTimer > 0 && !m.grounded) {
      this.triggerMovementCategory('super_jump', true);
      return;
    }
    if (m.grounded || m.coyoteTimer > 0 || this.coyoteTimer > 0) {
      if (this.keys[this.movementKeybinds.sprint] || this.keys['ShiftLeft'] || m.superSpeedTimer > 0) {
        this.triggerMovementCategory('super_jump', true);
      } else {
        m.vy = m.profile.jumpVelocity;
        if (this._moveDir.lengthSq() > 0.01) {
          m.vx += this._moveDir.x * 16;
          m.vz += this._moveDir.z * 16;
          p.yaw = this.dampAngle(p.yaw, Math.atan2(this._moveDir.x, this._moveDir.z), 12, 0.05);
        }
        m.grounded = false;
        m.jumpCount = 1;
        this.coyoteTimer = 0;
        m.coyoteTimer = 0;
        p.animState = 'jump';
        p.animTimer = 0;
        this.audio.playMovementSfx('takeoff', 0);
      }
    } else if (m.jumpCount < m.profile.maxJumps) {
      this.triggerMovementCategory('multi_jump', true);
    }
  }

  public tryDodge() {
    const p = this.playerFighter;
    if (!p || p.dead || this.dodgeCooldown > 0 || this.stamina < 10) return;
    this.stamina -= 10;
    this.dodgeCooldown = 0.55;
    p.invulnTimer = 0.45;
    p.pendingSkill = null;
    p.combatMove = null;
    p.combatMoveAnim = 'none';
    this.combat.notifyDodgeWindow(p, 0.95);

    const nearest = this.findNearestHostileForPlayer(14);
    const holdingBack = Boolean(this.keys['KeyS'] || this.keys['ArrowDown']);
    const holdingStrafe = Boolean(this.keys['KeyA'] || this.keys['KeyD'] || this.keys['ArrowLeft'] || this.keys['ArrowRight']);

    if (holdingBack && !p.combatMoveCooldowns['spin_attack']) {
      this.combat.startDynamicCombatMove(p, 'spin_attack', nearest ? nearest.pos : null, this.comboStep);
      this.triggerBanterWithVoice(p, 'dodge', 2);
      return;
    }
    if (holdingStrafe && !p.combatMoveCooldowns['side_dodge_strike']) {
      const dir = this._moveDir.lengthSq() > 0.01 ? { x: this._moveDir.x, z: this._moveDir.z } : undefined;
      this.combat.startDynamicCombatMove(p, 'side_dodge_strike', nearest ? nearest.pos : null, this.comboStep, dir);
      this.triggerBanterWithVoice(p, 'dodge', 2);
      return;
    }

    if (this._moveDir.lengthSq() > 0.01) {
      p.dodgeDir.copy(this._moveDir).normalize();
      p.yaw = this.dampAngle(p.yaw, Math.atan2(p.dodgeDir.x, p.dodgeDir.z), 14, 0.05);
    } else {
      p.dodgeDir.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    }

    if (p.movement.cooldowns[8] <= 0) {
      this.triggerMovementCategory('lightning_dash', false);
    } else {
      p.animState = 'dodge';
      p.animTimer = 0;
      p.movement.vx += p.dodgeDir.x * 20;
      p.movement.vz += p.dodgeDir.z * 20;
      this.vfx.spawnAfterimage(p.pos.x, p.pos.y, p.pos.z, p.yaw, 0x38bdf8);
      this.vfx.spawnBurst(p.pos.x, p.pos.y + 0.5, p.pos.z, 0x7dd3fc, 12, 4, 0.7);
      this.audio.playMovementSfx('sonic', 0);
    }
    this.triggerBanterWithVoice(p, 'dodge', 2);
  }

  public triggerCombatMove(moveId: CombatMoveId, dirOverride?: { x: number; z: number }): boolean {
    const p = this.playerFighter;
    if (!p || p.dead) return false;
    const range =
      moveId === 'grapple_attack' || moveId === 'teleport_strike' || moveId === 'air_chase' || moveId === 'weapon_throw'
        ? 26
        : 10;
    const nearest = this.findNearestHostileForPlayer(range);
    const nextStep = this.comboResetTimer > 0 ? (this.comboStep % 3) + 1 : 1;
    const ok = this.combat.startDynamicCombatMove(p, moveId, nearest ? nearest.pos : null, nextStep, dirOverride);
    if (ok) {
      this.comboStep = nextStep;
      this.comboResetTimer = 1.25;
      this.activeSkillBanner = null;
      this.activeSkillBannerTimer = 0;
    }
    return ok;
  }

  public triggerPrimaryAttack() {
    const p = this.playerFighter;
    if (!p || p.dead || p.animState === 'dodge') return;

    const dirOverride =
      this._moveDir.lengthSq() > 0.01 ? { x: this._moveDir.x, z: this._moveDir.z } : undefined;
    const m = p.movement;

    let moveId: CombatMoveId = 'running_slash';
    if (p.dodgeCounterTimer > 0 && (p.combatMoveCooldowns['counter_attack'] || 0) <= 0) {
      moveId = 'counter_attack';
    } else if (m.isFlying) {
      moveId = this.keys['ControlLeft'] ? 'dive_attack' : 'flying_attack';
    } else if (m.wallRunTimer > 0 && !m.grounded) {
      moveId = 'wall_jump_attack';
    } else if (!m.grounded) {
      moveId = this.keys['ControlLeft'] ? 'dive_attack' : 'aerial_combo';
    } else if (m.slideTimer > 0 || p.slideTimer > 0) {
      moveId = 'sliding_attack';
    } else if (this.comboStep === 3 && this.comboResetTimer > 0 && (p.combatMoveCooldowns['overhead_flurry_5'] || 0) <= 0) {
      moveId = 'overhead_flurry_5';
    } else if (this.comboStep === 2 && this.comboResetTimer > 0 && (p.combatMoveCooldowns['dual_side_sweep'] || 0) <= 0) {
      moveId = 'dual_side_sweep';
    } else if (m.vy > 4.0) {
      moveId = 'jump_attack';
    }

    if (this.playerFighter) {
      this.battlefield.hitTrapOrStructureAt(this.playerFighter.pos, this.playerFighter.attackPower, this.playerFighter.team);
    }
    this.triggerCombatMove(moveId, dirOverride);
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
      this.audio.playUiSfx('level_up');
    }
    this.saveState.level = this.level;
    this.saveState.xp = this.xp;
    this.saveState.xpToNext = this.xpToNext;
    this.saveState.gold = this.gold;
    this.saveState = persistRpgSaveState(this.saveState);
  }

  private handleLegacyEnemyKilled(enemy: EnemyEntity) {
    this.grantRewards(enemy.xpReward, enemy.goldReward);
    if (enemy.kind === 'boss') {
      this.victoryBannerTimer = 5.5;
      this.audio.playVictoryFanfare();
      this.saveState.essence += 3;
      if (enemy.bossDef && !this.saveState.defeatedBossIds.includes(enemy.bossDef.id)) {
        this.saveState.defeatedBossIds.push(enemy.bossDef.id);
      }
      this.saveState = persistRpgSaveState(this.saveState);
      this.advanceStoryMissionProgress('kill_boss', enemy.bossDef?.id);
    } else {
      this.advanceStoryMissionProgress('kill_enemy');
    }
    this.callbacks.onEnemyDefeated(enemy.kind, enemy.xpReward, enemy.goldReward, enemy.name);
  }

  private triggerShake(intensity: number, duration: number, worldPos?: { x: number; y?: number; z: number }) {
    if (intensity < 0.16) return;
    if (worldPos) {
      const dx = worldPos.x - this.camLookTarget.x;
      const dz = worldPos.z - this.camLookTarget.z;
      if (dx * dx + dz * dz > 42 * 42) return;
    }
    const clampedIntensity = Math.min(0.11, intensity * 0.28);
    const clampedDuration = Math.min(0.18, duration * 0.7);
    this.shakeIntensity = Math.max(this.shakeIntensity, clampedIntensity);
    this.shakeTimer = Math.max(this.shakeTimer, clampedDuration);
  }

  private emitFloatingNumber(
    worldPos: THREE.Vector3,
    amount: number | string,
    kind: FloatingDamage['kind'],
    yOffset = 2.0,
  ) {
    if (this.cameraMode === 'multistream') return;
    let text = '';
    if (typeof amount === 'number') {
      const absRounded = Math.round(Math.abs(amount));
      const formatted = absRounded.toLocaleString('vi-VN');
      text = kind === 'heal' ? `+${formatted}` : `-${formatted}`;
    } else {
      const raw = String(amount).trim();
      const match = /^([+-]?)([\d.,]+)$/.exec(raw);
      if (match) {
        const digits = Number(match[2].replace(/[.,]/g, ''));
        const prefix = match[1] || (kind === 'heal' ? '+' : '-');
        text = Number.isFinite(digits) ? `${prefix}${Math.round(digits).toLocaleString('vi-VN')}` : raw;
      } else {
        text = raw;
      }
    }
    if (!/^[+-]?[\d.,]+$/.test(text)) return;
    this._projVec.set(worldPos.x, worldPos.y + yOffset, worldPos.z).project(this.camera);
    if (this._projVec.z > 1) return;
    if (this.offlineExportPaused) {
      const nx = THREE.MathUtils.clamp((this._projVec.x + 1) * 0.5 + (Math.random() - 0.5) * 0.03, 0.05, 0.95);
      const ny = THREE.MathUtils.clamp((-this._projVec.y + 1) * 0.5 + (Math.random() - 0.5) * 0.025, 0.06, 0.92);
      const color =
        kind === 'crit'
          ? '#fde047'
          : kind === 'playerHit'
            ? '#fb7185'
            : kind === 'heal'
              ? '#4ade80'
              : '#f8fafc';
      this.offlineFloatingCallouts.push({
        nx,
        ny,
        text,
        color,
        ageNorm: 0,
        ttl: 0.72,
        maxTtl: 0.72,
      });
      if (this.offlineFloatingCallouts.length > 24) {
        this.offlineFloatingCallouts.shift();
      }
      return;
    }
    const w = Math.max(320, this.mount.clientWidth);
    const h = Math.max(240, this.mount.clientHeight);
    const rawX = ((this._projVec.x + 1) * 0.5) * w + (Math.random() - 0.5) * 44;
    const rawY = ((-this._projVec.y + 1) * 0.5) * h + (Math.random() - 0.5) * 26;
    const x = THREE.MathUtils.clamp(rawX, 56, w - 56);
    const y = THREE.MathUtils.clamp(rawY, 44, h - 56);
    this.callbacks.onFloatingDamage({
      id: this.dmgSeq++,
      x,
      y,
      amount: text,
      kind,
      createdAt: performance.now(),
    });
  }

  private pushOfflineAudioCue(kind: OfflineAudioCue['kind'], intensity: number) {
    if (!this.offlineExportPaused) return;
    if (this.offlineAudioCues.length >= 1600) return;
    // Throttle dense melee hits cleanly while letting strong crit/boss hits pass through
    if (kind === 'hit' && this.offlineSimElapsed - this.offlineLastCueAt < 0.045) return;
    this.offlineLastCueAt = this.offlineSimElapsed;
    this.offlineAudioCues.push({
      timeSec: Math.max(0, this.offlineSimElapsed),
      kind,
      intensity: THREE.MathUtils.clamp(intensity, 0.25, 1.0),
    });
  }

  public triggerSkyLineupCutscene() {
    if (this.fighters.length === 0) return;
    const p = this.playerFighter;
    const cx = p ? p.pos.x : 0;
    const cz = p ? p.pos.z : 120;
    const savedSlots: Array<{ id: string; x: number; y: number; z: number; yaw: number }> = [];

    const teamA = this.fighters.filter((f) => !f.dead && f.team === 'teamA').slice(0, 12);
    const teamB = this.fighters.filter((f) => !f.dead && f.team === 'teamB').slice(0, 12);

    const placeRow = (list: FighterRuntime[], zOffset: number, faceYaw: number) => {
      const spacing = 4.6;
      const half = (list.length - 1) * 0.5;
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        savedSlots.push({ id: f.id, x: f.pos.x, y: f.pos.y, z: f.pos.z, yaw: f.yaw });
        const px = cx + (i - half) * spacing;
        const pz = cz + zOffset;
        const gy = this.terrain.getHeightAt(px, pz);
        f.pos.set(px, gy + 30, pz);
        f.vel.set(0, 0, 0);
        f.movement.vx = 0;
        f.movement.vy = 0;
        f.movement.vz = 0;
        f.movement.isFlying = true;
        f.movement.grounded = false;
        f.grounded = false;
        f.pendingSkill = null;
        f.combatMove = null;
        f.yaw = faceYaw;
        f.animState = 'fly';
      }
    };

    placeRow(teamA, 16, Math.PI);
    placeRow(teamB, -16, 0);

    this.cutsceneState = {
      kind: 'sky_lineup',
      timer: 0,
      duration: 5.4,
      perchTimer: 0,
      dived: false,
      heroId: p ? p.id : 'player',
      heroName: p ? p.charDef.name : 'Liên Minh Đại Tướng',
      heroLine: 'Dàn đội hình 30m trên không — Chuẩn bị đại chiến!',
      targetPos: new THREE.Vector3(cx, this.terrain.getHeightAt(cx, cz) + 30, cz),
      savedSlots,
    };
    this.callbacks.onToast?.('Cảnh Quay Điện Ảnh: Toàn thể Tướng dàn hàng 30m trên không!');
  }

  public triggerHighGroundAmbushCutscene() {
    const hero = this.getFocusedFighter() || this.playerFighter;
    if (!hero || hero.dead) return;
    const target =
      this.findNearestHostileForPlayer(90) ||
      this._targetsCache.find((t) => !t.dead && t.team !== hero.team) ||
      null;
    const tx = target ? target.pos.x : hero.pos.x;
    const tz = target ? target.pos.z : hero.pos.z - 22;
    const ty = target ? (target.isBoss && target.headPos ? target.headPos.y : target.pos.y) : this.terrain.getHeightAt(tx, tz);

    const perchX = tx + 10;
    const perchZ = tz + 14;
    const perchY = this.terrain.getHeightAt(perchX, perchZ) + 15.5;
    hero.pos.set(perchX, perchY, perchZ);
    hero.vel.set(0, 0, 0);
    hero.movement.vx = 0;
    hero.movement.vy = 0;
    hero.movement.vz = 0;
    hero.movement.isFlying = true;
    hero.movement.grounded = false;
    hero.grounded = false;
    hero.pendingSkill = null;
    hero.combatMove = null;
    hero.yaw = Math.atan2(tx - perchX, tz - perchZ);
    hero.animState = 'idle';

    const lines = [
      'Mấy con chó này, hôm nay tới số rồi!',
      'Đứng từ trên cao nhìn xuống — lũ quái vật thật nhỏ bé!',
      'Nhìn kỹ đi... Thiên Giáng Phục Kích!',
    ];
    const heroLine = lines[Math.floor(Math.random() * lines.length)];

    this.cutsceneState = {
      kind: 'high_ground_ambush',
      timer: 0,
      duration: 3.1,
      perchTimer: 1.65,
      dived: false,
      heroId: hero.id,
      heroName: hero.charDef.name,
      heroLine,
      targetPos: new THREE.Vector3(tx, ty, tz),
      savedSlots: [],
    };
    this.highGroundCooldown = 295;
    this.voice.speak(heroLine, hero.charDef.voiceProfile, 5, (l) => (this.voiceLineText = l), hero.pos);
    this.vfx.spawnMagicCircle(perchX, perchY - 0.5, perchZ, 0xfacc15, 3.8, 1.5);
  }

  // =========================================================================
  // UNIFIED TARGET & DAMAGE DISPATCH (O(1) Map Lookups + Boss Head Targeting)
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
    headPos?: THREE.Vector3,
    hitboxes?: BossWorldHitboxes,
  ): DamageableTarget {
    let slot = this._targetPool[idx];
    if (!slot) {
      slot = { id, name, team, pos, headPos, hitboxes, radius, hp, maxHp, dead, isStealthed, isBoss };
      this._targetPool.push(slot);
    } else {
      slot.id = id;
      slot.name = name;
      slot.team = team;
      slot.pos = pos;
      slot.headPos = headPos;
      slot.hitboxes = hitboxes;
      slot.radius = radius;
      slot.hp = hp;
      slot.maxHp = maxHp;
      slot.dead = dead;
      slot.isStealthed = isStealthed;
      slot.isBoss = isBoss;
    }
    return slot;
  }

  private getPooledHeadVec(idx: number): THREE.Vector3 {
    let v = this._headPosPool[idx];
    if (!v) {
      v = new THREE.Vector3();
      this._headPosPool.push(v);
    }
    return v;
  }

  private getPooledBossHitboxes(idx: number): BossWorldHitboxes {
    let hb = this._bossHitboxPool[idx];
    if (!hb) {
      hb = {
        head: { zone: 'head', pos: new THREE.Vector3(), radius: 4.5 },
        body: { zone: 'body', pos: new THREE.Vector3(), radius: 6.2 },
        legs: { zone: 'legs', pos: new THREE.Vector3(), radius: 5.5 },
        armor: { zone: 'armor', pos: new THREE.Vector3(), radius: 6.8 },
      };
      this._bossHitboxPool.push(hb);
    }
    return hb;
  }

  private rebuildTargetsCache() {
    this._targetsCache.length = 0;
    this._targetById.clear();
    this._fighterById.clear();
    this._invMonsterById.clear();
    this._legacyEnemyById.clear();
    let poolIdx = 0;
    let headIdx = 0;
    let bossBoxIdx = 0;

    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      this._fighterById.set(f.id, f);
      const t = this.allocPooledTarget(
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
        undefined,
        undefined,
      );
      this._targetsCache.push(t);
      this._targetById.set(t.id, t);
    }

    for (let i = 0; i < this.invasion.monsters.length; i++) {
      const m = this.invasion.monsters[i];
      this._invMonsterById.set(m.id, m);
      if (m.state === 'falling') continue;
      let headPos: THREE.Vector3 | undefined;
      let hitboxes: BossWorldHitboxes | undefined;
      if (m.isBoss) {
        headPos = this.getPooledHeadVec(headIdx++).set(m.pos.x, m.pos.y + 15.5, m.pos.z);
        hitboxes = this.getPooledBossHitboxes(bossBoxIdx++);
        hitboxes.head.pos.copy(headPos);
        hitboxes.head.radius = Math.max(3.6, m.radius * 0.65);
        hitboxes.body.pos.set(m.pos.x, m.pos.y + 9.2, m.pos.z);
        hitboxes.body.radius = Math.max(4.5, m.radius * 0.92);
        hitboxes.legs.pos.set(m.pos.x, m.pos.y + 3.2, m.pos.z);
        hitboxes.legs.radius = Math.max(4.0, m.radius * 0.85);
        hitboxes.armor.pos.set(m.pos.x, m.pos.y + 10.6, m.pos.z);
        hitboxes.armor.radius = Math.max(5.0, m.radius * 1.02);
      }
      const t = this.allocPooledTarget(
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
        headPos,
        hitboxes,
      );
      this._targetsCache.push(t);
      this._targetById.set(t.id, t);
    }

    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const e = this.enemies.enemies[i];
      this._legacyEnemyById.set(e.id, e);
      let headPos: THREE.Vector3 | undefined;
      let hitboxes: BossWorldHitboxes | undefined;
      if (e.kind === 'boss') {
        headPos = this.getPooledHeadVec(headIdx++);
        hitboxes = this.getPooledBossHitboxes(bossBoxIdx++);
        if (e.bossRig) {
          e.bossRig.getHitboxesWorld(hitboxes);
          headPos.copy(hitboxes.head.pos);
        } else {
          const hY = getEnemyHeadHeight(e);
          headPos.set(e.pos.x, e.pos.y + hY, e.pos.z);
          hitboxes.head.pos.copy(headPos);
          hitboxes.head.radius = Math.max(3.8, e.radius * 0.65);
          hitboxes.body.pos.set(e.pos.x, e.pos.y + hY * 0.56, e.pos.z);
          hitboxes.body.radius = Math.max(4.8, e.radius * 0.92);
          hitboxes.legs.pos.set(e.pos.x, e.pos.y + hY * 0.22, e.pos.z);
          hitboxes.legs.radius = Math.max(4.2, e.radius * 0.85);
          hitboxes.armor.pos.set(e.pos.x, e.pos.y + hY * 0.68, e.pos.z);
          hitboxes.armor.radius = Math.max(5.2, e.radius * 1.02);
        }
      }
      const t = this.allocPooledTarget(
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
        headPos,
        hitboxes,
      );
      this._targetsCache.push(t);
      this._targetById.set(t.id, t);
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
    attackerIsBoss = false,
    hitZone?: BossHitZone,
    hitWorldPos?: THREE.Vector3,
  ): boolean {
    const fighter = this._fighterById.get(targetId);
    if (fighter) {
      if (fighter.dead || fighter.invulnTimer > 0) return false;
      const counterMult = attackerFighter
        ? getClassCounterMultiplier(attackerFighter.charDef.charClass, fighter.charDef.charClass).multiplier
        : 1.0;
      const armorScale = fighter.armorBreakTimer > 0 ? 1.0 : 100 / (100 + fighter.defense * 2.1);
      const shieldMult = fighter.shieldTimer > 0 ? 0.42 : 1.0;
      const dmg = Math.max(1, Math.round(rawAmount * counterMult * armorScale * shieldMult));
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
      fighter.heatScore += isCrit ? 12 : 6;
      if (attackerFighter) attackerFighter.heatScore += isCrit ? 12 : 5;

      // User Requirement:
      // 1. Hero-vs-Hero: ZERO knockback / ZERO ragdoll (`heroesImmuneToHitPhysics = true`).
      // 2. Colossal Boss hits Hero: Launch Hero 8m-20m away with painful blood splash, NO silence lockout!
      if (attackerIsBoss) {
        const launchDist = THREE.MathUtils.clamp(8 + (knockForce / 22) * 10, 8, 18);
        const pushSpeed = launchDist * 1.9;
        fighter.vel.x = knockDir.x * pushSpeed;
        fighter.vel.z = knockDir.z * pushSpeed;
        fighter.knockSlideTimer = 0.55;
        fighter.movement.vx = knockDir.x * pushSpeed * 0.65;
        fighter.movement.vz = knockDir.z * pushSpeed * 0.65;
        fighter.movement.vy = Math.min(13.5, Math.max(fighter.movement.vy, 8.8 + (launchDist - 8) * 0.35));
        fighter.movement.grounded = false;
        fighter.movement.wasAirborne = true;
        fighter.grounded = false;
        fighter.velY = fighter.movement.vy;
        fighter.silenceTimer = 0;
        fighter.stunTimer = 0;
        fighter.aiPhase = 'PURSUIT';
        fighter.aiPhaseTimer = 5.0;
        fighter.animState = 'knockback';
        fighter.animTimer = 0;
        this.vfx.spawnShockwave(fighter.pos.x, fighter.pos.y + 0.4, fighter.pos.z, 0xb91c1c, 0.5, 5.8, 0.4);
        this.vfx.spawnBurst(fighter.pos.x, fighter.pos.y + 1.15, fighter.pos.z, 0xb91c1c, 16, 10, 0.92);
        this.vfx.spawnBurst(fighter.pos.x, fighter.pos.y + 1.1, fighter.pos.z, 0xef4444, 10, 7.5, 0.78);
        this.emitFloatingNumber(fighter.pos, `-${dmg}`, 'playerHit', 2.4);
        if (fighter.isPlayer) this.triggerShake(0.32, 0.25);
      } else if (ENGINE_TUNING_100.heroesImmuneToHitPhysics) {
        fighter.hitStunTimer = 0;
        fighter.stunTimer = 0;
        fighter.slowTimer = 0;
        resetRagdollState(fighter.ragdoll);
        if (effect === 'armorBreak') {
          fighter.armorBreakTimer = Math.max(fighter.armorBreakTimer, 4.5);
        }
      } else {
        const hasPoise =
          immortalPlayer ||
          fighter.invulnTimer > 0 ||
          fighter.pendingSkill?.category === 'ultimate' ||
          Boolean(fighter.combatMove?.isAerial) ||
          fighter.movement.isFlying ||
          fighter.movement.spiralTimer > 0;

        const hitPhys = applyHitPhysics(fighter.ragdoll, {
          attackerPos: attackerFighter?.pos || null,
          attackerWeapon: attackerFighter?.charDef.weapon,
          victimPos: fighter.pos,
          victimYaw: fighter.yaw,
          victimGrounded: fighter.grounded,
          victimVelY: fighter.velY,
          victimRadius: fighter.radius,
          knockDir,
          rawKnockForce: knockForce,
          effect,
          element: mapSkillElementToPhysics(attackerFighter?.pendingSkill?.element),
          isCrit,
          isHeavySkill: Boolean(attackerFighter?.pendingSkill?.category === 'ultimate' || knockForce >= 9),
          immortalScale: immortalPlayer ? 0.35 : 1.0,
          hasPoise,
        });

        if (immortalPlayer) {
          fighter.hitStunTimer = 0;
          fighter.ragdoll.wasLaunched = false;
          fighter.ragdoll.knockdownTimer = 0;
          fighter.ragdoll.getUpTimer = 0;
        } else {
          fighter.hitStunTimer = Math.max(fighter.hitStunTimer, hitPhys.hitStunDuration);
        }
        fighter.vel.x += hitPhys.impulseX;
        fighter.vel.z += hitPhys.impulseZ;
        if (hitPhys.impulseY > 0) {
          fighter.movement.vy = Math.max(fighter.movement.vy, hitPhys.impulseY);
          fighter.movement.grounded = false;
          fighter.movement.wasAirborne = true;
          fighter.velY = fighter.movement.vy;
          fighter.grounded = false;
        }
        if (hitPhys.animOverride && !fighter.pendingSkill && !fighter.combatMove && !hasPoise) {
          fighter.animState = hitPhys.animOverride;
          fighter.animTimer = 0;
        }
        if (effect === 'stun') fighter.stunTimer = Math.max(fighter.stunTimer, 0.4);
        if (effect === 'timeFreeze') fighter.stunTimer = Math.max(fighter.stunTimer, 0.45);
        if (effect === 'slow') fighter.slowTimer = Math.max(fighter.slowTimer, 1.8);
        if (effect === 'armorBreak') fighter.armorBreakTimer = Math.max(fighter.armorBreakTimer, 4.5);
        if (immortalPlayer) {
          fighter.stunTimer = 0;
        }
        if (effect === 'reverseGravity') {
          const lift = immortalPlayer ? 11.5 : 17.5;
          fighter.movement.vy = Math.max(fighter.movement.vy, lift);
          fighter.movement.grounded = false;
          fighter.movement.wasAirborne = true;
          fighter.velY = fighter.movement.vy;
          fighter.grounded = false;
        } else if (effect === 'airborne' && fighter.grounded && !immortalPlayer) {
          fighter.movement.vy = Math.max(fighter.movement.vy, 9.8);
          fighter.movement.grounded = false;
          fighter.movement.wasAirborne = true;
          fighter.velY = fighter.movement.vy;
          fighter.grounded = false;
        }
      }

      if (fighter.shieldTimer > 0 || fighter.counterTimer > 0) {
        fighter.rig.triggerShieldImpact();
        this.audio.director.playWeaponEvent(
          fighter.counterTimer > 0 ? 'perfect_parry' : 'shield_block',
          resolveWeaponFamily(fighter.charDef.weapon, fighter.charDef.charClass),
          { worldPos: fighter.pos },
        );
      }

      if (Math.random() < 0.18) {
        this.triggerBanterWithVoice(fighter, knockForce >= 7.5 ? 'knockback' : 'hit', 2);
      }

      if (fighter.counterTimer > 0 && attackerFighter && !attackerFighter.dead) {
        const refl = Math.round(dmg * 0.7);
        attackerFighter.hp = Math.max(1, attackerFighter.hp - refl);
        this.vfx.spawnShockwave(fighter.pos.x, fighter.pos.y, fighter.pos.z, 0x38bdf8, 0.4, 3.6, 0.35);
        this.commentator.notifyEvent('counterattack', {
          actorName: fighter.charDef.name,
          targetName: attackerFighter.charDef.name,
        });
      }

      const nearCam = this.camera.position.distanceToSquared(fighter.pos) < 105 * 105;
      if (!attackerIsBoss && (fighter.isPlayer || attackerFighter?.isPlayer || fighter.id === this.focusedFighterId || attackerFighter?.id === this.focusedFighterId || nearCam)) {
        if (triggeredImmortalSurge) {
          this.audio.playUiSfx('immortal');
        } else {
          this.emitFloatingNumber(
            fighter.pos,
            `-${dmg}`,
            fighter.isPlayer ? 'playerHit' : isCrit ? 'crit' : 'normal',
            2.2,
          );
        }
      }
      if (fighter.isPlayer || attackerFighter?.isPlayer || nearCam) {
        if (this.offlineExportPaused) {
          this.pushOfflineAudioCue(
            attackerIsBoss ? 'boss' : isCrit ? 'crit' : 'hit',
            attackerIsBoss ? 0.95 : isCrit ? 0.85 : 0.58,
          );
        } else {
          const atkFam = attackerFighter
            ? resolveWeaponFamily(attackerFighter.charDef.weapon, attackerFighter.charDef.charClass)
            : 'sword';
          this.audio.director.playWeaponEvent(
            isCrit ? 'critical_hit' : fighter.defense > 20 ? 'armor_hit' : 'weapon_hit',
            atkFam,
            { worldPos: fighter.pos, material: fighter.defense > 20 ? 'armor' : 'flesh' },
          );
          if (fighter.isPlayer) {
            this.voice.playEffortGrunt(fighter.charDef.voiceProfile, 'hurt', fighter.pos);
          }
        }
      }

      if (fighter.hp <= 0 && !immortalPlayer) {
        fighter.dead = true;
        fighter.respawnTimer = 120; // Respawn after 2 minutes (120s) at a different location on the map
        fighter.pendingSkill = null;
        fighter.animState = 'death';
        this.combat.triggerFinisher(
          attackerFighter,
          fighter.pos,
          fighter.charDef.name,
          fighter.team,
          false,
        );
        this.activeFinisherBanner = null;
        this.activeFinisherBannerTimer = 0;
        if (attackerFighter) {
          attackerFighter.kills += 1;
          attackerFighter.heatScore += 28;
          this.triggerBanterWithVoice(attackerFighter, 'kill', 4, true);
          if (Math.random() < 0.45) {
            this.commentator.notifyEvent('leader_killed', {
              actorName: attackerFighter.charDef.name,
              targetName: fighter.charDef.name,
            });
          }
          if (attackerFighter.isPlayer) {
            this.grantRewards(70, 50);
            this.advanceStoryMissionProgress('kill_champion');
          }
        }
      }
      return true;
    }

    const invM = this._invMonsterById.get(targetId);
    if (invM) {
      const res = this.invasion.damageMonster(invM, rawAmount, knockDir, knockForce, effect, isCrit);
      if (attackerFighter) attackerFighter.heatScore += isCrit ? 10 : 5;
      const nearMob =
        attackerFighter?.isPlayer ||
        attackerFighter?.id === this.focusedFighterId ||
        this.camera.position.distanceToSquared(invM.pos) < 105 * 105;
      if (res.dealt > 0 && nearMob) {
        this.vfx.spawnBurst(invM.pos.x, invM.pos.y + (invM.isBoss ? 8.0 : 1.4), invM.pos.z, 0xb91c1c, 8, 7.5, 0.78);
        this.vfx.spawnBurst(invM.pos.x, invM.pos.y + (invM.isBoss ? 7.5 : 1.2), invM.pos.z, 0xef4444, 5, 5.5, 0.65);
        this.emitFloatingNumber(invM.pos, -res.dealt, isCrit ? 'crit' : 'normal', invM.isBoss ? 14.0 : 2.6);
        if (this.offlineExportPaused) {
          this.pushOfflineAudioCue(invM.isBoss ? 'boss' : isCrit ? 'crit' : 'hit', invM.isBoss ? 0.92 : isCrit ? 0.85 : 0.6);
        } else {
          this.audio.playHit(isCrit, invM.pos);
        }
      }
      if (res.killed) {
        if (invM.isBoss || nearMob) {
          this.audio.director.playBossAudio('defeat', invM.kind, invM.isBoss, invM.pos);
        }
        this.combat.triggerFinisher(
          attackerFighter,
          invM.pos,
          invM.name,
          'monster',
          invM.isBoss,
        );
        this.activeFinisherBanner = null;
        this.activeFinisherBannerTimer = 0;
        if (attackerFighter) this.banter.trySpeak(attackerFighter, 'kill', this.clock.elapsedTime);
        if (attackerFighter?.isPlayer || attackerTeam === 'teamA') {
          this.grantRewards(invM.xpReward, invM.goldReward);
          this.callbacks.onEnemyDefeated(invM.isBoss ? 'boss' : 'golem', invM.xpReward, invM.goldReward, invM.name);
          this.advanceStoryMissionProgress(invM.isBoss ? 'kill_boss' : 'kill_monster');
        }
      }
      return res.dealt > 0;
    }

    const legacy = this._legacyEnemyById.get(targetId);
    if (legacy) {
      const res = this.enemies.damageEnemy(legacy, rawAmount, knockDir, isCrit, hitZone, hitWorldPos);
      if (attackerFighter) attackerFighter.heatScore += isCrit || hitZone === 'head' ? 12 : 5;
      const nearLegacy =
        attackerFighter?.isPlayer ||
        attackerFighter?.id === this.focusedFighterId ||
        this.camera.position.distanceToSquared(legacy.pos) < 115 * 115;
      if (res.dealt > 0 && nearLegacy) {
        const yOff = legacy.kind === 'boss' ? getEnemyHeadHeight(legacy) * 0.85 : 2.6;
        const impactX = hitWorldPos ? hitWorldPos.x : legacy.pos.x;
        const impactY = hitWorldPos ? hitWorldPos.y : legacy.pos.y + yOff * 0.7;
        const impactZ = hitWorldPos ? hitWorldPos.z : legacy.pos.z;
        const isHeadShot = hitZone === 'head';
        this.vfx.spawnBurst(impactX, impactY, impactZ, isHeadShot ? 0xfacc15 : 0xb91c1c, isHeadShot ? 14 : 10, 8.2, 0.82);
        this.vfx.spawnBurst(impactX, impactY, impactZ, 0xef4444, 6, 6.0, 0.68);
        const anchorVec = hitWorldPos || legacy.pos;
        this.emitFloatingNumber(anchorVec, -res.dealt, isCrit || isHeadShot ? 'crit' : 'normal', hitWorldPos ? 0.6 : yOff);
        if (this.offlineExportPaused) {
          this.pushOfflineAudioCue(
            legacy.kind === 'boss' ? 'boss' : isCrit || isHeadShot ? 'crit' : 'hit',
            legacy.kind === 'boss' ? 0.95 : isCrit || isHeadShot ? 0.88 : 0.62,
          );
        } else {
          this.audio.playHit(isCrit || isHeadShot, anchorVec);
        }
      }
      if (legacy.bossDef) {
        if (res.phaseChanged) {
          this.voice.speakBossEvent(
            legacy.bossDef,
            'phase_change',
            (line) => {
              this.voiceLineText = line;
            },
            legacy.pos,
          );
          this.dialogueDirector.triggerEvent({
            event: 'BOSS_RAGE',
            speakerId: `boss_${legacy.id}`,
            speakerName: legacy.bossDef.name,
            role: 'boss',
            gender: 'male',
            distanceToCam: this.camera.position.distanceTo(legacy.pos),
            force: true,
          });
          this.commentator.notifyEvent('boss_spawn', {
            targetName: `${legacy.bossDef.name} (Phase ${res.phaseChanged})`,
          });
        } else if (res.dealt > legacy.maxHp * 0.08 && !res.killed && Math.random() < 0.35) {
          this.voice.speakBossEvent(
            legacy.bossDef,
            'heavy_hurt',
            (line) => {
              this.voiceLineText = line;
            },
            legacy.pos,
          );
          this.dialogueDirector.triggerEvent({
            event: legacy.hp / Math.max(1, legacy.maxHp) < 0.25 ? 'BOSS_LOW_HEALTH' : 'BOSS_ATTACK',
            speakerId: `boss_${legacy.id}`,
            speakerName: legacy.bossDef.name,
            role: 'boss',
            gender: 'male',
            distanceToCam: this.camera.position.distanceTo(legacy.pos),
          });
        }
      }
      if (res.killed) {
        this.audio.director.playBossAudio('defeat', legacy.kind, legacy.kind === 'boss', legacy.pos);
        this.combat.triggerFinisher(
          attackerFighter,
          legacy.pos,
          legacy.name,
          'monster',
          legacy.kind === 'boss',
        );
        this.activeFinisherBanner = null;
        this.activeFinisherBannerTimer = 0;
        if (legacy.bossDef) {
          this.voice.speakBossEvent(
            legacy.bossDef,
            'defeat',
            (line) => {
              this.voiceLineText = line;
            },
            legacy.pos,
          );
          this.dialogueDirector.triggerEvent({
            event: 'BOSS_DEFEATED',
            speakerId: attackerFighter?.id || `boss_${legacy.id}`,
            speakerName: attackerFighter?.charDef.name || legacy.bossDef.name,
            role: attackerFighter?.isPlayer ? 'player' : 'ally',
            gender: attackerFighter?.charDef.gender === 'Nữ' ? 'female' : 'male',
            force: true,
          });
          this.commentator.notifyEvent('leader_killed', {
            actorName: attackerFighter?.charDef.name || this.playerFighter?.charDef.name || 'Chiến Binh',
            targetName: legacy.name,
          });
        }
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
      const dx = o.pos.x - f.pos.x;
      const dz = o.pos.z - f.pos.z;
      if (dx * dx + dz * dz < 484) nearbyHostiles++;
    }
    const skillBoost = f.pendingSkill ? (f.pendingSkill.category === 'ultimate' ? 28 : 12) : 0;
    const berserkBoost = f.berserkTimer > 0 ? 25 : 0;
    return f.heatScore + nearbyHostiles * 9 + skillBoost + berserkBoost;
  }

  private getFocusedFighter(): FighterRuntime {
    const found = this._fighterById.get(this.focusedFighterId);
    if (found && !found.dead) return found;
    return this.playerFighter;
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private updateCameraDirector(dt: number, elapsed: number) {
    // 0. Movie Cutscene Camera Override (30m Sky Lineup Pan & High-Ground Ambush Face Zoom)
    if (this.cutsceneState) {
      const cs = this.cutsceneState;
      const tNorm = THREE.MathUtils.clamp(cs.timer / Math.max(0.1, cs.duration), 0, 1);
      if (cs.kind === 'sky_lineup') {
        const cx = cs.targetPos.x;
        const cy = cs.targetPos.y;
        const cz = cs.targetPos.z;
        const panX = THREE.MathUtils.lerp(cx - 24, cx + 24, tNorm);
        const camZ = cz + 28 - Math.sin(tNorm * Math.PI) * 5;
        this.camLookTarget.set(panX, cy + 1.2, cz);
        this.camCurrentPos.set(panX * 0.85 + cx * 0.15, cy + 4.2, camZ);
        this.camera.position.copy(this.camCurrentPos);
        this.camera.lookAt(this.camLookTarget);
        this.pipeline.lighting.updateSunTarget(cx, cz);
        return;
      } else {
        const hero = this._fighterById.get(cs.heroId) || this.playerFighter;
        if (hero) {
          if (!cs.dived) {
            // Dramatic face close-up while perched on high ground
            const fwdX = Math.sin(hero.yaw);
            const fwdZ = Math.cos(hero.yaw);
            this.camLookTarget.set(hero.pos.x, hero.pos.y + 1.55, hero.pos.z);
            this.camCurrentPos.set(
              hero.pos.x + fwdX * 3.1 + fwdZ * 1.1,
              hero.pos.y + 1.9,
              hero.pos.z + fwdZ * 3.1 - fwdX * 1.1,
            );
            this.camera.position.copy(this.camCurrentPos);
            this.camera.lookAt(this.camLookTarget);
            this.pipeline.lighting.updateSunTarget(hero.pos.x, hero.pos.z);
            return;
          } else {
            // Follow rocket dive straight into battle!
            this.camLookTarget.set(hero.pos.x, hero.pos.y + 1.2, hero.pos.z);
            this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, hero.pos.x + 9, 8.5, dt);
            this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, hero.pos.y + 7.5, 8.5, dt);
            this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, hero.pos.z + 11, 8.5, dt);
            this.camera.position.copy(this.camCurrentPos);
            this.camera.lookAt(this.camLookTarget);
            this.pipeline.lighting.updateSunTarget(hero.pos.x, hero.pos.z);
            return;
          }
        }
      }
    }

    // 1. Silky World-Anchored Camera Director (lockstep dt with simulation to prevent rubber-banding)
    const camDt = Math.min(Math.max(dt, 0.001), 0.05);
    if (this.manualOrbitHoldTimer > 0) {
      this.manualOrbitHoldTimer = Math.max(0, this.manualOrbitHoldTimer - camDt);
    }

    if (this.autoBattle && this.cameraMode !== 'multistream' && this.cameraMode !== 'manual') {
      this.autoCamTimer += camDt;
      if (this.autoCamTimer >= this.nextAutoCamSwitchSec) {
        this.autoCamTimer = 0;
        this.nextAutoCamSwitchSec = 10 + Math.random() * 5;
        const autoAngles: CameraAnglePreset[] = [
          'thirdPerson',
          'tracking',
          'wide',
          'orbit',
          'lowAngle',
          'skill',
          'impact',
          'closeup',
        ];
        this.autoCamAngleIdx = (this.autoCamAngleIdx + 1) % autoAngles.length;
        this.baseCameraAngle = autoAngles[this.autoCamAngleIdx];
      }
    }

    if (this.cameraMode === 'hotspot') {
      this.hotspotSwitchTimer -= camDt;
      this.hotspotEvalTimer -= camDt;

      if (this.hotspotEvalTimer <= 0) {
        this.hotspotEvalTimer = 0.65;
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
        const needSwitch =
          cur.dead ||
          (this.hotspotSwitchTimer <= 0 && hottest && hottest.id !== cur.id && (this.autoBattle || maxHeat > curHeat + 8));
        if (hottest && needSwitch) {
          this.focusedFighterId = hottest.id;
          this.hotspotSwitchTimer = 11 + Math.random() * 5;
        }
      }
    }

    // 2. Single-Screen Camera Positioning (Filtered Focus Anchor -> Smooth Duel Offset -> Smooth Floor)
    if (this.cameraMode !== 'multistream') {
      if (this.streamSlotsCache.length > 0) this.streamSlotsCache = [];
      const focus = this.cameraMode === 'manual' ? this.playerFighter : this.getFocusedFighter();
      if (!focus) return;

      const activeAngle: CameraAnglePreset =
        this.cameraMode !== 'manual' && this.transientCamTimer > 0 && this.transientCamAngle
          ? this.transientCamAngle
          : this.baseCameraAngle;
      const angleCfg = CAMERA_ANGLE_CFG[activeAngle];

      const targetSwitchedNow = focus.id !== this.lastFocusedId;
      const anchorGapSq =
        (this.camFocusAnchor.x - focus.pos.x) ** 2 +
        (this.camFocusAnchor.y - focus.pos.y) ** 2 +
        (this.camFocusAnchor.z - focus.pos.z) ** 2;

      if (targetSwitchedNow && this.cameraMode !== 'manual' && anchorGapSq > 1600) {
        this.camFocusAnchor.copy(focus.pos);
        this.camDuelOffset.set(0, 0, 0);
      } else {
        const anchorHorizRate = this.cameraMode === 'manual' ? 11.5 : 8.5;
        const anchorVertRate = focus.grounded ? 4.8 : 6.8;
        this.camFocusAnchor.x = THREE.MathUtils.damp(this.camFocusAnchor.x, focus.pos.x, anchorHorizRate, camDt);
        this.camFocusAnchor.y = THREE.MathUtils.damp(this.camFocusAnchor.y, focus.pos.y, anchorVertRate, camDt);
        this.camFocusAnchor.z = THREE.MathUtils.damp(this.camFocusAnchor.z, focus.pos.z, anchorHorizRate, camDt);
      }

      // Determine smooth opponent duel framing + Boss head height elevation + stable duel axis
      let targetDuelX = 0;
      let targetDuelY = 0;
      let targetDuelZ = 0;
      let oppPos: THREE.Vector3 | null = null;
      let oppDist = 999;
      if (focus.targetId) {
        const tg = this._targetById.get(focus.targetId);
        if (tg && !tg.dead) {
          const dSq = (tg.pos.x - focus.pos.x) ** 2 + (tg.pos.z - focus.pos.z) ** 2;
          if (dSq < ENGINE_TUNING_100.cameraDuelFrameMaxDistSq) {
            oppPos = tg.pos;
            oppDist = Math.sqrt(dSq);
            const distWeight = THREE.MathUtils.clamp((oppDist - 3.5) / 5.5, 0, 1);
            const oppWeight = (this.cameraMode === 'manual' ? 0.14 : dSq > 900 ? 0.14 : 0.22) * distWeight;
            targetDuelX = (tg.pos.x - focus.pos.x) * oppWeight;
            targetDuelZ = (tg.pos.z - focus.pos.z) * oppWeight;
            if (tg.isBoss && tg.headPos) {
              const headDiff = Math.max(0, tg.headPos.y - focus.pos.y);
              targetDuelY = Math.min(4.8, headDiff * 0.25);
            }
          }
        }
      }

      this.camDuelOffset.x = THREE.MathUtils.damp(this.camDuelOffset.x, targetDuelX, 4.2, camDt);
      this.camDuelOffset.y = THREE.MathUtils.damp(this.camDuelOffset.y, targetDuelY, 3.6, camDt);
      this.camDuelOffset.z = THREE.MathUtils.damp(this.camDuelOffset.z, targetDuelZ, 4.2, camDt);

      // Velocity lead for sweeping long-distance chases
      const speedHoriz = focus.movement?.speedHoriz || 0;
      const leadStrength = THREE.MathUtils.clamp((speedHoriz - 12) / 30, 0, 1) * 1.4;
      const leadX = speedHoriz > 1 ? ((focus.movement?.vx || 0) / speedHoriz) * leadStrength : 0;
      const leadZ = speedHoriz > 1 ? ((focus.movement?.vz || 0) / speedHoriz) * leadStrength : 0;

      const desiredLookX = this.camFocusAnchor.x + this.camDuelOffset.x + leadX;
      const desiredLookY = this.camFocusAnchor.y + angleCfg.lookYOffset + this.camDuelOffset.y;
      const desiredLookZ = this.camFocusAnchor.z + this.camDuelOffset.z + leadZ;

      // Smooth periodic cinematic orbit sweep around the focused character
      // Pauses seamlessly whenever the player drags the mouse manually
      if (this.manualOrbitHoldTimer > 0) {
        this.camPeriodicOrbitActive = false;
        this.camPeriodicOrbitBlend = THREE.MathUtils.damp(this.camPeriodicOrbitBlend, 0, 3.2, camDt);
      } else {
        this.camPeriodicOrbitTimer -= camDt;
        if (this.camPeriodicOrbitTimer <= 0) {
          this.camPeriodicOrbitActive = !this.camPeriodicOrbitActive;
          if (this.camPeriodicOrbitActive) {
            this.camPeriodicOrbitDir = Math.random() < 0.5 ? 1 : -1;
            this.camPeriodicOrbitSpeed = 0.28 + Math.random() * 0.14;
            this.camPeriodicOrbitTimer = 5.5 + Math.random() * 3.0;
          } else {
            this.camPeriodicOrbitTimer = 7.0 + Math.random() * 4.0;
          }
        }
        const targetBlend = this.camPeriodicOrbitActive ? 1 : 0;
        this.camPeriodicOrbitBlend = THREE.MathUtils.damp(this.camPeriodicOrbitBlend, targetBlend, 1.4, camDt);
        if (this.camPeriodicOrbitBlend > 0.005) {
          this.camPeriodicOrbitAngle +=
            camDt * this.camPeriodicOrbitSpeed * this.camPeriodicOrbitDir * this.camPeriodicOrbitBlend;
        }
      }

      if (angleCfg.orbitSpeed !== 0) {
        this.autoOrbitAngle += camDt * angleCfg.orbitSpeed;
      }

      const preset = focus.charDef.camPreset;
      let useYaw = this.camYaw;
      let rawPitch = this.camPitch;
      let rawDist = this.camDist;
      let rawFov = angleCfg.fov;

      if (this.cameraMode === 'manual') {
        const gentleSweep =
          angleCfg.orbitSpeed !== 0 ? this.autoOrbitAngle : this.camPeriodicOrbitAngle;
        if (this.manualOrbitHoldTimer <= 0) {
          useYaw = this.camYaw + (activeAngle !== 'thirdPerson' ? angleCfg.yawOffset : 0) + gentleSweep;
          if (activeAngle !== 'thirdPerson') {
            rawPitch = angleCfg.pitch;
            rawDist = angleCfg.dist;
          }
        } else if (activeAngle !== 'thirdPerson') {
          useYaw =
            this.camYaw +
            angleCfg.yawOffset +
            (angleCfg.orbitSpeed !== 0 ? this.autoOrbitAngle : 0);
          rawPitch = angleCfg.pitch;
          rawDist = angleCfg.dist;
        }
        this.directorYaw = this.dampAngle(this.directorYaw, useYaw, 4.0, camDt);
      } else if (this.manualOrbitHoldTimer > 0) {
        // Respect recent manual mouse orbit cleanly without snapping back
        useYaw =
          this.camYaw +
          (activeAngle !== 'thirdPerson' ? angleCfg.yawOffset : 0) +
          (angleCfg.orbitSpeed !== 0 ? this.autoOrbitAngle : 0);
        this.directorYaw = this.dampAngle(this.directorYaw, this.camYaw, 5.0, camDt);
        if (activeAngle !== 'thirdPerson') {
          rawPitch = angleCfg.pitch;
          rawDist = angleCfg.dist;
        }
        rawFov = activeAngle === 'thirdPerson' ? 54 : angleCfg.fov;
      } else {
        // Silky damped 3/4 flanking side-angle relative to duel/chase axis + smooth periodic orbit sweep
        if (oppPos && oppDist > 4.8) {
          const desiredDuelYaw = Math.atan2(oppPos.x - focus.pos.x, oppPos.z - focus.pos.z);
          this.camStableDuelYaw = this.dampAngle(this.camStableDuelYaw, desiredDuelYaw, 2.2, camDt);
        } else if (!oppPos) {
          this.camStableDuelYaw = this.dampAngle(this.camStableDuelYaw, focus.yaw, 1.8, camDt);
        }
        const flankSign = focus.charDef.index % 2 === 0 ? 1 : -1;
        const targetDirYaw = this.camStableDuelYaw + Math.PI + flankSign * 0.62 + preset.yawOffset * 0.22;
        if (targetSwitchedNow && anchorGapSq > 1600) {
          this.directorYaw = targetDirYaw;
        } else {
          this.directorYaw = this.dampAngle(this.directorYaw, targetDirYaw, 1.15, camDt);
        }
        const orbitAdd = angleCfg.orbitSpeed !== 0 ? this.autoOrbitAngle : this.camPeriodicOrbitAngle;
        useYaw =
          this.directorYaw +
          (activeAngle !== 'thirdPerson' ? angleCfg.yawOffset : 0) +
          orbitAdd;
        // Sync camYaw smoothly so grabbing the mouse never causes an abrupt angle jump
        this.camYaw = this.dampAngle(
          this.camYaw,
          useYaw - (activeAngle !== 'thirdPerson' ? angleCfg.yawOffset : 0) - orbitAdd,
          8.0,
          camDt,
        );
        rawPitch = activeAngle === 'thirdPerson' ? Math.max(0.25, Math.min(0.42, preset.pitch)) : angleCfg.pitch;
        rawDist = activeAngle === 'thirdPerson' ? Math.max(9.4, Math.min(12.2, preset.dist)) : angleCfg.dist;
        rawFov = activeAngle === 'thirdPerson' ? 54 : angleCfg.fov;
      }

      // Smoothly filtered speed, FOV, Giant Boss & Mount distance headroom
      this.camSmoothedSpeed = THREE.MathUtils.damp(this.camSmoothedSpeed, speedHoriz, 3.8, camDt);
      const speedNorm = THREE.MathUtils.clamp(this.camSmoothedSpeed / 40, 0, 1.0);
      const altitude = Math.max(0, focus.pos.y - this.terrain.getHeightAt(focus.pos.x, focus.pos.z));
      const altNorm = altitude > 6 ? Math.min(1, (altitude - 6) / 36) : 0;

      const activeMount = this.mountSystem.getActiveMount(focus.id);
      const mountDistAdd = activeMount ? (activeMount.canFly ? 2.6 : 1.55) : 0;
      let bossFrameAdd = 0;
      for (let i = 0; i < this.enemies.enemies.length; i++) {
        const be = this.enemies.enemies[i];
        if (be.kind === 'boss' && be.state !== 'dead') {
          const bd = Math.hypot(be.pos.x - focus.pos.x, be.pos.z - focus.pos.z);
          if (bd < 64) {
            const blend = THREE.MathUtils.smoothstep(64 - bd, 0, 38);
            bossFrameAdd = Math.max(bossFrameAdd, THREE.MathUtils.clamp(be.radius * 1.45, 5.0, 10.5) * blend);
          }
        }
      }

      const flightFovAdd = focus.movement?.isFlying || focus.movement?.spiralTimer > 0 || activeMount?.canFly ? 2.2 : 0;
      const flightDistAdd = focus.movement?.isFlying || focus.movement?.spiralTimer > 0 ? 1.25 : 0;
      const moveDistAdd =
        focus.combatMove?.id === 'spin_attack' || focus.combatMove?.id === 'ultimate_movement_combo'
          ? 0.85
          : focus.combatMove?.isAerial
            ? 0.5
            : 0;

      const targetFov = Math.min(
        rawFov + 8.5,
        rawFov + speedNorm * ENGINE_TUNING_100.cameraMaxFovBoost + altNorm * 2.2 + flightFovAdd,
      );
      const targetDist =
        rawDist +
        speedNorm * ENGINE_TUNING_100.cameraHighSpeedDistBoost +
        altNorm * 2.0 +
        flightDistAdd +
        moveDistAdd +
        mountDistAdd +
        bossFrameAdd;

      this.camSmoothedFov = THREE.MathUtils.damp(this.camSmoothedFov, targetFov, 2.8, camDt);
      this.camSmoothedDist = THREE.MathUtils.damp(this.camSmoothedDist, targetDist, 3.2, camDt);
      this.camSmoothedPitch = THREE.MathUtils.damp(this.camSmoothedPitch, rawPitch, 3.5, camDt);

      if (Math.abs(this.camera.fov - this.camSmoothedFov) > 0.005) {
        this.camera.fov = this.camSmoothedFov;
        this.camera.updateProjectionMatrix();
      }

      if (targetSwitchedNow && this.cameraMode !== 'manual' && anchorGapSq > 1600) {
        this.camLookTarget.set(desiredLookX, desiredLookY, desiredLookZ);
      } else {
        const horizRate = this.cameraMode === 'manual' ? 9.5 : 7.2;
        const vertRate = this.cameraMode === 'manual' ? 6.5 : 5.2;
        this.camLookTarget.x = THREE.MathUtils.damp(this.camLookTarget.x, desiredLookX, horizRate, camDt);
        this.camLookTarget.y = THREE.MathUtils.damp(this.camLookTarget.y, desiredLookY, vertRate, camDt);
        this.camLookTarget.z = THREE.MathUtils.damp(this.camLookTarget.z, desiredLookZ, horizRate, camDt);
      }

      const horizDist = Math.cos(this.camSmoothedPitch) * this.camSmoothedDist;
      const vertDist = Math.sin(this.camSmoothedPitch) * this.camSmoothedDist;
      this._desiredCam.set(
        this.camLookTarget.x + Math.sin(useYaw) * horizDist,
        this.camLookTarget.y + vertDist,
        this.camLookTarget.z + Math.cos(useYaw) * horizDist,
      );

      // Damped terrain floor clearance (prevents terrain bump noise from vibrating camera Y)
      const midX = (this.camLookTarget.x + this._desiredCam.x) * 0.5;
      const midZ = (this.camLookTarget.z + this._desiredCam.z) * 0.5;
      const minTerrainY = Math.max(
        this.terrain.getHeightAt(this._desiredCam.x, this._desiredCam.z) + 1.55,
        this.terrain.getHeightAt(midX, midZ) + 1.2,
      );
      if (targetSwitchedNow && this.cameraMode !== 'manual' && anchorGapSq > 1600) {
        this.camSmoothedFloorY = minTerrainY;
      } else {
        this.camSmoothedFloorY = THREE.MathUtils.damp(this.camSmoothedFloorY, minTerrainY, 8.0, camDt);
      }
      if (this._desiredCam.y < this.camSmoothedFloorY) {
        this._desiredCam.y = this.camSmoothedFloorY;
      }

      if (targetSwitchedNow && this.cameraMode !== 'manual' && anchorGapSq > 1600) {
        this.camCurrentPos.copy(this._desiredCam);
      } else {
        const posHorizRate = this.cameraMode === 'manual' ? 7.8 : 6.2;
        const posVertRate = this.cameraMode === 'manual' ? 5.6 : 4.6;
        this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, this._desiredCam.x, posHorizRate, camDt);
        this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, this._desiredCam.y, posVertRate, camDt);
        this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, this._desiredCam.z, posHorizRate, camDt);
      }

      this.lastFocusedId = focus.id;

      this.camera.position.copy(this.camCurrentPos);
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - camDt);
        const decay = Math.min(1, this.shakeTimer * 5.0);
        const amp = this.shakeIntensity * decay;
        this.camera.position.x += Math.sin(elapsed * 16) * amp * 0.45;
        this.camera.position.y += Math.cos(elapsed * 21) * amp * 0.35;
      } else {
        this.shakeIntensity = 0;
      }
      this.camera.lookAt(this.camLookTarget);
      this.pipeline.lighting.updateSunTarget(this.camLookTarget.x, this.camLookTarget.z);
    } else {
      // 3. 10-Stream Mode: pick Player + 9 hottest active fighters with steady damped angles
      const scored = this.fighters
        .filter((f) => !f.isPlayer)
        .map((f) => ({ f, heat: this.computeFighterHeat(f) }))
        .sort((a, b) => b.heat - a.heat);

      const top10: FighterRuntime[] = [this.playerFighter];
      for (let i = 0; i < scored.length && top10.length < STREAM_COUNT; i++) {
        top10.push(scored[i].f);
      }

      const w = Math.max(1, this.offlineExportPaused ? this.offlineGlW : this.mount.clientWidth);
      const h = Math.max(1, this.offlineExportPaused ? this.offlineGlH : this.mount.clientHeight);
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
        const vy = row === 0 ? cellH : 0;
        const vh = row === 0 ? h - cellH : cellH;

        const cam = this.streamCameras[i];
        const preset = fighter.charDef.camPreset;
        const aspect = vw / Math.max(1, vh);
        if (Math.abs(cam.aspect - aspect) > 0.01 || Math.abs(cam.fov - 56) > 0.5) {
          cam.aspect = aspect;
          cam.fov = 56;
          cam.updateProjectionMatrix();
        }

        const targetYaw = fighter.yaw + Math.PI + (i % 2 === 0 ? 0.58 : -0.58);
        this.streamYaws[i] = this.dampAngle(this.streamYaws[i], targetYaw, 1.8, dt);
        const yaw = this.streamYaws[i] + elapsed * 0.04;
        const pitch = Math.max(0.28, Math.min(0.45, preset.pitch));
        const dist = Math.max(8.5, Math.min(11.5, preset.dist));
        const horiz = Math.cos(pitch) * dist;
        const vert = Math.sin(pitch) * dist;
        const cx = fighter.pos.x + Math.sin(yaw) * horiz;
        const cz = fighter.pos.z + Math.cos(yaw) * horiz;
        const minY = this.terrain.getHeightAt(cx, cz) + 1.35;
        const cy = Math.max(fighter.pos.y + 1.65 + vert, minY);

        cam.position.set(cx, cy, cz);
        cam.lookAt(fighter.pos.x, fighter.pos.y + 1.55, fighter.pos.z);

        this._multiViews.push({ camera: cam, x: vx, y: vy, width: vw, height: vh });
        const fighterEvo = getEvolutionTier(fighter.evolutionTier);
        this.streamSlotsCache.push({
          index: i + 1,
          fighterId: fighter.id,
          name: fighter.charDef.name,
          charClass: fighter.charDef.charClass,
          team: fighter.team,
          hpPct: Math.max(0, Math.round((fighter.hp / fighter.maxHp) * 100)),
          activeSkill: fighter.activeSkillName,
          heat: Math.round(this.computeFighterHeat(fighter)),
          evolutionTier: fighter.evolutionTier,
          rankName: fighterEvo.nameVi,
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
      if (this.offlineExportPaused) {
        if (this.pipeline.isSoftwareGl) {
          this.frameId = window.setTimeout(tick, 60);
        } else {
          this.frameId = requestAnimationFrame(tick);
        }
        return;
      }
      const rawDt = this.clock.getDelta();
      const clampedRawDt = Math.min(Math.max(rawDt, 0.001), 0.05);
      // Light exponential smoothing eliminates micro-stutter from fluctuating frame intervals
      this.smoothedDt =
        clampedRawDt > this.smoothedDt * 2.2
          ? this.smoothedDt + (clampedRawDt - this.smoothedDt) * 0.22
          : this.smoothedDt + (clampedRawDt - this.smoothedDt) * 0.35;
      const dt = this.smoothedDt;
      this.simElapsed += dt;
      const elapsed = this.simElapsed;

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
      if (this.activeFinisherBannerTimer > 0) {
        this.activeFinisherBannerTimer = Math.max(0, this.activeFinisherBannerTimer - dt);
        if (this.activeFinisherBannerTimer <= 0) this.activeFinisherBanner = null;
      }

      const timeScale = this.slowMoTimer > 0 ? 0.38 : 1.0;
      const cpuStart = performance.now();
      try {
        this.stepSimulation(dt * timeScale, dt, elapsed);

        if (this.cameraMode === 'multistream') {
          this.pipeline.renderMultiStreamViews(this.scene, this._multiViews);
        } else {
          this.pipeline.renderFrame(this.scene, this.camera);
        }
      } catch (err) {
        console.error('[GameEngine] Frame recovery error (preserved state):', err);
      }
      const frameCpuMs = performance.now() - cpuStart;
      this.cpuFrameAccumMs += frameCpuMs;
      this.pipeline.recordFrameMs(Math.max(frameCpuMs, rawDt * 1000));

      this.fpsSamples++;
      this.fpsAccum += rawDt;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
        const avgCpuMs = this.cpuFrameAccumMs / Math.max(1, this.fpsSamples);
        this.currentFrameTimeMs = Math.round(avgCpuMs * 10) / 10;
        this.currentCapacityFps = Math.min(999, Math.round(1000 / Math.max(0.8, avgCpuMs)));
        this.skillVfx.budget.updateFpsSample(this.currentFps);
        this.vfx.setAdaptiveParticleCapRatio(this.pipeline.getAdaptiveBudget().particleCapRatio);
        this.fpsSamples = 0;
        this.fpsAccum = 0;
        this.cpuFrameAccumMs = 0;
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
    this.simFrameCounter++;
    this.materials.windShaderUniforms.uTime.value = elapsed;
    this.terrain.waterUniforms.uTime.value = elapsed;
    this.terrain.waterUniforms.uFastMode.value = this.currentQuality === 'low' ? 1 : 0;
    this.pipeline.lighting.skyUniforms.uTime.value = elapsed;
    this.environment.update(elapsed, realDt);

    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.mountSkillCooldown > 0) this.mountSkillCooldown = Math.max(0, this.mountSkillCooldown - dt);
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

    // Periodic (~5 min) High-Ground Ambush Cutscene & Active Cutscene Step
    if (!this.cutsceneState) {
      this.highGroundCooldown -= realDt;
      if (this.highGroundCooldown <= 0 && !this.pipeline.isSoftwareGl && this.fighters.length > 0) {
        this.triggerHighGroundAmbushCutscene();
      }
    } else {
      const cs = this.cutsceneState;
      cs.timer += realDt;
      if (cs.kind === 'sky_lineup') {
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          if (f.dead) continue;
          f.animTimer += dt;
          f.rig.root.position.copy(f.pos);
          f.rig.root.rotation.y = f.yaw;
          f.rig.updateAnimation(dt, elapsed, 'fly', f.animTimer, 0.25);
        }
        if (cs.timer >= cs.duration) {
          this.cutsceneState = null;
          for (let i = 0; i < this.fighters.length; i++) {
            const f = this.fighters[i];
            this.vfx.spawnBurst(f.pos.x, f.pos.y, f.pos.z, 0x38bdf8, 6, 6, 0.7);
          }
          this.callbacks.onToast?.('Toàn quân xung phong!');
        }
        this.updateCameraDirector(realDt, elapsed);
        this.vfx.update(dt, this.camera.position, elapsed, (id) => this._targetById.get(id)?.pos || null);
        this.syncHudIfReady(realDt, p);
        return;
      } else {
        const hero = this._fighterById.get(cs.heroId) || p;
        if (hero) {
          if (cs.timer < cs.perchTimer) {
            hero.animTimer += dt;
            hero.rig.root.position.copy(hero.pos);
            hero.rig.root.rotation.y = hero.yaw;
            hero.rig.updateAnimation(dt, elapsed, 'idle', hero.animTimer, 0);
            this.updateCameraDirector(realDt, elapsed);
            this.vfx.update(dt, this.camera.position, elapsed, (id) => this._targetById.get(id)?.pos || null);
            this.syncHudIfReady(realDt, p);
            return;
          } else if (!cs.dived) {
            cs.dived = true;
            const dx = cs.targetPos.x - hero.pos.x;
            const dz = cs.targetPos.z - hero.pos.z;
            const hDist = Math.max(1, Math.hypot(dx, dz));
            hero.yaw = Math.atan2(dx, dz);
            hero.movement.isFlying = false;
            hero.movement.vx = (dx / hDist) * 34;
            hero.movement.vz = (dz / hDist) * 34;
            hero.movement.vy = -38;
            this.combat.startDynamicCombatMove(hero, 'head_stomp', cs.targetPos, 1);
            this.vfx.spawnBeamStreak(hero.pos.x, hero.pos.y, hero.pos.z, cs.targetPos.x, cs.targetPos.y, cs.targetPos.z, 0xfacc15, 2.2, 0.35);
          }
          if (cs.timer >= cs.duration || hero.grounded) {
            this.vfx.spawnShockwave(hero.pos.x, hero.pos.y + 0.3, hero.pos.z, 0xfacc15, 0.6, 12, 0.5);
            this.triggerShake(0.32, 0.24);
            this.cutsceneState = null;
          }
        } else {
          this.cutsceneState = null;
        }
      }
    }

    // Step Player Manual Input OR Auto Battle AI
    if (p) {
      const pMount = this.mountSystem.getActiveMount(p.id);
      if (pMount) {
        p.moveSpeed = p.charDef.moveSpeed * pMount.speedMultiplier;
        if (pMount.canFly) p.movement.isFlying = true;
      } else {
        p.moveSpeed = p.charDef.moveSpeed;
      }

      if (this.autoBattle) {
        p.rig.setLodTier?.('high');
        this.ai.updateFighterAI(
          p,
          dt,
          elapsed,
          this._targetsCache,
          this.combat,
          this.currentMap.arenaRadius,
          this.environment.obstacles,
          (tId, dmg, kDir, kForce, eff, crit, atk, hitZone, hitWorldPos) =>
            this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team, false, hitZone, hitWorldPos),
          this.battlefield,
        );
      } else {
        p.rig.setLodTier?.('high');
        this.stepManualPlayer(p, dt, elapsed);
      }

      const swingActive =
        p.combatMove !== null ||
        p.pendingSkill !== null ||
        p.animState === 'attack1' ||
        p.animState === 'attack2' ||
        p.animState === 'attack3' ||
        p.animState === 'skill';
      p.rig.getWeaponBaseWorld(this._basePos);
      p.rig.getWeaponTipWorld(this._tipPos);
      const wpTrailColor = p.combatMove
        ? getWeaponCombatProfile(p.charDef.weapon).trailColorHex
        : parseInt(p.charDef.auraColor.replace('#', ''), 16) || 0x38bdf8;
      this.vfx.pushTrailSample(this._basePos, this._tipPos, swingActive, wpTrailColor);
    }

    // Step Player auto-respawn countdown if defeated (2 minutes -> respawn at different warzone)
    if (p && p.dead) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        const spot = this.pickDifferentRespawnSpot(p.pos);
        p.dead = false;
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        this.stamina = this.maxStamina;
        p.pos.set(spot.x, spot.y, spot.z);
        p.vel.set(0, 0, 0);
        p.movement.vx = 0;
        p.movement.vy = 0;
        p.movement.vz = 0;
        p.animState = 'idle';
        p.aiState = 'SEARCH_TARGET';
        p.targetId = null;
        p.invulnTimer = 2.0;
        this.vfx.spawnShockwave(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 0.5, 4.5, 0.45);
      }
    }

    // Step 29 AI Heroes with Frustum Culling + Budgeted 4-Tier LOD + GPU Instanced Impostor Batch
    // Keeps ALL 30 heroes active across the continent at high frame rates!
    this.ai.beginFrame(this._targetsCache);
    const isMultiStream = this.cameraMode === 'multistream';
    const perfBudget = this.pipeline.getAdaptiveBudget();
    this.camera.updateMatrixWorld();
    this._projScreenMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreenMat);

    this._lodOrder.length = 0;
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.isPlayer) {
        f.rig.root.visible = true;
        continue;
      }
      const fMount = this.mountSystem.getActiveMount(f.id);
      if (fMount) {
        f.moveSpeed = f.charDef.moveSpeed * fMount.speedMultiplier;
        if (fMount.canFly && !f.dead) f.movement.isFlying = true;
      }
      if (f.dead) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          const spot = this.pickDifferentRespawnSpot(f.pos);
          f.dead = false;
          f.hp = f.maxHp;
          f.mp = f.maxMp;
          f.pos.set(spot.x, spot.y, spot.z);
          f.vel.set(0, 0, 0);
          f.movement.vx = 0;
          f.movement.vy = 0;
          f.movement.vz = 0;
          f.animState = 'idle';
          f.aiState = 'SEARCH_TARGET';
          f.targetId = null;
          f.invulnTimer = 2.0;
          this.vfx.spawnShockwave(
            f.pos.x,
            f.pos.y,
            f.pos.z,
            f.team === 'teamA' ? 0x38bdf8 : 0xf43f5e,
            0.4,
            3.8,
            0.4,
          );
        } else {
          f.animState = 'death';
        }
      }

      const camDistSq = this.camera.position.distanceToSquared(f.pos);
      this._lodOrder.push({ f, distSq: camDistSq });
    }

    // Sort once per frame so the closest in-frustum heroes ALWAYS get articulated HeroRigs
    this._lodOrder.sort((a, b) => a.distSq - b.distSq);
    this.heroImpostors.beginFrame();

    let highUsed = 0;
    let medUsed = 0;
    const highCap = isMultiStream ? Math.min(8, perfBudget.highHeroRigs) : perfBudget.highHeroRigs;
    const medCap = isMultiStream ? Math.min(6, perfBudget.mediumHeroRigs) : perfBudget.mediumHeroRigs;

    for (let idx = 0; idx < this._lodOrder.length; idx++) {
      const { f, distSq } = this._lodOrder[idx];
      const isFocused = f.id === this.focusedFighterId;
      this._cullSphere.center.set(f.pos.x, f.pos.y + 1.1, f.pos.z);
      const inFrustum = isMultiStream || isFocused || this._frustum.intersectsSphere(this._cullSphere);

      let lodTier: 'high' | 'medium' | 'low' = 'low';
      let useFullRig = false;
      let skipRigAnim = true;
      let skipParticles = true;
      let animDt = dt;

      if (isFocused || (inFrustum && distSq <= 55 * 55 && highUsed < highCap)) {
        lodTier = 'high';
        useFullRig = true;
        skipRigAnim = false;
        skipParticles = false;
        f.animDtAccum = 0;
        highUsed++;
      } else if (inFrustum && distSq <= 115 * 115 && medUsed < medCap) {
        lodTier = 'medium';
        useFullRig = true;
        skipParticles = distSq > 48 * 48;
        // Always update animation smoothly every frame for visible full rigs so spins never look choppy
        skipRigAnim = false;
        animDt = dt;
        f.animDtAccum = 0;
        medUsed++;
      } else {
        lodTier = 'low';
        useFullRig = false;
        skipRigAnim = true;
        skipParticles = true;
        f.animDtAccum = 0;
      }

      f.lodTier = lodTier;
      if (useFullRig) {
        f.rig.root.visible = true;
        f.rig.setLodTier?.(lodTier);
      } else {
        f.rig.root.visible = false;
        if (inFrustum && distSq <= 240 * 240) {
          let cols = this._heroColorCache.get(f);
          if (!cols) {
            cols = {
              primary: parseInt((f.charDef.primaryColor || '#38bdf8').replace('#', ''), 16) || 0x38bdf8,
              accent: parseInt((f.charDef.accentColor || '#facc15').replace('#', ''), 16) || 0xfacc15,
              aura:
                parseInt((f.charDef.auraColor || f.charDef.accentColor || '#38bdf8').replace('#', ''), 16) ||
                (f.team === 'teamA' ? 0x38bdf8 : 0xf43f5e),
            };
            this._heroColorCache.set(f, cols);
          }
          const swinging =
            f.combatMove !== null ||
            f.pendingSkill !== null ||
            f.animState === 'attack1' ||
            f.animState === 'attack2' ||
            f.animState === 'attack3' ||
            f.animState === 'skill';
          const spdNorm = Math.min(1, (f.movement?.speedHoriz || 0) / Math.max(1, f.moveSpeed));
          this.heroImpostors.pushHero(
            f.pos.x,
            f.pos.y,
            f.pos.z,
            f.yaw,
            f.charDef.scale ?? 1.0,
            cols.primary,
            cols.accent,
            cols.aura,
            Boolean(f.movement?.isFlying || !f.grounded),
            swinging,
            spdNorm,
            f.dead,
            f.charDef.index * 0.73,
            elapsed,
          );
        }
      }

      // Dual-Rate Distance Simulation LOD: far offscreen/impostor non-boss heroes step at 0.5x rate with 2x dt
      const farNonBossHero =
        !isFocused &&
        !useFullRig &&
        distSq > 95 * 95 &&
        !(f.targetId && this._targetById.get(f.targetId)?.isBoss);
      if (farNonBossHero && ((idx + this.simFrameCounter) & 1) !== 0) {
        continue;
      }
      const aiStepDt = farNonBossHero ? Math.min(0.06, dt * 2) : dt;

      this.ai.updateFighterAI(
        f,
        aiStepDt,
        elapsed,
        this._targetsCache,
        this.combat,
        this.currentMap.arenaRadius,
        this.environment.obstacles,
        (tId, dmg, kDir, kForce, eff, crit, atk, hitZone, hitWorldPos) =>
          this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team, false, hitZone, hitWorldPos),
        this.battlefield,
        { skipRigAnim, skipParticles, animDt },
      );
    }
    this.heroImpostors.commitFrame();

    // Update WeaponManager (autonomous flying/pursuit weapons), Mounts & Interactive Battlefield
    this.weaponManager.update(
      dt,
      p,
      this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id,
      this._targetsCache,
      this.vfx,
    );
    this.mountSystem.update(dt, elapsed, this.fighters);
    this.battlefield.update(dt, elapsed, this.fighters, (fId, dmg, _label) => {
      const hitF = this._fighterById.get(fId);
      if (!hitF || hitF.dead) return;
      this.applyDamageToAnyTarget(fId, dmg, this._trapKnockVec, 0, 'none', false, null, 'monster');
      if (hitF.isPlayer && dmg > 0) {
        this.emitFloatingNumber(hitF.pos, `-${Math.round(dmg)}`, 'playerHit', 2.4);
      }
    });

    // O(1) Spatial Hash Fighter-to-Fighter Body Collision Push-Apart + True 3D Mid-Air Collision Solver
    resolveFighterCollisions(this.fighters, this._fighterGrid);
    this.combat.resolveAerialCollisions(this.fighters, dt);

    // Step Instanced Continental Legion Soldiers (staggered every 2nd frame for higher main-thread headroom)
    if ((this.simFrameCounter & 1) === 0) {
      this.legion.update(dt * 2, elapsed, (x, y, z) => {
        this.audio.director.playLegionClash({ x, y, z });
        const nowMs = performance.now();
        if (nowMs - this.lastArmyClashNoticeAt > 11000) {
          this.lastArmyClashNoticeAt = nowMs;
          this.commentator.notifyEvent('army_clash', { factionName: 'Đại Quân 5 Chiến Khu' });
        }
      });
    }

    // Step GPU Instanced Crowd & Mass Boss Armies (up to 1,000 Heroes + 1,000 Bosses)
    this.crowd.step(dt, elapsed, p?.pos.x ?? 0, p?.pos.z ?? 0);

    // Step Spirit Beast Summons
    this.combat.updateSummons(dt, this._targetsCache, (tId, dmg, kDir, kForce, eff, crit, ownerId, team) => {
      const owner = this._fighterById.get(ownerId) || null;
      this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, owner, team);
    });

    // Step Sky-Drop Monster Invasion Waves
    this.invasion.update(dt, elapsed, this._targetsCache, this.currentMap.arenaRadius, {
      onDamageTarget: (tId, dmg, kDir, kForce, eff, crit, _name, team, attackerIsBoss) =>
        this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, null, team, Boolean(attackerIsBoss)),
      onMonsterKilled: () => {},
      onPlaySfx: (k, wPos) => this.dispatchSfx(k, wPos),
      onBossAudio: (stage, kind, isBoss, wPos) => this.audio.director.playBossAudio(stage, kind, isBoss, wPos),
      onLandImpact: (x, y, z, isBoss) => {
        if (isBoss) {
          this.triggerShake(0.28, 0.22, { x, y, z });
          this.audio.director.playBossAudio('intro', 'ancient_boss', true, { x, y, z });
        } else if (p && (p.pos.x - x) ** 2 + (p.pos.z - z) ** 2 < 34 * 34) {
          this.audio.playMovementSfx('land', { x, y, z });
        }
      },
    });

    // Step Legacy & Giant Boss System with Squared-Distance LOD
    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const ent = this.enemies.enemies[i];
      if (ent.kind === 'boss' && ent.bossRig) {
        const dx = ent.pos.x - this.camera.position.x;
        const dz = ent.pos.z - this.camera.position.z;
        const dSq = dx * dx + dz * dz;
        ent.bossRig.setLodTier(dSq < 42 * 42 ? 'high' : dSq < 98 * 98 ? 'medium' : 'low');
      }
    }

    if (p) {
      this.enemies.update(
        dt,
        elapsed,
        p.pos,
        !p.dead,
        {
          onDamagePlayer: (amount, knockDir, attackerIsBoss) =>
            this.applyDamageToAnyTarget(
              p.id,
              amount,
              knockDir,
              attackerIsBoss ? 22 : 4.5,
              'none',
              Boolean(attackerIsBoss),
              null,
              'monster',
              Boolean(attackerIsBoss),
            ),
          onDamageTarget: (targetId, amount, knockDir, attackerIsBoss) =>
            this.applyDamageToAnyTarget(
              targetId,
              amount,
              knockDir,
              attackerIsBoss ? 22 : 4.5,
              'none',
              Boolean(attackerIsBoss),
              null,
              'monster',
              Boolean(attackerIsBoss),
            ),
          onEnemyKilled: (enemy) => this.handleLegacyEnemyKilled(enemy),
          onPlaySfx: (kind, wPos) => this.dispatchSfx(kind, wPos),
          onBossAudio: (stage, kind, isBoss, wPos) => this.audio.director.playBossAudio(stage, kind, isBoss, wPos),
          onBossPhaseChange: (bossDef, phase) => {
            this.triggerShake(0.35, 0.28);
            const ph = bossDef.phases[phase - 1];
            this.voice.speakBossEvent(
              bossDef,
              'phase_change',
              (line) => {
                this.voiceLineText = line;
              },
              p.pos,
            );
            this.commentator.notifyEvent('boss_spawn', {
              targetName: `${bossDef.name} — Phase ${phase}`,
            });
            this.callbacks.onToast?.(`${bossDef.name} — Phase ${phase}: ${ph?.titleVi || 'Thức Tỉnh'}!`);
          },
          onSecondBossSpawn: (boss2) => {
            this.triggerShake(0.38, 0.3, boss2.pos);
            this.audio.director.playBossAudio('intro', 'boss', true, boss2.pos);
            if (boss2.bossDef) {
              this.voice.speakBossEvent(
                boss2.bossDef,
                'spawn',
                (line) => {
                  this.voiceLineText = line;
                },
                boss2.pos,
              );
            }
            this.commentator.notifyEvent('boss_spawn', { targetName: boss2.name });
            this.callbacks.onToast?.(`Boss Khổng Lồ Thứ 2 giáng lâm: ${boss2.name}!`);
            this.dialogueDirector.triggerEvent({
              event: 'BOSS_SPAWN',
              speakerId: `boss_${boss2.id}`,
              speakerName: boss2.name,
              role: 'boss',
              gender: 'male',
              force: true,
            });
          },
        },
        this.camera.position,
        this._targetsCache,
        this.currentMap.arenaRadius,
        false,
      );

      this.battleDirector.update(
        dt,
        elapsed,
        p.pos,
        Boolean(p.combatMove || p.pendingSkill),
        this.enemies,
        this.invasion,
        this.battlefield,
        {
          onToast: (m) => this.callbacks.onToast?.(m),
          onRequestBossSpawn: (bId, x, z) => {
            const ent = this.enemies.spawnLegendaryBoss(bId, x, z, true);
            this.audio.director.playBossAudio('intro', 'boss', true, ent.pos);
            if (ent.bossDef) {
              this.voice.speakBossEvent(
                ent.bossDef,
                'spawn',
                (line) => {
                  this.voiceLineText = line;
                },
                ent.pos,
              );
            }
            this.dialogueDirector.triggerEvent({
              event: 'BOSS_SPAWN',
              speakerId: `boss_${ent.id}`,
              speakerName: ent.name,
              role: 'boss',
              gender: 'male',
              force: true,
            });
            this.commentator.notifyEvent('boss_spawn', { targetName: ent.name });
          },
          onTwistTrigger: (s) => {
            this.triggerShake(0.28, 0.24);
            this.dialogueDirector.triggerEvent({
              event: 'SIEGE_GATE_BREAK',
              speakerId: p.id,
              speakerName: p.charDef.name,
              role: 'player',
              gender: p.charDef.gender === 'Nữ' ? 'female' : 'male',
              force: true,
            });
            this.commentator.notifyEvent('gate_broken', { scenarioName: s.twistEvent.labelVi });
            this.callbacks.onToast?.(`Biến cố giữa trận: ${s.twistEvent.labelVi}!`);
          },
          onScenarioComplete: (s) => {
            this.victoryBannerTimer = 5.5;
            this.audio.playVictoryFanfare();
            this.grantRewards(s.rewardGold, s.rewardGold);
            this.saveState.essence += s.rewardEssence;
            if (!this.saveState.completedScenarioIds.includes(s.id)) {
              this.saveState.completedScenarioIds.push(s.id);
            }
            persistRpgSaveState(this.saveState);
            this.commentator.notifyEvent('scenario_end', { scenarioName: s.id, actorName: p.charDef.name });
            this.dialogueDirector.triggerEvent({
              event: 'VICTORY',
              speakerId: p.id,
              speakerName: p.charDef.name,
              role: 'player',
              gender: p.charDef.gender === 'Nữ' ? 'female' : 'male',
              force: true,
            });
            this.voice.speakHeroEvent(
              p.charDef,
              'victory',
              5,
              (line) => {
                this.voiceLineText = line;
              },
              p.pos,
            );
            this.callbacks.onToast?.(`Hoàn thành ${s.id}! +${s.rewardGold} Vàng · +${s.rewardEssence} Tinh Hoa!`);
          },
        },
      );

      // Update BATTLE_DIALOGUE_DIRECTOR_AI context ~3 Hz (zero per-frame overhead)
      const nowPerf = performance.now();
      if (nowPerf - this.lastDialogueCtxAt > 340) {
        this.lastDialogueCtxAt = nowPerf;
        let aliveAllies = 0;
        let aliveEnemies = 0;
        let nearEnemies = 0;
        let nearAllies = 0;
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          if (f.dead) continue;
          const d2 = f.pos.distanceToSquared(p.pos);
          if (f.team === 'teamA') {
            aliveAllies++;
            if (d2 < 36 * 36) nearAllies++;
          } else {
            aliveEnemies++;
            if (d2 < 36 * 36) nearEnemies++;
          }
        }
        const activeBosses = this.enemies.enemies.filter((e) => e.state !== 'dead' && e.kind === 'boss');
        const closestBoss = activeBosses[0];
        const bossDist = closestBoss ? closestBoss.pos.distanceTo(p.pos) : 999;
        const bossRaging = activeBosses.some((b) => b.phase >= 2 || b.hp / Math.max(1, b.maxHp) < 0.35);
        const totalComb = aliveAllies + aliveEnemies + this.invasion.getActiveCount();
        this.dialogueDirector.updateContext(
          {
            nearbyEnemies: nearEnemies,
            nearbyAllies: nearAllies,
            totalCombatants: totalComb,
            playerHpRatio: p.hp / Math.max(1, p.maxHp),
            bossActive: activeBosses.length > 0,
            bossDistance: bossDist,
            bossRaging,
            bossCount: activeBosses.length,
            playerChasing: Boolean(p.targetId && p.vel.lengthSq() > 36),
            playerLowHp: p.hp / Math.max(1, p.maxHp) < 0.3,
            victory: this.victoryBannerTimer > 0,
            defeat: p.dead,
          },
          nowPerf,
        );

        // Ambient chaotic battlefield callouts so 100-fighter battles feel genuinely alive
        if (totalComb >= 20 && Math.random() < (totalComb >= 80 ? 0.22 : 0.1)) {
          const aliveList = this.fighters.filter((f) => !f.dead && f.pos.distanceToSquared(p.pos) < 80 * 80);
          if (aliveList.length > 0) {
            const rf = aliveList[Math.floor(Math.random() * aliveList.length)];
            const ambEv: DialogueTriggerEvent =
              bossRaging
                ? 'BOSS_RAGE'
                : activeBosses.length > 0 && Math.random() < 0.45
                  ? 'BOSS_ATTACK'
                  : rf.hp / Math.max(1, rf.maxHp) < 0.35
                    ? 'ALLY_CALL_HELP'
                    : rf.pos.y > 7
                      ? 'PLAYER_FLY'
                      : Math.random() < 0.3
                        ? 'ALLY_STEAL_KILL'
                        : 'MASS_BATTLE_CHAOS';
            this.dialogueDirector.triggerEvent({
              event: ambEv,
              speakerId: rf.id,
              speakerName: rf.charDef.name,
              role: rf.isPlayer ? 'player' : rf.team === 'teamA' ? 'ally' : 'enemy',
              gender: rf.charDef.gender === 'Nữ' ? 'female' : 'male',
              distanceToCam: this.camera.position.distanceTo(rf.pos),
            });
          }
        }
      }
    }

    // Unified Projectile Collision Check (Active-Projectile Fast Exit + Swept Segment Anti-Tunneling)
    if (this.vfx.hasActiveProjectiles()) {
      for (let i = 0; i < this.vfx.projectiles.length; i++) {
        const pr = this.vfx.projectiles[i];
        if (!pr.active) continue;
        if (pr.ownerId === 'player' || pr.mesh.position.distanceToSquared(this.camera.position) < 150 * 150) {
          this.battlefield.hitTrapOrStructureAt(pr.mesh.position, pr.damage * 0.75, pr.team);
        }
        const currPos = pr.mesh.position;
        const segX = currPos.x - pr.prevX;
        const segY = currPos.y - pr.prevY;
        const segZ = currPos.z - pr.prevZ;
        const segLenSq = segX * segX + segY * segY + segZ * segZ;

        const distSqToSeg = (tx: number, ty: number, tz: number): number => {
          if (segLenSq < 0.0001) {
            const dx = currPos.x - tx;
            const dy = currPos.y - ty;
            const dz = currPos.z - tz;
            return dx * dx + dy * dy + dz * dz;
          }
          const t = THREE.MathUtils.clamp(
            ((tx - pr.prevX) * segX + (ty - pr.prevY) * segY + (tz - pr.prevZ) * segZ) / segLenSq,
            0,
            1,
          );
          const cx = pr.prevX + segX * t - tx;
          const cy = pr.prevY + segY * t - ty;
          const cz = pr.prevZ + segZ * t - tz;
          return cx * cx + cy * cy + cz * cz;
        };

      for (let t = 0; t < this._targetsCache.length; t++) {
        const tg = this._targetsCache[t];
        if (tg.dead || tg.team === pr.team) continue;

        let matchedZone: BossHitZone | undefined;
        let hit = false;
        if (tg.isBoss && tg.hitboxes) {
          const hb = tg.hitboxes;
          const hr = pr.radius + hb.head.radius + 1.0;
          const br = pr.radius + hb.body.radius + 1.2;
          const lr = pr.radius + hb.legs.radius + 1.0;
          const ar = pr.radius + hb.armor.radius + 1.2;
          if (distSqToSeg(hb.head.pos.x, hb.head.pos.y, hb.head.pos.z) <= hr * hr) {
            matchedZone = 'head';
            hit = true;
          } else if (distSqToSeg(hb.armor.pos.x, hb.armor.pos.y, hb.armor.pos.z) <= ar * ar) {
            matchedZone = 'armor';
            hit = true;
          } else if (distSqToSeg(hb.body.pos.x, hb.body.pos.y, hb.body.pos.z) <= br * br) {
            matchedZone = 'body';
            hit = true;
          } else if (distSqToSeg(hb.legs.pos.x, hb.legs.pos.y, hb.legs.pos.z) <= lr * lr) {
            matchedZone = 'legs';
            hit = true;
          }
        } else {
          const targetAimY = tg.pos.y + 1.4;
          const hitR = pr.radius + tg.radius;
          hit = distSqToSeg(tg.pos.x, targetAimY, tg.pos.z) < hitR * hitR;
        }

        if (hit) {
          pr.active = false;
          pr.mesh.visible = false;
          pr.streak.active = false;
          pr.streak.mesh.visible = false;
          this._knockVec.set(
            pr.mesh.position.x - tg.pos.x,
            0,
            pr.mesh.position.z - tg.pos.z,
          );
          if (this._knockVec.lengthSq() < 0.0001) this._knockVec.set(0, 0, 1);
          else this._knockVec.normalize();
          const attacker = this._fighterById.get(pr.ownerId) || null;
          const isBossProj =
            pr.team === 'monster' && (pr.ownerId.startsWith('active-') || pr.knockback >= 10);
          this.applyDamageToAnyTarget(
            tg.id,
            pr.damage,
            this._knockVec,
            pr.knockback,
            'none',
            matchedZone === 'head',
            attacker,
            pr.team,
            isBossProj,
            matchedZone,
            matchedZone ? pr.mesh.position : undefined,
          );
          break;
        }
      }
    }
    }

    this.vfx.update(dt, this.camera.position, elapsed, (id: string) => {
      const tg = this._targetById.get(id);
      if (!tg || tg.dead) return null;
      return tg.isBoss && tg.headPos ? tg.headPos : tg.pos;
    });
    this.skillVfx.update(dt, elapsed);
    const nowMs = performance.now();
    if (this.commentatorIntroSent && nowMs - this.lastArmyClashNoticeAt > 12500) {
      this.lastArmyClashNoticeAt = nowMs;
      const bossEnt = this.enemies.enemies.find((e) => e.kind === 'boss' && e.state !== 'dead');
      const focusHero = this.getFocusedFighter();
      if (bossEnt) {
        this.commentator.notifyEvent('boss_intro', { targetName: bossEnt.name });
      } else if (focusHero?.pendingSkill) {
        this.commentator.notifyEvent('ultimate_skill', {
          actorName: focusHero.charDef.name,
          skillName: focusHero.pendingSkill.name,
        });
      } else {
        this.commentator.notifyEvent('army_clash', { factionName: 'Đại Quân 5 Chiến Khu' });
      }
    }
    this.commentator.step();

    const camFocus = this.cameraMode === 'manual' ? p : this.getFocusedFighter();
    if (camFocus) {
      this.pipeline.lighting.updateAtmosphere(
        realDt,
        elapsed,
        camFocus.pos.x,
        camFocus.pos.y,
        camFocus.pos.z,
        () => this.audio.director.scheduleThunderFromFlash(camFocus.pos.x + 28, camFocus.pos.y + 24, camFocus.pos.z - 22),
      );
    }

    // Update Camera Director (Manual / Hotspot / Per-Character / 10-Stream + 10 Angles)
    this.updateCameraDirector(realDt, elapsed);

    // Update GPU Instanced Overhead Health Bars above visible living heroes (player first), monsters & bosses
    this.hpBars.beginFrame(this.camera);
    const camQ = this.camera.quaternion;
    const camPos = this.camera.position;

    if (p && !p.dead) {
      const barY = p.pos.y + 2.78 * (p.charDef.scale || 1);
      this.hpBars.pushBar(p.pos.x, barY, p.pos.z, p.hp, p.maxHp, 'player', 1.48, 0.14, camQ);
    }

    const nearbyFighters: { f: FighterRuntime; dSq: number }[] = [];
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (f.dead || f.isPlayer) continue;
      const dx = f.pos.x - camPos.x;
      const dy = f.pos.y - camPos.y;
      const dz = f.pos.z - camPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq <= 220 * 220) {
        nearbyFighters.push({ f, dSq });
      }
    }
    nearbyFighters.sort((a, b) => a.dSq - b.dSq);
    for (let i = 0; i < nearbyFighters.length; i++) {
      const f = nearbyFighters[i].f;
      const barY = f.pos.y + 2.75 * (f.charDef.scale || 1);
      this.hpBars.pushBar(
        f.pos.x,
        barY,
        f.pos.z,
        f.hp,
        f.maxHp,
        f.team === 'teamA' ? 'teamA' : 'teamB',
        1.24,
        0.125,
        camQ,
      );
    }

    for (let i = 0; i < this.invasion.monsters.length; i++) {
      const m = this.invasion.monsters[i];
      if (m.state === 'dead') continue;
      const dx = m.pos.x - camPos.x;
      const dy = m.pos.y - camPos.y;
      const dz = m.pos.z - camPos.z;
      const lim = m.isBoss ? 480 : 220;
      if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
      this.hpBars.pushBar(
        m.pos.x,
        m.pos.y + (m.isBoss ? 15.5 : m.radius * 1.45 + 1.3),
        m.pos.z,
        m.hp,
        m.maxHp,
        m.isBoss ? 'boss' : 'monster',
        m.isBoss ? 7.2 : 1.55,
        m.isBoss ? 0.48 : 0.155,
        camQ,
      );
    }
    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const e = this.enemies.enemies[i];
      if (e.state === 'dead') continue;
      const dx = e.pos.x - camPos.x;
      const dy = e.pos.y - camPos.y;
      const dz = e.pos.z - camPos.z;
      const isB = e.kind === 'boss';
      const lim = isB ? 520 : 220;
      if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
      const barY = isB
        ? e.pos.y + getEnemyHeadHeight(e) + 4.4
        : e.pos.y + e.radius * 1.4 + 1.25;
      this.hpBars.pushBar(
        e.pos.x,
        barY,
        e.pos.z,
        e.hp,
        e.maxHp,
        isB ? 'boss' : 'monster',
        isB ? 8.2 : 1.6,
        isB ? 0.54 : 0.155,
        camQ,
      );
    }
    this.hpBars.commitFrame();

    // Update Ultra Cinematic Audio Director (3D Listener, 13 States, Adaptive Music, Env & Footsteps)
    if (p) {
      const focusNode = camFocus || p;
      const bossEntity = this.enemies.enemies.find((e) => e.kind === 'boss');
      const bossDist = bossEntity ? Math.hypot(bossEntity.pos.x - focusNode.pos.x, bossEntity.pos.z - focusNode.pos.z) : 999;
      if ((this.simFrameCounter % 6) === 0) {
        let nearbyHostiles = 0;
        for (let i = 0; i < this._targetsCache.length; i++) {
          const tg = this._targetsCache[i];
          if (tg.dead || tg.team === focusNode.team) continue;
          const dx = tg.pos.x - focusNode.pos.x;
          const dz = tg.pos.z - focusNode.pos.z;
          if (dx * dx + dz * dz < 676) nearbyHostiles++;
        }
        this._cachedAudioHostiles = nearbyHostiles;
        this._cachedAudioHeat = this.computeFighterHeat(focusNode);
      }
      const nearbyHostiles = this._cachedAudioHostiles;
      this.camera.getWorldDirection(this._forward);
      this.audio.director.update({
        realDt,
        elapsed,
        listenerPos: this.camera.position,
        listenerFwd: this._forward,
        listenerUp: this.camera.up,
        playerPos: focusNode.pos,
        playerSpeed: focusNode.movement.speedHoriz,
        altitudeMeters: Math.max(0, focusNode.pos.y - this.terrain.getHeightAt(focusNode.pos.x, focusNode.pos.z)),
        grounded: focusNode.grounded,
        isFlying: focusNode.movement.isFlying,
        isWaterRunning: focusNode.movement.isWaterRunning,
        inCombat: Boolean(focusNode.combatMove || focusNode.pendingSkill || nearbyHostiles > 0),
        nearbyHostiles,
        combatHeat: this._cachedAudioHeat,
        bossActive: Boolean(bossEntity && bossEntity.state !== 'dead' && bossDist < 85),
        bossPhase: bossEntity ? bossEntity.phase : 1,
        weather: this.pipeline.lighting.getWeather(),
        biome: this.terrain.getBiomeAt(focusNode.pos.x, focusNode.pos.z),
        mapId: this.currentMap.id,
        slowMoActive: this.slowMoTimer > 0,
        playerDead: p.dead,
        victoryBannerActive: this.victoryBannerTimer > 0,
        nearWater: this.terrain.isWaterAt(focusNode.pos.x, focusNode.pos.z),
      });

      // Check active Story Mission zone arrival objective ('reach_zone')
      const curStory = STORY_MISSION_BY_ID[this.saveState.storyCampaign.currentMissionId];
      if (
        curStory &&
        curStory.objectiveType === 'reach_zone' &&
        curStory.mapId === this.currentMap.id &&
        !this.saveState.storyCampaign.completedMissionIds.includes(curStory.id)
      ) {
        const dz = Math.hypot(
          p.pos.x - curStory.zoneCoords[0],
          p.pos.z - curStory.zoneCoords[1],
        );
        if (dz <= curStory.completionCondition.targetZoneRadius) {
          this.completeStoryMission(curStory);
        }
      }
    }

    this.syncHudIfReady(realDt, p);
  }

  private syncHudIfReady(realDt: number, p: FighterRuntime | undefined) {
    if (this.offlineExportPaused) return;
    // Throttled React HUD & Projected Speech Bubbles (~6.6 Hz for silky 100+ FPS)
    this.hudSyncTimer += realDt;
    if (this.hudSyncTimer >= 0.15 && p) {
      this.hudSyncTimer = 0;

      this.callbacks.onSpeechBubbles?.([]);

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

      const quickSlots = this.customHotbar[this.activeSkillGroup] || SKILL_GROUPS[0].slots;
      const quickSkills: QuickSkillSnapshot[] = quickSlots.map((slot) => {
        const sk = p.skills[slot - 1] || p.skills[0];
        return {
          slot: sk.slot,
          name: sk.archetypeName,
          cd: p.cooldowns[sk.slot - 1],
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
      const lockedCandidate = focus.targetId ? this._targetById.get(focus.targetId) : undefined;
      const locked = lockedCandidate && !lockedCandidate.dead && lockedCandidate.team !== focus.team ? lockedCandidate : null;
      const lockedOrNearest = locked || this.findNearestHostileForPlayer(30);
      if (lockedOrNearest) {
        const fighterMatch = this._fighterById.get(lockedOrNearest.id);
        const fighterEvo = fighterMatch ? getEvolutionTier(fighterMatch.evolutionTier) : null;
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
          evolutionTier: fighterMatch?.evolutionTier,
          rankName: fighterEvo?.nameVi,
          rankColor: fighterEvo?.badgeColor,
        };
      }

      // Project crisp overhead rank & hero name tags anchored right above the 3D HP bars
      const overheadTags: OverheadRankTag[] = [];
      if (this.cameraMode !== 'multistream') {
        const vw = Math.max(320, this.mount.clientWidth);
        const vh = Math.max(240, this.mount.clientHeight);
        const tagCandidates: { f: FighterRuntime; dSq: number }[] = [];
        for (let i = 0; i < this.fighters.length; i++) {
          const f = this.fighters[i];
          if (f.dead) continue;
          const dSq = this.camera.position.distanceToSquared(f.pos);
          if (f.isPlayer || dSq < 88 * 88) {
            tagCandidates.push({ f, dSq: f.isPlayer ? -1 : dSq });
          }
        }
        tagCandidates.sort((a, b) => a.dSq - b.dSq);
        for (let i = 0; i < tagCandidates.length && overheadTags.length < 14; i++) {
          const f = tagCandidates[i].f;
          const barTopY = f.pos.y + 3.04 * (f.charDef.scale || 1);
          this._projVec.set(f.pos.x, barTopY, f.pos.z).project(this.camera);
          if (this._projVec.z < -1 || this._projVec.z > 1) continue;
          const sx = ((this._projVec.x + 1) * 0.5) * vw;
          const sy = ((-this._projVec.y + 1) * 0.5) * vh;
          if (sx < 40 || sx > vw - 40 || sy < 30 || sy > vh - 40) continue;
          const evo = getEvolutionTier(f.evolutionTier);
          overheadTags.push({
            id: f.id,
            name: f.charDef.name,
            tier: f.evolutionTier,
            rankName: evo.nameVi,
            badgeColor: evo.badgeColor,
            team: f.team,
            isPlayer: f.isPlayer,
            x: Math.round(sx),
            y: Math.round(sy),
          });
        }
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

      const pm = p.movement;
      const lockedTarget =
        pm.pursuitActive && pm.lockedTargetId
          ? this._targetById.get(pm.lockedTargetId) || null
          : null;
      const moveStateText = pm.godModeTimer > 0
        ? 'THẦN HÀNH VÔ CỰC'
        : pm.meteorPhase !== 'none'
          ? 'THIÊN THẠCH RƠI'
          : pm.grappleActive
            ? 'MÓC KÉO ĐỊA HÌNH'
            : pm.spiralTimer > 0
              ? 'BAY XOẮN ỐC'
              : pm.isFlying
                ? 'BAY TỰ DO'
                : pm.wallRunTimer > 0
                  ? 'CHẠY TRÊN TƯỜNG'
                  : pm.isWaterRunning
                    ? 'ĐẠP SÓNG LƯỚT NƯỚC'
                    : pm.slideTimer > 0
                      ? 'TRƯỢT SIÊU TỐC'
                      : pm.pursuitActive
                        ? pm.pursuitModeLabel
                        : pm.superSpeedTimer > 0
                          ? 'SIÊU TỐC ĐỘ'
                          : pm.speedHoriz > 12
                            ? 'BỨT PHÁ'
                            : 'ĐI BỘ';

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
        frameTimeMs: this.currentFrameTimeMs,
        capacityFps: this.currentCapacityFps,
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
        activeSkillBanner: null,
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
        voiceLineText: null,
        camFocusName: focus.charDef.name,
        camAngleLabel:
          this.cameraMode === 'manual'
            ? CAMERA_ANGLE_CFG[activeAngle].label
            : `${focus.charDef.camPreset.label} · ${CAMERA_ANGLE_CFG[activeAngle].label}`,
        camHotspotHeat: Math.round(this.computeFighterHeat(focus)),
        activeFighterCount: this.fighters.length,
        legionSoldierCount: this.legion.units.length,
        streamSlots: this.streamSlotsCache,
        overheadTags,
        boss: {
          active: Boolean(boss && boss.state !== 'dead' && bossDist < 110),
          id: boss?.bossDef?.id,
          name: boss ? boss.name : 'Tam Đầu Hỏa Long',
          title: boss?.bossDef?.title || 'Huyền Thoại Thức Tỉnh',
          category: boss?.bossDef?.category,
          phaseTitle:
            boss?.bossDef?.phases[boss.phase - 1]?.titleVi ||
            (boss?.phase === 3
              ? 'Giai Đoạn III · Hủy Diệt Tuyệt Đối'
              : boss?.phase === 2
                ? 'Giai Đoạn II · Thức Tỉnh Cuồng Nộ'
                : 'Giai Đoạn I · Khởi Đầu'),
          hp: boss ? Math.round(boss.hp) : 0,
          maxHp: boss ? boss.maxHp : 12500,
          phase: boss ? boss.phase : 1,
          defeated: boss ? boss.state === 'dead' : false,
        },
        playerEvolutionTier: p.evolutionTier,
        activeScenario: this.battleDirector.getHudSnapshot(),
        rpgEssence: this.saveState.essence,
        defeatedBossCount: this.saveState.defeatedBossIds.length,
        completedScenarioCount: this.saveState.completedScenarioIds.length,
        playerPos: {
          x: Math.round(focus.pos.x),
          y: Math.round(focus.pos.y),
          z: Math.round(focus.pos.z),
        },
        playerImmortal: this.playerImmortal,
        dead: p.dead,
        victoryBanner: this.victoryBannerTimer > 0,
        speedKmh: Math.round(pm.speedHoriz * 3.6),
        altitudeMeters: Math.max(0, Math.round((p.pos.y - this.terrain.getHeightAt(p.pos.x, p.pos.z)) * 10) / 10),
        movementArchetypeId: pm.archetypeId,
        movementArchetypeName: pm.profile.nameVi,
        movementStateLabel: moveStateText,
        movementSkillName: pm.activeSkillName,
        movementComboChain: [...pm.comboChain],
        movementComboBanner: null,
        isFlying: pm.isFlying,
        isWaterRunning: pm.isWaterRunning,
        pursuitActive: pm.pursuitActive,
        lockedTargetName: lockedTarget ? lockedTarget.name : null,
        motionBlurStrength: THREE.MathUtils.clamp((pm.speedHoriz - 14) / 26, 0, 1),
        movementCooldowns: Array.from(pm.cooldowns),
        gamepadConnected: this.gamepadConnected,
        weaponStyleLabel: getWeaponCombatProfile(p.charDef.weapon).labelVi,
        combatMoveName: p.combatMove ? p.combatMove.nameVi : null,
        dodgeCounterReady: p.dodgeCounterTimer > 0,
        aerialComboCount: p.aerialComboStep,
        audioStateLabel: this.audio.director.getStateLabelVi(),
        musicMoodLabel: this.audio.director.getMusicMoodLabelVi(),
        activeAudioVoices: this.audio.director.mixer.getActiveVoiceCount(),
        audioUnlocked: this.audio.director.isAudioUnlocked(),
        audioBpm: this.audio.director.music.getBpm(),
        audioReverbEnv: this.audio.director.mixer.getEnvironmentReverb(),
        commentatorLine: null,
        avSyncActive: this.videoExport.isRecording(),
        activeParticles: this.vfx.getActiveParticleCount(),
        crowdCount: this.crowd.getActiveCounts().heroes + this.crowd.getActiveCounts().bosses,
        equippedWeaponCode: getWeaponById(this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id).weaponCode,
        equippedWeaponName: getWeaponById(this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id).nameVi,
        equippedWeaponLevel: this.weaponManager.getState(p.id, this.saveState.equippedWeaponId).upgradeLevel,
        weaponSpecialName: getWeaponById(this.saveState.equippedWeaponId || WEAPON_CATALOG[0].id).specialSkill,
        weaponSpecialCooldown: this.weaponManager.getState(p.id, this.saveState.equippedWeaponId).specialCooldown,
        activeMountId: this.mountSystem.getActiveMount(p.id)?.id ?? null,
        activeMountName: this.mountSystem.getActiveMount(p.id)?.nameVi ?? null,
        activeMountCategory: this.mountSystem.getActiveMount(p.id)?.categoryVi ?? null,
        activeMountSkill: this.mountSystem.getActiveMount(p.id)?.mountedSkillVi ?? null,
        mountedFlying: Boolean(this.mountSystem.getActiveMount(p.id)?.canFly),
        battlefieldHazardWarning: this.battlefield.getNearestHazardWarning(p.pos),
        capturedTowersTeamA: (() => {
          let c = 0;
          for (let i = 0; i < this.battlefield.structures.length; i++) {
            const s = this.battlefield.structures[i];
            if (s.kind === 'watchtower' && s.capturedBy === 'teamA') c++;
          }
          return c;
        })(),
        capturedTowersTeamB: (() => {
          let c = 0;
          for (let i = 0; i < this.battlefield.structures.length; i++) {
            const s = this.battlefield.structures[i];
            if (s.kind === 'watchtower' && s.capturedBy === 'teamB') c++;
          }
          return c;
        })(),
        destroyedStructuresCount: (() => {
          let c = 0;
          for (let i = 0; i < this.battlefield.structures.length; i++) {
            if (this.battlefield.structures[i].destroyed) c++;
          }
          return c;
        })(),
        activeTacticName: this.ai.getTacticForFighter(focus).nameVi,
        quality: this.currentQuality,
        cutscene: this.cutsceneState
          ? {
              active: true,
              kind: this.cutsceneState.kind,
              title:
                this.cutsceneState.kind === 'sky_lineup'
                  ? 'CẢNH ĐIỆN ẢNH · DÀN HÀNG 30M TRÊN KHÔNG'
                  : 'CẢNH ĐIỆN ẢNH · ĐỨNG CAO QUAN SÁT & PHỤC KÍCH',
              subtitle:
                this.cutsceneState.kind === 'sky_lineup'
                  ? 'Camera lướt ngang qua toàn bộ đội hình Đại Tướng trước giờ xung trận'
                  : this.cutsceneState.dived
                    ? 'Lao thẳng xuống chiến trường!'
                    : 'Zoom cận cảnh gương mặt trên điểm cao...',
              heroName: this.cutsceneState.heroName,
              heroLine: this.cutsceneState.heroLine,
              remainingSec: Math.max(0, Math.ceil(this.cutsceneState.duration - this.cutsceneState.timer)),
            }
          : null,
        storyMission: (() => {
          const sm = STORY_MISSION_BY_ID[this.saveState.storyCampaign.currentMissionId];
          if (!sm) return null;
          return {
            id: sm.id,
            index: sm.index,
            chapter: sm.chapter,
            chapterTitle: sm.chapterTitleVi,
            title: sm.titleVi,
            objectiveText: sm.objectiveTextVi,
            progress: this.saveState.storyCampaign.missionProgress[sm.id] || 0,
            required: sm.requiredCount,
            zoneName: sm.zoneNameVi,
            zoneCoords: sm.zoneCoords,
            bossName: sm.bossName,
            completedCount: this.saveState.storyCampaign.completedMissionIds.length,
          };
        })(),
        lastFinisherBanner: null,
      });
    }
  }

  private buildOfflineHudFrameData(clipTimeSec: number, targetFps: number): OfflineHudFrameData | null {
    const p = this.playerFighter;
    if (!p) return null;
    const focus = this.cameraMode === 'manual' ? p : this.getFocusedFighter();
    const biome = this.terrain.getBiomeAt(focus.pos.x, focus.pos.z);

    let aliveTeamA = 0;
    let aliveTeamB = 0;
    for (let i = 0; i < this.fighters.length; i++) {
      if (this.fighters[i].dead) continue;
      if (this.fighters[i].team === 'teamA') aliveTeamA++;
      else aliveTeamB++;
    }

    const boss = this.enemies.enemies.find((e) => e.kind === 'boss' && e.state !== 'dead') || null;
    const bossDist = boss ? Math.hypot(boss.pos.x - focus.pos.x, boss.pos.z - focus.pos.z) : 999;

    const lockedCandidate = focus.targetId ? this._targetById.get(focus.targetId) : undefined;
    const locked = lockedCandidate && !lockedCandidate.dead && lockedCandidate.team !== focus.team ? lockedCandidate : null;
    const lockedOrNearest = locked || this.findNearestHostileForPlayer(40);
    const targetFighterMatch = lockedOrNearest ? this._fighterById.get(lockedOrNearest.id) : undefined;

    const radarDots: OfflineHudFrameData['radarDots'] = [];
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

    const focusEvo = getEvolutionTier(focus.evolutionTier);
    return {
      clipTimeSec,
      targetFps,
      heroName: focus.charDef.name,
      heroClass: focus.charDef.charClass,
      evolutionTier: focus.evolutionTier,
      rankName: focusEvo.nameVi,
      level: this.level,
      hp: Math.round(focus.hp),
      maxHp: focus.maxHp,
      mp: Math.round(focus.mp),
      maxMp: focus.maxMp,
      attackPower: focus.berserkTimer > 0 ? Math.round(focus.attackPower * 1.35) : focus.attackPower,
      mapName: this.currentMap.name,
      biomeLabel: this.terrain.getBiomeLabel(biome),
      aliveTeamA,
      aliveTeamB,
      invasionWave: this.invasion.wave,
      aliveMonsters: this.invasion.getActiveCount(),
      activeSkillName: focus.activeSkillName || 'Sẵn sàng chiến đấu',
      bossName: boss && bossDist < 240 ? boss.name : undefined,
      bossPhase: boss && bossDist < 240 ? boss.phase : undefined,
      bossHp: boss && bossDist < 240 ? Math.round(boss.hp) : undefined,
      bossMaxHp: boss && bossDist < 240 ? boss.maxHp : undefined,
      targetName: lockedOrNearest ? lockedOrNearest.name : undefined,
      targetHp: lockedOrNearest ? Math.round(lockedOrNearest.hp) : undefined,
      targetMaxHp: lockedOrNearest ? lockedOrNearest.maxHp : undefined,
      targetKind: lockedOrNearest
        ? lockedOrNearest.isBoss
          ? 'boss'
          : targetFighterMatch
            ? 'rival'
            : 'monster'
        : undefined,
      playerPos: { x: focus.pos.x, z: focus.pos.z },
      camYaw: this.camYaw,
      radarDots,
      floatingCallouts: this.offlineFloatingCallouts.map((c) => ({
        nx: c.nx,
        ny: c.ny,
        text: c.text,
        color: c.color,
        ageNorm: c.ageNorm,
      })),
    };
  }

  private stepManualPlayer(p: FighterRuntime, dt: number, elapsed: number) {
    const pad = readGamepadMovementInput();
    this.gamepadConnected = pad.connected;
    if (pad.connected) {
      if (pad.jumpPressed) this.tryJump();
      if (pad.dashPressed) this.tryDodge();
      if (pad.flightPressed) this.triggerMovementCategory('free_flight');
      if (pad.pursuitPressed) this.triggerMovementCategory('hunter_pursuit');
      if (pad.grapplePressed) this.triggerMovementCategory('grappling_hook');
    }

    const fwdIn =
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) -
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
      (pad.connected ? pad.moveY : 0);
    const sideIn =
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
      (pad.connected ? pad.moveX : 0);

    this._forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this._right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    this._moveDir.set(0, 0, 0).addScaledVector(this._forward, fwdIn).addScaledVector(this._right, sideIn);

    const hasInput = this._moveDir.lengthSq() > 0.001;
    if (hasInput) this._moveDir.normalize();

    const sprintHeld =
      this.sprintToggle ||
      Boolean(this.keys[this.movementKeybinds.sprint] || this.keys['ShiftLeft'] || this.keys['ShiftRight'] || pad.sprint);
    const ascendHeld = Boolean(this.keys['Space']);
    const descendHeld = Boolean(this.keys['ControlLeft']);

    let moveInput: MovementStepInput = {
      moveX: hasInput ? this._moveDir.x : 0,
      moveZ: hasInput ? this._moveDir.z : 0,
      hasInput,
      sprintHeld,
      ascendHeld,
      descendHeld,
    };

    // Player Hunter Pursuit Auto-Steer when locked and no manual override pressed
    if (p.movement.pursuitActive && !hasInput) {
      const target =
        (p.movement.lockedTargetId
          ? this._targetsCache.find((t) => t.id === p.movement.lockedTargetId && !t.dead)
          : null) || this.findNearestHostileForPlayer(95);
      if (target) {
        p.movement.lockedTargetId = target.id;
        const yawRef = { yaw: p.yaw };
        moveInput = this.movementEngine.computePursuitSteering(
          p.movement,
          p.pos,
          yawRef,
          { id: target.id, name: target.name, pos: target.pos, radius: target.radius },
          this.environment.obstacles,
          dt,
          true,
        );
        p.yaw = yawRef.yaw;
      } else {
        p.movement.pursuitActive = false;
      }
    } else if (p.movement.pursuitActive && hasInput) {
      // Player remains in total control if pressing WASD
      p.movement.pursuitActive = false;
    }

    let moveNorm = moveInput.hasInput ? 1 : 0;

    if (p.dead) {
      p.animState = 'death';
      moveNorm = 0;
    } else if (p.stunTimer > 0) {
      p.animState = 'stun';
      p.animTimer += dt;
    } else if (p.animState === 'dodge') {
      p.animTimer += dt;
      if (p.animTimer >= 0.36) p.animState = 'idle';
    } else if (p.pendingSkill) {
      p.castTimer += dt;
      p.animTimer += dt;
      if (p.castTimer < 0.14 && p.pendingSkill.category === 'melee') {
        p.movement.vx += Math.sin(p.yaw) * 4.5 * dt;
        p.movement.vz += Math.cos(p.yaw) * 4.5 * dt;
      }
      if (!p.castHitFired && p.castTimer >= p.pendingSkill.castTime) {
        p.castHitFired = true;
        this.combat.executeSkillImpact(
          p,
          p.pendingSkill,
          this._targetsCache,
          (tId, dmg, kDir, kForce, eff, crit, atk, hitZone, hitWorldPos) =>
            this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team, false, hitZone, hitWorldPos),
        );
      }
      if (p.castTimer >= p.pendingSkill.castTime + 0.24) {
        p.pendingSkill = null;
      }
    } else {
      p.animTimer += dt;
    }

    // Input buffer: fire queued attack automatically as soon as cancel window opens!
    if (p.queuedAttack && p.combatMove) {
      const prog = p.combatMoveTimer / Math.max(0.08, p.combatMoveDuration);
      const win = getCombatCancelWindow(p.combatMove, prog, p.dodgeCounterTimer);
      if (win.allowAttackChain) {
        p.queuedAttack = false;
        this.triggerPrimaryAttack();
      }
    }

    // Preserve dynamic locomotion speed while attacking (no forced full-stop!)
    if ((p.combatMove || p.pendingSkill) && moveInput.hasInput) {
      const wpScale = getWeaponCombatProfile(p.charDef.weapon).runAttackMoveScale;
      moveNorm = Math.max(0.75, wpScale);
    }

    this.combat.stepFighterPhysics(
      p,
      dt,
      elapsed,
      this.currentMap.arenaRadius,
      this.environment.obstacles,
      moveNorm,
      moveInput,
      this._targetsCache,
      (tId, dmg, kDir, kForce, eff, crit, atk, hitZone, hitWorldPos) =>
        this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team, false, hitZone, hitWorldPos),
    );
    if (p.grounded) this.coyoteTimer = 0.16;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
  }

  public getUpgradeStudioApi() {
    return {
      getQuality: (): GraphicsQuality => this.currentQuality,
      setQuality: (q: GraphicsQuality) => this.setGraphicsQuality(q),
      getVfxIntensity: (): number => this.pipeline.getVfxIntensity(),
      setVfxIntensity: (value: number) => this.pipeline.setVfxIntensity(value),
      getParticleStats: () => ({
        active: this.vfx.getActiveParticleCount(),
        budget: this.vfx.getParticleBudget(),
      }),
      getVoiceTelemetry: () => this.voice.getTelemetry(),
      setCharacterVoices: (enabled: boolean) => this.voice.setCharacterVoicesEnabled(enabled),
      setBossVoices: (enabled: boolean) => this.voice.setBossVoicesEnabled(enabled),
      previewHeroVoice: () => {
        this.audio.unlock();
        if (this.playerFighter) {
          return this.voice.speakHeroEvent(
            this.playerFighter.charDef,
            'skill',
            5,
            (line) => {
              this.voiceLineText = line;
            },
            this.playerFighter.pos,
          );
        }
        return null;
      },
      previewBossVoice: () => {
        this.audio.unlock();
        const boss = this.enemies.getActiveBoss();
        if (boss?.bossDef) {
          return this.voice.speakBossEvent(
            boss.bossDef,
            'skill',
            (line) => {
              this.voiceLineText = line;
            },
            boss.pos,
          );
        }
        const firstBoss = this.enemies.enemies.find((e) => e.bossDef)?.bossDef;
        if (firstBoss) {
          return this.voice.speakBossEvent(
            firstBoss,
            'spawn',
            (line) => {
              this.voiceLineText = line;
            },
            this.playerFighter?.pos,
          );
        }
        return null;
      },
      getCommentatorSettings: (): CommentatorSettings => this.commentator.getSettings(),
      updateCommentatorSettings: (patch: Partial<CommentatorSettings>) => this.commentator.updateSettings(patch),
      getCommentatorHistory: () => this.commentator.getHistory(),
      triggerSampleCommentary: () => {
        this.audio.unlock();
        const boss = this.enemies.getActiveBoss();
        this.commentator.notifyEvent(boss ? 'boss_intro' : 'ultimate_skill', {
          actorName: this.playerFighter?.charDef.name || 'Kiếm Thần',
          targetName: boss?.name || 'Ma Thần Hắc Ám',
          skillName: 'Thiên Địa Phá Toái',
        });
        this.commentator.step();
      },
      getVideoConfig: (): VideoExportConfig => this.videoExport.getConfig(),
      updateVideoConfig: (patch: Partial<VideoExportConfig>) => this.videoExport.updateConfig(patch),
      getTtsConfig: (): OfflineTtsConfig => this.videoExport.getTtsConfig(),
      updateTtsConfig: (patch: Partial<OfflineTtsConfig>) => this.videoExport.updateTtsConfig(patch),
      previewTtsVoice: (): Promise<TtsSynthesisResult> => this.videoExport.previewTtsVoice(),
      generateTtsBattleScript: (): string => {
        const hero = this.playerFighter;
        const heroName = hero?.charDef.name || 'Kiếm Thần';
        const rankName = hero ? getEvolutionTier(hero.evolutionTier).nameVi : 'Chiến Thần';
        const mapName = this.currentMap.name;
        const activeBoss = this.enemies.enemies.find((e) => e.kind === 'boss' && e.state !== 'dead');
        const bossLine = activeBoss
          ? `00:04 | DỪNG LẠI HẾT! ${activeBoss.name} vừa xuất hiện ngay giữa ${mapName}! Quá khổng lồ luôn anh em ơi!`
          : `00:04 | Một trăm cao thủ đang rượt đuổi nhau điên cuồng khắp ${mapName}, không ai kịp chớp mắt!`;
        const killCount = hero?.kills ?? 0;
        const line3 =
          killCount > 0
            ? `00:08 | KHÔNG THỂ TIN NỔI! ${heroName} vừa hạ gục ${killCount} đối thủ liên tiếp! Bấm like ngay nếu quá cháy!`
            : `00:08 | Những đòn tuyệt kỹ vừa làm nổ tung cả bầu trời! Đây là trận chiến điên rồ nhất hôm nay!`;
        return [
          `00:00 | Chào mừng anh em đến với thử thách điên rồ nhất: ${heroName} cấp ${rankName} lao thẳng vào ${mapName}!`,
          bossLine,
          line3,
        ].join('\n');
      },
      getVideoStatus: (): VideoExportStatus => this.videoExport.getStatus(this.audio.director),
      startSyncedRecording: (opts: {
        onProgress?: (status: VideoExportStatus) => void;
        onFinished: (blob: Blob, filename: string, status: VideoExportStatus) => void;
        onError: (msg: string) => void;
      }): boolean => {
        return this.videoExport.startRecording({
          canvas: this.pipeline.renderer.domElement,
          director: this.audio.director,
          isSoftwareGl: this.pipeline.isSoftwareGl,
          onApplyRenderSize: (w, h) => {
            this.pipeline.resize(w, h, this.camera);
            return () => this.onResize();
          },
          prepareOfflineFramePipeline: (targetW, targetH) => {
            this.offlineExportPaused = true;
            const { glW, glH } = this.pipeline.prepareOfflineSize(targetW, targetH, this.camera);
            this.offlineGlW = glW;
            this.offlineGlH = glH;
            this.offlineSimElapsed = 0;
            this.offlineLastCueAt = -1;
            this.offlineAudioCues = [];
            this.offlineFloatingCallouts = [];
            const baseElapsed = this.clock.elapsedTime;
            const exportFps = this.videoExport.getConfig().fps;

            return {
              stepAndRenderFrame: (fixedDt: number, simTimeSec: number) => {
                this.offlineSimElapsed = simTimeSec;
                const elapsed = baseElapsed + simTimeSec;

                if (this.slowMoCooldown > 0) this.slowMoCooldown = Math.max(0, this.slowMoCooldown - fixedDt);
                if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - fixedDt);
                if (this.transientCamTimer > 0) {
                  this.transientCamTimer = Math.max(0, this.transientCamTimer - fixedDt);
                  if (this.transientCamTimer <= 0) this.transientCamAngle = null;
                }
                if (this.activeSkillBannerTimer > 0) {
                  this.activeSkillBannerTimer = Math.max(0, this.activeSkillBannerTimer - fixedDt);
                  if (this.activeSkillBannerTimer <= 0) this.activeSkillBanner = null;
                }
                if (this.activeFinisherBannerTimer > 0) {
                  this.activeFinisherBannerTimer = Math.max(0, this.activeFinisherBannerTimer - fixedDt);
                  if (this.activeFinisherBannerTimer <= 0) this.activeFinisherBanner = null;
                }

                for (let i = this.offlineFloatingCallouts.length - 1; i >= 0; i--) {
                  const c = this.offlineFloatingCallouts[i];
                  c.ttl -= fixedDt;
                  if (c.ttl <= 0) {
                    this.offlineFloatingCallouts.splice(i, 1);
                  } else {
                    c.ageNorm = THREE.MathUtils.clamp(1 - c.ttl / c.maxTtl, 0, 1);
                  }
                }

                const timeScale = this.slowMoTimer > 0 ? 0.38 : 1.0;
                this.stepSimulation(fixedDt * timeScale, fixedDt, elapsed);
                if (this.cameraMode === 'multistream') {
                  this.pipeline.renderMultiStreamViews(this.scene, this._multiViews);
                } else {
                  this.pipeline.renderFrame(this.scene, this.camera);
                }
                return this.buildOfflineHudFrameData(simTimeSec, exportFps);
              },
              drainAudioCues: () => {
                const drained = this.offlineAudioCues.slice();
                this.offlineAudioCues.length = 0;
                return drained;
              },
              restorePipeline: () => {
                this.offlineExportPaused = false;
                this.offlineAudioCues.length = 0;
                this.offlineFloatingCallouts.length = 0;
                // Drain elapsed real-time delta accumulated while rendering offline so simulation won't leap
                this.clock.getDelta();
                this.onResize();
              },
            };
          },
          onProgress: opts.onProgress,
          onFinished: opts.onFinished,
          onError: opts.onError,
        });
      },
      stopSyncedRecording: () => this.videoExport.stopRecording(),
      runAvSyncProbe: (): Promise<AvSyncProbeReport> =>
        this.videoExport.runAvSyncProbe(this.pipeline.renderer.domElement, this.audio.director),
      configureCrowd: (heroes: number, bosses: number) => {
        const p = this.playerFighter;
        this.crowd.configureCrowd({
          heroCount: heroes,
          bossCount: bosses,
          centerX: p?.pos.x ?? 0,
          centerZ: p?.pos.z ?? 0,
          radius: heroes + bosses > 800 ? 78 : 50,
        });
      },
      getCrowdCounts: () => this.crowd.getActiveCounts(),
      triggerCrowdAoE: (): number => {
        const p = this.playerFighter;
        const cx = p?.pos.x ?? 0;
        const cy = p?.pos.y ?? 2;
        const cz = p?.pos.z ?? 0;
        this.vfx.spawnEnvironmentShock(cx, cy, cz, 12, 'fire', this.terrain.isWaterAt(cx, cz));
        this.environment.triggerFoliageImpulse(cx, cy, cz, 1.5);
        return this.crowd.triggerMassAoE(cx, cy, cz, 26);
      },
      runBenchmarkScenario: (id: BenchmarkScenarioId): Promise<BenchmarkResult> => this.benchmark.runScenario(id),
      runAllBenchmarks: (onProgress?: (res: BenchmarkResult) => void): Promise<BenchmarkResult[]> =>
        this.benchmark.runAll(onProgress),
      runVerificationSuite: (): Promise<VerificationSuiteReport> =>
        runVerificationSuite({
          canvas: this.pipeline.renderer.domElement,
          terrain: this.terrain,
          vfx: this.vfx,
          fighters: this.fighters,
          enemies: this.enemies,
          invasion: this.invasion,
          legion: this.legion,
          crowd: this.crowd,
          mountSystem: this.mountSystem,
          battlefield: this.battlefield,
          weaponManager: this.weaponManager,
          audioDirector: this.audio.director,
          voice: this.voice,
          commentator: this.commentator,
          videoExport: this.videoExport,
        }),
    };
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointerdown', this.onGlobalAudioUnlock);
    window.removeEventListener('touchstart', this.onGlobalAudioUnlock);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.dprMediaQuery) {
      this.dprMediaQuery.removeEventListener('change', this.onDprChange);
      this.dprMediaQuery = null;
    }
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.pipeline.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.videoExport.dispose();
    this.commentator.dispose();
    this.crowd.dispose();
    this.mountSystem.dispose();
    this.battlefield.dispose();
    this.fighters.forEach((f) => f.rig.dispose());
    this.heroImpostors.dispose();
    this.hpBars.dispose();
    this.battleDirector.dispose();
    this.combat.dispose();
    this.legion.dispose();
    this.invasion.dispose();
    this.enemies.dispose();
    this.skillVfx.dispose();
    this.vfx.dispose();
    this.environment.dispose();
    this.terrain.dispose();
    this.materials.dispose();
    disposeProceduralTextures(this.textures);
    this.audio.dispose();
    this.dialogueDirector.dispose();
    this.voice.dispose();
    this.pipeline.dispose();
  }
}
