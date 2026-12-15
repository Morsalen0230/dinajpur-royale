import * as THREE from 'three';
import { CHARACTERS, CharacterId, WEAPONS, WeaponId } from './gameData';
import { AnimStateKey, assetLibrary, ClonedHeroInstance } from './assetLibrary';

export interface CharacterRigHandle {
  root: THREE.Group;
  muzzlePoint: THREE.Object3D;
  setCharacter: (charId: CharacterId) => void;
  setWeapon: (weaponId: WeaponId, equipped: boolean) => void;
  setParachuteVisible: (visible: boolean) => void;
  setSkillActive: (active: boolean) => void;
  setShadowCasting: (enabled: boolean) => void;
  setLodActive: (active: boolean) => void;
  triggerRecoil: () => void;
  triggerReload: (duration: number) => void;
  triggerHardLanding: () => void;
  playDeath: () => void;
  update: (
    dt: number,
    horizSpeed: number,
    onGround: boolean,
    crouching: boolean,
    skydiving: boolean,
    gunEquipped: boolean,
    inWater?: boolean,
    localMoveX?: number,
    localMoveY?: number,
    aimWorldPoint?: THREE.Vector3 | null,
    isScoped?: boolean
  ) => void;
  dispose: () => void;
}

function buildProceduralWeaponMesh(weaponId: WeaponId): THREE.Group {
  const g = new THREE.Group();
  g.userData.isProceduralWeapon = true;
  const spec = WEAPONS[weaponId];

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x262b35,
    metalness: 0.78,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    metalness: 0.35,
    roughness: 0.45,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: weaponId === 'ar47' || weaponId === 'm1887' ? 0x6b3f22 : 0x1e242e,
    metalness: 0.12,
    roughness: 0.75,
  });

  const length = weaponId === 'awm' ? 1.05 : weaponId === 'ump' ? 0.56 : weaponId === 'm1887' ? 0.76 : 0.82;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, length * 0.48), metalMat);
  body.position.set(0, 0, -length * 0.14);
  g.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.032, length * 0.34), accentMat);
  stripe.position.set(0, 0.025, -length * 0.14);
  g.add(stripe);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, length * 0.56, 8), metalMat);
  barrel.rotation.x = Math.PI * 0.5;
  barrel.position.set(0, 0.022, -length * 0.52);
  g.add(barrel);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.095, length * 0.3), woodMat);
  stock.position.set(0, -0.015, length * 0.2);
  g.add(stock);

  if (weaponId !== 'm1887') {
    const mag = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, weaponId === 'ump' ? 0.22 : 0.17, 0.07),
      metalMat
    );
    mag.position.set(0, -0.11, -length * 0.14);
    mag.rotation.x = weaponId === 'ar47' ? 0.22 : 0.05;
    g.add(mag);
  }

  if (weaponId === 'awm') {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.28, 10), metalMat);
    scope.rotation.x = Math.PI * 0.5;
    scope.position.set(0, 0.1, -0.14);
    g.add(scope);
  }

  return g;
}

function disposeWeaponVisualIfProcedural(meshGroup: THREE.Group | null): void {
  if (!meshGroup || !meshGroup.userData.isProceduralWeapon) return;
  const disposedMats = new Set<THREE.Material>();
  meshGroup.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (mat && !disposedMats.has(mat)) {
        disposedMats.add(mat);
        mat.dispose();
      }
    }
  });
}

function getWeaponVisual(weaponId: WeaponId): THREE.Group {
  const glb = assetLibrary.cloneWeaponGlb(weaponId);
  if (glb) return glb;
  return buildProceduralWeaponMesh(weaponId);
}

// Shared immutable BufferGeometries across all procedural character rigs (zero per-bot GPU buffer duplication/leaks!)
let sharedRigGeos: {
  chest: THREE.BoxGeometry;
  armorVest: THREE.BoxGeometry;
  belt: THREE.BoxGeometry;
  backpack: THREE.BoxGeometry;
  backpackTrim: THREE.BoxGeometry;
  head: THREE.SphereGeometry;
  helmet: THREE.SphereGeometry;
  capBrim: THREE.BoxGeometry;
  visor: THREE.BoxGeometry;
  pad: THREE.BoxGeometry;
  arm: THREE.CapsuleGeometry;
  leg: THREE.CapsuleGeometry;
  boot: THREE.BoxGeometry;
  muzzleFlash: THREE.OctahedronGeometry;
  canopy: THREE.SphereGeometry;
  cord: THREE.CylinderGeometry;
  skillAura: THREE.SphereGeometry;
} | null = null;

function getSharedRigGeos() {
  if (!sharedRigGeos) {
    sharedRigGeos = {
      chest: new THREE.BoxGeometry(0.46, 0.54, 0.26),
      armorVest: new THREE.BoxGeometry(0.5, 0.38, 0.3),
      belt: new THREE.BoxGeometry(0.48, 0.08, 0.29),
      backpack: new THREE.BoxGeometry(0.32, 0.38, 0.18),
      backpackTrim: new THREE.BoxGeometry(0.28, 0.06, 0.19),
      head: new THREE.SphereGeometry(0.155, 12, 10),
      helmet: new THREE.SphereGeometry(0.168, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capBrim: new THREE.BoxGeometry(0.22, 0.03, 0.14),
      visor: new THREE.BoxGeometry(0.21, 0.055, 0.06),
      pad: new THREE.BoxGeometry(0.16, 0.13, 0.18),
      arm: new THREE.CapsuleGeometry(0.068, 0.4, 4, 8),
      leg: new THREE.CapsuleGeometry(0.082, 0.56, 4, 8),
      boot: new THREE.BoxGeometry(0.14, 0.14, 0.24),
      muzzleFlash: new THREE.OctahedronGeometry(0.11, 0),
      canopy: new THREE.SphereGeometry(1.75, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
      cord: new THREE.CylinderGeometry(0.01, 0.01, 1.5, 4),
      skillAura: new THREE.SphereGeometry(1.25, 12, 10),
    };
  }
  return sharedRigGeos;
}

function getMuzzleOffsetZ(weaponId: WeaponId): number {
  switch (weaponId) {
    case 'awm':
      return -0.62;
    case 'm1887':
      return -0.48;
    case 'ump':
      return -0.4;
    default:
      return -0.54;
  }
}

export function createCharacterRig(
  initialCharId: CharacterId,
  forLobby = false,
  initialCastShadows = !forLobby
): CharacterRigHandle {
  const geos = getSharedRigGeos();
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // =========================================================================
  // 1. INSTANT PROCEDURAL FALLBACK RIG (shown on frame 0 until hero_base.fbx loads)
  // =========================================================================
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x202633, roughness: 0.62, metalness: 0.18 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0xeb422e, roughness: 0.48, metalness: 0.28 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xffc738, roughness: 0.32, metalness: 0.55 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28a61, roughness: 0.72, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.85, metalness: 0.05 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.52, metalness: 0.24 });

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.96, 0);
  bodyPivot.add(torsoGroup);

  const chest = new THREE.Mesh(geos.chest, suitMat);
  chest.position.set(0, 0.24, 0);
  chest.castShadow = initialCastShadows;
  torsoGroup.add(chest);

  const armorVest = new THREE.Mesh(geos.armorVest, vestMat);
  armorVest.position.set(0, 0.27, 0);
  armorVest.castShadow = initialCastShadows;
  torsoGroup.add(armorVest);

  const belt = new THREE.Mesh(geos.belt, accentMat);
  belt.position.set(0, 0.02, 0);
  torsoGroup.add(belt);

  const backpack = new THREE.Mesh(geos.backpack, suitMat);
  backpack.position.set(0, 0.26, 0.21);
  torsoGroup.add(backpack);

  const backpackTrim = new THREE.Mesh(geos.backpackTrim, accentMat);
  backpackTrim.position.set(0, 0.36, 0.21);
  torsoGroup.add(backpackTrim);

  const backWeaponHolder = new THREE.Group();
  backWeaponHolder.position.set(0.02, 0.28, 0.32);
  backWeaponHolder.rotation.set(0, Math.PI * 0.5, 0.55);
  torsoGroup.add(backWeaponHolder);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(geos.head, skinMat);
  head.position.set(0, 0.08, 0);
  head.castShadow = initialCastShadows;
  headGroup.add(head);

  const helmet = new THREE.Mesh(geos.helmet, hairMat);
  helmet.position.set(0, 0.1, 0.01);
  headGroup.add(helmet);

  const capBrim = new THREE.Mesh(geos.capBrim, accentMat);
  capBrim.position.set(0, 0.14, -0.13);
  headGroup.add(capBrim);

  const visor = new THREE.Mesh(geos.visor, bootMat);
  visor.position.set(0, 0.09, -0.14);
  headGroup.add(visor);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.31, 0.44, 0);
  torsoGroup.add(leftArmPivot);

  const leftPad = new THREE.Mesh(geos.pad, vestMat);
  leftPad.position.set(-0.02, 0.02, 0);
  leftArmPivot.add(leftPad);

  const leftArm = new THREE.Mesh(geos.arm, suitMat);
  leftArm.position.set(-0.02, -0.24, 0);
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.31, 0.44, 0);
  torsoGroup.add(rightArmPivot);

  const rightPad = new THREE.Mesh(geos.pad, vestMat);
  rightPad.position.set(0.02, 0.02, 0);
  rightArmPivot.add(rightPad);

  const rightArm = new THREE.Mesh(geos.arm, suitMat);
  rightArm.position.set(0.02, -0.24, 0);
  rightArmPivot.add(rightArm);

  const handWeaponHolder = new THREE.Group();
  handWeaponHolder.position.set(0.02, -0.44, -0.18);
  rightArmPivot.add(handWeaponHolder);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.13, 0.94, 0);
  bodyPivot.add(leftLegPivot);
  const leftLeg = new THREE.Mesh(geos.leg, suitMat);
  leftLeg.position.set(0, -0.42, 0);
  leftLeg.castShadow = initialCastShadows;
  leftLegPivot.add(leftLeg);
  const leftBoot = new THREE.Mesh(geos.boot, bootMat);
  leftBoot.position.set(0, -0.85, -0.04);
  leftLegPivot.add(leftBoot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.13, 0.94, 0);
  bodyPivot.add(rightLegPivot);
  const rightLeg = new THREE.Mesh(geos.leg, suitMat);
  rightLeg.position.set(0, -0.42, 0);
  rightLeg.castShadow = initialCastShadows;
  rightLegPivot.add(rightLeg);
  const rightBoot = new THREE.Mesh(geos.boot, bootMat);
  rightBoot.position.set(0, -0.85, -0.04);
  rightLegPivot.add(rightBoot);

  // =========================================================================
  // 2. FBX BONE-TRACKED WEAPON MOUNT & MUZZLE FLASH
  // =========================================================================
  const fbxWeaponHolder = new THREE.Group();
  fbxWeaponHolder.name = 'FbxWeaponHolder';
  fbxWeaponHolder.position.set(0.08, 1.32, -0.34);
  fbxWeaponHolder.visible = false;
  root.add(fbxWeaponHolder);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.04, -0.54);
  handWeaponHolder.add(muzzlePoint);

  const muzzleFlashMat = new THREE.MeshBasicMaterial({ color: 0xffd84a });
  const muzzleFlash = new THREE.Mesh(geos.muzzleFlash, muzzleFlashMat);
  muzzleFlash.visible = false;
  muzzlePoint.add(muzzleFlash);

  // =========================================================================
  // 3. PARACHUTE & SKILL AURA VFX (shared across procedural and FBX rigs)
  // =========================================================================
  const parachute = new THREE.Group();
  parachute.visible = false;
  parachute.position.set(0, 2.25, 0);
  root.add(parachute);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xff6b2b,
    roughness: 0.65,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const canopy = new THREE.Mesh(geos.canopy, canopyMat);
  canopy.scale.set(1.2, 0.65, 0.85);
  canopy.position.set(0, 0.45, 0);
  parachute.add(canopy);

  const cordMat = new THREE.MeshBasicMaterial({ color: 0xe5e7eb });
  for (const sx of [-1.2, -0.5, 0.5, 1.2]) {
    const cord = new THREE.Mesh(geos.cord, cordMat);
    cord.position.set(sx * 0.55, -0.25, 0);
    cord.rotation.z = sx * 0.36;
    parachute.add(cord);
  }

  const skillAuraMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const skillAura = new THREE.Mesh(geos.skillAura, skillAuraMat);
  skillAura.position.set(0, 0.95, 0);
  skillAura.visible = false;
  root.add(skillAura);

  // =========================================================================
  // 4. STATE & FBX MIXAMO ANIMATION CONTROLLER
  // =========================================================================
  let currentCharId: CharacterId = initialCharId;
  let currentWeaponId: WeaponId = 'ar47';
  let isGunEquipped = true;
  let castShadows = initialCastShadows;
  let lodActive = true;
  let isDisposed = false;

  let handWeaponMesh: THREE.Group | null = null;
  let backWeaponMesh: THREE.Group | null = null;
  let fbxWeaponMesh: THREE.Group | null = null;

  let fbxHero: ClonedHeroInstance | null = null;
  const fbxActions = new Map<AnimStateKey, THREE.AnimationAction>();
  let currentFbxAnim: AnimStateKey | null = null;

  let animTime = 0;
  let recoilTimer = 0;
  let muzzleFlashTimer = 0;
  let reloadTimer = 0;
  let reloadSpeedScale = 1.0;
  let landingTimer = 0;
  let crouchBlend = 0;
  let crouchMoveBlend = 0;
  let isDead = false;
  let deathProgress = 0;

  // Reusable scratch vectors/matrices/quats for zero-GC bone tracking & procedural tactical crouch
  const _invRoot = new THREE.Matrix4();
  const _rHandWorld = new THREE.Vector3();
  const _lHandWorld = new THREE.Vector3();
  const _rHandLocal = new THREE.Vector3();
  const _lHandLocal = new THREE.Vector3();
  const _barrelDir = new THREE.Vector3();
  const _spineWorld = new THREE.Vector3();
  const _spineLocal = new THREE.Vector3();
  const _localXAxis = new THREE.Vector3(1, 0, 0);
  const _crouchQuat = new THREE.Quaternion();
  // Upright diagonal Free Fire back sling in root local space:
  // Step 1: rotate +90deg Y (barrel -> -X left, stock -> +X right, mag -> -Y down, flat against back)
  // Step 2: rotate +47deg Z (stock up-right behind right shoulder, barrel down-left toward left hip, mag upright)
  const _backSlingQuat = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.82)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5));
  const _lookTarget = new THREE.Vector3();
  const _lookMat = new THREE.Matrix4();
  const _upVec = new THREE.Vector3(0, 1, 0);
  const _aimLocal = new THREE.Vector3();
  const _aimDirLocal = new THREE.Vector3();
  const _gripPos = new THREE.Vector3();
  const _fwdDefault = new THREE.Vector3(0, 0, -1);

  function applyTacticalCrouchPose(hero: ClonedHeroInstance, weight: number, movingWeight: number): void {
    if (weight <= 0.001) return;
    // Slightly soften bend during crouch-walk so running strides look fluid without clipping
    const bendScale = THREE.MathUtils.lerp(1.0, 0.72, movingWeight);
    const w = weight * bendScale;

    if (hero.hipsBone) {
      const hipDrop = THREE.MathUtils.lerp(38.5, 28.0, movingWeight);
      hero.hipsBone.position.y -= hipDrop * weight;
    }
    if (hero.leftUpLegBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, 0.95 * w);
      hero.leftUpLegBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.leftLegBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, -1.62 * w);
      hero.leftLegBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.leftFootBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, 0.65 * w);
      hero.leftFootBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.rightUpLegBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, 0.85 * w);
      hero.rightUpLegBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.rightLegBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, -1.65 * w);
      hero.rightLegBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.rightFootBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, 0.76 * w);
      hero.rightFootBone.quaternion.multiply(_crouchQuat);
    }
    // Keep torso upright (tiny 3.5deg combat lean) and lift head level so eyes stay forward on crosshair
    if (hero.spineBaseBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, 0.06 * weight);
      hero.spineBaseBone.quaternion.multiply(_crouchQuat);
    }
    if (hero.headBone) {
      _crouchQuat.setFromAxisAngle(_localXAxis, -0.22 * weight);
      hero.headBone.quaternion.multiply(_crouchQuat);
    }
  }

  function syncFbxClips(): void {
    if (!fbxHero) return;
    const allClips = assetLibrary.getAllAnimClips();
    allClips.forEach((clip, key) => {
      if (fbxActions.has(key)) return;
      const action = fbxHero!.mixer.clipAction(clip);
      if (key === 'death' || key === 'reload' || key === 'hard_landing') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      fbxActions.set(key, action);
    });
  }

  function playFbxAnim(desired: AnimStateKey, speed = 1.0, fade = 0.14): void {
    if (!fbxHero) return;
    let target: AnimStateKey = desired;
    if (!fbxActions.has(target)) {
      if (target === 'strafe' && fbxActions.has('run_armed')) target = 'run_armed';
      else if (target === 'swim' && fbxActions.has('run_armed')) target = 'run_armed';
      else if (target === 'sprint_unarmed' && fbxActions.has('walk_unarmed')) target = 'walk_unarmed';
      else if (target === 'idle_unarmed' && fbxActions.has('idle_armed')) target = 'idle_armed';
      else if (target === 'crouch_armed' && fbxActions.has('idle_armed')) target = 'idle_armed';
      else if (fbxActions.has('idle_armed')) target = 'idle_armed';
      else {
        const firstKey = fbxActions.keys().next().value as AnimStateKey | undefined;
        if (!firstKey) return;
        target = firstKey;
      }
    }

    const nextAction = fbxActions.get(target);
    if (!nextAction) return;

    nextAction.setEffectiveTimeScale(speed);
    if (currentFbxAnim === target) return;

    const prevAction = currentFbxAnim ? fbxActions.get(currentFbxAnim) : null;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, fade, false);
    }
    currentFbxAnim = target;
  }

  function clearFallbackWeapons(): void {
    if (handWeaponMesh) {
      handWeaponHolder.remove(handWeaponMesh);
      disposeWeaponVisualIfProcedural(handWeaponMesh);
      handWeaponMesh = null;
    }
    if (backWeaponMesh) {
      backWeaponHolder.remove(backWeaponMesh);
      disposeWeaponVisualIfProcedural(backWeaponMesh);
      backWeaponMesh = null;
    }
  }

  function rebuildWeaponVisuals(): void {
    clearFallbackWeapons();
    if (fbxWeaponMesh) {
      fbxWeaponHolder.remove(fbxWeaponMesh);
      disposeWeaponVisualIfProcedural(fbxWeaponMesh);
      fbxWeaponMesh = null;
    }

    // Once the FBX rig is active, skip building hidden duplicate hand/back fallback weapon meshes (saves 66% weapon nodes per bot!)
    if (!fbxHero) {
      handWeaponMesh = getWeaponVisual(currentWeaponId);
      backWeaponMesh = getWeaponVisual(currentWeaponId);
      handWeaponMesh.visible = isGunEquipped;
      backWeaponMesh.visible = !isGunEquipped;
      handWeaponHolder.add(handWeaponMesh);
      backWeaponHolder.add(backWeaponMesh);
    }

    fbxWeaponMesh = getWeaponVisual(currentWeaponId);
    fbxWeaponHolder.add(fbxWeaponMesh);

    muzzlePoint.position.set(0, 0.04, getMuzzleOffsetZ(currentWeaponId));
  }

  function tryUpgradeToFbx(): void {
    if (isDisposed || fbxHero || !assetLibrary.hasHero()) return;
    const cloned = assetLibrary.cloneHeroFbx(currentCharId, castShadows);
    if (!cloned) return;

    fbxHero = cloned;
    root.add(fbxHero.root);
    bodyPivot.visible = false;
    clearFallbackWeapons();
    fbxWeaponHolder.visible = true;

    // Move muzzlePoint onto the bone-tracked FBX weapon holder
    fbxWeaponHolder.add(muzzlePoint);

    syncFbxClips();
    if (isDead) {
      playFbxAnim('death', 1.0, 0.08);
    } else {
      playFbxAnim(isGunEquipped ? 'idle_armed' : 'idle_unarmed', 0.45, 0.05);
    }
    fbxHero.mixer.update(0.016);
    updateFbxWeaponAttachment(false, false, isGunEquipped);
  }

  function setCharacter(charId: CharacterId): void {
    const spec = CHARACTERS[charId] ?? CHARACTERS.rocky;
    currentCharId = spec.id;
    suitMat.color.set(spec.outfitTint);
    vestMat.color.set(spec.primaryColor);
    accentMat.color.set(spec.accentColor);
    skinMat.color.set(spec.skinColor);
    hairMat.color.set(spec.hairColor);
    canopyMat.color.set(spec.primaryColor);
    skillAuraMat.color.set(spec.accentColor);
    fbxHero?.applyTint(spec.id);
  }

  function setWeapon(weaponId: WeaponId, equipped: boolean): void {
    const weaponChanged = weaponId !== currentWeaponId || (!fbxWeaponMesh && !handWeaponMesh);
    currentWeaponId = weaponId;
    isGunEquipped = equipped;

    if (weaponChanged) {
      rebuildWeaponVisuals();
    } else {
      if (handWeaponMesh) handWeaponMesh.visible = equipped;
      if (backWeaponMesh) backWeaponMesh.visible = !equipped;
    }
  }

  function getWeaponGripOffsets(id: WeaponId): { fwd: number; up: number; handBlend: number } {
    switch (id) {
      case 'ump':
        return { fwd: 0.13, up: 0.036, handBlend: 0.48 };
      case 'm1887':
        return { fwd: 0.19, up: 0.036, handBlend: 0.52 };
      case 'awm':
        return { fwd: 0.18, up: 0.04, handBlend: 0.52 };
      default:
        return { fwd: 0.16, up: 0.038, handBlend: 0.50 };
    }
  }

  function updateFbxWeaponAttachment(
    skydiving: boolean,
    inWater: boolean,
    gunInHands: boolean,
    aimWorldPoint?: THREE.Vector3 | null,
    horizSpeed = 0,
    isScoped = false
  ): void {
    if (!fbxHero) return;
    if (skydiving) {
      fbxWeaponHolder.visible = false;
      return;
    }
    fbxWeaponHolder.visible = true;

    root.updateMatrixWorld(true);
    _invRoot.copy(root.matrixWorld).invert();

    if (gunInHands && !inWater) {
      if (fbxHero.rightHandBone) {
        fbxHero.rightHandBone.getWorldPosition(_rHandWorld);
        _rHandLocal.copy(_rHandWorld).applyMatrix4(_invRoot);

        const gripOff = getWeaponGripOffsets(currentWeaponId);
        const recoilKick = recoilTimer > 0 ? (recoilTimer / 0.26) * 0.045 : 0;
        const recoilPitch = recoilTimer > 0 ? (recoilTimer / 0.26) * 0.035 : 0;

        // Compute true two-hand grip axis from right trigger hand -> left foregrip hand
        let hasValidTwoHand = false;
        _barrelDir.copy(_fwdDefault);

        if (fbxHero.leftHandBone) {
          fbxHero.leftHandBone.getWorldPosition(_lHandWorld);
          _lHandLocal.copy(_lHandWorld).applyMatrix4(_invRoot);
          _aimDirLocal.subVectors(_lHandLocal, _rHandLocal);
          const handSpan = _aimDirLocal.length();
          // Valid two-hand rifle hold when left hand is genuinely in front of right hand
          if (handSpan > 0.12 && handSpan < 0.68 && _lHandLocal.z < _rHandLocal.z - 0.04) {
            _aimDirLocal.divideScalar(handSpan);
            hasValidTwoHand = true;
            if (forLobby) {
              // Lobby showcase: clean two-hand grip stabilized softly forward
              _barrelDir.copy(_aimDirLocal).lerp(_fwdDefault, 0.22).normalize();
            } else {
              // Match: lock rifle straight along the right-hand -> left-hand foregrip line!
              _barrelDir.copy(_aimDirLocal);
              // Prevent extreme upward/downward tilt during energetic stride swings
              _barrelDir.y = THREE.MathUtils.clamp(_barrelDir.y, -0.22, 0.22);
              if (_barrelDir.z > -0.45) {
                _barrelDir.z = -0.45;
              }
              _barrelDir.normalize();
            }
          }
        }

        if (reloadTimer > 0) {
          fbxWeaponHolder.position
            .set(_rHandLocal.x, _rHandLocal.y + gripOff.up, _rHandLocal.z)
            .addScaledVector(_barrelDir, gripOff.fwd * 0.85);
          _lookTarget.copy(fbxWeaponHolder.position).add(_barrelDir);
          _lookMat.lookAt(fbxWeaponHolder.position, _lookTarget, _upVec);
          fbxWeaponHolder.quaternion.setFromRotationMatrix(_lookMat);
          fbxWeaponHolder.rotateZ(0.28);
          fbxWeaponHolder.rotateX(0.18);
          return;
        }

        // In Match, when standing/aiming/scoped/firing, gently steer barrel toward crosshair
        // within tight natural shoulder limits so the rifle NEVER detaches from the left hand
        // or flips its stock up over the shoulder when looking down!
        if (!forLobby && aimWorldPoint && (horizSpeed < 0.8 || isScoped || recoilTimer > 0)) {
          _aimLocal.copy(aimWorldPoint).applyMatrix4(_invRoot);
          _gripPos.set(_rHandLocal.x, _rHandLocal.y + gripOff.up, _rHandLocal.z);
          _aimDirLocal.subVectors(_aimLocal, _gripPos);
          const distToAim = _aimDirLocal.length();
          if (distToAim > 1.2) {
            _aimDirLocal.divideScalar(distToAim);
            if (_aimDirLocal.z > -0.78) {
              _aimDirLocal.z = -0.78;
              _aimDirLocal.normalize();
            }
            _aimDirLocal.x = THREE.MathUtils.clamp(_aimDirLocal.x, -0.15, 0.15);
            _aimDirLocal.y = THREE.MathUtils.clamp(_aimDirLocal.y + recoilPitch, -0.18, 0.22);
            _aimDirLocal.normalize();

            const aimBlend = hasValidTwoHand ? (isScoped ? 0.42 : 0.28) : 0.75;
            _barrelDir.lerp(_aimDirLocal, aimBlend).normalize();
          }
        } else if (recoilPitch > 0) {
          _barrelDir.y = THREE.MathUtils.clamp(_barrelDir.y + recoilPitch, -0.22, 0.26);
          _barrelDir.normalize();
        }

        // Anchor weapon smoothly between right trigger palm and left foregrip palm
        if (hasValidTwoHand && !forLobby) {
          // Place receiver center on the exact right->left hand segment so BOTH hands hold the gun solidly
          _gripPos
            .copy(_rHandLocal)
            .lerp(_lHandLocal, gripOff.handBlend);
          _gripPos.y += gripOff.up;
          _gripPos.addScaledVector(_barrelDir, -recoilKick);
          fbxWeaponHolder.position.copy(_gripPos);
        } else {
          fbxWeaponHolder.position
            .set(_rHandLocal.x, _rHandLocal.y + gripOff.up, _rHandLocal.z)
            .addScaledVector(_barrelDir, gripOff.fwd - recoilKick);
        }

        _lookTarget.copy(fbxWeaponHolder.position).add(_barrelDir);
        _lookMat.lookAt(fbxWeaponHolder.position, _lookTarget, _upVec);
        fbxWeaponHolder.quaternion.setFromRotationMatrix(_lookMat);
        return;
      }

      fbxWeaponHolder.position.set(0.14, 1.34, -0.32);
      fbxWeaponHolder.rotation.set(0, 0, 0);
      return;
    }

    // Upright diagonal Free Fire back sling (tracks Spine2 position in root-local space so it stays
    // cleanly diagonal across the back — stock up-right, barrel down-left, magazine upright, never horizontal!)
    if (fbxHero.spineBone) {
      fbxHero.spineBone.getWorldPosition(_spineWorld);
      _spineLocal.copy(_spineWorld).applyMatrix4(_invRoot);
      fbxWeaponHolder.position.set(_spineLocal.x + 0.02, _spineLocal.y + 0.05, _spineLocal.z + 0.17);
      fbxWeaponHolder.quaternion.copy(_backSlingQuat);
    } else {
      fbxWeaponHolder.position.set(0.02, 1.24, 0.18);
      fbxWeaponHolder.quaternion.copy(_backSlingQuat);
    }
  }

  // Subscribe to progressive asset streaming events
  const unsubAssets = assetLibrary.subscribeAssets((kind, key) => {
    if (isDisposed) return;
    if (kind === 'hero') {
      tryUpgradeToFbx();
    } else if (kind === 'anim') {
      syncFbxClips();
    } else if (kind === 'weapon' && key === currentWeaponId) {
      rebuildWeaponVisuals();
    }
  });

  setCharacter(initialCharId);
  setWeapon('ar47', true);
  // Immediately upgrade if hero_base.fbx was already cached from Lobby
  tryUpgradeToFbx();

  return {
    root,
    muzzlePoint,
    setCharacter,
    setWeapon,
    setParachuteVisible: (v: boolean) => {
      parachute.visible = v;
    },
    setSkillActive: (active: boolean) => {
      skillAura.visible = active;
    },
    setShadowCasting: (enabled: boolean) => {
      castShadows = enabled;
      chest.castShadow = enabled;
      armorVest.castShadow = enabled;
      head.castShadow = enabled;
      leftLeg.castShadow = enabled;
      rightLeg.castShadow = enabled;
      fbxHero?.setShadowCasting(enabled);
    },
    setLodActive: (active: boolean) => {
      lodActive = active;
    },
    triggerRecoil: () => {
      recoilTimer = 0.26;
      muzzleFlashTimer = 0.055;
      muzzleFlash.visible = true;
      muzzleFlash.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    },
    triggerReload: (duration: number) => {
      reloadTimer = duration;
      const rClip = assetLibrary.getAnimClip('reload');
      reloadSpeedScale = rClip ? rClip.duration / Math.max(0.4, duration) : 1.0;
    },
    triggerHardLanding: () => {
      landingTimer = 0.52;
    },
    playDeath: () => {
      isDead = true;
      parachute.visible = false;
      skillAura.visible = false;
      muzzleFlash.visible = false;
      if (fbxHero) {
        playFbxAnim('death', 1.0, 0.12);
      }
    },
    update: (
      dt,
      horizSpeed,
      onGround,
      crouching,
      skydiving,
      gunEquipped,
      inWater = false,
      localMoveX = 0,
      localMoveY = 0,
      aimWorldPoint = null,
      isScoped = false
    ) => {
      if (gunEquipped !== isGunEquipped) {
        setWeapon(currentWeaponId, gunEquipped);
      }

      if (muzzleFlashTimer > 0) {
        muzzleFlashTimer -= dt;
        if (muzzleFlashTimer <= 0) muzzleFlash.visible = false;
      }

      if (recoilTimer > 0) recoilTimer = Math.max(0, recoilTimer - dt);
      if (reloadTimer > 0) reloadTimer = Math.max(0, reloadTimer - dt);
      if (landingTimer > 0) landingTimer = Math.max(0, landingTimer - dt);

      animTime += dt;

      if (skillAura.visible) {
        skillAura.rotation.y += dt * 1.6;
        const pulse = 1.0 + Math.sin(animTime * 6) * 0.04;
        skillAura.scale.setScalar(pulse);
      }

      // === PATH A: REAL SKINNED FBX MIXAMO RIG ===
      if (fbxHero) {
        if (!lodActive && !isDead && !skydiving) {
          return;
        }

        if (isDead) {
          playFbxAnim('death', 1.0, 0.1);
          fbxHero.mixer.update(dt);
          return;
        }

        // Keep root planted at ground Y=0; hipsBone drops cleanly during tactical crouch
        const canApplyCrouch = crouching && onGround && !skydiving && !inWater && landingTimer <= 0;
        const targetCrouchBlend = canApplyCrouch ? 1 : 0;
        crouchBlend = THREE.MathUtils.lerp(crouchBlend, targetCrouchBlend, Math.min(1, dt * 13));
        const targetCrouchMove = canApplyCrouch && horizSpeed > 0.3 ? 1 : 0;
        crouchMoveBlend = THREE.MathUtils.lerp(crouchMoveBlend, targetCrouchMove, Math.min(1, dt * 10));
        fbxHero.root.position.y = THREE.MathUtils.lerp(fbxHero.root.position.y, 0, Math.min(1, dt * 12));

        // Smooth subtle counter-yaw when standing or crouched & aiming armed so shoulders align cleanly with crosshair
        const armedAimStance = !forLobby && gunEquipped && !skydiving && !inWater && landingTimer <= 0 && horizSpeed <= 0.4;
        const targetBodyYaw = armedAimStance ? (isScoped || recoilTimer > 0 ? 0.18 : 0.11) : 0;
        fbxHero.root.rotation.y = THREE.MathUtils.lerp(fbxHero.root.rotation.y, targetBodyYaw, Math.min(1, dt * 9));

        if (skydiving) {
          playFbxAnim('swim', 0.85, 0.16);
        } else if (inWater) {
          playFbxAnim('swim', horizSpeed > 0.4 ? 1.15 : 0.65, 0.16);
        } else if (landingTimer > 0 && fbxActions.has('hard_landing')) {
          playFbxAnim('hard_landing', 2.4, 0.08);
        } else if (reloadTimer > 0 && gunEquipped && fbxActions.has('reload')) {
          playFbxAnim('reload', reloadSpeedScale, 0.1);
        } else if (!onGround) {
          playFbxAnim(gunEquipped ? 'run_armed' : 'sprint_unarmed', 0.55, 0.12);
        } else if (gunEquipped) {
          const isStrafing = Math.abs(localMoveX) > 0.48 && Math.abs(localMoveX) >= Math.abs(localMoveY) * 0.75;
          if (horizSpeed > 0.35 && isStrafing && fbxActions.has('strafe')) {
            playFbxAnim('strafe', crouching ? 0.78 : horizSpeed > 4.5 ? 1.15 : 0.9, 0.12);
          } else if (horizSpeed > 5.8 && !crouching) {
            playFbxAnim('run_armed', 1.25, 0.12);
          } else if (horizSpeed > 2.4 && !crouching) {
            playFbxAnim('run_armed', 0.96, 0.12);
          } else if (horizSpeed > 0.3) {
            playFbxAnim('run_armed', crouching ? 0.76 : 0.68, 0.14);
          } else if ((recoilTimer > 0 || isScoped) && fbxActions.has('shoot')) {
            playFbxAnim('shoot', recoilTimer > 0 ? 1.3 : 0.15, 0.06);
          } else {
            playFbxAnim('idle_armed', forLobby ? 0.55 : crouching ? 0.25 : 0.4, 0.16);
          }
        } else {
          if (horizSpeed > 6.6 && !crouching) {
            playFbxAnim('sprint_unarmed', 1.12, 0.12);
          } else if (horizSpeed > 0.3) {
            playFbxAnim(
              'walk_unarmed',
              crouching ? 0.8 : THREE.MathUtils.clamp(horizSpeed / 4.6, 0.85, 1.22),
              0.14
            );
          } else {
            playFbxAnim('idle_unarmed', crouching ? 0.22 : 0.35, 0.16);
          }
        }

        fbxHero.mixer.update(dt);
        applyTacticalCrouchPose(fbxHero, crouchBlend, crouchMoveBlend);
        updateFbxWeaponAttachment(
          skydiving,
          inWater,
          gunEquipped && landingTimer <= 0,
          aimWorldPoint,
          horizSpeed,
          isScoped
        );
        return;
      }

      // === PATH B: INSTANT PROCEDURAL FALLBACK ANIMATOR ===
      if (isDead) {
        deathProgress = Math.min(1, deathProgress + dt * 2.8);
        bodyPivot.rotation.x = THREE.MathUtils.lerp(0, Math.PI * 0.48, deathProgress);
        bodyPivot.position.y = THREE.MathUtils.lerp(0, 0.18, deathProgress);
        return;
      }

      const targetBodyY = crouching ? -0.34 : 0;
      bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, targetBodyY, Math.min(1, dt * 12));

      if (skydiving) {
        leftLegPivot.rotation.x = 0.25 + Math.sin(animTime * 3) * 0.08;
        rightLegPivot.rotation.x = -0.25 - Math.sin(animTime * 3) * 0.08;
        leftArmPivot.rotation.x = -2.4;
        rightArmPivot.rotation.x = -2.4;
        torsoGroup.rotation.x = 0.12;
        return;
      }

      const moving = horizSpeed > 0.35 && onGround;
      const strideRate = horizSpeed > 6.2 ? 12.5 : 8.5;
      const strideAmp = moving ? Math.min(0.85, horizSpeed * 0.105) : 0;
      const swing = Math.sin(animTime * strideRate) * strideAmp;

      leftLegPivot.rotation.x = crouching ? 0.45 + swing * 0.5 : swing;
      rightLegPivot.rotation.x = crouching ? 0.45 - swing * 0.5 : -swing;

      torsoGroup.position.y =
        0.96 + (moving ? Math.abs(Math.cos(animTime * strideRate)) * 0.045 : Math.sin(animTime * 2.2) * 0.015);
      torsoGroup.rotation.x = crouching ? 0.26 : moving ? 0.08 : 0;

      if (gunEquipped) {
        const recoilKick = recoilTimer > 0 ? (recoilTimer / 0.26) * 0.24 : 0;
        const reloadTilt = reloadTimer > 0 ? Math.sin(animTime * 9) * 0.22 - 0.35 : 0;
        rightArmPivot.rotation.x = 1.38 + recoilKick + reloadTilt;
        rightArmPivot.rotation.z = -0.12;
        leftArmPivot.rotation.x = 1.28 + recoilKick * 0.7;
        leftArmPivot.rotation.z = 0.36;
      } else {
        rightArmPivot.rotation.x = -swing * 0.85;
        rightArmPivot.rotation.z = -0.06;
        leftArmPivot.rotation.x = swing * 0.85;
        leftArmPivot.rotation.z = 0.06;
      }
    },
    dispose: () => {
      isDisposed = true;
      unsubAssets();
      clearFallbackWeapons();
      if (fbxWeaponMesh) {
        fbxWeaponHolder.remove(fbxWeaponMesh);
        disposeWeaponVisualIfProcedural(fbxWeaponMesh);
        fbxWeaponMesh = null;
      }
      if (fbxHero) {
        fbxHero.dispose();
        fbxHero = null;
      }
      suitMat.dispose();
      vestMat.dispose();
      accentMat.dispose();
      skinMat.dispose();
      hairMat.dispose();
      bootMat.dispose();
      muzzleFlashMat.dispose();
      canopyMat.dispose();
      cordMat.dispose();
      skillAuraMat.dispose();
    },
  };
}
