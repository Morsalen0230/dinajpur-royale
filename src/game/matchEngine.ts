import * as THREE from 'three';
import {
  BOT_NAMES,
  CHARACTERS,
  CHARACTER_ORDER,
  CharacterId,
  DINAJPUR_POIS,
  LootType,
  QualityPreset,
  WEAPONS,
  WeaponId,
  getPoiById,
} from './gameData';
import { TerrainHeightmap } from './terrainHeightmap';
import { CharacterRigHandle, createCharacterRig } from './characterMesh';
import { buildDinajpurWorld, ColliderBox, DinajpurWorldData } from './dinajpurWorld';
import {
  applyStudioEnvironment,
  createStudioRenderer,
  detectDeviceMemoryProfile,
  detectSoftwareWebGL,
  startPacedRenderLoop,
} from './webglUtils';
import { audioManager } from './audioManager';
import { assetLibrary } from './assetLibrary';
import { MinimapRadarState } from '../components/MinimapCanvas';
import {
  BotSyncEvent,
  PeerFireEvent,
  PeerStateUpdate,
  RoomPlayerInfo,
  TeamMode,
  TeamPingEvent,
  networkClient,
} from './networkClient';
import { hudSettingsStore } from './hudSettings';

export interface SquadMemberHud {
  id: number;
  slot: number;
  name: string;
  color: string;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  kills: number;
  distanceM: number;
  isMe: boolean;
}

export interface MatchHudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  medkits: number;
  kills: number;
  totalDamage: number;
  aliveCount: number;
  initialTotalPlayers: number;
  weaponSlots: WeaponId[];
  clipAmmo: number[];
  activeSlot: number;
  isGunEquipped: boolean;
  isReloading: boolean;
  isScoped: boolean;
  isCrouching: boolean;
  isSkydiving: boolean;
  isTargetLocked: boolean;
  mobileSprinting: boolean;
  skillCooldownLeft: number;
  skillActiveLeft: number;
  zoneStatusText: string;
  outsideZone: boolean;
  bannerText: string;
  killfeedText: string;
  lootToastText: string;
  nearbyLootPrompt: string;
  activeAirdropDist: number | null;
  headingDeg: number;
  airdropBearingDeg: number | null;
  hitMarker: boolean;
  hitHeadshot: boolean;
  damageFlash: boolean;
  pointerLocked: boolean;
  matchEnded: boolean;
  victory: boolean;
  finalRank: number;
  eliminatedBy: string;
  teamMode: 'solo' | TeamMode;
  roomCode: string;
  teammates: SquadMemberHud[];
  squadTotalKills: number;
  teamPingText: string;
  radar: MinimapRadarState;
}

interface RemoteTeammate {
  id: number;
  slot: number;
  name: string;
  charId: CharacterId;
  color: string;
  weaponId: WeaponId;
  equipped: boolean;
  alive: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  kills: number;
  speed: number;
  crouch: boolean;
  skydiving: boolean;
  inWater: boolean;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  rig: CharacterRigHandle;
  label: THREE.Sprite;
  playedDeath: boolean;
}

interface BotEntity {
  id: number;
  name: string;
  charId: CharacterId;
  weaponId: WeaponId;
  alive: boolean;
  hp: number;
  maxHp: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  rig: CharacterRigHandle;
  label: THREE.Sprite;
  roamGoal: THREE.Vector3;
  thinkTimer: number;
  shootCooldown: number;
  strafeDir: number;
  targetType: 'none' | 'player' | 'bot';
  targetBotId: number;
  deathTimer: number;
}

interface TracerBeam {
  line: THREE.Line;
  life: number;
}

interface ImpactSpark {
  mesh: THREE.Mesh;
  life: number;
}

export interface MatchEngineControls {
  switchWeaponSlot: (slot: number) => void;
  toggleHolster: () => void;
  toggleCrouch: () => void;
  toggleScope: () => void;
  triggerJump: () => void;
  startReload: () => void;
  useMedkit: () => void;
  activateSkill: () => void;
  pickupNearbyLoot: () => void;
  setMobileMove: (x: number, y: number) => void;
  setMobileFiring: (firing: boolean) => void;
  setMobileControlsEnabled: (enabled: boolean) => void;
  setInputPaused: (paused: boolean) => void;
  toggleMobileSprint: () => void;
  applyLookDelta: (dx: number, dy: number, sens?: number) => void;
  sendQuickPing: (label?: string) => void;
  requestPointerLock: () => void;
  exitPointerLock: () => void;
  dispose: () => void;
}

export interface MatchEngineOptions {
  container: HTMLElement;
  characterId: CharacterId;
  dropPoiId: string;
  quality: QualityPreset;
  mobileControlsEnabled: boolean;
  onHudUpdate: (snap: MatchHudSnapshot) => void;
  onToggleFullMap: () => void;
}

const BASE_SPEED = 5.4;
const SPRINT_SPEED = 8.0;
const CROUCH_SPEED = 3.2;
const JUMP_VEL = 6.8;
const GRAVITY = 17.5;
const TEST_MODE_ZONE_IMMUNITY = true; // Matches game_state.gd

function createNameplateSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.font = '700 22px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(10,12,20,0.92)';
    ctx.strokeText(text, 128, 32);
    ctx.fillStyle = colorHex;
    ctx.fillText(text, 128, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(2.5, 0.62, 1);
  return sprite;
}

function createBotNameSprite(text: string): THREE.Sprite {
  return createNameplateSprite(text, '#ff6b5c');
}

function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 42019;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function startMatchEngine(opts: MatchEngineOptions): MatchEngineControls {
  const { container, characterId, dropPoiId, quality, onHudUpdate, onToggleFullMap } = opts;
  let mobileControlsActive = opts.mobileControlsEnabled;
  let inputPaused = false;

  const memProfile = detectDeviceMemoryProfile();
  const isUltraLite = quality === 0 && memProfile.isUltraLowRam;
  const isSoftwareGl = detectSoftwareWebGL();
  const renderer = createStudioRenderer(container, quality, isSoftwareGl);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0x6da6d6);
  scene.background = skyColor;
  // Warm golden-hour atmospheric haze blending seamlessly into the vintage apricot horizon
  scene.fog = new THREE.FogExp2(0xddd1bd, quality === 2 ? 0.00068 : 0.00064);
  const envTex = applyStudioEnvironment(renderer, scene, quality);

  const camera = new THREE.PerspectiveCamera(
    70,
    (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
    0.15,
    isUltraLite ? 480 : quality === 0 ? 600 : 960
  );

  // Vintage Golden-Hour Cinematic Daylight Rig (boost HemisphereLight slightly when PMREM is skipped in Smooth/low-RAM mode)
  const hemi = new THREE.HemisphereLight(0xc2dcf5, 0x6b563c, envTex ? 1.06 : 1.24);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe1ad, 1.72);
  sun.position.set(78, 66, 52);
  if (!isSoftwareGl && quality > 0) {
    sun.castShadow = true;
    // Crisp 1024x1024 shadow map with tight ±44m player-tracking frustum = razor-sharp & 4x lighter GPU load!
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -44;
    sun.shadow.camera.right = 44;
    sun.shadow.camera.top = 44;
    sun.shadow.camera.bottom = -44;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 210;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.024;
  }
  scene.add(sun);
  scene.add(sun.target);

  const terrain = new TerrainHeightmap();
  let world: DinajpurWorldData | null = null;

  // Online Duo / Squad session context
  const initialRoomSnap = networkClient.snapshot;
  const isOnlineSquad = initialRoomSnap.inRoom && initialRoomSnap.isOnlineMode;
  const teamMode: 'solo' | TeamMode = isOnlineSquad ? initialRoomSnap.mode : 'solo';
  const activeRoomCode = isOnlineSquad ? initialRoomSnap.roomCode : '';
  const matchRng = isOnlineSquad ? createSeededRng(initialRoomSnap.matchSeed) : Math.random;
  const myRoomPlayer = isOnlineSquad ? networkClient.getMyPlayer() : undefined;
  const mySlot = myRoomPlayer?.slot ?? 1;

  // Player state (offset slightly by squad slot so Duo/Squad teammates drop side-by-side cleanly)
  const dropPoi = getPoiById(dropPoiId);
  const slotDropOffsetX = isOnlineSquad ? (mySlot - 1.5) * 3.8 : 0;
  const playerPos = new THREE.Vector3(dropPoi.x + slotDropOffsetX, 58, dropPoi.z + 44);
  const playerVel = new THREE.Vector3();
  let playerYaw = 0;
  let playerPitch = -0.22;
  let onFloor = false;
  let isAlive = true;
  let isSkydiving = true;
  let hp = 200;
  const maxHp = 200;
  let armor = 50;
  const maxArmor = 100;
  let medkits = 2;
  let kills = 0;
  let totalDamage = 0;

  const weaponSlots: WeaponId[] = ['ar47', 'ump', 'm1887'];
  const clipAmmo: number[] = [30, 36, 6];
  let activeSlot = 0;
  let isGunEquipped = true;
  let fireCooldown = 0;
  let reloadTimer = 0;
  let isReloading = false;
  let isScoped = false;
  let isCrouching = false;

  let skillCooldownLeft = 0;
  let skillActiveLeft = 0;
  let healTickAccum = 0;

  let mobileMoveX = 0;
  let mobileMoveY = 0;
  let mobileFiring = false;
  let mobileSprinting = false;

  let isTargetLocked = false;
  const lockedAimPoint = new THREE.Vector3();

  let bannerText = isOnlineSquad
    ? `${teamMode === 'duo' ? 'DUO' : 'SQUAD'} ড্রপ: ${dropPoi.name}\n(টিমমেটদের সাথে একসাথে ল্যান্ড করুন!)`
    : `প্যারাসুট ড্রপ: ${dropPoi.name}\n(WASD / Joystick দিয়ে ল্যান্ডিং ঠিক করুন)`;
  let bannerTimer = 4.5;
  let killfeedText = '';
  let matchEnded = false;
  let victory = false;
  let finalRank = 1;
  let eliminatedBy = '';

  // Safe Zone state (seeded in Duo/Squad so all teammates share the exact same safe zone!)
  const zoneCenter = new THREE.Vector2(0, 0);
  let zoneRadius = 195;
  let targetZoneRadius = 140;
  const targetZoneCenter = new THREE.Vector2((matchRng() - 0.5) * 76, (matchRng() - 0.5) * 76);
  let zonePhase = 1;
  const maxZonePhases = 4;
  let zonePhaseTimer = 210;
  let zoneShrinking = false;
  let zoneDmgPerSec = 4;
  let zoneDmgAccum = 0;

  // Supply Airdrop & Loot / Combat HUD Feedback state
  let airdropTimer = 10; // First Supply Airdrop drops 10s into the match
  let lootToastText = '';
  let lootToastTimer = 0;
  let nearbyLootPrompt = '';
  let nearestPromptCrateId = -1;
  let hitMarkerTimer = 0;
  let hitHeadshotFlag = false;
  let damageFlashTimer = 0;
  let elapsedTime = 0;

  const showLootToast = (msg: string) => {
    lootToastText = msg;
    lootToastTimer = 2.8;
  };

  // Blue Safe Zone 3D Cylinder Wall
  const zoneWall = new THREE.Mesh(
    new THREE.CylinderGeometry(195, 195, 96, 48, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0x1f8fff,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  zoneWall.position.set(0, 24, 0);
  scene.add(zoneWall);

  // Kick off background FBX/GLB streaming if user entered directly
  assetLibrary.startStreaming();

  // Player 3D Rig (uses real hero_base.fbx + GLB weapons as soon as Tier 1 loads)
  const playerRig = createCharacterRig(characterId, false, !isSoftwareGl && quality > 0);
  playerRig.root.scale.setScalar(0.84);
  playerRig.setParachuteVisible(true);
  playerRig.setWeapon(weaponSlots[activeSlot], isGunEquipped);
  playerRig.root.position.copy(playerPos);
  scene.add(playerRig.root);

  // Live 3D Remote Duo/Squad Teammates + Tactical 3D Ping Beacon
  const remoteTeammates = new Map<number, RemoteTeammate>();
  let teamPingText = '';
  let teamPingTimer = 0;
  let activeTeamPing: { x: number; z: number; color: string } | null = null;
  const pingBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x38d984,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pingBeaconMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.72, 26, 12, 1, true), pingBeaconMat);
  pingBeaconMesh.visible = false;
  scene.add(pingBeaconMesh);

  const ensureRemoteTeammate = (info: RoomPlayerInfo): RemoteTeammate | null => {
    if (info.id === initialRoomSnap.myPeerId) return null;
    const existing = remoteTeammates.get(info.id);
    if (existing) return existing;

    const rig = createCharacterRig(info.char_id || 'rocky', false, !isSoftwareGl && quality > 0);
    rig.root.scale.setScalar(0.84);
    rig.setWeapon(info.weaponId || 'ar47', info.equipped ?? true);
    rig.setParachuteVisible(info.skydiving ?? true);
    const startX = info.x || dropPoi.x + (info.slot - 1.5) * 3.8;
    const startY = info.y || 58;
    const startZ = info.z || dropPoi.z + 44;
    rig.root.position.set(startX, startY, startZ);
    scene.add(rig.root);

    const label = createNameplateSprite(`[${info.slot}] ${info.name}`, info.color || '#38d984');
    label.position.set(startX, startY + 2.05, startZ);
    scene.add(label);

    const mate: RemoteTeammate = {
      id: info.id,
      slot: info.slot,
      name: info.name,
      charId: info.char_id || 'rocky',
      color: info.color || '#38d984',
      weaponId: info.weaponId || 'ar47',
      equipped: info.equipped ?? true,
      alive: info.alive ?? true,
      hp: info.hp ?? 200,
      maxHp: info.maxHp ?? 200,
      armor: info.armor ?? 50,
      kills: info.kills ?? 0,
      speed: 0,
      crouch: false,
      skydiving: info.skydiving ?? true,
      inWater: false,
      pos: new THREE.Vector3(startX, startY, startZ),
      targetPos: new THREE.Vector3(startX, startY, startZ),
      yaw: info.yaw ?? 0,
      targetYaw: info.yaw ?? 0,
      rig,
      label,
      playedDeath: false,
    };
    remoteTeammates.set(info.id, mate);
    return mate;
  };

  if (isOnlineSquad) {
    for (const p of initialRoomSnap.players) {
      ensureRemoteTeammate(p);
    }
  }

  // Bots, Tracers & Impact Sparks
  const bots: BotEntity[] = [];
  const tracers: TracerBeam[] = [];
  const impacts: ImpactSpark[] = [];
  const impactGeo = new THREE.OctahedronGeometry(0.14, 0);
  // Keep bot counts lightweight for low-RAM phones to prevent lag/OOM:
  // Ultra-low (<=2GB): 6 bots | Low-RAM mobile (<=4GB) or Smooth: 8 bots | Balanced: 10 bots | Ultra/PC: 12 bots | Online Squad: 10 bots
  const isBudgetMobile = memProfile.isTouchMobile && memProfile.ramGb <= 4;
  const botCount = isOnlineSquad
    ? 10
    : isUltraLite
    ? 6
    : quality === 0 || memProfile.isLowRam || isBudgetMobile
    ? 8
    : quality === 1
    ? 10
    : 12;
  const initialTotalPlayers = botCount + (isOnlineSquad ? Math.max(1, initialRoomSnap.players.length) : 1);

  const spawnBots = () => {
    const botWeapons: WeaponId[] = ['ar47', 'ump', 'm1887', 'awm'];
    for (let i = 0; i < botCount; i++) {
      const poi = DINAJPUR_POIS[i % DINAJPUR_POIS.length];
      const ringTier = Math.floor(i / DINAJPUR_POIS.length);
      let rx = poi.x;
      let rz = poi.z;
      for (let attempt = 0; attempt < 22; attempt++) {
        const ang = matchRng() * Math.PI * 2;
        const minD = (poi.id === 'kantajew' ? 46 : 16) + ringTier * 10;
        const dist = minD + matchRng() * 28;
        const tx = Math.max(-162, Math.min(162, poi.x + Math.cos(ang) * dist));
        const tz = Math.max(-162, Math.min(162, poi.z + Math.sin(ang) * dist));
        if (Math.hypot(tx - dropPoi.x, tz - dropPoi.z) < 28) continue;
        if (world && !world.isClearOfBuildings(tx, tz, 2.2)) continue;
        let tooCloseToBot = false;
        for (let j = 0; j < bots.length; j++) {
          if (Math.hypot(tx - bots[j].pos.x, tz - bots[j].pos.z) < 11) {
            tooCloseToBot = true;
            break;
          }
        }
        if (tooCloseToBot) continue;
        rx = tx;
        rz = tz;
        break;
      }
      const dry = terrain.findDryLandPos(rx, rz, 0);
      const cid = CHARACTER_ORDER[i % CHARACTER_ORDER.length];
      const wid = botWeapons[i % botWeapons.length];
      const rig = createCharacterRig(cid, false, false);
      rig.root.scale.setScalar(0.84);
      rig.setWeapon(wid, true);
      rig.root.position.set(dry.x, dry.y, dry.z);
      scene.add(rig.root);

      const label = createBotNameSprite(BOT_NAMES[i % BOT_NAMES.length]);
      label.position.set(dry.x, dry.y + 1.95, dry.z);
      scene.add(label);

      bots.push({
        id: i,
        name: BOT_NAMES[i % BOT_NAMES.length],
        charId: cid,
        weaponId: wid,
        alive: true,
        hp: 150,
        maxHp: 150,
        pos: new THREE.Vector3(dry.x, dry.y, dry.z),
        vel: new THREE.Vector3(),
        yaw: matchRng() * Math.PI * 2,
        rig,
        label,
        roamGoal: new THREE.Vector3(dry.x, dry.y, dry.z),
        thinkTimer: 0.25 + matchRng() * 1.1,
        shootCooldown: 0.9 + matchRng() * 0.7,
        strafeDir: matchRng() < 0.5 ? -1 : 1,
        targetType: 'none',
        targetBotId: -1,
        deathTimer: 0,
      });
    }
  };

  // Load real terrain_heights.bin then build world & bots
  let disposed = false;
  void terrain.loadFromBinary().then(() => {
    if (disposed) return;
    const dropDry = terrain.findDryLandPos(dropPoi.x, dropPoi.z, 0);
    const dropZOffset = dropPoi.id === 'kantajew' ? 44 : 24;
    playerPos.set(dropDry.x + slotDropOffsetX, dropDry.y + 52, dropDry.z + dropZOffset);
    world = buildDinajpurWorld(scene, terrain, quality);
    spawnBots();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
  });

  // Reusable math vectors (zero GC in loop)
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _moveDir = new THREE.Vector3();
  const _camTarget = new THREE.Vector3();
  const _camPos = new THREE.Vector3();
  const _camDir = new THREE.Vector3();
  const _camArmDir = new THREE.Vector3();
  const _muzzlePos = new THREE.Vector3();
  const _botMuzzlePos = new THREE.Vector3();
  const _toTarget = new THREE.Vector3();
  const _crosshairAimPoint = new THREE.Vector3();
  const _botAimTarget = new THREE.Vector3();
  const _botShotAim = new THREE.Vector3();

  // Input state
  const keys = new Set<string>();
  let mouseDownLeft = false;
  let pointerLocked = false;
  let fallbackDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  const isInsideZone = (x: number, z: number) => Math.hypot(x - zoneCenter.x, z - zoneCenter.y) <= zoneRadius;

  const maxActiveVfx = isUltraLite ? 12 : quality === 0 ? 18 : 32;

  const spawnTracer = (start: THREE.Vector3, end: THREE.Vector3, colorHex: string) => {
    if (tracers.length >= maxActiveVfx) {
      const oldest = tracers.shift();
      if (oldest) {
        scene.remove(oldest.line);
        oldest.line.geometry.dispose();
        (oldest.line.material as THREE.Material).dispose();
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, life: 0.085 });
  };

  const spawnImpactSpark = (pt: THREE.Vector3, colorHex: string) => {
    if (impacts.length >= maxActiveVfx) {
      const oldest = impacts.shift();
      if (oldest) {
        scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(impactGeo, mat);
    mesh.position.copy(pt);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    scene.add(mesh);
    impacts.push({ mesh, life: 0.14 });
  };

  // Exact raycast against buildings/Clock Tower meshes, prop AABB colliders, and terrain hillside
  const raycastWorld = (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): number => {
    let bestDist = maxDist;

    if (world) {
      // 1. Exact building & Clock Tower triangle mesh raycast
      const meshHit = world.meshCollider.raycast(origin, dir, bestDist);
      if (meshHit && meshHit.distance < bestDist) {
        bestDist = meshHit.distance;
      }

      // 2. Active prop/cover/boulder/vehicle/tree AABB & rotated OBB colliders (slab test)
      const boxes = world.colliders;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.active === false) continue;

        let ox = origin.x;
        let oz = origin.z;
        let dx = dir.x;
        let dz = dir.z;
        let minX = b.minX;
        let maxX = b.maxX;
        let minZ = b.minZ;
        let maxZ = b.maxZ;

        if (b.cx !== undefined && b.cz !== undefined && b.halfX !== undefined && b.halfZ !== undefined && b.cosR !== undefined && b.sinR !== undefined) {
          const rx = origin.x - b.cx;
          const rz = origin.z - b.cz;
          ox = rx * b.cosR - rz * b.sinR;
          oz = rx * b.sinR + rz * b.cosR;
          dx = dir.x * b.cosR - dir.z * b.sinR;
          dz = dir.x * b.sinR + dir.z * b.cosR;
          minX = -b.halfX;
          maxX = b.halfX;
          minZ = -b.halfZ;
          maxZ = b.halfZ;
        }

        const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
        const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
        const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;

        const tx1 = (minX - ox) * invX;
        const tx2 = (maxX - ox) * invX;
        let tmin = Math.min(tx1, tx2);
        let tmax = Math.max(tx1, tx2);

        const ty1 = (b.minY - origin.y) * invY;
        const ty2 = (b.maxY - origin.y) * invY;
        tmin = Math.max(tmin, Math.min(ty1, ty2));
        tmax = Math.min(tmax, Math.max(ty1, ty2));

        const tz1 = (minZ - oz) * invZ;
        const tz2 = (maxZ - oz) * invZ;
        tmin = Math.max(tmin, Math.min(tz1, tz2));
        tmax = Math.min(tmax, Math.max(tz1, tz2));

        if (tmax >= Math.max(0.05, tmin) && tmin < bestDist) {
          bestDist = Math.max(0.05, tmin);
        }
      }
    }

    // 3. Terrain heightmap raymarch + binary refinement
    const step = 1.6;
    let prevT = 0;
    for (let t = step; t <= bestDist; t += step) {
      const rx = origin.x + dir.x * t;
      const ry = origin.y + dir.y * t;
      const rz = origin.z + dir.z * t;
      const gh = terrain.getGroundHeight(rx, rz);
      if (ry <= gh) {
        let lo = prevT;
        let hi = t;
        for (let iter = 0; iter < 4; iter++) {
          const mid = (lo + hi) * 0.5;
          const my = origin.y + dir.y * mid;
          const mgh = terrain.getGroundHeight(origin.x + dir.x * mid, origin.z + dir.z * mid);
          if (my <= mgh) hi = mid;
          else lo = mid;
        }
        if (hi < bestDist) bestDist = hi;
        break;
      }
      prevT = t;
    }

    return bestDist;
  };

  const resolveBoxColliders = (pos: THREE.Vector3, radius: number, boxes: ColliderBox[]) => {
    const rSq = radius * radius;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (b.active === false) continue;
        if (pos.y + 1.62 < b.minY || pos.y + 0.36 > b.maxY) continue;
        // Fast broadphase AABB reject
        if (pos.x + radius < b.minX || pos.x - radius > b.maxX) continue;
        if (pos.z + radius < b.minZ || pos.z - radius > b.maxZ) continue;

        if (
          b.cx !== undefined &&
          b.cz !== undefined &&
          b.halfX !== undefined &&
          b.halfZ !== undefined &&
          b.cosR !== undefined &&
          b.sinR !== undefined
        ) {
          // Exact rotated 2D OBB vs circle depenetration
          const relX = pos.x - b.cx;
          const relZ = pos.z - b.cz;
          const locX = relX * b.cosR - relZ * b.sinR;
          const locZ = relX * b.sinR + relZ * b.cosR;
          const clampX = Math.max(-b.halfX, Math.min(locX, b.halfX));
          const clampZ = Math.max(-b.halfZ, Math.min(locZ, b.halfZ));
          let dx = locX - clampX;
          let dz = locZ - clampZ;
          const dSq = dx * dx + dz * dz;
          if (dSq < rSq) {
            let pushLocX = 0;
            let pushLocZ = 0;
            if (dSq > 1e-6) {
              const dist = Math.sqrt(dSq);
              const push = radius - dist;
              pushLocX = (dx / dist) * push;
              pushLocZ = (dz / dist) * push;
            } else {
              // Inside box: push cleanly out along nearest face (never across the box!)
              const penX = b.halfX - Math.abs(locX);
              const penZ = b.halfZ - Math.abs(locZ);
              if (penX <= penZ) {
                pushLocX = (locX >= 0 ? 1 : -1) * (penX + radius);
              } else {
                pushLocZ = (locZ >= 0 ? 1 : -1) * (penZ + radius);
              }
            }
            pos.x += pushLocX * b.cosR + pushLocZ * b.sinR;
            pos.z += -pushLocX * b.sinR + pushLocZ * b.cosR;
          }
        } else {
          const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
          const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
          const dx = pos.x - closestX;
          const dz = pos.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < rSq) {
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              pos.x += (dx / dist) * push;
              pos.z += (dz / dist) * push;
            } else {
              // Center inside AABB: exit via nearest face
              const toLeft = pos.x - b.minX;
              const toRight = b.maxX - pos.x;
              const toBack = pos.z - b.minZ;
              const toFront = b.maxZ - pos.z;
              const minPen = Math.min(toLeft, toRight, toBack, toFront);
              if (minPen === toLeft) pos.x = b.minX - radius;
              else if (minPen === toRight) pos.x = b.maxX + radius;
              else if (minPen === toBack) pos.z = b.minZ - radius;
              else pos.z = b.maxZ + radius;
            }
          }
        }
      }
    }
  };

  /**
   * Sub-stepped solid horizontal movement: prevents tunneling through thin 3D GLB building walls,
   * fences, vehicles, and trees at any sprint speed or framerate while keeping doorways smooth!
   */
  const moveWithSolidCollision = (
    pos: THREE.Vector3,
    deltaX: number,
    deltaZ: number,
    radius: number,
    boxes: ColliderBox[]
  ) => {
    const wallRadius = Math.min(radius, 0.36);
    const totalDist = Math.hypot(deltaX, deltaZ);
    const steps = Math.max(1, Math.min(12, Math.ceil(totalDist / 0.14)));
    const sx = deltaX / steps;
    const sz = deltaZ / steps;

    for (let s = 0; s < steps; s++) {
      const prevX = pos.x;
      const prevZ = pos.z;
      pos.x += sx;
      pos.z += sz;

      if (world) {
        world.meshCollider.preventWallTunneling(prevX, prevZ, pos, wallRadius, 0.44, 1.62);
      }
      resolveBoxColliders(pos, radius, boxes);
      if (world) {
        world.meshCollider.resolveWallCollision(pos, wallRadius, 0.44, 1.62, prevX, prevZ);
      }
      // Keep inside island boundary
      pos.x = Math.max(-176, Math.min(176, pos.x));
      pos.z = Math.max(-176, Math.min(176, pos.z));
    }
  };

  const endMatch = (isWin: boolean, rank: number, killer: string) => {
    if (matchEnded) return;
    matchEnded = true;
    victory = isWin;
    finalRank = rank;
    eliminatedBy = killer;
    audioManager.stopWalking();
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    if (isWin) audioManager.playBooyah();
    else audioManager.playEliminated();
  };

  const checkVictory = () => {
    if (matchEnded) return;
    const aliveBots = bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
    let anyTeammateAlive = false;
    if (isOnlineSquad) {
      for (const mate of remoteTeammates.values()) {
        if (mate.alive) {
          anyTeammateAlive = true;
          break;
        }
      }
    }
    if ((isAlive || anyTeammateAlive) && aliveBots === 0 && bots.length > 0) {
      endMatch(true, 1, '');
    }
  };

  const damagePlayer = (rawDmg: number, killerName: string) => {
    if (!isAlive || isSkydiving || matchEnded) return;
    let dmg = rawDmg;
    // Kabir Force Dome blocks 65% bullet damage
    if (skillActiveLeft > 0 && characterId === 'kabir') {
      dmg = Math.max(1, Math.round(dmg * 0.35));
    }
    if (armor > 0) {
      const absorbed = Math.min(armor, Math.floor(dmg * 0.5));
      armor -= absorbed;
      dmg -= absorbed;
    }
    hp = Math.max(0, hp - dmg);
    damageFlashTimer = 0.28;
    if (hp <= 0) {
      isAlive = false;
      playerRig.playDeath();
      const aliveBots = bots.reduce((acc, b) => acc + (b.alive ? 1 : 0), 0);
      let aliveRemote = 0;
      if (isOnlineSquad) {
        for (const mate of remoteTeammates.values()) {
          if (mate.alive) aliveRemote += 1;
        }
        // Immediately notify teammates so roster & 3D death animation sync with zero delay
        networkClient.sendPlayerState({
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: playerYaw,
          weaponId: weaponSlots[activeSlot],
          equipped: isGunEquipped,
          speed: 0,
          crouch: isCrouching,
          skydiving: false,
          inWater: false,
          hp: 0,
          armor,
          alive: false,
          kills,
        });
      }
      endMatch(false, aliveBots + aliveRemote + 1, killerName);
    }
  };

  const killBot = (bot: BotEntity, killerName: string, weaponName: string, byPlayer: boolean) => {
    if (!bot.alive) return;
    bot.alive = false;
    bot.deathTimer = 2.6;
    bot.label.visible = false;
    bot.rig.playDeath();

    if (world) {
      // Free Fire-style Death Box: drop bot's weapon + a healing/armor supply crate
      const weaponDropType: LootType =
        bot.weaponId === 'ar47'
          ? LootType.WEAPON_AR
          : bot.weaponId === 'ump'
          ? LootType.WEAPON_SMG
          : bot.weaponId === 'm1887'
          ? LootType.WEAPON_SHOTGUN
          : LootType.WEAPON_SNIPER;
      world.spawnLootCrateAt(bot.pos.x - 0.55, bot.pos.y, bot.pos.z, weaponDropType);
      const supportType = matchRng() < 0.55 ? LootType.MEDKIT : LootType.ARMOR_VEST;
      world.spawnLootCrateAt(bot.pos.x + 0.55, bot.pos.y, bot.pos.z + 0.35, supportType);
    }

    if (byPlayer) {
      kills += 1;
      killfeedText = `YOU [${weaponName}] eliminated ${bot.name}!`;
    } else {
      killfeedText = `${killerName} [${weaponName}] eliminated ${bot.name}`;
    }
    checkVictory();
  };

  // Live Multiplayer Subscriptions (Peer State, Peer Fire, Authoritative Bot Sync, Team Ping)
  const netUnsubs: Array<() => void> = [];
  if (isOnlineSquad) {
    netUnsubs.push(
      networkClient.onPeerState((evt: PeerStateUpdate) => {
        if (disposed || evt.peer_id === initialRoomSnap.myPeerId) return;
        let mate = remoteTeammates.get(evt.peer_id);
        if (!mate) {
          const info = networkClient.snapshot.players.find((p) => p.id === evt.peer_id);
          if (info) mate = ensureRemoteTeammate(info) ?? undefined;
        }
        if (!mate) return;
        mate.targetPos.set(evt.x, evt.y, evt.z);
        mate.targetYaw = evt.yaw;
        if (mate.weaponId !== evt.weaponId || mate.equipped !== evt.equipped) {
          mate.weaponId = evt.weaponId;
          mate.equipped = evt.equipped;
          mate.rig.setWeapon(mate.weaponId, mate.equipped);
        }
        if (mate.skydiving !== evt.skydiving) {
          mate.skydiving = evt.skydiving;
          mate.rig.setParachuteVisible(mate.skydiving);
        }
        mate.speed = evt.speed;
        mate.crouch = evt.crouch;
        mate.inWater = evt.inWater;
        mate.hp = evt.hp;
        mate.armor = evt.armor;
        mate.kills = evt.kills;
        if (mate.alive && !evt.alive && !mate.playedDeath) {
          mate.playedDeath = true;
          mate.rig.playDeath();
          killfeedText = `টিমমেট ${mate.name} নকআউট হয়ে গেছে!`;
        }
        mate.alive = evt.alive;
      })
    );

    netUnsubs.push(
      networkClient.onPeerFire((evt: PeerFireEvent) => {
        if (disposed || evt.peer_id === initialRoomSnap.myPeerId) return;
        const start = new THREE.Vector3(evt.sx, evt.sy, evt.sz);
        const end = new THREE.Vector3(evt.ex, evt.ey, evt.ez);
        spawnTracer(start, end, evt.color || '#ffd24c');
        const mate = remoteTeammates.get(evt.peer_id);
        if (mate) {
          mate.rig.triggerRecoil();
          if (mate.pos.distanceTo(playerPos) < 68) {
            audioManager.playFire(evt.weaponId || 'ar47', 0.28);
          }
        }
      })
    );

    netUnsubs.push(
      networkClient.onBotSync((evt: BotSyncEvent) => {
        if (disposed) return;
        const bot = bots[evt.bot_id];
        if (!bot || !bot.alive) return;
        bot.hp = evt.hp;
        if (evt.killed) {
          const isMe = evt.killer_id === initialRoomSnap.myPeerId;
          if (!isMe) {
            const mate = remoteTeammates.get(evt.killer_id);
            if (mate) mate.kills += 1;
          }
          killBot(bot, evt.killer_name, evt.weapon_name, isMe);
        }
      })
    );

    netUnsubs.push(
      networkClient.onTeamPing((evt: TeamPingEvent) => {
        if (disposed) return;
        activeTeamPing = { x: evt.x, z: evt.z, color: evt.color || '#38d984' };
        teamPingText = `${evt.name}: ${evt.label}`;
        teamPingTimer = 7.5;
        pingBeaconMat.color.set(evt.color || '#38d984');
        pingBeaconMesh.position.set(evt.x, evt.y + 13, evt.z);
        pingBeaconMesh.visible = true;
      })
    );

    netUnsubs.push(
      networkClient.onPeerLeft((peerId: number, name: string) => {
        if (disposed) return;
        const mate = remoteTeammates.get(peerId);
        if (mate) {
          scene.remove(mate.rig.root);
          scene.remove(mate.label);
          mate.rig.dispose();
          (mate.label.material as THREE.SpriteMaterial).map?.dispose();
          (mate.label.material as THREE.SpriteMaterial).dispose();
          remoteTeammates.delete(peerId);
        }
        killfeedText = `${name} টিম ছেড়ে চলে গেছে`;
      })
    );
  }

  const sendQuickPing = (label = 'এখানে শত্রু/লুট আছে!') => {
    if (!isAlive || matchEnded) return;
    const px = _crosshairAimPoint.lengthSq() > 1 ? _crosshairAimPoint.x : playerPos.x;
    const py = _crosshairAimPoint.lengthSq() > 1 ? _crosshairAimPoint.y : playerPos.y;
    const pz = _crosshairAimPoint.lengthSq() > 1 ? _crosshairAimPoint.z : playerPos.z;
    if (isOnlineSquad) {
      networkClient.sendTeamPing(px, py, pz, label);
    } else {
      activeTeamPing = { x: px, z: pz, color: '#38d984' };
      teamPingText = `পিং: ${label}`;
      teamPingTimer = 5.5;
      pingBeaconMat.color.set('#38d984');
      pingBeaconMesh.position.set(px, py + 13, pz);
      pingBeaconMesh.visible = true;
    }
  };

  const startReload = () => {
    if (isReloading || isSkydiving || !isAlive) return;
    if (!isGunEquipped) {
      isGunEquipped = true;
      playerRig.setWeapon(weaponSlots[activeSlot], true);
    }
    const spec = WEAPONS[weaponSlots[activeSlot]];
    if (clipAmmo[activeSlot] >= spec.magSize) return;
    isReloading = true;
    isScoped = false;
    reloadTimer = spec.reloadTime;
    audioManager.playReload();
    playerRig.triggerReload(reloadTimer);
  };

  const switchWeaponSlot = (slotIdx: number) => {
    if (slotIdx < 0 || slotIdx >= weaponSlots.length || !isAlive) return;
    if (isGunEquipped && activeSlot === slotIdx) return;
    activeSlot = slotIdx;
    isGunEquipped = true;
    isReloading = false;
    isScoped = false;
    playerRig.setWeapon(weaponSlots[activeSlot], true);
  };

  const toggleHolster = () => {
    if (isSkydiving || !isAlive) return;
    isGunEquipped = !isGunEquipped;
    if (!isGunEquipped) {
      isScoped = false;
      isReloading = false;
    }
    playerRig.setWeapon(weaponSlots[activeSlot], isGunEquipped);
  };

  const toggleCrouch = () => {
    if (isSkydiving || !isAlive) return;
    isCrouching = !isCrouching;
  };

  const toggleScope = () => {
    if (isSkydiving || !isAlive) return;
    if (!isGunEquipped) {
      isGunEquipped = true;
      playerRig.setWeapon(weaponSlots[activeSlot], true);
    }
    isScoped = !isScoped;
  };

  const triggerJump = () => {
    if (isAlive && !isSkydiving && onFloor) {
      isCrouching = false;
      playerVel.y = JUMP_VEL;
      onFloor = false;
    }
  };

  const useMedkit = () => {
    if (medkits <= 0 || hp >= maxHp || !isAlive) return;
    medkits -= 1;
    hp = Math.min(maxHp, hp + 75);
  };

  const activateSkill = () => {
    if (skillCooldownLeft > 0 || !isAlive || isSkydiving) return;
    const cdata = CHARACTERS[characterId];
    skillCooldownLeft = cdata.cooldown;
    skillActiveLeft = cdata.duration;
    healTickAccum = 0;
    playerRig.setSkillActive(true);
  };

  const collectLoot = (type: LootType, isAirdrop = false): boolean => {
    if (!isAlive) return false;
    const equipWeapon = (wid: WeaponId) => {
      const spec = WEAPONS[wid];
      const existing = weaponSlots.indexOf(wid);
      if (existing >= 0) {
        clipAmmo[existing] = spec.magSize;
        activeSlot = existing;
      } else {
        weaponSlots[activeSlot] = wid;
        clipAmmo[activeSlot] = spec.magSize;
      }
      isGunEquipped = true;
      isReloading = false;
      reloadTimer = 0;
      playerRig.setWeapon(wid, true);
    };

    if (isAirdrop) {
      equipWeapon('awm');
      armor = maxArmor;
      medkits += 2;
      // Top up all carried magazines too!
      for (let i = 0; i < weaponSlots.length; i++) {
        clipAmmo[i] = WEAPONS[weaponSlots[i]].magSize;
      }
      showLootToast('সাপ্লাই এয়ারড্রপ লুট! AWM + ১০০% ভেস্ট + ২ মেডকিট');
      return true;
    }

    switch (type) {
      case LootType.MEDKIT:
        medkits += 1;
        showLootToast('+১টি মেডকিট সংগ্রহ করা হয়েছে');
        return true;
      case LootType.ARMOR_VEST:
        if (armor >= maxArmor) {
          medkits += 1;
          showLootToast('ভেস্ট ফুল! বদলে +১টি মেডকিট পেলেন');
          return true;
        }
        armor = maxArmor;
        showLootToast('+লেভেল-৩ আর্মার ভেস্ট (১০০%)');
        return true;
      case LootType.WEAPON_AR:
        equipWeapon('ar47');
        showLootToast('+AK-47 রাইফেল সংগ্রহ করা হয়েছে');
        return true;
      case LootType.WEAPON_SMG:
        equipWeapon('ump');
        showLootToast('+UMP SMG সংগ্রহ করা হয়েছে');
        return true;
      case LootType.WEAPON_SHOTGUN:
        equipWeapon('m1887');
        showLootToast('+M1887 শটগান সংগ্রহ করা হয়েছে');
        return true;
      case LootType.WEAPON_SNIPER:
        equipWeapon('awm');
        showLootToast('+AWM স্নাইপার লুট করা হয়েছে!');
        return true;
    }
  };

  const pickupNearbyLoot = () => {
    if (!world || !isAlive || isSkydiving) return;
    let bestCrate = null;
    let bestDist = 4.2;
    for (const c of world.lootCrates) {
      if (c.collected || c.falling) continue;
      if (c.id === nearestPromptCrateId) {
        bestCrate = c;
        break;
      }
      const d = Math.hypot(playerPos.x - c.x, playerPos.z - c.z);
      if (d < bestDist && Math.abs(playerPos.y - c.y) < 2.6) {
        bestDist = d;
        bestCrate = c;
      }
    }
    if (bestCrate && collectLoot(bestCrate.type, Boolean(bestCrate.isAirdrop))) {
      bestCrate.collected = true;
      bestCrate.group.visible = false;
      scene.remove(bestCrate.group);
      nearbyLootPrompt = '';
      nearestPromptCrateId = -1;
    }
  };

  // Exact anatomical ray-vs-bot intersection matching the 0.84-scaled Mixamo character rig:
  // Head sphere (r=0.17 at y+1.36) + Torso/Legs vertical cylinder (r=0.25, y in [0.02..1.25])
  const rayHitBot = (
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    b: BotEntity,
    maxDist: number
  ): { dist: number; headshot: boolean } | null => {
    let bestT = maxDist;
    let isHead = false;
    let hit = false;

    // 1. Head sphere intersection (exact headshot zone)
    const hx = b.pos.x;
    const hy = b.pos.y + 1.36;
    const hz = b.pos.z;
    const headR = 0.17;
    const ocx = origin.x - hx;
    const ocy = origin.y - hy;
    const ocz = origin.z - hz;
    const hb = 2 * (ocx * dir.x + ocy * dir.y + ocz * dir.z);
    const hc = ocx * ocx + ocy * ocy + ocz * ocz - headR * headR;
    const hDisc = hb * hb - 4 * hc;
    if (hDisc >= 0) {
      const sqrtD = Math.sqrt(hDisc);
      let t = (-hb - sqrtD) * 0.5;
      if (t < 0.35) t = (-hb + sqrtD) * 0.5;
      if (t > 0.35 && t < bestT) {
        bestT = t;
        isHead = true;
        hit = true;
      }
    }

    // 2. Torso & Legs vertical cylinder intersection (true 0.50m shoulder/body width)
    const bodyR = 0.25;
    const dx = origin.x - b.pos.x;
    const dz = origin.z - b.pos.z;
    const a = dir.x * dir.x + dir.z * dir.z;
    if (a > 1e-6) {
      const cb = 2 * (dx * dir.x + dz * dir.z);
      const cc = dx * dx + dz * dz - bodyR * bodyR;
      const cDisc = cb * cb - 4 * a * cc;
      if (cDisc >= 0) {
        const sqrtD = Math.sqrt(cDisc);
        const t1 = (-cb - sqrtD) / (2 * a);
        const t2 = (-cb + sqrtD) / (2 * a);
        const t = t1 > 0.35 ? t1 : t2;
        if (t > 0.35 && t < bestT) {
          const py = origin.y + dir.y * t;
          if (py >= b.pos.y + 0.02 && py <= b.pos.y + 1.26) {
            bestT = t;
            isHead = false;
            hit = true;
          }
        }
      }
    }

    return hit ? { dist: bestT, headshot: isHead } : null;
  };

  const tryFireWeapon = () => {
    if (isSkydiving || isReloading || fireCooldown > 0 || !isAlive || matchEnded) return;
    if (!isGunEquipped) {
      isGunEquipped = true;
      playerRig.setWeapon(weaponSlots[activeSlot], true);
    }
    if (clipAmmo[activeSlot] <= 0) {
      startReload();
      return;
    }

    const wid = weaponSlots[activeSlot];
    const spec = WEAPONS[wid];
    clipAmmo[activeSlot] -= 1;
    fireCooldown = spec.fireRate;
    audioManager.playFire(wid, 0.55);
    playerRig.triggerRecoil();

    let baseDmg = spec.damage;
    if (skillActiveLeft > 0 && characterId === 'arif') {
      baseDmg = Math.round(baseDmg * 1.4);
    }
    // Crisp realistic spread: accurate when aimed cleanly on target, misses cleanly when off-target
    let spread = spec.pellets > 1 ? spec.spread : spec.spread * 0.45;
    if (isScoped || (skillActiveLeft > 0 && characterId === 'arif')) {
      spread *= 0.22;
    }

    camera.getWorldDirection(_camDir);
    // Desktop: ZERO artificial bullet magnetism (strict true crosshair accuracy!)
    // Mobile: gentle touch aim-assist ONLY when enabled and crosshair is close to target
    if (mobileControlsActive && isTargetLocked && hudSettingsStore.getState().sensitivity.aimAssist) {
      _toTarget.copy(lockedAimPoint).sub(camera.position).normalize();
      _camDir.lerp(_toTarget, 0.34).normalize();
    }

    playerRig.muzzlePoint.getWorldPosition(_muzzlePos);

    for (let p = 0; p < spec.pellets; p++) {
      const dir = _camDir
        .clone()
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 2 * spread,
            (Math.random() - 0.5) * 2 * spread,
            (Math.random() - 0.5) * 2 * spread
          )
        )
        .normalize();

      const origin = camera.position;
      // 1. Check solid world obstruction first (buildings, Clock Tower walls, rocks, hills)
      const worldHitDist = raycastWorld(origin, dir, spec.range);
      let hitDist = worldHitDist;
      let hitBot: BotEntity | null = null;
      let hitHeadshot = false;

      // 2. Strict anatomical bot hitbox check (must genuinely strike head sphere or body cylinder)
      for (const b of bots) {
        if (!b.alive) continue;
        const hit = rayHitBot(origin, dir, b, hitDist);
        if (hit && hit.dist < hitDist) {
          hitDist = hit.dist;
          hitBot = b;
          hitHeadshot = hit.headshot;
        }
      }

      const endPt = origin.clone().addScaledVector(dir, hitDist);
      if (hitBot) {
        const finalDmg = hitHeadshot ? Math.round(baseDmg * 1.65) : baseDmg;
        totalDamage += finalDmg;
        hitMarkerTimer = 0.16;
        hitHeadshotFlag = hitHeadshot;
        hitBot.targetType = 'player';
        spawnImpactSpark(endPt, hitHeadshot ? '#ff3b30' : '#ff9f43');
        if (isOnlineSquad) {
          // Authoritative server sync so bot HP & kills are identical across Duo/Squad teammates
          networkClient.sendBotDamage(hitBot.id, finalDmg, spec.name);
        } else {
          hitBot.hp = Math.max(0, hitBot.hp - finalDmg);
          if (hitBot.hp <= 0) {
            killBot(hitBot, 'YOU', spec.name, true);
          }
        }
      } else if (hitDist < spec.range - 0.5) {
        spawnImpactSpark(endPt, '#ffe07d');
      }

      spawnTracer(_muzzlePos, endPt, spec.color);
      if (isOnlineSquad && p === 0) {
        networkClient.sendPlayerFire({
          weaponId: wid,
          sx: _muzzlePos.x,
          sy: _muzzlePos.y,
          sz: _muzzlePos.z,
          ex: endPt.x,
          ey: endPt.y,
          ez: endPt.z,
          color: spec.color,
        });
      }
    }

    if (clipAmmo[activeSlot] <= 0) {
      startReload();
    }
  };

  const applyLookDelta = (dx: number, dy: number, sens = 0.0028, fromMouse = false) => {
    const st = hudSettingsStore.getState();
    const zoomScale = fromMouse
      ? isScoped
        ? st.desktop.mouseScopeSens
        : st.desktop.mouseSens
      : isScoped
      ? st.sensitivity.scope
      : st.sensitivity.general;
    const ySign = fromMouse && st.desktop.invertY ? -1 : 1;
    playerYaw -= dx * sens * zoomScale;
    playerPitch = Math.max(-1.05, Math.min(0.68, playerPitch - dy * ySign * sens * zoomScale));
  };

  const clearActiveInputs = () => {
    keys.clear();
    mouseDownLeft = false;
    fallbackDragging = false;
    mobileFiring = false;
    mobileMoveX = 0;
    mobileMoveY = 0;
  };

  // Keyboard & Mouse Listeners
  const onKeyDown = (e: KeyboardEvent) => {
    audioManager.unlock();
    if (e.code === 'KeyM' || e.code === 'Tab') {
      if (inputPaused && e.code === 'Tab') return;
      e.preventDefault();
      onToggleFullMap();
      return;
    }
    if (inputPaused) return;
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Space') triggerJump();
    else if (e.code === 'KeyC' || e.code === 'ControlLeft') toggleCrouch();
    else if (e.code === 'KeyR') startReload();
    else if (e.code === 'KeyH' || e.code === 'Digit4') useMedkit();
    else if (e.code === 'KeyE' || e.code === 'KeyQ') activateSkill();
    else if (e.code === 'KeyG' || e.code === 'KeyX') toggleHolster();
    else if (e.code === 'KeyF') pickupNearbyLoot();
    else if (e.code === 'KeyV') sendQuickPing();
    else if (e.code === 'Digit1') switchWeaponSlot(0);
    else if (e.code === 'Digit2') switchWeaponSlot(1);
    else if (e.code === 'Digit3') switchWeaponSlot(2);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onMouseDown = (e: MouseEvent) => {
    if (mobileControlsActive || inputPaused) return;
    if (e.target !== renderer.domElement) return;
    audioManager.unlock();
    if (e.button === 2) {
      toggleScope();
      return;
    }
    if (e.button === 0) {
      mouseDownLeft = true;
      fallbackDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      if (document.pointerLockElement !== renderer.domElement && !matchEnded) {
        renderer.domElement.requestPointerLock?.();
      }
    }
  };

  const onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      mouseDownLeft = false;
      fallbackDragging = false;
    }
  };

  const onMouseMove = (e: MouseEvent) => {
    if (mobileControlsActive || inputPaused) return;
    if (!isAlive || matchEnded) return;
    if (document.pointerLockElement === renderer.domElement) {
      applyLookDelta(e.movementX, e.movementY, 0.0026, true);
    } else if (fallbackDragging) {
      const dx = e.clientX - lastMouseX;
      const dy = e.clientY - lastMouseY;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      applyLookDelta(dx, dy, 0.0038, true);
    }
  };

  const onWindowBlur = () => {
    clearActiveInputs();
  };

  const onVisibilityChange = () => {
    if (document.hidden) clearActiveInputs();
  };

  const onContextMenu = (e: MouseEvent) => {
    if (e.target === renderer.domElement) e.preventDefault();
  };

  const onPointerLockChange = () => {
    pointerLocked = document.pointerLockElement === renderer.domElement;
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  let orientationTimer: number | null = null;
  const onOrientationChange = () => {
    if (orientationTimer !== null) window.clearTimeout(orientationTimer);
    orientationTimer = window.setTimeout(() => {
      orientationTimer = null;
      if (!disposed) onResize();
    }, 120);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.visualViewport?.addEventListener('resize', onResize);

  const clock = new THREE.Clock();
  let hudAccum = 0;
  let netStateAccum = 0;

  const pushHudSnapshot = () => {
    const aliveBots = bots.filter((b) => b.alive);
    const outside = isAlive && !isInsideZone(playerPos.x, playerPos.z);
    const zoneStatusBase = zoneShrinking
      ? `জোন ছোট হচ্ছে! (Phase ${zonePhase})`
      : `সেফ জোন শ্রিংক: ${Math.ceil(Math.max(0, zonePhaseTimer))}s (Phase ${zonePhase})`;
    const zoneStatusText = outside
      ? TEST_MODE_ZONE_IMMUNITY
        ? `টেস্ট মোড (জোনে মৃত্যু বন্ধ) | ${zoneStatusBase}`
        : `[!] জোনের বাইরে! ভেতরে যান! | ${zoneStatusBase}`
      : zoneStatusBase;

    const activeAirdrops: Array<{ x: number; z: number; falling: boolean }> = [];
    const lootHotspots: Array<{ x: number; z: number }> = [];
    let nearestAirdropDist: number | null = null;
    let nearestAirdropBearing: number | null = null;
    if (world) {
      for (const c of world.lootCrates) {
        if (c.collected) continue;
        if (c.isAirdrop) {
          activeAirdrops.push({ x: c.x, z: c.z, falling: Boolean(c.falling) });
          const dx = c.x - playerPos.x;
          const dz = c.z - playerPos.z;
          const d = Math.hypot(dx, dz);
          if (nearestAirdropDist === null || d < nearestAirdropDist) {
            nearestAirdropDist = Math.round(d);
            // World North = -Z (0 deg), East = +X (90 deg), South = +Z (180 deg), West = -X (270 deg)
            nearestAirdropBearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
          }
        } else if (
          c.type === LootType.WEAPON_AR ||
          c.type === LootType.WEAPON_SNIPER ||
          c.type === LootType.ARMOR_VEST
        ) {
          lootHotspots.push({ x: c.x, z: c.z });
        }
      }
    }

    // Build Squad Roster HUD & Minimap Teammate markers
    const squadHud: SquadMemberHud[] = [];
    const radarTeammates: Array<{ slot: number; name: string; x: number; z: number; color: string; alive: boolean }> = [];
    let aliveRemoteCount = 0;
    let squadTotalKills = kills;

    if (isOnlineSquad) {
      squadHud.push({
        id: initialRoomSnap.myPeerId,
        slot: mySlot,
        name: networkClient.playerName,
        color: myRoomPlayer?.color || '#38d984',
        hp,
        maxHp,
        armor,
        alive: isAlive,
        kills,
        distanceM: 0,
        isMe: true,
      });
      for (const mate of remoteTeammates.values()) {
        if (mate.alive) aliveRemoteCount += 1;
        squadTotalKills += mate.kills;
        const distM = Math.round(Math.hypot(mate.pos.x - playerPos.x, mate.pos.z - playerPos.z));
        squadHud.push({
          id: mate.id,
          slot: mate.slot,
          name: mate.name,
          color: mate.color,
          hp: Math.round(mate.hp),
          maxHp: mate.maxHp,
          armor: Math.round(mate.armor),
          alive: mate.alive,
          kills: mate.kills,
          distanceM: distM,
          isMe: false,
        });
        radarTeammates.push({
          slot: mate.slot,
          name: mate.name,
          x: mate.pos.x,
          z: mate.pos.z,
          color: mate.color,
          alive: mate.alive,
        });
      }
      squadHud.sort((a, b) => a.slot - b.slot);
    }

    // Player heading in degrees: forward = (-sin(yaw), -cos(yaw)) -> 0=N, 90=E, 180=S, 270=W
    const headingDeg = (((-playerYaw * 180) / Math.PI) % 360 + 360) % 360;

    onHudUpdate({
      hp,
      maxHp,
      armor,
      maxArmor,
      medkits,
      kills,
      totalDamage,
      aliveCount: aliveBots.length + (isAlive ? 1 : 0) + aliveRemoteCount,
      initialTotalPlayers,
      weaponSlots: [...weaponSlots],
      clipAmmo: [...clipAmmo],
      activeSlot,
      isGunEquipped,
      isReloading,
      isScoped,
      isCrouching,
      isSkydiving,
      isTargetLocked,
      mobileSprinting,
      skillCooldownLeft,
      skillActiveLeft,
      zoneStatusText,
      outsideZone: outside,
      bannerText: bannerTimer > 0 ? bannerText : '',
      killfeedText,
      lootToastText: lootToastTimer > 0 ? lootToastText : '',
      nearbyLootPrompt,
      activeAirdropDist: nearestAirdropDist,
      headingDeg,
      airdropBearingDeg: nearestAirdropBearing,
      hitMarker: hitMarkerTimer > 0,
      hitHeadshot: hitHeadshotFlag,
      damageFlash: damageFlashTimer > 0,
      pointerLocked,
      matchEnded,
      victory,
      finalRank,
      eliminatedBy,
      teamMode,
      roomCode: activeRoomCode,
      teammates: squadHud,
      squadTotalKills,
      teamPingText: teamPingTimer > 0 ? teamPingText : '',
      radar: {
        playerX: playerPos.x,
        playerZ: playerPos.z,
        playerYaw,
        zoneCenterX: zoneCenter.x,
        zoneCenterZ: zoneCenter.y,
        zoneRadius,
        targetCenterX: targetZoneCenter.x,
        targetCenterZ: targetZoneCenter.y,
        targetRadius: targetZoneRadius,
        bots: aliveBots.map((b) => ({ x: b.pos.x, z: b.pos.z })),
        teammates: radarTeammates,
        teamPing: teamPingTimer > 0 ? activeTeamPing : null,
        airdrops: activeAirdrops,
        lootHotspots,
      },
    });
  };

  let frameIndex = 0;
  const loop = startPacedRenderLoop(renderer, isSoftwareGl, () => {
    frameIndex++;
    const dt = Math.min(clock.getDelta(), 0.08);
    elapsedTime += dt;
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (lootToastTimer > 0) lootToastTimer = Math.max(0, lootToastTimer - dt);
    if (hitMarkerTimer > 0) hitMarkerTimer = Math.max(0, hitMarkerTimer - dt);
    if (damageFlashTimer > 0) damageFlashTimer = Math.max(0, damageFlashTimer - dt);
    if (teamPingTimer > 0) {
      teamPingTimer = Math.max(0, teamPingTimer - dt);
      pingBeaconMesh.rotation.y += dt * 1.4;
      if (teamPingTimer <= 0) {
        pingBeaconMesh.visible = false;
        activeTeamPing = null;
      }
    }

    // Keep real-time golden-hour sunlight shadow frustum tracking player cleanly across the island
    const snapX = Math.round(playerPos.x * 0.5) * 2;
    const snapZ = Math.round(playerPos.z * 0.5) * 2;
    sun.target.position.set(snapX, 0, snapZ);
    sun.position.set(snapX + 78, 66, snapZ + 52);
    world?.update(dt, elapsedTime, playerPos.x, playerPos.z);

    // 1. Update Safe Zone shrinking
    if (!zoneShrinking) {
      zonePhaseTimer -= dt;
      if (zonePhaseTimer <= 0) zoneShrinking = true;
    } else {
      zoneRadius = Math.max(targetZoneRadius, zoneRadius - 0.95 * dt);
      const dx = targetZoneCenter.x - zoneCenter.x;
      const dy = targetZoneCenter.y - zoneCenter.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.1) {
        const step = Math.min(dist, 0.35 * dt);
        zoneCenter.x += (dx / dist) * step;
        zoneCenter.y += (dy / dist) * step;
      }
      if (Math.abs(zoneRadius - targetZoneRadius) < 0.2) {
        zoneShrinking = false;
        if (zonePhase < maxZonePhases) {
          zonePhase += 1;
          zonePhaseTimer = Math.max(120, 210 - zonePhase * 25);
          targetZoneRadius = Math.max(24, targetZoneRadius * 0.58);
          zoneDmgPerSec = 3 + zonePhase * 2.5;
        } else {
          zonePhaseTimer = 999;
        }
      }
    }
    zoneWall.position.set(zoneCenter.x, 24, zoneCenter.y);
    const zrScale = zoneRadius / 195;
    zoneWall.scale.set(zrScale, 1, zrScale);

    zoneDmgAccum += dt;
    if (zoneDmgAccum >= 1.0) {
      zoneDmgAccum -= 1.0;
      if (isAlive && !isSkydiving && !TEST_MODE_ZONE_IMMUNITY && !isInsideZone(playerPos.x, playerPos.z)) {
        damagePlayer(Math.round(zoneDmgPerSec), 'Blue Safe Zone');
      }
      for (const b of bots) {
        if (b.alive && !isInsideZone(b.pos.x, b.pos.z)) {
          if (TEST_MODE_ZONE_IMMUNITY) {
            b.hp = Math.max(30, b.hp - Math.max(1, Math.floor(zoneDmgPerSec / 2)));
          } else {
            b.hp = Math.max(0, b.hp - Math.round(zoneDmgPerSec * 2));
            if (b.hp <= 0) killBot(b, 'Blue Zone', 'Blue Zone', false);
          }
        }
      }
    }

    // 2. Player Timers & Skills
    if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
    if (isReloading) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) {
        isReloading = false;
        clipAmmo[activeSlot] = WEAPONS[weaponSlots[activeSlot]].magSize;
      }
    }
    if (skillCooldownLeft > 0) skillCooldownLeft = Math.max(0, skillCooldownLeft - dt);
    if (skillActiveLeft > 0) {
      skillActiveLeft = Math.max(0, skillActiveLeft - dt);
      if (characterId === 'tanha') {
        healTickAccum += dt;
        if (healTickAccum >= 0.5) {
          healTickAccum -= 0.5;
          hp = Math.min(maxHp, hp + 6);
        }
      }
      if (skillActiveLeft <= 0) {
        playerRig.setSkillActive(false);
      }
    }

    // 3. Player Movement & Physics
    let inX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let inY = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    if (Math.hypot(mobileMoveX, mobileMoveY) > 0.08) {
      inX = mobileMoveX;
      inY = mobileMoveY;
    }

    _fwd.set(-Math.sin(playerYaw), 0, -Math.cos(playerYaw));
    _right.set(Math.cos(playerYaw), 0, -Math.sin(playerYaw));
    _moveDir.set(0, 0, 0).addScaledVector(_right, inX).addScaledVector(_fwd, -inY);
    if (_moveDir.lengthSq() > 1) _moveDir.normalize();

    const getWalkableFloorY = (wx: number, wz: number, curY: number, maxStepUp = 0.86): number => {
      let h = Math.max(terrain.getGroundHeight(wx, wz), terrain.waterLevelY - 0.55);
      if (world) {
        const roadFloor = world.sampleRoadFloor(wx, wz, curY, Math.max(maxStepUp, 1.45));
        if (roadFloor > h) h = roadFloor;
        for (let i = 0; i < world.walkableSurfaces.length; i++) {
          const s = world.walkableSurfaces[i];
          if (wx >= s.minX && wx <= s.maxX && wz >= s.minZ && wz <= s.maxZ && curY + maxStepUp >= s.topY) {
            if (s.topY > h) h = s.topY;
          }
        }
        const meshFloor = world.meshCollider.sampleWalkableFloor(wx, wz, curY, maxStepUp);
        if (meshFloor > h) h = meshFloor;
      }
      return h;
    };

    const groundY = getWalkableFloorY(playerPos.x, playerPos.z, playerPos.y);

    if (isAlive) {
      if (isSkydiving) {
        playerVel.y = -9.5;
        playerVel.x = _moveDir.x * 14.0;
        playerVel.z = _moveDir.z * 14.0;
        playerPos.addScaledVector(playerVel, dt);
        audioManager.updateWalking(false, 0, false, false);
        if (playerPos.y <= groundY + 0.15) {
          playerPos.y = groundY;
          playerVel.set(0, 0, 0);
          isSkydiving = false;
          onFloor = true;
          playerRig.setParachuteVisible(false);
          playerRig.triggerHardLanding();
          bannerText = 'ল্যান্ডিং সফল! টিকে থাকুন!';
          bannerTimer = 2.4;
        }
      } else {
        const sprinting =
          (keys.has('ShiftLeft') || keys.has('ShiftRight') || mobileSprinting || mobileMoveY < -0.78) &&
          !isCrouching &&
          !isScoped;
        let moveSpd = BASE_SPEED;
        if (isCrouching) moveSpd = CROUCH_SPEED;
        else if (sprinting) moveSpd = SPRINT_SPEED * (!isGunEquipped ? 1.1 : 1.0);
        else if (!isGunEquipped) moveSpd = BASE_SPEED * 1.06;

        if (skillActiveLeft > 0) {
          if (characterId === 'rocky') moveSpd *= 1.45;
          else if (characterId === 'tanha') moveSpd *= 1.15;
        }

        if (_moveDir.lengthSq() > 0.001) {
          playerVel.x = _moveDir.x * moveSpd;
          playerVel.z = _moveDir.z * moveSpd;
        } else {
          playerVel.x = THREE.MathUtils.lerp(playerVel.x, 0, Math.min(1, dt * 14));
          playerVel.z = THREE.MathUtils.lerp(playerVel.z, 0, Math.min(1, dt * 14));
        }

        playerVel.y -= GRAVITY * dt;
        playerPos.y += playerVel.y * dt;

        if (world) {
          moveWithSolidCollision(playerPos, playerVel.x * dt, playerVel.z * dt, 0.45, world.colliders);
        } else {
          playerPos.x += playerVel.x * dt;
          playerPos.z += playerVel.z * dt;
        }

        const newGroundY = getWalkableFloorY(playerPos.x, playerPos.z, playerPos.y);
        if (playerPos.y <= newGroundY) {
          playerPos.y = newGroundY;
          playerVel.y = 0;
          onFloor = true;
        } else {
          onFloor = false;
        }

        const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
        audioManager.updateWalking(
          onFloor && horizSpeed > 0.45,
          horizSpeed,
          isCrouching,
          skillActiveLeft > 0 && characterId === 'rocky'
        );
      }
    }

    // 4. Third-person Over-The-Shoulder Camera (with Spring-Arm Wall Anti-Clipping!) + Custom Desktop FOV / Scope Zoom
    const baseFov = hudSettingsStore.getState().desktop.fov;
    const targetFov = isScoped ? WEAPONS[weaponSlots[activeSlot]].fovZoom : baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 12));
      camera.updateProjectionMatrix();
    }

    const camPivotY = isCrouching ? 1.05 : 1.48;
    const armDist = isScoped ? 1.55 : 3.1;
    const shoulderOffset = isScoped ? 0.52 : 0.62;
    const cosPitch = Math.cos(playerPitch);
    const sinPitch = Math.sin(playerPitch);

    _camTarget.set(
      playerPos.x + Math.cos(playerYaw) * shoulderOffset,
      playerPos.y + camPivotY,
      playerPos.z - Math.sin(playerYaw) * shoulderOffset
    );
    _camPos.set(
      _camTarget.x + Math.sin(playerYaw) * cosPitch * armDist,
      _camTarget.y - sinPitch * armDist,
      _camTarget.z + Math.cos(playerYaw) * cosPitch * armDist
    );

    // Pull camera cleanly in front of any solid building/Clock Tower wall so camera NEVER clips inside walls!
    if (world) {
      _camArmDir.subVectors(_camPos, _camTarget);
      const desiredArmLen = _camArmDir.length();
      if (desiredArmLen > 0.1) {
        _camArmDir.divideScalar(desiredArmLen);
        const wallHit = world.meshCollider.raycast(_camTarget, _camArmDir, desiredArmLen);
        if (wallHit && wallHit.distance < desiredArmLen) {
          const safeDist = Math.max(0.55, wallHit.distance - 0.28);
          _camPos.copy(_camTarget).addScaledVector(_camArmDir, safeDist);
        }
      }
    }

    const camRoadFloor = world ? world.sampleRoadFloor(_camPos.x, _camPos.z, _camPos.y, 2.5) : -9999;
    const camGround = Math.max(terrain.getGroundHeight(_camPos.x, _camPos.z), camRoadFloor) + 0.45;
    if (_camPos.y < camGround) _camPos.y = camGround;
    camera.position.copy(_camPos);
    camera.lookAt(
      _camTarget.x - Math.sin(playerYaw) * cosPitch * 22,
      _camTarget.y + sinPitch * 22,
      _camTarget.z - Math.cos(playerYaw) * cosPitch * 22
    );

    // 5. True Crosshair Target Detection (Desktop = exact anatomical body/head hit; Mobile = tight touch aim-assist)
    isTargetLocked = false;
    camera.getWorldDirection(_camDir);
    const maxWeaponRange = WEAPONS[weaponSlots[activeSlot]].range;
    const aimAssistOn = hudSettingsStore.getState().sensitivity.aimAssist;
    const worldAimDist = raycastWorld(camera.position, _camDir, Math.min(120, maxWeaponRange));

    if (isAlive && !isSkydiving) {
      if (!mobileControlsActive) {
        // Desktop: crosshair turns red ONLY when aimed directly on an enemy's body or head!
        let bestHitDist = worldAimDist;
        for (const b of bots) {
          if (!b.alive) continue;
          const hit = rayHitBot(camera.position, _camDir, b, bestHitDist);
          if (hit && hit.dist < bestHitDist) {
            bestHitDist = hit.dist;
            isTargetLocked = true;
            lockedAimPoint.copy(camera.position).addScaledVector(_camDir, hit.dist);
          }
        }
      } else if (aimAssistOn) {
        // Mobile: tight, honest touch aim-assist (must be within 0.46m of bot body & unobstructed)
        let bestErr = 0.46;
        for (const b of bots) {
          if (!b.alive) continue;
          _toTarget.set(b.pos.x, b.pos.y + 0.95, b.pos.z).sub(camera.position);
          const d = _toTarget.length();
          if (d > maxWeaponRange || d < 0.6 || d >= worldAimDist) continue;
          const proj = _toTarget.dot(_camDir);
          if (proj <= 0.5 || proj >= worldAimDist) continue;
          const px = camera.position.x + _camDir.x * proj;
          const py = camera.position.y + _camDir.y * proj;
          const pz = camera.position.z + _camDir.z * proj;
          const err = Math.hypot(px - b.pos.x, pz - b.pos.z);
          if (err <= bestErr && py >= b.pos.y - 0.1 && py <= b.pos.y + 1.65) {
            _toTarget.divideScalar(d);
            const obsDist = raycastWorld(camera.position, _toTarget, d);
            if (obsDist >= d - 0.6) {
              bestErr = err;
              isTargetLocked = true;
              lockedAimPoint.set(b.pos.x, b.pos.y + 0.98, b.pos.z);
            }
          }
        }
      }
    }

    if (isTargetLocked) {
      _crosshairAimPoint.copy(lockedAimPoint);
    } else {
      _crosshairAimPoint.copy(camera.position).addScaledVector(_camDir, Math.max(8.0, worldAimDist));
    }

    // Update Player Rig with exact 3D crosshair aim point so barrel & muzzle ALWAYS point straight at crosshair!
    playerRig.root.position.copy(playerPos);
    playerRig.root.rotation.y = playerYaw;
    const playerInWater = !isSkydiving && playerPos.y <= terrain.waterLevelY + 0.22;
    playerRig.update(
      dt,
      Math.hypot(playerVel.x, playerVel.z),
      onFloor,
      isCrouching,
      isSkydiving,
      isGunEquipped,
      playerInWater,
      inX,
      inY,
      _crosshairAimPoint,
      isScoped
    );

    // Fire AFTER camera & aligned weapon muzzle are updated on this exact frame!
    if (isAlive && !isSkydiving && !inputPaused) {
      const wantsFire = mobileControlsActive
        ? mobileFiring
        : mobileFiring || mouseDownLeft;
      if (wantsFire) {
        tryFireWeapon();
      }
    }

    // 6. Periodic Sky Supply Airdrops + Animate & Loot Crates
    if (world && !matchEnded) {
      if (!isSkydiving) {
        airdropTimer -= dt;
        const activeCount = world.lootCrates.reduce(
          (acc, c) => acc + (!c.collected && c.isAirdrop ? 1 : 0),
          0
        );
        if (airdropTimer <= 0 && activeCount < 4) {
          airdropTimer = 42;
          // Pick a clear dry spot inside the safe zone (near highway / open landmarks)
          let dropX = targetZoneCenter.x;
          let dropZ = targetZoneCenter.y;
          const maxR = Math.min(95, zoneRadius * 0.56);
          for (let attempt = 0; attempt < 20; attempt++) {
            const ang = matchRng() * Math.PI * 2;
            const rad = 14 + matchRng() * Math.max(16, maxR);
            const tx = Math.max(-132, Math.min(132, targetZoneCenter.x + Math.cos(ang) * rad));
            const tz = Math.max(-132, Math.min(132, targetZoneCenter.y + Math.sin(ang) * rad));
            const h = terrain.getGroundHeight(tx, tz);
            if (h <= terrain.waterLevelY + 0.5) continue;
            if (!world.isClearOfBuildings(tx, tz, 4.0)) continue;
            dropX = tx;
            dropZ = tz;
            break;
          }
          world.spawnSupplyAirdropAt(dropX, dropZ);
          bannerText = 'সাপ্লাই এয়ারড্রপ নামছে! লাল ধোঁয়া অনুসরণ করুন';
          bannerTimer = 5.5;
        }
      }

      nearbyLootPrompt = '';
      nearestPromptCrateId = -1;
      let bestPromptDist = 4.2;

      for (const c of world.lootCrates) {
        if (c.collected) continue;
        c.spinner.rotation.y += dt * 2.2;

        if (c.isAirdrop) {
          c.spinner.position.y = 1.65 + Math.sin(c.spinner.rotation.y * 1.5) * 0.12;
          if (c.falling && c.targetY !== undefined) {
            c.y = Math.max(c.targetY, c.y - 9.2 * dt);
            c.group.position.y = c.y;
            if (c.parachute) {
              c.parachute.rotation.z = Math.sin(c.spinner.rotation.y * 0.8) * 0.08;
            }
            if (c.y <= c.targetY + 0.02) {
              c.y = c.targetY;
              c.group.position.y = c.targetY;
              c.falling = false;
              if (c.parachute) c.parachute.visible = false;
            }
          }
          if (c.beacon) {
            c.beacon.rotation.y += dt * 0.9;
          }
        } else {
          c.spinner.position.y = 0.88 + Math.sin(c.spinner.rotation.y * 1.5) * 0.1;
        }

        if (isAlive && !isSkydiving && !c.falling) {
          const dist = Math.hypot(playerPos.x - c.x, playerPos.z - c.z);
          if (dist < 2.15 && Math.abs(playerPos.y - c.y) < 2.2) {
            if (collectLoot(c.type, Boolean(c.isAirdrop))) {
              c.collected = true;
              c.group.visible = false;
              scene.remove(c.group);
              continue;
            }
          }
          if (dist < bestPromptDist && Math.abs(playerPos.y - c.y) < 2.6) {
            bestPromptDist = dist;
            nearestPromptCrateId = c.id;
            nearbyLootPrompt = c.isAirdrop
              ? '[F] সাপ্লাই এয়ারড্রপ লুট করুন (AWM + ভেস্ট + ২ মেডকিট)'
              : '[F] কাছের লুট বক্স সংগ্রহ করুন';
          }
        }
      }
    }

    // 7. Smart AI Survivor Bots (roam inside zone, strafe, fight player & rival bots)
    for (const b of bots) {
      if (!b.alive) {
        if (b.deathTimer > 0) {
          b.deathTimer -= dt;
          b.rig.update(dt, 0, true, false, false, true);
          if (b.deathTimer <= 0) {
            b.rig.root.visible = false;
            scene.remove(b.rig.root);
            scene.remove(b.label);
          }
        }
        continue;
      }

      b.thinkTimer -= dt;
      if (b.thinkTimer <= 0) {
        b.thinkTimer = 0.85 + Math.random() * 0.7;
        b.strafeDir = Math.random() < 0.5 ? -1 : 1;
        b.targetType = 'none';
        b.targetBotId = -1;
        let nearestDist = 56;

        if (isAlive && !isSkydiving) {
          const dp = b.pos.distanceTo(playerPos);
          if (dp < nearestDist) {
            nearestDist = dp;
            b.targetType = 'player';
          }
        }
        for (const other of bots) {
          if (other.id === b.id || !other.alive) continue;
          const db = b.pos.distanceTo(other.pos);
          if (db < nearestDist) {
            nearestDist = db;
            b.targetType = 'bot';
            b.targetBotId = other.id;
          }
        }

        if (b.pos.distanceTo(b.roamGoal) < 5 || !isInsideZone(b.roamGoal.x, b.roamGoal.z)) {
          const rad = Math.min(130, zoneRadius * 0.72);
          const ang = Math.random() * Math.PI * 2;
          const r = 10 + Math.random() * Math.max(12, rad);
          b.roamGoal.set(zoneCenter.x + Math.cos(ang) * r, 0, zoneCenter.y + Math.sin(ang) * r);
        }
      }

      let mx = 0;
      let mz = 0;
      const outside = !isInsideZone(b.pos.x, b.pos.z);

      let botHasAimTarget = false;
      if (outside) {
        const dx = zoneCenter.x - b.pos.x;
        const dz = zoneCenter.y - b.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        mx = dx / d;
        mz = dz / d;
        b.yaw = Math.atan2(-mx, -mz);
      } else if (b.targetType !== 'none') {
        const targetPos =
          b.targetType === 'player'
            ? isAlive
              ? playerPos
              : null
            : bots[b.targetBotId]?.alive
            ? bots[b.targetBotId].pos
            : null;

        if (targetPos) {
          const dx = targetPos.x - b.pos.x;
          const dz = targetPos.z - b.pos.z;
          const dist = Math.hypot(dx, dz) || 1;
          const fx = dx / dist;
          const fz = dz / dist;
          b.yaw = Math.atan2(-fx, -fz);
          _botAimTarget.set(targetPos.x, targetPos.y + 1.05, targetPos.z);
          botHasAimTarget = true;

          if (dist > 25) {
            mx = fx;
            mz = fz;
          } else if (dist < 9) {
            mx = -fx * 0.55 - fz * b.strafeDir * 0.8;
            mz = -fz * 0.55 + fx * b.strafeDir * 0.8;
          } else {
            mx = -fz * b.strafeDir * 0.75;
            mz = fx * b.strafeDir * 0.75;
          }

          b.shootCooldown -= dt;
          if (b.shootCooldown <= 0 && dist <= 56) {
            const distFromPlayer = b.pos.distanceTo(playerPos);
            b.rig.muzzlePoint.getWorldPosition(_botMuzzlePos);
            _toTarget.subVectors(_botAimTarget, _botMuzzlePos);
            const losDist = _toTarget.length();
            if (losDist > 0.5) {
              _toTarget.divideScalar(losDist);
              const wallDist = raycastWorld(_botMuzzlePos, _toTarget, losDist);
              if (wallDist >= losDist - 0.85) {
                b.shootCooldown = 0.7 + Math.random() * 0.65;
                if (distFromPlayer < 110) {
                  b.rig.triggerRecoil();
                  _botShotAim.set(
                    targetPos.x + (Math.random() - 0.5) * 1.1,
                    targetPos.y + 1.0 + (Math.random() - 0.5) * 0.5,
                    targetPos.z + (Math.random() - 0.5) * 1.1
                  );
                  spawnTracer(_botMuzzlePos, _botShotAim, '#ff7340');
                }
                if (distFromPlayer < 55) {
                  audioManager.playFire(b.weaponId, 0.22);
                }
                const hitChance = dist < 18 ? 0.52 : dist < 35 ? 0.34 : 0.18;
                if (Math.random() < hitChance) {
                  const dmg = 8 + Math.floor(Math.random() * 7);
                  if (b.targetType === 'player') {
                    damagePlayer(dmg, b.name);
                  } else {
                    const victim = bots[b.targetBotId];
                    if (victim && victim.alive) {
                      // In Online Duo/Squad, keep bots server-authoritative so teammate counts never desync;
                      // in Solo, pace distant bot-vs-bot duels so 22-bot lobbies stay lively into late circles
                      const nearPlayer = victim.pos.distanceTo(playerPos) < 48;
                      if (isOnlineSquad || nearPlayer) {
                        victim.hp = Math.max(30, victim.hp - Math.round(dmg * 0.32));
                      } else {
                        victim.hp = Math.max(0, victim.hp - Math.max(4, Math.round(dmg * 0.65)));
                        if (victim.hp <= 0) killBot(victim, b.name, WEAPONS[b.weaponId].name, false);
                      }
                    }
                  }
                }
              } else {
                b.shootCooldown = 0.4;
              }
            }
          }
        }
      } else {
        const dx = b.roamGoal.x - b.pos.x;
        const dz = b.roamGoal.z - b.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.5) {
          mx = dx / d;
          mz = dz / d;
          b.yaw = Math.atan2(-mx, -mz);
        }
      }

      const bSpeed = 4.6;
      if (world) {
        moveWithSolidCollision(b.pos, mx * bSpeed * dt, mz * bSpeed * dt, 0.45, world.colliders);
      } else {
        b.pos.x += mx * bSpeed * dt;
        b.pos.z += mz * bSpeed * dt;
      }
      b.pos.y = getWalkableFloorY(b.pos.x, b.pos.z, b.pos.y, 1.45);

      b.rig.root.position.copy(b.pos);
      b.rig.root.rotation.y = b.yaw;
      const distToPlayer = b.pos.distanceTo(playerPos);

      // Mobile-friendly distance culling & tiered skeletal animation LOD for 20-22 bots
      const botRenderDist = isScoped ? 225 : isUltraLite ? 105 : quality === 0 ? 130 : quality === 1 ? 175 : 230;
      const isBotVisible = distToPlayer <= botRenderDist;
      b.rig.root.visible = isBotVisible;
      if (!isBotVisible) {
        b.label.visible = false;
        continue;
      }

      b.label.position.set(b.pos.x, b.pos.y + 1.95, b.pos.z);
      b.label.visible = distToPlayer < (isUltraLite ? 38 : 52);

      // Only cast dynamic shadows on nearby bots in Ultra quality so 22 bots stay fast
      if (!isSoftwareGl && quality === 2) {
        b.rig.setShadowCasting(distToPlayer < 40);
      }

      const botLodDist = isUltraLite ? 54 : quality === 0 ? 74 : quality === 1 ? 110 : 150;
      const isQuarterRateBot = isUltraLite && distToPlayer >= 36;
      const isHalfRateBot = !isQuarterRateBot && distToPlayer >= 30 && quality <= 1;
      const stepSkip = isQuarterRateBot ? 4 : isHalfRateBot ? 2 : 1;
      const shouldUpdateBotRig = stepSkip === 1 || (frameIndex + b.id) % stepSkip === 0;
      const animActive = distToPlayer < botLodDist && shouldUpdateBotRig;
      b.rig.setLodActive(animActive);
      if (!animActive) continue;

      const botInWater = b.pos.y <= terrain.waterLevelY + 0.2;
      b.rig.update(
        dt * stepSkip,
        Math.hypot(mx, mz) * bSpeed,
        true,
        false,
        false,
        true,
        botInWater,
        0,
        0,
        botHasAimTarget ? _botAimTarget : null,
        false
      );
    }

    // 7B. Interpolate & Animate Live 3D Remote Duo/Squad Teammates + Broadcast Local State (~16Hz)
    if (isOnlineSquad) {
      const interpAlpha = Math.min(1, dt * 12);
      for (const mate of remoteTeammates.values()) {
        mate.pos.lerp(mate.targetPos, interpAlpha);
        // Shortest-angle yaw interpolation
        let yawDiff = ((mate.targetYaw - mate.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        mate.yaw += yawDiff * interpAlpha;

        mate.rig.root.position.copy(mate.pos);
        mate.rig.root.rotation.y = mate.yaw;
        mate.label.position.set(mate.pos.x, mate.pos.y + 2.05, mate.pos.z);
        mate.label.visible = mate.alive;
        mate.rig.update(
          dt,
          mate.alive ? mate.speed : 0,
          !mate.skydiving,
          mate.crouch,
          mate.skydiving,
          mate.equipped,
          mate.inWater
        );
      }

      netStateAccum += dt;
      if (netStateAccum >= 0.06) {
        netStateAccum = 0;
        networkClient.sendPlayerState({
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: playerYaw,
          weaponId: weaponSlots[activeSlot],
          equipped: isGunEquipped,
          speed: Math.hypot(playerVel.x, playerVel.z),
          crouch: isCrouching,
          skydiving: isSkydiving,
          inWater: playerInWater,
          hp,
          armor,
          alive: isAlive,
          kills,
        });
      }
    }

    // 8. Update bullet tracers & impact sparks
    for (let i = tracers.length - 1; i >= 0; i--) {
      tracers[i].life -= dt;
      if (tracers[i].life <= 0) {
        scene.remove(tracers[i].line);
        tracers[i].line.geometry.dispose();
        (tracers[i].line.material as THREE.Material).dispose();
        tracers.splice(i, 1);
      }
    }
    for (let i = impacts.length - 1; i >= 0; i--) {
      impacts[i].life -= dt;
      impacts[i].mesh.scale.setScalar(Math.max(0.1, impacts[i].life / 0.14));
      if (impacts[i].life <= 0) {
        scene.remove(impacts[i].mesh);
        (impacts[i].mesh.material as THREE.Material).dispose();
        impacts.splice(i, 1);
      }
    }

    renderer.render(scene, camera);

    hudAccum += dt;
    const hudInterval = isUltraLite ? 0.1 : 0.066;
    if (hudAccum >= hudInterval) {
      hudAccum = 0;
      pushHudSnapshot();
    }
  });

  // Emit initial HUD snapshot immediately
  pushHudSnapshot();

  return {
    switchWeaponSlot,
    toggleHolster,
    toggleCrouch,
    toggleScope,
    triggerJump,
    startReload,
    useMedkit,
    activateSkill,
    pickupNearbyLoot,
    setMobileMove: (x, y) => {
      if (inputPaused) {
        mobileMoveX = 0;
        mobileMoveY = 0;
        return;
      }
      mobileMoveX = x;
      mobileMoveY = y;
    },
    setMobileFiring: (f) => {
      mobileFiring = inputPaused ? false : f;
    },
    setMobileControlsEnabled: (enabled) => {
      mobileControlsActive = enabled;
      if (enabled && document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      mouseDownLeft = false;
      fallbackDragging = false;
      mobileFiring = false;
      mobileMoveX = 0;
      mobileMoveY = 0;
    },
    setInputPaused: (paused) => {
      inputPaused = paused;
      if (paused) {
        clearActiveInputs();
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
      }
    },
    toggleMobileSprint: () => {
      mobileSprinting = !mobileSprinting;
    },
    applyLookDelta,
    sendQuickPing,
    requestPointerLock: () => {
      if (!matchEnded && !inputPaused) renderer.domElement.requestPointerLock?.();
    },
    exitPointerLock: () => {
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
    },
    dispose: () => {
      disposed = true;
      if (orientationTimer !== null) {
        window.clearTimeout(orientationTimer);
        orientationTimer = null;
      }
      loop.stop();
      audioManager.stopWalking();
      for (const unsub of netUnsubs) unsub();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', onResize);
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      playerRig.dispose();
      for (const mate of remoteTeammates.values()) {
        mate.rig.dispose();
        (mate.label.material as THREE.SpriteMaterial).map?.dispose();
        (mate.label.material as THREE.SpriteMaterial).dispose();
      }
      remoteTeammates.clear();
      pingBeaconMesh.geometry.dispose();
      pingBeaconMat.dispose();
      zoneWall.geometry.dispose();
      (zoneWall.material as THREE.Material).dispose();
      for (const tr of tracers) {
        scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
      }
      tracers.length = 0;
      for (const imp of impacts) {
        scene.remove(imp.mesh);
        (imp.mesh.material as THREE.Material).dispose();
      }
      impacts.length = 0;
      for (const b of bots) {
        b.rig.dispose();
        (b.label.material as THREE.SpriteMaterial).map?.dispose();
        (b.label.material as THREE.SpriteMaterial).dispose();
      }
      impactGeo.dispose();
      world?.dispose();
      envTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
