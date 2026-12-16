import * as THREE from 'three';
import { HeroAppearance } from '../types/game';
import { BackAccessoryStyle, ExtendedWeaponStyle } from './CharacterDatabase';
import { CombatAnimStyle } from './CombatLocomotion';
import { ProceduralTextureSet } from './textures';

export interface CombatAnimLayer {
  style: CombatAnimStyle;
  weaponStyle: ExtendedWeaponStyle;
  progress: number;
  comboStep: number;
  isAirborne: boolean;
  isMoving: boolean;
}

export type HeroAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'super_sprint'
  | 'jump'
  | 'double_jump'
  | 'triple_jump'
  | 'takeoff'
  | 'fly'
  | 'hover'
  | 'landing'
  | 'dive'
  | 'slide'
  | 'wall_run'
  | 'teleport'
  | 'aerial_spin'
  | 'direction_cut'
  | 'highspeed_turn'
  | 'pursuit'
  | 'evasive'
  | 'grapple'
  | 'spiral_flight'
  | 'water_run'
  | 'attack1'
  | 'attack2'
  | 'attack3'
  | 'kick'
  | 'flurry'
  | 'skill'
  | 'cast'
  | 'transform'
  | 'ranged'
  | 'block'
  | 'dodge'
  | 'hit'
  | 'stun'
  | 'victory'
  | 'death';

export interface FighterAppearance extends Omit<HeroAppearance, 'weapon'> {
  weapon: ExtendedWeaponStyle;
  auraColor?: string;
  scale?: number;
  backAccessory?: BackAccessoryStyle;
}

export interface HeroRig {
  root: THREE.Group;
  hips: THREE.Group;
  weaponSocket: THREE.Group;
  getWeaponTipWorld: (out: THREE.Vector3) => THREE.Vector3;
  getWeaponBaseWorld: (out: THREE.Vector3) => THREE.Vector3;
  applyAppearance: (appearance: FighterAppearance) => void;
  setShieldVisible: (visible: boolean) => void;
  triggerShieldImpact: () => void;
  setTransformAura: (mode: 'none' | 'god' | 'dark' | 'berserk') => void;
  setStealth: (stealthed: boolean) => void;
  setTeamRingColor: (colorHex: number | null) => void;
  updateAnimation: (
    dt: number,
    elapsed: number,
    state: HeroAnimState,
    stateTime: number,
    moveSpeedNorm: number,
    turnLean?: number,
    slopePitch?: number,
    combatLayer?: CombatAnimLayer,
  ) => void;
  dispose: () => void;
}

export function createHeroRig(
  initialAppearance: FighterAppearance,
  textures: ProceduralTextureSet,
  castRealShadow = false,
): HeroRig {
  const root = new THREE.Group();
  root.name = 'PainterlyHeroRig';
  let baseScale = initialAppearance.scale ?? 1.0;
  let currentAuraHex = initialAppearance.auraColor || initialAppearance.accentColor;
  let transformMode: 'none' | 'god' | 'dark' | 'berserk' = 'none';
  let shieldImpactTimer = 0;

  const geosToDispose: THREE.BufferGeometry[] = [];
  const matsToDispose: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geosToDispose.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    matsToDispose.push(m);
    return m;
  };

  const primaryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialAppearance.primaryColor),
      map: textures.metalAlbedo,
      roughnessMap: textures.metalRoughness,
      metalness: 0.82,
      roughness: 0.24,
    }),
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialAppearance.accentColor),
      emissive: new THREE.Color(initialAppearance.accentColor),
      emissiveIntensity: 0.65,
      metalness: 0.88,
      roughness: 0.18,
    }),
  );

  const darkUnderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2130,
      roughness: 0.78,
      metalness: 0.18,
    }),
  );

  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialAppearance.skinColor),
      roughness: 0.6,
      metalness: 0.02,
    }),
  );

  const capeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialAppearance.primaryColor).multiplyScalar(0.72),
      emissive: new THREE.Color(initialAppearance.accentColor),
      emissiveIntensity: 0.12,
      roughness: 0.82,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
  );

  const weaponGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(initialAppearance.auraColor || initialAppearance.accentColor),
      emissiveIntensity: 2.35,
      roughness: 0.18,
      metalness: 0.5,
    }),
  );

  const wingEnergyMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialAppearance.auraColor || initialAppearance.accentColor),
      transparent: true,
      opacity: 0.76,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Contact Shadow
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.65, 1.65));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Team Ring Indicator at Feet
  const teamRingGeo = trackGeo(new THREE.RingGeometry(0.72, 0.9, 28));
  teamRingGeo.rotateX(-Math.PI / 2);
  const teamRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const teamRing = new THREE.Mesh(teamRingGeo, teamRingMat);
  teamRing.position.y = 0.05;
  teamRing.visible = false;
  root.add(teamRing);

  // Translucent Deforming Energy Shield Dome
  const shieldGeo = trackGeo(new THREE.SphereGeometry(1.42, 20, 14));
  const shieldMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.28,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const shieldDome = new THREE.Mesh(shieldGeo, shieldMat);
  shieldDome.position.y = 1.18;
  shieldDome.visible = false;
  root.add(shieldDome);

  // Skeletal Bone Hierarchy (boot bottoms aligned cleanly at y = 0)
  const hips = new THREE.Group();
  hips.name = 'Bone_Hips';
  hips.position.y = 1.03;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.21, 0.24, 8)), darkUnderMat);
  hips.add(pelvisMesh);

  const beltMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.1, 0.33)), accentMat);
  beltMesh.position.y = 0.08;
  hips.add(beltMesh);

  const beltGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.075, 0)), weaponGlowMat);
  beltGem.position.set(0, 0.08, 0.18);
  hips.add(beltGem);

  const spine = new THREE.Group();
  spine.name = 'Bone_Spine';
  spine.position.y = 0.12;
  hips.add(spine);

  const chest = new THREE.Group();
  chest.name = 'Bone_Chest';
  chest.position.y = 0.28;
  spine.add(chest);

  const torsoCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.27, 0.21, 0.5, 8)), darkUnderMat);
  torsoCore.position.y = -0.02;
  torsoCore.scale.set(1.0, 1.0, 0.68);
  torsoCore.castShadow = castRealShadow;
  chest.add(torsoCore);

  const armorSlot = new THREE.Group();
  armorSlot.name = 'Slot_Armor';
  chest.add(armorSlot);

  // Dual-Layer Flowing Silk Cape + Gold Clasp
  const capePivot = new THREE.Group();
  capePivot.name = 'Bone_CapePivot';
  capePivot.position.set(0, 0.22, -0.18);
  chest.add(capePivot);

  const capeClasp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.07, 0.06)), accentMat);
  capeClasp.position.set(0, 0, -0.01);
  capePivot.add(capeClasp);

  const capeSeg1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.58, 0.028)), capeMat);
  capeSeg1.position.set(0, -0.29, -0.02);
  capePivot.add(capeSeg1);

  const capeSeg2Pivot = new THREE.Group();
  capeSeg2Pivot.position.set(0, -0.58, 0);
  capePivot.add(capeSeg2Pivot);
  const capeSeg2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.62, 0.022)), capeMat);
  capeSeg2.position.set(0, -0.31, -0.01);
  capeSeg2Pivot.add(capeSeg2);

  // Back Accessory Slot (Wings / Floating Spirit Swords / Celestial Rune Halo)
  const backSlot = new THREE.Group();
  backSlot.name = 'Slot_BackAccessory';
  backSlot.position.set(0, 0.12, -0.2);
  chest.add(backSlot);

  let animWingL: THREE.Object3D | null = null;
  let animWingR: THREE.Object3D | null = null;
  let animHalo: THREE.Object3D | null = null;
  let animSwords: THREE.Object3D[] = [];

  const head = new THREE.Group();
  head.name = 'Bone_Head';
  head.position.set(0, 0.34, 0);
  chest.add(head);

  const headMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.3, 0.28)), skinMat);
  headMesh.position.y = 0.16;
  head.add(headMesh);

  const eyeGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.036, 0.02));
  const eyeL = new THREE.Mesh(eyeGeo, weaponGlowMat);
  eyeL.position.set(-0.065, 0.18, 0.144);
  const eyeR = new THREE.Mesh(eyeGeo, weaponGlowMat);
  eyeR.position.set(0.065, 0.18, 0.144);
  head.add(eyeL, eyeR);

  const helmSlot = new THREE.Group();
  helmSlot.name = 'Slot_Helm';
  helmSlot.position.y = 0.16;
  head.add(helmSlot);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side === -1 ? 'Bone_LeftShoulder' : 'Bone_RightShoulder';
    shoulder.position.set(side * 0.35, 0.21, 0);
    chest.add(shoulder);

    const pauldronSlot = new THREE.Group();
    shoulder.add(pauldronSlot);

    const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.088, 0.075, 0.32, 8)), darkUnderMat);
    upperArm.position.y = -0.16;
    shoulder.add(upperArm);

    const forearm = new THREE.Group();
    forearm.name = side === -1 ? 'Bone_LeftForearm' : 'Bone_RightForearm';
    forearm.position.y = -0.32;
    shoulder.add(forearm);

    const vambrace = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.068, 0.3, 8)), primaryMat);
    vambrace.position.y = -0.14;
    forearm.add(vambrace);

    const hand = new THREE.Group();
    hand.name = side === -1 ? 'Bone_LeftHand' : 'Bone_RightHand';
    hand.position.y = -0.3;
    forearm.add(hand);

    const glove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.12)), accentMat);
    hand.add(glove);

    return { shoulder, forearm, hand, pauldronSlot };
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'Socket_RightWeapon';
  weaponSocket.position.set(0, -0.02, 0.06);
  weaponSocket.rotation.x = Math.PI / 2;
  rightArm.hand.add(weaponSocket);

  const offhandSocket = new THREE.Group();
  offhandSocket.name = 'Socket_LeftWeapon';
  offhandSocket.position.set(0, -0.02, 0.06);
  offhandSocket.rotation.x = Math.PI / 2;
  leftArm.hand.add(offhandSocket);

  const weaponTipMarker = new THREE.Object3D();
  weaponTipMarker.position.set(0, 1.55, 0);
  weaponSocket.add(weaponTipMarker);

  const weaponBaseMarker = new THREE.Object3D();
  weaponBaseMarker.position.set(0, 0.32, 0);
  weaponSocket.add(weaponBaseMarker);

  const thrusterGeo = trackGeo(new THREE.ConeGeometry(0.12, 0.65, 8));
  thrusterGeo.translate(0, -0.32, 0);

  const makeLeg = (side: -1 | 1) => {
    const thigh = new THREE.Group();
    thigh.name = side === -1 ? 'Bone_LeftThigh' : 'Bone_RightThigh';
    thigh.position.set(side * 0.14, -0.08, 0);
    hips.add(thigh);

    const thighMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.115, 0.092, 0.42, 8)), darkUnderMat);
    thighMesh.position.y = -0.21;
    thigh.add(thighMesh);

    const cuisse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.27, 0.22)), primaryMat);
    cuisse.position.set(0, -0.18, 0.01);
    thigh.add(cuisse);

    const shin = new THREE.Group();
    shin.name = side === -1 ? 'Bone_LeftShin' : 'Bone_RightShin';
    shin.position.y = -0.42;
    thigh.add(shin);

    const greave = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.098, 0.078, 0.4, 8)), primaryMat);
    greave.position.y = -0.2;
    shin.add(greave);

    const bootSlot = new THREE.Group();
    bootSlot.position.y = -0.42;
    shin.add(bootSlot);

    const thruster = new THREE.Mesh(thrusterGeo, wingEnergyMat);
    thruster.position.set(0, -0.48, -0.05);
    thruster.visible = false;
    shin.add(thruster);

    return { thigh, shin, bootSlot, thruster };
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const clearSlot = (slot: THREE.Group) => {
    while (slot.children.length > 0) {
      const child = slot.children[0];
      slot.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry.dispose();
        }
      });
    }
  };

  const applyAppearance = (appearance: FighterAppearance) => {
    baseScale = appearance.scale ?? 1.0;
    root.scale.setScalar(baseScale);
    primaryMat.color.set(appearance.primaryColor);
    accentMat.color.set(appearance.accentColor);
    accentMat.emissive.set(appearance.accentColor);
    skinMat.color.set(appearance.skinColor);
    capeMat.color.set(appearance.primaryColor).multiplyScalar(0.72);
    capeMat.emissive.set(appearance.accentColor);
    currentAuraHex = appearance.auraColor || appearance.accentColor;
    weaponGlowMat.emissive.set(currentAuraHex);
    wingEnergyMat.color.set(currentAuraHex);
    capePivot.visible = appearance.capeEnabled;

    // 1. Helm / Crown / Flowing Hair
    clearSlot(helmSlot);
    if (appearance.helm === 'knight') {
      const dome = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.33), primaryMat);
      dome.position.y = 0.02;
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.38), accentMat);
      crest.position.set(0, 0.21, -0.02);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.05), weaponGlowMat);
      visor.position.set(0, 0.03, 0.16);
      helmSlot.add(dome, crest, visor);
    } else if (appearance.helm === 'valkyrie') {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.18, 6), primaryMat);
      crown.position.y = 0.08;
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.22), accentMat);
      wingL.position.set(-0.2, 0.18, -0.02);
      wingL.rotation.z = 0.42;
      const wingR = wingL.clone();
      wingR.position.x = 0.2;
      wingR.rotation.z = -0.42;
      helmSlot.add(crown, wingL, wingR);
    } else if (appearance.helm === 'hood') {
      const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), capeMat);
      cowl.position.set(0, 0.02, -0.02);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.36), accentMat);
      trim.position.set(0, 0.17, -0.02);
      helmSlot.add(cowl, trim);
    } else if (appearance.helm === 'circlet') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.024, 6, 16), accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.1;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), weaponGlowMat);
      gem.position.set(0, 0.12, 0.17);
      const flowingHair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.08), darkUnderMat);
      flowingHair.position.set(0, -0.06, -0.16);
      flowingHair.rotation.x = 0.15;
      helmSlot.add(band, gem, flowingHair);
    } else {
      const hairBase = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.13, 0.32), darkUnderMat);
      hairBase.position.set(0, 0.15, -0.01);
      helmSlot.add(hairBase);
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.24, 5), darkUnderMat);
        spike.position.set((i - 2) * 0.06, 0.23, -0.04 + (i % 2) * 0.06);
        spike.rotation.x = -0.35;
        helmSlot.add(spike);
      }
    }

    // 2. Sculpted Cuirass + Tiered Winged Pauldrons
    clearSlot(armorSlot);
    clearSlot(leftArm.pauldronSlot);
    clearSlot(rightArm.pauldronSlot);

    const chestPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.24, 0.48, 8),
      primaryMat,
    );
    chestPlate.position.y = 0.02;
    chestPlate.scale.set(1.0, 1.0, 0.72);
    chestPlate.castShadow = castRealShadow;
    armorSlot.add(chestPlate);

    const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.34), accentMat);
    chestTrim.position.set(0, 0.18, 0.01);
    armorSlot.add(chestTrim);

    const coreGeo =
      appearance.armor === 'paladin'
        ? new THREE.OctahedronGeometry(0.09, 0)
        : new THREE.BoxGeometry(0.15, 0.15, 0.06);
    const chestCore = new THREE.Mesh(coreGeo, weaponGlowMat);
    chestCore.position.set(0, 0.06, 0.19);
    armorSlot.add(chestCore);

    for (const [side, pSlot] of [
      [-1, leftArm.pauldronSlot],
      [1, rightArm.pauldronSlot],
    ] as const) {
      const pSize = appearance.armor === 'vanguard' || appearance.armor === 'reaver' ? 0.24 : 0.19;
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(pSize, pSize * 0.9, 0.26), primaryMat);
      pauldron.position.set(side * 0.03, 0.02, 0);
      pauldron.rotation.z = side * -0.24;

      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 4), accentMat);
      fin.position.set(side * 0.09, 0.16, -0.02);
      fin.rotation.z = side * -0.58;

      const trim = new THREE.Mesh(new THREE.BoxGeometry(pSize + 0.03, 0.045, 0.27), accentMat);
      trim.position.set(side * 0.03, -0.06, 0);
      trim.rotation.z = side * -0.24;
      pSlot.add(pauldron, fin, trim);
    }

    // 3. Boots
    for (const leg of [leftLeg, rightLeg]) {
      clearSlot(leg.bootSlot);
      const boot = new THREE.Mesh(
        new THREE.BoxGeometry(
          appearance.boots === 'plate' ? 0.2 : 0.17,
          0.15,
          appearance.boots === 'plate' ? 0.3 : 0.27,
        ),
        appearance.boots === 'arcane' ? accentMat : darkUnderMat,
      );
      boot.position.set(0, -0.04, 0.045);
      leg.bootSlot.add(boot);
    }

    // 4. Weapons
    clearSlot(weaponSocket);
    clearSlot(offhandSocket);
    weaponTipMarker.position.set(0, 1.55, 0);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.44, 8), darkUnderMat);
    handle.position.y = 0.08;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), accentMat);
    pommel.position.y = -0.15;
    weaponSocket.add(handle, pommel);

    if (appearance.weapon === 'runeblade') {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 0.09), accentMat);
      guard.position.y = 0.28;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.24, 0.038), primaryMat);
      blade.position.y = 0.92;
      const runeStrip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 1.05, 0.046), weaponGlowMat);
      runeStrip.position.y = 0.9;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 4), primaryMat);
      tip.rotation.y = Math.PI / 4;
      tip.position.y = 1.66;
      weaponSocket.add(guard, blade, runeStrip, tip);
      weaponTipMarker.position.set(0, 1.72, 0);
    } else if (appearance.weapon === 'greatsword') {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.13), accentMat);
      guard.position.y = 0.3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.66, 0.06), primaryMat);
      blade.position.y = 1.15;
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.48, 0.075), weaponGlowMat);
      core.position.y = 1.13;
      weaponSocket.add(guard, blade, core);
      weaponTipMarker.position.set(0, 2.0, 0);
    } else if (appearance.weapon === 'halberd') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.65, 8), darkUnderMat);
      shaft.position.y = 0.7;
      const axeHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.045), primaryMat);
      axeHead.position.set(0.15, 1.32, 0);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.38, 0.052), weaponGlowMat);
      edge.position.set(0.34, 1.32, 0);
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 4), accentMat);
      spear.position.y = 1.65;
      weaponSocket.add(shaft, axeHead, edge, spear);
      weaponTipMarker.position.set(0.25, 1.65, 0);
    } else if (appearance.weapon === 'katana') {
      const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.028, 12), accentMat);
      tsuba.position.y = 0.28;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.32, 0.024), primaryMat);
      blade.position.set(0, 0.94, 0.01);
      blade.rotation.z = -0.04;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 1.3, 0.03), weaponGlowMat);
      edge.position.set(0.03, 0.94, 0.01);
      edge.rotation.z = -0.04;
      weaponSocket.add(tsuba, blade, edge);
      weaponTipMarker.position.set(0, 1.6, 0);
    } else if (appearance.weapon === 'daggers') {
      const makeDagger = (target: THREE.Group) => {
        const g = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.045, 0.065), accentMat);
        g.position.y = 0.22;
        const b = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.62, 4), weaponGlowMat);
        b.position.y = 0.54;
        target.add(g, b);
      };
      makeDagger(weaponSocket);
      makeDagger(offhandSocket);
      weaponTipMarker.position.set(0, 0.9, 0);
    } else if (appearance.weapon === 'bow') {
      const limbTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.065), accentMat);
      limbTop.position.set(0, 0.48, 0.08);
      limbTop.rotation.x = 0.35;
      const limbBot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.065), accentMat);
      limbBot.position.set(0, -0.26, 0.08);
      limbBot.rotation.x = -0.35;
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.32, 4), weaponGlowMat);
      string.position.set(0, 0.1, -0.06);
      weaponSocket.add(limbTop, limbBot, string);
      weaponTipMarker.position.set(0, 0.82, 0);
    } else if (appearance.weapon === 'rifle') {
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.9, 0.17), darkUnderMat);
      receiver.position.set(0, 0.45, 0.02);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.88, 8), primaryMat);
      barrel.position.set(0, 0.96, 0.04);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.8, 0.045), weaponGlowMat);
      rail.position.set(0, 0.78, 0.12);
      weaponSocket.add(receiver, barrel, rail);
      weaponTipMarker.position.set(0, 1.4, 0);
    } else if (appearance.weapon === 'gauntlets') {
      const makeFist = (target: THREE.Group) => {
        const fist = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.25), primaryMat);
        fist.position.set(0, 0.08, 0);
        const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.28), weaponGlowMat);
        knuckle.position.set(0, 0.2, 0);
        target.add(fist, knuckle);
      };
      makeFist(weaponSocket);
      makeFist(offhandSocket);
      weaponTipMarker.position.set(0, 0.5, 0);
    } else {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.024, 1.7, 8), darkUnderMat);
      staff.position.y = 0.7;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 6, 16), accentMat);
      ring.position.y = 1.62;
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 1), weaponGlowMat);
      orb.position.y = 1.62;
      weaponSocket.add(staff, ring, orb);
      weaponTipMarker.position.set(0, 1.7, 0);
    }

    // 5. Painterly Back Accessories
    clearSlot(backSlot);
    animWingL = null;
    animWingR = null;
    animHalo = null;
    animSwords = [];

    const backStyle = appearance.backAccessory || 'none';
    if (backStyle === 'wings') {
      const makeWing = (side: -1 | 1) => {
        const wg = new THREE.Group();
        wg.position.set(side * 0.14, 0.08, -0.02);
        const lengths = [1.25, 1.0, 0.72];
        const tilts = [0.42, 0.78, 1.15];
        const yOffs = [0.46, 0.15, -0.12];
        for (let k = 0; k < 3; k++) {
          const feather = new THREE.Mesh(new THREE.BoxGeometry(lengths[k], 0.22, 0.022), wingEnergyMat);
          feather.position.set(side * (lengths[k] * 0.52), yOffs[k], -k * 0.02);
          feather.rotation.z = side * tilts[k];
          wg.add(feather);
        }
        const spineBone = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.05), accentMat);
        spineBone.position.set(side * 0.36, 0.26, 0.01);
        spineBone.rotation.z = side * 0.45;
        wg.add(spineBone);
        return wg;
      };
      animWingL = makeWing(-1);
      animWingR = makeWing(1);
      backSlot.add(animWingL, animWingR);
    } else if (backStyle === 'swords') {
      for (let s = 0; s < 4; s++) {
        const sw = new THREE.Group();
        const ang = (s - 1.5) * 0.44;
        sw.position.set(Math.sin(ang) * 0.72, 0.25 + Math.cos(ang) * 0.32, -0.14);
        sw.rotation.z = -ang;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.022), weaponGlowMat);
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.04), accentMat);
        hilt.position.y = -0.36;
        sw.add(blade, hilt);
        backSlot.add(sw);
        animSwords.push(sw);
      }
    } else if (backStyle === 'halo') {
      const haloGrp = new THREE.Group();
      haloGrp.position.set(0, 0.28, -0.12);
      const outer = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.032, 6, 24), accentMat);
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.022, 6, 20), wingEnergyMat);
      haloGrp.add(outer, inner);
      for (let n = 0; n < 6; n++) {
        const a = (n / 6) * Math.PI * 2;
        const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), weaponGlowMat);
        node.position.set(Math.cos(a) * 0.68, Math.sin(a) * 0.68, 0);
        haloGrp.add(node);
      }
      backSlot.add(haloGrp);
      animHalo = haloGrp;
    }
  };

  applyAppearance(initialAppearance);

  const setShieldVisible = (visible: boolean) => {
    shieldDome.visible = visible;
    if (!visible) {
      shieldDome.scale.setScalar(1);
    }
  };

  const triggerShieldImpact = () => {
    shieldImpactTimer = 0.28;
  };

  const setTransformAura = (mode: 'none' | 'god' | 'dark' | 'berserk') => {
    transformMode = mode;
    if (mode === 'none') {
      root.scale.setScalar(baseScale);
      weaponGlowMat.emissive.set(currentAuraHex);
      weaponGlowMat.emissiveIntensity = 2.35;
      wingEnergyMat.color.set(currentAuraHex);
      accentMat.emissiveIntensity = 0.65;
    } else if (mode === 'god') {
      root.scale.setScalar(baseScale * 1.14);
      weaponGlowMat.emissive.setHex(0xfef08a);
      weaponGlowMat.emissiveIntensity = 4.2;
      wingEnergyMat.color.setHex(0xfacc15);
      accentMat.emissiveIntensity = 1.35;
    } else if (mode === 'dark') {
      root.scale.setScalar(baseScale * 1.14);
      weaponGlowMat.emissive.setHex(0xc084fc);
      weaponGlowMat.emissiveIntensity = 4.2;
      wingEnergyMat.color.setHex(0x9333ea);
      accentMat.emissiveIntensity = 1.35;
    } else {
      root.scale.setScalar(baseScale * 1.1);
      weaponGlowMat.emissive.setHex(0xff5722);
      weaponGlowMat.emissiveIntensity = 3.8;
      wingEnergyMat.color.setHex(0xf97316);
      accentMat.emissiveIntensity = 1.2;
    }
  };

  const setStealth = (stealthed: boolean) => {
    const op = stealthed ? 0.32 : 1.0;
    [primaryMat, accentMat, darkUnderMat, skinMat, capeMat].forEach((m) => {
      m.transparent = stealthed;
      m.opacity = op;
    });
  };

  const setTeamRingColor = (colorHex: number | null) => {
    if (colorHex === null) {
      teamRing.visible = false;
    } else {
      teamRing.visible = true;
      teamRingMat.color.setHex(colorHex);
    }
  };

  const updateAnimation = (
    dt: number,
    elapsed: number,
    state: HeroAnimState,
    stateTime: number,
    moveSpeedNorm: number,
    turnLean = 0,
    slopePitch = 0,
    combatLayer?: CombatAnimLayer,
  ) => {
    const lambda = 16;

    // Deforming translucent shield ripple
    if (shieldDome.visible) {
      shieldDome.rotation.y = elapsed * 1.8;
      shieldDome.rotation.z = Math.sin(elapsed * 2.2) * 0.08;
      if (shieldImpactTimer > 0) {
        shieldImpactTimer = Math.max(0, shieldImpactTimer - dt);
        const ripple = 1 + Math.sin((shieldImpactTimer / 0.28) * Math.PI * 3) * 0.14;
        shieldDome.scale.set(ripple, 2 - ripple, ripple);
        shieldMat.opacity = 0.56;
      } else {
        const pulse = 1 + Math.sin(elapsed * 4.5) * 0.04;
        shieldDome.scale.set(pulse, pulse, pulse);
        shieldMat.opacity = 0.28;
      }
    }

    // Foot energy thrusters during airborne fly / dive / high-speed movement
    const showThruster =
      state === 'fly' ||
      state === 'hover' ||
      state === 'spiral_flight' ||
      state === 'takeoff' ||
      state === 'dive' ||
      state === 'slide' ||
      state === 'super_sprint' ||
      state === 'water_run' ||
      state === 'pursuit' ||
      state === 'aerial_spin';
    leftLeg.thruster.visible = showThruster;
    rightLeg.thruster.visible = showThruster;
    if (showThruster) {
      const flicker = 0.8 + Math.sin(elapsed * 42) * 0.25;
      const thrustLen =
        state === 'dive' || state === 'super_sprint' || state === 'spiral_flight'
          ? 1.55
          : state === 'hover'
            ? 0.72
            : 1.15;
      leftLeg.thruster.scale.set(1, flicker * thrustLen, 1);
      rightLeg.thruster.scale.set(1, flicker * thrustLen, 1);
    }

    // Facial visor / eye expression pulse on heavy casts / transforms / god movement
    if (transformMode === 'none') {
      const eyeFlare =
        state === 'cast' ||
        state === 'transform' ||
        state === 'fly' ||
        state === 'spiral_flight' ||
        state === 'super_sprint' ||
        state === 'dive'
          ? 3.8
          : state === 'hit' || state === 'stun'
            ? 1.1
            : 2.35;
      weaponGlowMat.emissiveIntensity = THREE.MathUtils.damp(weaponGlowMat.emissiveIntensity, eyeFlare, 10, dt);
    }

    // Animate radiant back accessories
    if (animWingL && animWingR) {
      const flapSpeed = state === 'fly' || state === 'dive' ? 9.5 : 4.2;
      const flap = 0.22 + Math.sin(elapsed * flapSpeed) * (state === 'fly' ? 0.34 : 0.16) + moveSpeedNorm * 0.14;
      animWingL.rotation.y = flap;
      animWingR.rotation.y = -flap;
    }
    if (animHalo) {
      animHalo.rotation.z = elapsed * (transformMode !== 'none' ? 2.8 : 1.1);
    }
    for (let s = 0; s < animSwords.length; s++) {
      animSwords[s].position.y = 0.32 + Math.sin(elapsed * 3.4 + s * 1.3) * 0.09;
    }

    let hipY = 1.03;
    let spineX = 0;
    let spineY = 0;
    let lArmX = 0.12;
    let lArmZ = 0.2;
    let lArmY = 0;
    let lForeX = -0.25;
    let rArmX = -0.2;
    let rArmZ = -0.22;
    let rArmY = 0;
    let rForeX = -0.35;
    let lThighX = 0;
    let lShinX = 0;
    let rThighX = 0;
    let rShinX = 0;
    let capeX = 0.14;
    let rootRotX = slopePitch * 0.35;
    let rootRotZ = THREE.MathUtils.clamp(turnLean, -0.55, 0.55);
    let rootRotY = 0;
    let wSocketX = Math.PI / 2;
    let wSocketZ = 0;
    let offSocketX = Math.PI / 2;
    let offSocketZ = 0;

    // PASS 1: LOWER-BODY & LOCOMOTION ANIMATION (Runs even when attacking!)
    if (state === 'idle') {
      const breath = Math.sin(elapsed * 2.4);
      hipY = 1.03 + breath * 0.015;
      lArmX = 0.08 + breath * 0.03;
      rArmX = -0.28 + breath * 0.03;
      capeX = 0.12 + Math.sin(elapsed * 1.9) * 0.05;
    } else if (state === 'walk' || state === 'run' || state === 'super_sprint' || state === 'water_run' || state === 'pursuit') {
      const isSuper = state === 'super_sprint' || state === 'water_run' || state === 'pursuit';
      const freq = isSuper ? 17.5 : state === 'run' ? 11.5 : 7.0;
      const amp = isSuper ? 1.08 : state === 'run' ? 0.85 : 0.48;
      const cycle = elapsed * freq;
      const s = Math.sin(cycle);
      const c = Math.cos(cycle);

      hipY = (isSuper ? 0.96 : 1.01) + Math.abs(c) * (isSuper ? 0.11 : state === 'run' ? 0.08 : 0.04);
      spineX = isSuper ? 0.52 * Math.max(0.6, moveSpeedNorm) : state === 'run' ? 0.28 * moveSpeedNorm : 0.08;
      spineY = s * (isSuper ? 0.14 : 0.1);

      // Slope foot placement compensation so boots plant cleanly on steep hills
      const slopeShift = THREE.MathUtils.clamp(slopePitch, -0.45, 0.45) * 0.45;
      lThighX = s * amp - slopeShift;
      rThighX = -s * amp - slopeShift;
      lShinX = Math.max(0, -c) * (amp * 0.98) + Math.max(0, slopeShift) * 0.55;
      rShinX = Math.max(0, c) * (amp * 0.98) + Math.max(0, slopeShift) * 0.55;

      if (isSuper) {
        lArmX = 0.95 + s * 0.18;
        rArmX = 0.95 - s * 0.18;
        lArmZ = 0.34;
        rArmZ = -0.34;
        lForeX = -0.18;
        rForeX = -0.18;
      } else {
        lArmX = -s * amp * 0.78;
        rArmX = s * amp * 0.65 - 0.18;
        lForeX = -0.45 - Math.max(0, s) * 0.35;
        rForeX = -0.45 - Math.max(0, -s) * 0.35;
      }
      capeX = (isSuper ? 1.32 : state === 'run' ? 0.76 : 0.34) + Math.sin(elapsed * 14) * 0.14;
    } else if (state === 'jump' || state === 'takeoff') {
      hipY = state === 'takeoff' ? 1.12 : 1.05;
      spineX = state === 'takeoff' ? -0.14 : 0.12;
      lThighX = -0.55;
      lShinX = 0.9;
      rThighX = 0.25;
      rShinX = 0.55;
      lArmX = state === 'takeoff' ? -1.45 : -0.65;
      lArmZ = 0.48;
      rArmX = state === 'takeoff' ? -1.45 : -0.55;
      rArmZ = -0.48;
      capeX = 0.95;
    } else if (state === 'double_jump' || state === 'triple_jump') {
      const p = Math.min(stateTime / 0.45, 1);
      hipY = 1.02;
      rootRotX = p * Math.PI * (state === 'triple_jump' ? 4 : 2);
      spineX = 0.48;
      lThighX = -0.9;
      rThighX = -0.9;
      lShinX = 1.25;
      rShinX = 1.25;
      lArmX = -0.8;
      rArmX = -0.8;
      capeX = 1.25;
    } else if (state === 'landing') {
      hipY = 0.82;
      spineX = 0.48;
      lThighX = -0.78;
      lShinX = 1.1;
      rThighX = -0.42;
      rShinX = 0.85;
      lArmX = 0.42;
      lArmZ = 0.55;
      rArmX = 0.42;
      rArmZ = -0.55;
      capeX = 0.65;
    } else if (state === 'fly' || state === 'spiral_flight') {
      hipY = 1.12 + Math.sin(elapsed * 6.5) * 0.06;
      rootRotX = state === 'spiral_flight' ? 0.34 : 0.22;
      if (state === 'spiral_flight') {
        rootRotZ = Math.sin(elapsed * 8.5) * 0.52;
        rootRotY = elapsed * 10.5;
      }
      spineX = 0.26;
      lArmX = -1.65;
      rArmX = -1.65;
      lArmZ = 0.55;
      rArmZ = -0.55;
      lThighX = -0.25;
      lShinX = 0.45;
      rThighX = 0.18;
      rShinX = 0.3;
      capeX = 1.25;
    } else if (state === 'hover') {
      hipY = 1.1 + Math.sin(elapsed * 3.8) * 0.07;
      spineX = 0.05;
      lArmX = -0.45;
      rArmX = -0.45;
      lArmZ = 0.62 + Math.sin(elapsed * 2.5) * 0.08;
      rArmZ = -0.62 - Math.sin(elapsed * 2.5) * 0.08;
      lThighX = -0.18;
      lShinX = 0.42;
      rThighX = 0.08;
      rShinX = 0.28;
      capeX = 0.45 + Math.sin(elapsed * 4.5) * 0.14;
    } else if (state === 'wall_run') {
      const cycle = elapsed * 16;
      const s = Math.sin(cycle);
      const c = Math.cos(cycle);
      hipY = 1.0 + Math.abs(c) * 0.07;
      rootRotZ = turnLean !== 0 ? THREE.MathUtils.clamp(turnLean, -0.52, 0.52) : 0.44;
      spineX = 0.36;
      lThighX = s * 0.95;
      rThighX = -s * 0.95;
      lShinX = Math.max(0, -c) * 0.95;
      rShinX = Math.max(0, c) * 0.95;
      lArmX = -0.6 - s * 0.4;
      rArmX = -0.6 + s * 0.4;
      capeX = 1.1;
    } else if (state === 'aerial_spin') {
      hipY = 1.06;
      rootRotY = elapsed * 16.0;
      rootRotX = 0.28;
      lArmX = -1.25;
      lArmZ = 1.1;
      rArmX = -1.25;
      rArmZ = -1.1;
      lThighX = -0.45;
      lShinX = 0.8;
      rThighX = 0.25;
      rShinX = 0.5;
      capeX = 1.3;
    } else if (state === 'grapple') {
      hipY = 1.08;
      rootRotX = 0.38;
      spineX = 0.3;
      rArmX = -2.2;
      rArmZ = -0.22;
      rForeX = -0.05;
      lArmX = 0.55;
      lThighX = -0.35;
      rThighX = 0.25;
      capeX = 1.3;
    } else if (state === 'teleport' || state === 'evasive') {
      hipY = 0.95;
      spineX = 0.48;
      lArmX = 0.75;
      rArmX = 0.75;
      lArmZ = 0.4;
      rArmZ = -0.4;
      capeX = 1.35;
    } else if (state === 'direction_cut' || state === 'highspeed_turn') {
      hipY = 0.92;
      spineX = 0.38;
      rootRotZ = turnLean !== 0 ? THREE.MathUtils.clamp(turnLean * 1.25, -0.58, 0.58) : 0.45;
      lThighX = -0.55;
      rThighX = 0.45;
      lArmX = 0.5;
      rArmX = -0.8;
      capeX = 1.2;
    } else if (state === 'dive') {
      hipY = 1.02;
      rootRotX = 0.65;
      spineX = 0.42;
      lArmX = 0.5;
      lArmZ = 0.45;
      rArmX = -2.1;
      rArmZ = -0.26;
      lThighX = -0.45;
      lShinX = 0.8;
      rThighX = -0.2;
      rShinX = 0.5;
      capeX = 1.35;
    } else if (state === 'slide') {
      hipY = 0.84;
      rootRotX = -0.22;
      spineX = 0.42;
      lThighX = -0.95;
      lShinX = 0.45;
      rThighX = 0.45;
      rShinX = 1.05;
      lArmX = 0.45;
      lArmZ = 0.55;
      rArmX = -0.55;
      rArmZ = -0.5;
      capeX = 1.25;
    } else if (state === 'dodge') {
      const p = Math.min(stateTime / 0.36, 1);
      hipY = 0.96;
      rootRotX = p * Math.PI * 2;
      spineX = 0.45;
      lThighX = -0.7;
      rThighX = -0.7;
      lShinX = 1.1;
      rShinX = 1.1;
      capeX = 1.1;
    } else if (state === 'block') {
      hipY = 0.96;
      spineX = 0.14;
      rArmX = -1.1;
      rArmZ = 0.42;
      rForeX = -0.9;
      lArmX = -1.0;
      lArmZ = -0.35;
      lForeX = -0.85;
      lThighX = -0.22;
      rThighX = 0.22;
    } else if (state === 'ranged') {
      spineY = 0.35;
      lArmX = -1.35;
      lArmZ = 0.25;
      rArmX = -1.35;
      rArmZ = -0.25;
      rForeX = -0.25;
    } else if (state === 'cast') {
      const pulse = Math.sin(stateTime * 16) * 0.15;
      hipY = 1.08;
      lArmX = -2.2 + pulse;
      rArmX = -2.2 - pulse;
      lArmZ = 0.45;
      rArmZ = -0.45;
      capeX = 0.9;
    } else if (state === 'transform') {
      const pulse = Math.sin(stateTime * 22) * 0.12;
      hipY = 1.14 + Math.abs(pulse) * 0.12;
      spineX = -0.25;
      lArmX = -1.75;
      rArmX = -1.75;
      lArmZ = 1.15;
      rArmZ = -1.15;
      lThighX = -0.15;
      rThighX = 0.15;
      capeX = 1.3;
    } else if (state === 'kick') {
      const p = Math.min(stateTime / 0.36, 1);
      const kickArc = Math.sin(p * Math.PI);
      hipY = 1.02 + kickArc * 0.14;
      spineX = -0.25 * kickArc;
      spineY = THREE.MathUtils.lerp(-0.4, Math.PI * 1.4, p);
      rThighX = -1.45 * kickArc;
      rShinX = 0.12;
      lThighX = 0.2;
      lArmX = -0.9;
      lArmZ = 0.7;
      rArmX = -0.8;
      rArmZ = -0.7;
      capeX = 1.05;
    } else if (state === 'flurry') {
      const rapid = stateTime * 28;
      spineY = Math.sin(rapid) * 0.55;
      spineX = 0.22;
      rArmX = -1.15 + Math.cos(rapid) * 0.75;
      rArmZ = -0.45;
      rForeX = -0.35 + Math.sin(rapid) * 0.35;
      lArmX = -1.15 - Math.cos(rapid) * 0.75;
      lArmZ = 0.45;
      lForeX = -0.35 - Math.sin(rapid) * 0.35;
      capeX = 0.95;
    } else if (state === 'attack1') {
      const p = Math.min(stateTime / 0.38, 1);
      const swing = Math.sin(p * Math.PI);
      spineY = THREE.MathUtils.lerp(-0.6, 0.75, p);
      spineX = 0.18;
      rArmX = THREE.MathUtils.lerp(-1.4, -0.35, p);
      rArmY = THREE.MathUtils.lerp(0.8, -1.1, p);
      rArmZ = -0.48;
      rForeX = -0.2;
      lArmX = 0.35;
      lArmZ = 0.45;
      lThighX = -0.25 * swing;
      rThighX = 0.28 * swing;
      capeX = 0.55;
    } else if (state === 'attack2') {
      const p = Math.min(stateTime / 0.38, 1);
      spineY = THREE.MathUtils.lerp(0.75, -0.75, p);
      spineX = 0.2;
      rArmX = -0.85;
      rArmY = THREE.MathUtils.lerp(-1.1, 1.0, p);
      rArmZ = -0.75;
      rForeX = -0.15;
      lArmX = -0.4;
      capeX = 0.65;
    } else if (state === 'attack3') {
      const p = Math.min(stateTime / 0.48, 1);
      spineX = THREE.MathUtils.lerp(-0.35, 0.48, p);
      rArmX = THREE.MathUtils.lerp(-2.3, 0.35, p);
      rArmZ = -0.28;
      rForeX = -0.1;
      lArmX = -0.6;
      lArmZ = 0.5;
      hipY = 1.03 + Math.sin(p * Math.PI) * 0.24;
      capeX = 0.85;
    } else if (state === 'skill') {
      const p = Math.min(stateTime / 0.55, 1);
      spineY = p * Math.PI * 2;
      rArmX = -1.25;
      rArmZ = -1.15;
      lArmX = -1.1;
      lArmZ = 1.0;
      capeX = 1.05;
    } else if (state === 'hit' || state === 'stun') {
      spineX = -0.32;
      spineY = state === 'stun' ? Math.sin(elapsed * 18) * 0.25 : 0;
      head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -0.28, lambda, dt);
      lArmX = -0.4;
      rArmX = -0.4;
    } else if (state === 'victory') {
      hipY = 1.04 + Math.abs(Math.sin(elapsed * 4)) * 0.08;
      rArmX = -2.4;
      lArmX = -0.5;
    } else if (state === 'death') {
      hipY = 0.32;
      rootRotX = -Math.PI * 0.48;
      lArmZ = 0.6;
      rArmZ = -0.6;
    }

    // PASS 2: UPPER-BODY WEAPON COMBAT LAYER + GRIP IK (Preserves Leg Locomotion!)
    if (combatLayer && combatLayer.style !== 'none' && state !== 'death' && state !== 'stun') {
      const p = THREE.MathUtils.clamp(combatLayer.progress, 0, 1);
      const cs = combatLayer.style;
      const evenStep = combatLayer.comboStep % 2 === 0;
      const swingCurve = Math.sin(p * Math.PI);
      capeX = Math.max(capeX, 0.82);

      if (cs === 'running_slash') {
        const dir = evenStep ? 1 : -1;
        spineY = THREE.MathUtils.lerp(-0.75 * dir, 0.9 * dir, p);
        spineX = Math.max(spineX, 0.26);
        rArmX = THREE.MathUtils.lerp(-1.55, -0.3, p);
        rArmY = THREE.MathUtils.lerp(0.95 * dir, -1.15 * dir, p);
        rArmZ = -0.55;
        rForeX = -0.22;
        wSocketX = Math.PI * 0.62;
        wSocketZ = dir * 0.35;
        lArmX = -0.35;
        lArmZ = 0.52;
      } else if (cs === 'heavy_slash') {
        const windup = Math.min(1, p * 2.2);
        const snap = p < 0.32 ? p / 0.32 : 1;
        spineY = THREE.MathUtils.lerp(-1.05, 1.05, p);
        spineX = THREE.MathUtils.lerp(-0.22, 0.45, snap);
        rArmX = THREE.MathUtils.lerp(-2.15, 0.25, p);
        rArmY = THREE.MathUtils.lerp(0.9, -1.25, p);
        rArmZ = -0.45;
        rForeX = -0.15;
        lArmX = THREE.MathUtils.lerp(-1.5, -0.45, windup);
        lArmZ = 0.32;
        lArmY = -0.5;
        wSocketX = Math.PI * 0.72;
        wSocketZ = -0.22;
      } else if (cs === 'spinning_slash' || cs === 'axe_spin' || cs === 'spear_spin') {
        const turns = cs === 'axe_spin' ? 2 : 1;
        rootRotY = p * Math.PI * 2 * turns;
        spineY = 0.45;
        spineX = 0.28;
        rArmX = -1.32;
        rArmZ = -1.28;
        rForeX = -0.08;
        lArmX = -1.15;
        lArmZ = 1.08;
        wSocketX = Math.PI * 0.9;
        wSocketZ = 0.42;
      } else if (cs === 'downward_cleave') {
        spineX = THREE.MathUtils.lerp(-0.38, 0.56, p);
        rArmX = THREE.MathUtils.lerp(-2.55, 0.42, p);
        rArmZ = -0.32;
        rForeX = -0.1;
        lArmX = THREE.MathUtils.lerp(-2.1, -0.1, p);
        lArmZ = 0.38;
        wSocketX = Math.PI * 0.78;
      } else if (cs === 'dual_slash') {
        const rapid = p * Math.PI * 2;
        spineY = Math.sin(rapid) * 0.68;
        spineX = 0.28;
        rArmX = -1.18 + Math.cos(rapid) * 0.72;
        rArmZ = -0.58;
        rForeX = -0.28;
        lArmX = -1.18 - Math.cos(rapid) * 0.72;
        lArmZ = 0.58;
        lForeX = -0.28;
        wSocketX = Math.PI * 0.68;
        offSocketX = Math.PI * 0.68;
        wSocketZ = -0.32;
        offSocketZ = 0.32;
      } else if (cs === 'dual_spin') {
        rootRotY = p * Math.PI * 4;
        spineX = 0.3;
        rArmX = -1.35;
        rArmZ = -1.25;
        lArmX = -1.35;
        lArmZ = 1.25;
        wSocketX = Math.PI * 0.85;
        offSocketX = Math.PI * 0.85;
      } else if (cs === 'backflip') {
        rootRotX = -p * Math.PI * 2;
        hipY = 1.05 + swingCurve * 0.22;
        spineX = -0.28;
        lThighX = -0.95;
        rThighX = -0.95;
        lShinX = 1.28;
        rShinX = 1.28;
        rArmX = -1.4;
        rArmZ = -0.52;
        lArmX = -1.4;
        lArmZ = 0.52;
        wSocketX = Math.PI * 0.75;
      } else if (cs === 'spear_thrust' || cs === 'counter_thrust') {
        const thrust = Math.sin(Math.min(1, p * 1.35) * Math.PI);
        spineY = THREE.MathUtils.lerp(0.62, -0.45, p);
        spineX = 0.34 * thrust;
        rArmX = -1.42;
        rArmZ = -0.28;
        rForeX = THREE.MathUtils.lerp(-1.15, -0.04, thrust);
        lArmX = -1.05;
        lArmZ = 0.35;
        lForeX = -0.55;
        wSocketX = Math.PI * 0.94; // Point spear/blade straight ahead!
      } else if (cs === 'punch_combo') {
        const phase = p * Math.PI * 2;
        const leftLead = combatLayer.comboStep % 2 === 1;
        spineY = (leftLead ? -1 : 1) * Math.sin(p * Math.PI) * 0.75;
        spineX = 0.24;
        rArmX = leftLead ? -0.9 : -1.52 + Math.cos(phase) * 0.4;
        rForeX = leftLead ? -1.1 : -0.08;
        rArmZ = -0.32;
        lArmX = leftLead ? -1.52 + Math.cos(phase) * 0.4 : -0.9;
        lForeX = leftLead ? -0.08 : -1.1;
        lArmZ = 0.32;
      } else if (cs === 'flying_kick') {
        spineX = -0.28 * swingCurve;
        rootRotZ = 0.32 * swingCurve;
        rThighX = -1.42 * swingCurve;
        rShinX = 0.08;
        lThighX = 0.38 * swingCurve;
        lShinX = 0.65;
        lArmX = -0.85;
        lArmZ = 0.75;
        rArmX = -0.75;
        rArmZ = -0.75;
      } else if (cs === 'spinning_kick') {
        rootRotY = p * Math.PI * 2;
        spineX = -0.24;
        rThighX = -1.38 * swingCurve;
        rShinX = 0.08;
        lThighX = 0.22;
        lArmX = -1.1;
        lArmZ = 0.9;
        rArmX = -1.1;
        rArmZ = -0.9;
      } else if (cs === 'staff_cast') {
        if (combatLayer.weaponStyle === 'bow') {
          spineY = 0.52;
          lArmX = -1.48;
          lArmZ = 0.25;
          lForeX = -0.06;
          rArmX = -1.42;
          rArmZ = -0.35;
          rForeX = THREE.MathUtils.lerp(-1.25, -0.3, p);
          wSocketX = Math.PI * 0.5;
        } else if (combatLayer.weaponStyle === 'rifle') {
          spineY = 0.32;
          rArmX = -1.42;
          rArmZ = -0.26;
          rForeX = -0.18;
          lArmX = -1.25;
          lArmZ = 0.25;
          lForeX = -0.35;
          wSocketX = Math.PI * 0.88;
        } else {
          spineX = 0.16;
          rArmX = THREE.MathUtils.lerp(-2.35, -1.35, p);
          rArmZ = -0.36;
          rForeX = -0.18;
          lArmX = -1.45;
          lArmZ = 0.45;
          wSocketX = Math.PI * 0.68;
        }
      } else if (cs === 'staff_spin') {
        spineY = p * Math.PI * 2;
        rArmX = -1.35;
        rArmZ = -0.65;
        lArmX = -1.1;
        lArmZ = 0.58;
        wSocketX = Math.PI * 0.85;
        wSocketZ = p * Math.PI * 4;
      } else if (cs === 'weapon_throw') {
        spineY = THREE.MathUtils.lerp(-0.95, 0.95, p);
        spineX = THREE.MathUtils.lerp(-0.2, 0.38, p);
        rArmX = THREE.MathUtils.lerp(-2.45, 0.42, p);
        rArmZ = -0.35;
        rForeX = -0.08;
        lArmX = -0.65;
        lArmZ = 0.65;
        wSocketX = Math.PI * 0.85;
        wSocketZ = p > 0.35 ? p * Math.PI * 6 : 0;
      } else if (cs === 'ground_slam') {
        const drop = p < 0.45 ? p / 0.45 : 1;
        hipY = THREE.MathUtils.lerp(1.22, 0.78, drop);
        spineX = THREE.MathUtils.lerp(-0.35, 0.62, drop);
        rArmX = THREE.MathUtils.lerp(-2.5, 0.32, drop);
        rArmZ = -0.28;
        lArmX = THREE.MathUtils.lerp(-2.35, 0.25, drop);
        lArmZ = 0.28;
        wSocketX = Math.PI * 0.92;
        if (!combatLayer.isMoving) {
          lThighX = -0.72 * drop;
          lShinX = 1.05 * drop;
          rThighX = 0.38 * drop;
          rShinX = 0.85 * drop;
        }
      }
    }

    hips.position.y = THREE.MathUtils.damp(hips.position.y, hipY, lambda, dt);
    hips.rotation.x = THREE.MathUtils.damp(hips.rotation.x, rootRotX, 18, dt);
    hips.rotation.z = THREE.MathUtils.damp(hips.rotation.z, rootRotZ, 16, dt);
    if (
      state === 'aerial_spin' ||
      state === 'spiral_flight' ||
      (combatLayer &&
        (combatLayer.style === 'spinning_slash' ||
          combatLayer.style === 'axe_spin' ||
          combatLayer.style === 'spear_spin' ||
          combatLayer.style === 'dual_spin' ||
          combatLayer.style === 'spinning_kick'))
    ) {
      hips.rotation.y = rootRotY % (Math.PI * 2);
    } else {
      hips.rotation.y = THREE.MathUtils.damp(hips.rotation.y, 0, 18, dt);
    }
    spine.rotation.x = THREE.MathUtils.damp(spine.rotation.x, spineX, lambda, dt);
    spine.rotation.y = THREE.MathUtils.damp(spine.rotation.y, spineY, lambda, dt);
    if (state !== 'hit' && state !== 'stun') {
      head.rotation.x = THREE.MathUtils.damp(head.rotation.x, -spineX * 0.5, lambda, dt);
    }

    leftArm.shoulder.rotation.x = THREE.MathUtils.damp(leftArm.shoulder.rotation.x, lArmX, lambda, dt);
    leftArm.shoulder.rotation.y = THREE.MathUtils.damp(leftArm.shoulder.rotation.y, lArmY, lambda, dt);
    leftArm.shoulder.rotation.z = THREE.MathUtils.damp(leftArm.shoulder.rotation.z, lArmZ, lambda, dt);
    leftArm.forearm.rotation.x = THREE.MathUtils.damp(leftArm.forearm.rotation.x, lForeX, lambda, dt);

    rightArm.shoulder.rotation.x = THREE.MathUtils.damp(rightArm.shoulder.rotation.x, rArmX, 20, dt);
    rightArm.shoulder.rotation.y = THREE.MathUtils.damp(rightArm.shoulder.rotation.y, rArmY, 20, dt);
    rightArm.shoulder.rotation.z = THREE.MathUtils.damp(rightArm.shoulder.rotation.z, rArmZ, 20, dt);
    rightArm.forearm.rotation.x = THREE.MathUtils.damp(rightArm.forearm.rotation.x, rForeX, 20, dt);

    weaponSocket.rotation.x = THREE.MathUtils.damp(weaponSocket.rotation.x, wSocketX, 22, dt);
    weaponSocket.rotation.z = THREE.MathUtils.damp(weaponSocket.rotation.z, wSocketZ, 22, dt);
    offhandSocket.rotation.x = THREE.MathUtils.damp(offhandSocket.rotation.x, offSocketX, 22, dt);
    offhandSocket.rotation.z = THREE.MathUtils.damp(offhandSocket.rotation.z, offSocketZ, 22, dt);

    leftLeg.thigh.rotation.x = THREE.MathUtils.damp(leftLeg.thigh.rotation.x, lThighX, lambda, dt);
    leftLeg.shin.rotation.x = THREE.MathUtils.damp(leftLeg.shin.rotation.x, lShinX, lambda, dt);
    rightLeg.thigh.rotation.x = THREE.MathUtils.damp(rightLeg.thigh.rotation.x, rThighX, lambda, dt);
    rightLeg.shin.rotation.x = THREE.MathUtils.damp(rightLeg.shin.rotation.x, rShinX, lambda, dt);

    capePivot.rotation.x = THREE.MathUtils.damp(capePivot.rotation.x, capeX, 10, dt);
    capeSeg2Pivot.rotation.x = THREE.MathUtils.damp(
      capeSeg2Pivot.rotation.x,
      0.16 + Math.sin(elapsed * 5.2) * 0.14 + moveSpeedNorm * 0.25,
      10,
      dt,
    );
  };

  return {
    root,
    hips,
    weaponSocket,
    getWeaponTipWorld: (out) => weaponTipMarker.getWorldPosition(out),
    getWeaponBaseWorld: (out) => weaponBaseMarker.getWorldPosition(out),
    applyAppearance,
    setShieldVisible,
    triggerShieldImpact,
    setTransformAura,
    setStealth,
    setTeamRingColor,
    updateAnimation,
    dispose: () => {
      geosToDispose.forEach((g) => g.dispose());
      matsToDispose.forEach((m) => m.dispose());
    },
  };
}
