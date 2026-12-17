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
import { resolveWeaponFamily } from './AudioDirector';
import { AudioSettings } from './AudioTypes';
import { BanterSystem, BanterTrigger } from './BanterSystem';
import { BattleDirector } from './BattleDirector';
import { BenchmarkEngine, BenchmarkResult, BenchmarkScenarioId } from './BenchmarkEngine';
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
import { applyHitPhysics, mapSkillElementToPhysics, resolveFighterCollisions } from './CombatPhysics';
import {
  CombatSystem,
  DamageableTarget,
  FactionTeam,
  FighterRuntime,
} from './CombatSystem';
import { CommentatorLine, CommentatorSettings, CommentatorSystem } from './CommentatorSystem';
import { CrowdInstancer } from './CrowdInstancer';
import { EnemyEntity, EnemyManager } from './enemies';
import { OUTFIT_CATALOG, WEAPON_CATALOG } from './EquipmentDatabase';
import { EVOLUTION_TIERS, EvolutionTier } from './EvolutionDatabase';
import { createWorldEnvironment, WorldEnvironment } from './environment';
import { LegionSystem } from './LegionSystem';
import { BattlefieldMapConfig, BattlefieldMapId, getMapConfig } from './MapManager';
import { createMaterialLibrary, MaterialLibrary } from './materials';
import { MonsterInvasionManager } from './MonsterInvasion';
import {
  DEFAULT_MOVEMENT_KEYBINDS,
  MovementActionKey,
  MovementArchetypeId,
  MovementCategoryId,
  MovementKeybinds,
  readGamepadMovementInput,
} from './MovementCore';
import { MovementEngine, MovementStepInput, MovementTargetHint } from './MovementEngine';
import { createRenderPipeline, MultiStreamView, RenderPipeline } from './renderer';
import {
  loadRpgSaveState,
  persistRpgSaveState,
  PlayerRpgSaveState,
} from './SaveSystem';
import { SCENARIO_BY_ID } from './ScenarioDatabase';
import { SkillSoundSignature } from './SkillAudioEngine';
import { SkillRegistry } from './SkillCore';
import { SKILL_GROUPS, SkillEffectType } from './SkillDatabase';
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
import { AvSyncProbeReport, VideoExportConfig, VideoExportEngine, VideoExportStatus } from './VideoExportEngine';
import { VoiceSystem } from './VoiceSystem';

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
  thirdPerson: { label: 'Vai Nhân Vật (TPS)', yawOffset: 0, pitch: 0.34, dist: 9.0, fov: 56, orbitSpeed: 0, lookYOffset: 1.65 },
  wide: { label: 'Toàn Cảnh Sử Thi', yawOffset: 0.25, pitch: 0.50, dist: 20.0, fov: 60, orbitSpeed: 0, lookYOffset: 1.9 },
  closeup: { label: 'Cận Cảnh Anh Hùng', yawOffset: -0.38, pitch: 0.24, dist: 6.4, fov: 48, orbitSpeed: 0, lookYOffset: 1.75 },
  lowAngle: { label: 'Góc Thấp Điện Ảnh', yawOffset: 0.45, pitch: 0.16, dist: 8.4, fov: 56, orbitSpeed: 0, lookYOffset: 1.85 },
  highAngle: { label: 'Chiến Thuật Trên Cao', yawOffset: 0.0, pitch: 0.88, dist: 22.0, fov: 56, orbitSpeed: 0, lookYOffset: 1.2 },
  orbit: { label: 'Xoay Quỹ Đạo 360°', yawOffset: 0.0, pitch: 0.36, dist: 11.8, fov: 56, orbitSpeed: 0.2, lookYOffset: 1.65 },
  tracking: { label: 'Bám Đuổi Tốc Độ', yawOffset: 0.24, pitch: 0.28, dist: 9.2, fov: 58, orbitSpeed: 0, lookYOffset: 1.65 },
  skill: { label: 'Góc Thi Triển Chiêu', yawOffset: -0.58, pitch: 0.32, dist: 11.4, fov: 58, orbitSpeed: 0, lookYOffset: 1.75 },
  ultimate: { label: 'Góc Tuyệt Kỹ Vũ Trụ', yawOffset: 0.65, pitch: 0.40, dist: 14.8, fov: 62, orbitSpeed: 0.12, lookYOffset: 2.0 },
  impact: { label: 'Góc Va Chạm Chấn Động', yawOffset: 0.48, pitch: 0.28, dist: 9.4, fov: 58, orbitSpeed: 0, lookYOffset: 1.6 },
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
  private enemies: EnemyManager;
  private combat: CombatSystem;
  private battleDirector: BattleDirector;
  private saveState: PlayerRpgSaveState = loadRpgSaveState();
  private movementEngine!: MovementEngine;
  private readonly ai = new AIController();
  private invasion: MonsterInvasionManager;
  private crowd!: CrowdInstancer;
  private readonly _fighterGrid = new SpatialHashGrid<FighterRuntime>(7.5);
  public readonly audio = new ProceduralAudio();
  public readonly voice = new VoiceSystem();
  public readonly commentator = new CommentatorSystem();
  private readonly videoExport = new VideoExportEngine();
  private benchmark!: BenchmarkEngine;
  private activeCommentatorLine: CommentatorLine | null = null;
  private lastArmyClashNoticeAt = 0;
  private movementKeybinds: MovementKeybinds = {
    ...DEFAULT_MOVEMENT_KEYBINDS,
    sprint: 'ShiftLeft',
  };
  private sprintToggle = false;
  private gamepadConnected = false;
  private lastMovementBannerText = '';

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
  private camPitch = 0.34;
  private camDist = 9.0;
  private directorYaw = Math.PI + 0.55;
  private readonly streamYaws = new Float32Array(STREAM_COUNT).fill(Math.PI + 0.55);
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

    this.movementEngine = this.createMovementEngine();
    this.ai.setMovementEngine(this.movementEngine);

    this.combat = this.createCombatSystem();
    this.combat.setSkillVfxManager(this.skillVfx);
    this.combat.setMovementEngine(this.movementEngine);
    this.scene.add(this.combat.summonGroup);

    this.gold = Math.max(this.gold, this.saveState.gold);

    this.fightersGroup.name = 'ContinentalCommanders30';
    this.scene.add(this.fightersGroup);
    this.spawn30Fighters(this.saveState.activeCharacterId);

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
    this.benchmark = new BenchmarkEngine({
      scene: this.scene,
      camera: this.camera,
      pipeline: this.pipeline,
      vfx: this.vfx,
      crowd: this.crowd,
      fighters: this.fighters,
      getTerrain: () => this.terrain,
      getObstacles: () => this.environment.obstacles,
      getPlayerPos: () => (this.playerFighter ? this.playerFighter.pos : new THREE.Vector3()),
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
  }

  private createMovementEngine(): MovementEngine {
    return new MovementEngine(this.terrain, this.vfx, {
      onPlaySfx: (kind, pos) => {
        this.audio.playMovementSfx(kind, pos);
      },
      onCameraShake: (intensity, duration) => this.triggerShake(intensity, duration),
      onComboTrigger: (label, _colorHex, pos) => {
        if (this.playerFighter && pos.distanceToSquared(this.playerFighter.pos) < 9) {
          this.lastMovementBannerText = label;
          this.emitFloatingNumber(pos, label, 'magic', 2.5);
        }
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
    if (fighter.isPlayer || fighter.id === this.focusedFighterId || priority >= 4) {
      this.voice.speak(
        line,
        fighter.charDef.voiceProfile,
        priority,
        (activeLine) => {
          this.voiceLineText = activeLine;
        },
        fighter.pos,
      );
    }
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
          this.activeSkillBanner = {
            name: skill.name,
            group: skill.group,
            isUltimate: skill.category === 'ultimate',
          };
          this.activeSkillBannerTimer = skill.category === 'ultimate' ? 2.4 : 1.55;
          if (skill.category === 'ultimate') {
            this.commentator.notifyEvent('ultimate_skill', {
              actorName: caster.charDef.name,
              skillName: skill.name,
            });
            if (caster.isPlayer) {
              this.voice.speakHeroEvent(
                caster.charDef,
                'skill',
                4,
                (activeLine) => {
                  this.voiceLineText = activeLine;
                },
                caster.pos,
              );
            }
          }
        }
      },
      onCameraEvent: (caster, hint, duration, slowMo) => {
        if (this.cameraMode === 'manual') {
          if (caster.isPlayer && slowMo && this.slowMoCooldown <= 0) {
            this.slowMoTimer = 0.22;
            this.slowMoCooldown = 3.5;
          }
          return;
        }
        if (this.cameraMode !== 'multistream' && caster.id === this.focusedFighterId && hint === 'ultimate') {
          this.transientCamAngle = hint;
          this.transientCamTimer = Math.min(duration, 1.35);
          if (slowMo && this.slowMoCooldown <= 0) {
            this.slowMoTimer = 0.22;
            this.slowMoCooldown = 3.5;
          }
        }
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

  private toFighterAppearance(charDef: CharacterDefinition, evoOverride?: EvolutionTier): FighterAppearance {
    return {
      helm: charDef.helm,
      armor: charDef.armor,
      weapon: charDef.weapon,
      boots: charDef.boots,
      capeEnabled: charDef.capeEnabled,
      backAccessory: charDef.backAccessory,
      outfitStyle: charDef.outfitStyle,
      race: charDef.race,
      bodyMorph: charDef.bodyMorph,
      evolutionTier: evoOverride ?? charDef.defaultEvolutionTier,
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
    this.fighters.length = 0;

    const playerChar = CHARACTER_BY_ID[playerCharId] || CHARACTER_DATABASE[0];
    const playerEvo = this.saveState.evolutionByCharacter[playerChar.id] ?? playerChar.defaultEvolutionTier;
    const spawns = this.currentMap.pairSpawns;

    // Pick 29 distinct commanders spread across all 5,000 characters
    const pool = CHARACTER_DATABASE.filter((c) => c.id !== playerChar.id);
    const step = Math.max(1, Math.floor(pool.length / 29));

    for (let p = 0; p < 15; p++) {
      const pair = spawns[p % spawns.length];

      const defA = p === 0 ? playerChar : pool[(p * step) % pool.length];
      const rigA = createHeroRig(
        this.toFighterAppearance(defA, p === 0 ? playerEvo : defA.defaultEvolutionTier),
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
    f.maxHp = f.maxHp + (this.level - 1) * 35 + this.bonusMaxHp;
    f.hp = f.maxHp;
    f.maxMp = f.maxMp + (this.level - 1) * 15;
    f.mp = f.maxMp;
    f.attackPower = f.attackPower + (this.level - 1) * 6 + this.bonusPower;
  }

  private dispatchSfx(kind: string, worldPos?: THREE.Vector3) {
    this.audio.playEffect(kind as AudioKind, worldPos);
  }

  public getAudioSettings(): AudioSettings {
    return this.audio.director.getSettings();
  }

  public updateAudioSettings(patch: Partial<AudioSettings>) {
    this.audio.director.updateSettings(patch);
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
  };

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointerdown', this.onGlobalAudioUnlock, { passive: true });
    window.addEventListener('touchstart', this.onGlobalAudioUnlock, { passive: true });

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
    this.audio.unlock();
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys[e.code] = true;
    const kb = this.movementKeybinds;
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
      this.hotspotSwitchTimer = 0; // Pick fiercest battle right away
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

    const newRig = createHeroRig(this.toFighterAppearance(def, evoTier), this.textures, true);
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
    this.battleDirector.startScenario(scenarioId, p.pos, this.enemies, this.invasion, {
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

  public equipVisualWeapon(weaponId: string) {
    const p = this.playerFighter;
    const w = WEAPON_CATALOG.find((item) => item.id === weaponId);
    if (!p || !w) return;
    this.saveState.equippedWeaponId = w.id;
    persistRpgSaveState(this.saveState);
    p.rig.applyAppearance({
      ...this.toFighterAppearance(p.charDef, p.evolutionTier),
      weapon: w.weaponStyle,
      accentColor: w.accentColor,
    });
    this.setEquipmentStats(w.atkBonus + 18, this.bonusMaxHp);
    this.audio.playUiSfx('equip');
    this.callbacks.onToast?.(`Đã trang bị ${w.nameVi}`);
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
    if (!enabled && this.playerFighter) {
      this.playerFighter.aiState = 'IDLE';
    }
  }

  public setPlayerImmortal(enabled: boolean) {
    this.audio.unlock();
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
    this.banter.trySpeak(p, 'berserk', this.clock.elapsedTime, true);
    this.emitFloatingNumber(p.pos, 'CUỒNG NỘ!', 'crit', 2.8);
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
    this.crowd.setTerrain(this.terrain);
    this.skillVfx.setTerrain(this.terrain);
    this.battleDirector.setTerrain(this.terrain);
    this.enemies = new EnemyManager(this.terrain, this.textures, this.vfx);
    this.scene.add(this.enemies.group);

    this.movementEngine = this.createMovementEngine();
    this.ai.setMovementEngine(this.movementEngine);

    this.combat = this.createCombatSystem();
    this.combat.setSkillVfxManager(this.skillVfx);
    this.combat.setMovementEngine(this.movementEngine);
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
      this.emitFloatingNumber(p.pos, `+${restore} MP`, 'magic');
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
  }

  public resetMovementKeybinds() {
    this.movementKeybinds = { ...DEFAULT_MOVEMENT_KEYBINDS, sprint: 'ShiftLeft' };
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

    if (holdingBack && !p.combatMoveCooldowns['backflip_attack']) {
      this.combat.startDynamicCombatMove(p, 'backflip_attack', nearest ? nearest.pos : null, this.comboStep);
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
      p.yaw = Math.atan2(p.dodgeDir.x, p.dodgeDir.z);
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
      if (moveId === 'spin_attack' || moveId === 'dive_attack' || moveId === 'ground_slam' || moveId === 'ultimate_movement_combo') {
        this.activeSkillBanner = {
          name: p.activeSkillName,
          group: 'martial',
          isUltimate: moveId === 'ultimate_movement_combo',
        };
        this.activeSkillBannerTimer = 1.1;
      }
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
    } else if (this.comboStep === 3 && this.comboResetTimer > 0 && (p.combatMoveCooldowns['multi_dir_attack'] || 0) <= 0) {
      moveId = 'multi_dir_attack';
    } else if (m.vy > 4.0) {
      moveId = 'jump_attack';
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
    this.saveState.gold = this.gold;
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
      persistRpgSaveState(this.saveState);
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

      // User Requirement: "Chỉ Boss bị tác động khi đánh còn Tướng thì Không bị tác động"
      // Heroes/Generals receive damage, shield ripple, audio, and floating damage numbers,
      // with ZERO knockback velocity, ZERO hitStun/stun/slow freeze, and ZERO ragdoll displacement.
      if (ENGINE_TUNING_100.heroesImmuneToHitPhysics) {
        fighter.hitStunTimer = 0;
        fighter.stunTimer = 0;
        fighter.slowTimer = 0;
        fighter.ragdoll.wasLaunched = false;
        fighter.ragdoll.knockdownTimer = 0;
        fighter.ragdoll.getUpTimer = 0;
        fighter.ragdoll.impulsePitch = 0;
        fighter.ragdoll.impulseRoll = 0;
        fighter.ragdoll.impulseYaw = 0;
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
        if (effect === 'stun') fighter.stunTimer = Math.max(fighter.stunTimer, 1.5);
        if (effect === 'timeFreeze') fighter.stunTimer = Math.max(fighter.stunTimer, 2.8);
        if (effect === 'slow') fighter.slowTimer = Math.max(fighter.slowTimer, 3.2);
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

      const nearCam = this.camera.position.distanceToSquared(fighter.pos) < 42 * 42;
      if (fighter.isPlayer || attackerFighter?.isPlayer || fighter.id === this.focusedFighterId || attackerFighter?.id === this.focusedFighterId || nearCam) {
        if (fighter.isPlayer || attackerFighter?.isPlayer || fighter.id === this.focusedFighterId) {
          if (triggeredImmortalSurge) {
            this.emitFloatingNumber(fighter.pos, 'BẤT TỬ!', 'heal', 2.6);
            this.audio.playUiSfx('immortal');
          } else {
            this.emitFloatingNumber(
              fighter.pos,
              fighter.isPlayer ? `-${dmg}` : dmg,
              fighter.isPlayer ? 'playerHit' : isCrit ? 'crit' : 'normal',
              2.2,
            );
          }
        }
        const atkFam = attackerFighter
          ? resolveWeaponFamily(attackerFighter.charDef.weapon, attackerFighter.charDef.charClass)
          : 'sword';
        this.audio.director.playWeaponEvent(
          isCrit ? 'critical_hit' : fighter.defense > 20 ? 'armor_hit' : 'weapon_hit',
          atkFam,
          { worldPos: fighter.pos, material: fighter.defense > 20 ? 'armor' : 'flesh' },
        );
        if (fighter.isPlayer) {
          this.triggerShake(0.16, 0.14);
          this.voice.playEffortGrunt(fighter.charDef.voiceProfile, 'hurt', fighter.pos);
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
          if (Math.random() < 0.45) {
            this.commentator.notifyEvent('leader_killed', {
              actorName: attackerFighter.charDef.name,
              targetName: fighter.charDef.name,
            });
          }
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
      const nearMob =
        attackerFighter?.isPlayer ||
        attackerFighter?.id === this.focusedFighterId ||
        this.camera.position.distanceToSquared(invM.pos) < 42 * 42;
      if (res.dealt > 0 && (attackerFighter?.isPlayer || attackerTeam === 'teamA')) {
        this.emitFloatingNumber(invM.pos, res.dealt, isCrit ? 'crit' : 'normal', invM.isBoss ? 3.4 : 2.1);
      }
      if (res.dealt > 0 && nearMob) {
        this.audio.playHit(isCrit, invM.pos);
      }
      if (res.killed) {
        if (invM.isBoss || nearMob) {
          this.audio.director.playBossAudio('defeat', invM.kind, invM.isBoss, invM.pos);
        }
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
      const nearLegacy =
        attackerFighter?.isPlayer ||
        attackerFighter?.id === this.focusedFighterId ||
        this.camera.position.distanceToSquared(legacy.pos) < 42 * 42;
      if (res.dealt > 0 && attackerFighter?.isPlayer) {
        this.emitFloatingNumber(legacy.pos, res.dealt, isCrit ? 'crit' : 'normal', legacy.kind === 'boss' ? 3.8 : 2.1);
      }
      if (res.dealt > 0 && nearLegacy) {
        this.audio.playHit(isCrit, legacy.pos);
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
        }
      }
      if (res.killed) {
        this.audio.director.playBossAudio('defeat', legacy.kind, legacy.kind === 'boss', legacy.pos);
        if (legacy.bossDef) {
          this.voice.speakBossEvent(
            legacy.bossDef,
            'defeat',
            (line) => {
              this.voiceLineText = line;
            },
            legacy.pos,
          );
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

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  private updateCameraDirector(dt: number, elapsed: number) {
    // 1. Smart Auto-Hotspot Director: holds each clash cleanly for 6.5s+ instead of frantic jumping
    if (this.cameraMode === 'hotspot') {
      this.hotspotSwitchTimer -= dt;
      this.hotspotEvalTimer -= dt;

      if (this.hotspotEvalTimer <= 0) {
        this.hotspotEvalTimer = 0.6;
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
        const needSwitch = cur.dead || (this.hotspotSwitchTimer <= 0 && hottest && hottest.id !== cur.id && maxHeat > curHeat + 14);
        if (hottest && needSwitch) {
          this.focusedFighterId = hottest.id;
          this.hotspotSwitchTimer = 6.8;
        }
      }
    }

    // 2. Single-Screen Camera Positioning (Steady AAA Third-Person & Cinematic Framing)
    if (this.cameraMode !== 'multistream') {
      if (this.streamSlotsCache.length > 0) this.streamSlotsCache = [];
      const focus = this.cameraMode === 'manual' ? this.playerFighter : this.getFocusedFighter();
      if (!focus) return;

      const activeAngle: CameraAnglePreset =
        this.cameraMode !== 'manual' && this.transientCamTimer > 0 && this.transientCamAngle
          ? this.transientCamAngle
          : this.baseCameraAngle;
      const angleCfg = CAMERA_ANGLE_CFG[activeAngle];

      // Determine look target (frame duel cleanly when Director follows AI/Character)
      let desiredLookX = focus.pos.x;
      let desiredLookY = focus.pos.y + angleCfg.lookYOffset;
      let desiredLookZ = focus.pos.z;
      let oppPos: THREE.Vector3 | null = null;

      if (this.cameraMode !== 'manual' && focus.targetId) {
        for (let i = 0; i < this._targetsCache.length; i++) {
          const tg = this._targetsCache[i];
          if (tg.id === focus.targetId && !tg.dead) {
            const dSq =
              (tg.pos.x - focus.pos.x) ** 2 + (tg.pos.z - focus.pos.z) ** 2;
            if (dSq < ENGINE_TUNING_100.cameraDuelFrameMaxDistSq) {
              oppPos = tg.pos;
              const oppWeight = dSq > 900 ? 0.16 : 0.24;
              desiredLookX = THREE.MathUtils.lerp(focus.pos.x, tg.pos.x, oppWeight);
              desiredLookZ = THREE.MathUtils.lerp(focus.pos.z, tg.pos.z, oppWeight);
            }
            break;
          }
        }
      }

      // Compute desired camera azimuth, pitch, distance, and FOV
      let useYaw = this.camYaw;
      let usePitch = this.camPitch;
      let useDist = this.camDist;
      let targetFov = angleCfg.fov;

      if (this.cameraMode === 'manual') {
        if (activeAngle !== 'thirdPerson') {
          useYaw = this.camYaw + angleCfg.yawOffset + (angleCfg.orbitSpeed !== 0 ? elapsed * angleCfg.orbitSpeed : 0);
          usePitch = angleCfg.pitch;
          useDist = angleCfg.dist;
        }
      } else {
        // Steady 3/4 flanking side-angle relative to duel axis (never whips when fighter turns!)
        const duelYaw = oppPos
          ? Math.atan2(oppPos.x - focus.pos.x, oppPos.z - focus.pos.z)
          : focus.yaw;
        const flankSign = focus.charDef.index % 2 === 0 ? 1 : -1;
        const preset = focus.charDef.camPreset;
        const targetDirYaw = duelYaw + Math.PI + flankSign * 0.72 + preset.yawOffset * 0.35;

        const targetSwitched = focus.id !== this.lastFocusedId;
        const gapSq =
          (this.camLookTarget.x - desiredLookX) ** 2 +
          (this.camLookTarget.z - desiredLookZ) ** 2;

        if (targetSwitched && gapSq > 784) {
          // Clean cinematic cut across distant warzones instead of dizzying fly-through
          this.directorYaw = targetDirYaw;
          this.camLookTarget.set(desiredLookX, desiredLookY, desiredLookZ);
        } else {
          this.directorYaw = this.dampAngle(this.directorYaw, targetDirYaw, 1.8, dt);
        }

        useYaw =
          this.directorYaw +
          (activeAngle !== 'thirdPerson' ? angleCfg.yawOffset : 0) +
          (angleCfg.orbitSpeed !== 0 ? elapsed * angleCfg.orbitSpeed : 0);
        usePitch = activeAngle === 'thirdPerson' ? Math.max(0.28, Math.min(0.46, preset.pitch)) : angleCfg.pitch;
        useDist = activeAngle === 'thirdPerson' ? Math.max(8.5, Math.min(12.2, preset.dist)) : angleCfg.dist;
        targetFov = activeAngle === 'thirdPerson' ? 56 : angleCfg.fov;
      }

      // Speed-Responsive Dynamic Camera FOV Boost & High-Speed Long-Range Chase Framing
      const speedHoriz = focus.movement?.speedHoriz || 0;
      const speedNorm = THREE.MathUtils.clamp(speedHoriz / 36, 0, 1.4);
      targetFov += speedNorm * ENGINE_TUNING_100.cameraMaxFovBoost;
      useDist += Math.min(1.1, speedNorm) * ENGINE_TUNING_100.cameraHighSpeedDistBoost;
      if (focus.movement?.isFlying || focus.movement?.spiralTimer > 0) {
        targetFov += 4.0;
        useDist += 2.2;
      }
      if (focus.combatMove) {
        if (focus.combatMove.id === 'spin_attack' || focus.combatMove.id === 'ultimate_movement_combo') {
          useDist += 1.8;
          targetFov += 4.5;
        } else if (focus.combatMove.id === 'dive_attack' || focus.combatMove.id === 'ground_slam') {
          useDist += 1.2;
          targetFov += 3.5;
        } else if (focus.combatMove.isAerial) {
          useDist += 1.1;
          targetFov += 2.5;
        }
      }
      if (focus.slideTimer > 0 || focus.flyTimer > 0 || focus.animState === 'dodge') {
        targetFov += 3.0;
      }

      if (Math.abs(this.camera.fov - targetFov) > 0.25) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 9, dt);
        this.camera.updateProjectionMatrix();
      }

      // Smoothly damp look target (with instant catch-up on teleports / long chases)
      const lookGapSq =
        (this.camLookTarget.x - desiredLookX) ** 2 +
        (this.camLookTarget.y - desiredLookY) ** 2 +
        (this.camLookTarget.z - desiredLookZ) ** 2;
      if (lookGapSq > 225) {
        this.camLookTarget.set(desiredLookX, desiredLookY, desiredLookZ);
      } else {
        const chaseBonus = speedHoriz > 25 ? 6 : 0;
        const dampRate = (this.cameraMode === 'manual' ? 24 : 13) + chaseBonus;
        this.camLookTarget.x = THREE.MathUtils.damp(this.camLookTarget.x, desiredLookX, dampRate, dt);
        this.camLookTarget.y = THREE.MathUtils.damp(this.camLookTarget.y, desiredLookY, dampRate, dt);
        this.camLookTarget.z = THREE.MathUtils.damp(this.camLookTarget.z, desiredLookZ, dampRate, dt);
      }

      const horizDist = Math.cos(usePitch) * useDist;
      const vertDist = Math.sin(usePitch) * useDist;
      this._desiredCam.set(
        this.camLookTarget.x + Math.sin(useYaw) * horizDist,
        this.camLookTarget.y + vertDist,
        this.camLookTarget.z + Math.cos(useYaw) * horizDist,
      );

      // Terrain clearance along 4 ray points so camera never clips into hills
      for (let s = 1; s <= 4; s++) {
        const frac = s / 4;
        const sx = THREE.MathUtils.lerp(this.camLookTarget.x, this._desiredCam.x, frac);
        const sz = THREE.MathUtils.lerp(this.camLookTarget.z, this._desiredCam.z, frac);
        const minRayY = this.terrain.getHeightAt(sx, sz) + 1.35;
        const rayY = THREE.MathUtils.lerp(this.camLookTarget.y, this._desiredCam.y, frac);
        if (rayY < minRayY) {
          this._desiredCam.y += (minRayY - rayY) / frac;
        }
      }

      if (this.camCurrentPos.distanceToSquared(this._desiredCam) > 520 || (focus.id !== this.lastFocusedId && lookGapSq > 784)) {
        this.camCurrentPos.copy(this._desiredCam);
      } else {
        const chasePosBonus = speedHoriz > 25 ? 6 : 0;
        const posRate = (this.cameraMode === 'manual' ? 20 : 11) + chasePosBonus;
        this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, this._desiredCam.x, posRate, dt);
        this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, this._desiredCam.y, posRate, dt);
        this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, this._desiredCam.z, posRate, dt);
      }

      this.lastFocusedId = focus.id;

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
      // 3. 10-Stream Mode: pick Player + 9 hottest active fighters with steady damped angles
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
        this.skillVfx.budget.updateFpsSample(this.currentFps);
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
    this.environment.update(elapsed, realDt);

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

    // O(1) Spatial Hash Fighter-to-Fighter Body Collision Push-Apart
    resolveFighterCollisions(this.fighters, this._fighterGrid);

    // Step 120 Instanced Continental Legion Soldiers (with throttled nearby spatial clashes)
    this.legion.update(dt, elapsed, (x, y, z) => {
      this.audio.director.playLegionClash({ x, y, z });
      const nowMs = performance.now();
      if (nowMs - this.lastArmyClashNoticeAt > 11000) {
        this.lastArmyClashNoticeAt = nowMs;
        this.commentator.notifyEvent('army_clash', { factionName: 'Đại Quân 5 Chiến Khu' });
      }
    });

    // Step GPU Instanced Crowd & Mass Boss Armies (up to 1,000 Heroes + 1,000 Bosses)
    this.crowd.step(dt, elapsed, p?.pos.x ?? 0, p?.pos.z ?? 0);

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
      onPlaySfx: (k, wPos) => this.dispatchSfx(k, wPos),
      onBossAudio: (stage, kind, isBoss, wPos) => this.audio.director.playBossAudio(stage, kind, isBoss, wPos),
      onLandImpact: (x, y, z, isBoss) => {
        if (isBoss) {
          this.triggerShake(0.32, 0.25);
          this.audio.director.playBossAudio('intro', 'ancient_boss', true, { x, y, z });
        } else if (p && Math.hypot(p.pos.x - x, p.pos.z - z) < 34) {
          this.audio.playMovementSfx('land', { x, y, z });
        }
      },
    });

    // Step Legacy & 100-Boss System with Distance LOD
    for (let i = 0; i < this.enemies.enemies.length; i++) {
      const ent = this.enemies.enemies[i];
      if (ent.kind === 'boss' && ent.bossRig) {
        const d = Math.hypot(ent.pos.x - this.camera.position.x, ent.pos.z - this.camera.position.z);
        ent.bossRig.setLodTier(d < 42 ? 'high' : d < 98 ? 'medium' : 'low');
      }
    }

    if (p) {
      this.enemies.update(dt, elapsed, p.pos, !p.dead, {
        onDamagePlayer: (amount, knockDir) =>
          this.applyDamageToAnyTarget(p.id, amount, knockDir, 4.5, 'none', false, null, 'monster'),
        onEnemyKilled: (enemy) => this.handleLegacyEnemyKilled(enemy),
        onPlaySfx: (kind, wPos) => this.dispatchSfx(kind, wPos),
        onBossAudio: (stage, kind, isBoss, wPos) => this.audio.director.playBossAudio(stage, kind, isBoss, wPos),
        onBossPhaseChange: (bossDef, phase) => {
          this.triggerShake(0.42, 0.36);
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
      });

      this.battleDirector.update(
        dt,
        elapsed,
        p.pos,
        Boolean(p.combatMove || p.pendingSkill),
        this.enemies,
        this.invasion,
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
        },
      );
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
    this.skillVfx.update(dt, elapsed);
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

    // Update Ultra Cinematic Audio Director (3D Listener, 13 States, Adaptive Music, Env & Footsteps)
    if (p) {
      const focusNode = camFocus || p;
      const bossEntity = this.enemies.enemies.find((e) => e.kind === 'boss');
      const bossDist = bossEntity ? Math.hypot(bossEntity.pos.x - focusNode.pos.x, bossEntity.pos.z - focusNode.pos.z) : 999;
      let nearbyHostiles = 0;
      for (let i = 0; i < this._targetsCache.length; i++) {
        const tg = this._targetsCache[i];
        if (tg.dead || tg.team === focusNode.team) continue;
        if (Math.hypot(tg.pos.x - focusNode.pos.x, tg.pos.z - focusNode.pos.z) < 26) nearbyHostiles++;
      }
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
        combatHeat: this.computeFighterHeat(focusNode),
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
    }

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

      const pm = p.movement;
      const lockedTarget =
        pm.pursuitActive && pm.lockedTargetId
          ? this._targetsCache.find((t) => t.id === pm.lockedTargetId && !t.dead)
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
        movementComboBanner: pm.comboBanner,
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
        commentatorLine: this.activeCommentatorLine,
        avSyncActive: this.videoExport.isRecording(),
        activeParticles: this.vfx.getActiveParticleCount(),
        crowdCount: this.crowd.getActiveCounts().heroes + this.crowd.getActiveCounts().bosses,
      });
    }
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
    const descendHeld = Boolean(this.keys['ControlLeft'] || this.keys['KeyC']);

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
        this.combat.executeSkillImpact(p, p.pendingSkill, this._targetsCache, (tId, dmg, kDir, kForce, eff, crit, atk) =>
          this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team),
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
      (tId, dmg, kDir, kForce, eff, crit, atk) =>
        this.applyDamageToAnyTarget(tId, dmg, kDir, kForce, eff, crit, atk, atk.team),
    );
    if (p.grounded) this.coyoteTimer = 0.16;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
  }

  public getUpgradeStudioApi() {
    return {
      getQuality: (): GraphicsQuality => this.currentQuality,
      setQuality: (q: GraphicsQuality) => this.setGraphicsQuality(q),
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
      getVideoStatus: (): VideoExportStatus => this.videoExport.getStatus(this.audio.director),
      startSyncedRecording: (opts: {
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
    window.removeEventListener('pointerdown', this.onGlobalAudioUnlock);
    window.removeEventListener('touchstart', this.onGlobalAudioUnlock);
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
    this.fighters.forEach((f) => f.rig.dispose());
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
    this.voice.dispose();
    this.pipeline.dispose();
  }
}
