import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Crown,
  Gamepad2,
  Link2,
  LogOut,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  Play,
  Send,
  Settings,
  Shield,
  User,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  CHARACTERS,
  CHARACTER_ORDER,
  CharacterId,
  DINAJPUR_POIS,
  QUALITY_NAMES,
  QualityPreset,
  WeaponId,
  getPoiById,
} from '../game/gameData';
import { createCharacterRig, CharacterRigHandle } from '../game/characterMesh';
import {
  applyStudioEnvironment,
  createStudioRenderer,
  detectSoftwareWebGL,
  startPacedRenderLoop,
} from '../game/webglUtils';
import {
  RoomPlayerInfo,
  RoomSnapshot,
  TeamMode,
  getPendingInviteRoomCode,
  networkClient,
} from '../game/networkClient';
import { audioManager } from '../game/audioManager';
import { assetLibrary } from '../game/assetLibrary';
import { MinimapCanvas } from './MinimapCanvas';
import { AssetStreamingBar } from './AssetStreamingBar';
import { SettingsModal } from './SettingsModal';
import { GlobalChatWidget, useGlobalChatState } from './GlobalChatWidget';
import { PlayerProfile } from '../game/playerProfileService';

type DrawerId = '' | 'hero' | 'drop' | 'room';
type LobbyModeSelection = 'solo' | TeamMode;

interface LobbyViewProps {
  selectedCharacterId: CharacterId;
  selectedPoiId: string;
  quality: QualityPreset;
  forceMobileHud: boolean;
  playerProfile?: PlayerProfile | null;
  onSelectCharacter: (id: CharacterId) => void;
  onSelectPoi: (id: string) => void;
  onCycleQuality: () => void;
  onToggleTouchHud: () => void;
  onStartMatch: () => void;
  onOpenProfile?: () => void;
}

interface StageActorSlot {
  key: string;
  charId: CharacterId;
  name: string;
  color: string;
  slot: number;
  isHost: boolean;
  ready: boolean;
  isMe: boolean;
}

interface ActiveStageRig {
  key: string;
  charId: CharacterId;
  labelSig: string;
  rig: CharacterRigHandle;
  wrapper: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
  labelSprite: THREE.Sprite;
  targetPos: THREE.Vector3;
  targetYaw: number;
}

interface EmptySlotPad {
  mesh: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
}

const SLOT_WEAPONS: WeaponId[] = ['ar47', 'ump', 'm1887', 'awm'];

// Tactical formation offsets in pedestalPivot local space.
// Note: pedestalPivot faces camera at yaw = Math.PI, so local -Z is closer to camera, +X is viewer-left.
function getFormationPose(
  totalSlots: number,
  index: number
): { x: number; z: number; yaw: number } {
  if (totalSlots <= 1) {
    return { x: 0, z: 0, yaw: 0 };
  }
  if (totalSlots === 2) {
    return index === 0
      ? { x: 0.56, z: 0.04, yaw: -0.1 }
      : { x: -0.56, z: 0.04, yaw: 0.1 };
  }
  if (totalSlots === 3) {
    if (index === 0) return { x: 0, z: -0.2, yaw: 0 };
    if (index === 1) return { x: 0.96, z: 0.24, yaw: -0.15 };
    return { x: -0.96, z: 0.24, yaw: 0.15 };
  }
  // 4-player Squad V-formation
  if (index === 0) return { x: 0.44, z: -0.18, yaw: -0.06 };
  if (index === 1) return { x: -0.44, z: -0.18, yaw: 0.06 };
  if (index === 2) return { x: 1.28, z: 0.3, yaw: -0.18 };
  return { x: -1.28, z: 0.3, yaw: 0.18 };
}

function getCameraGoalForCount(count: number): { y: number; z: number; lookY: number } {
  if (count <= 1) return { y: 1.26, z: 3.12, lookY: 0.96 };
  if (count === 2) return { y: 1.34, z: 3.92, lookY: 0.98 };
  if (count === 3) return { y: 1.42, z: 4.65, lookY: 1.0 };
  return { y: 1.5, z: 5.35, lookY: 1.02 };
}

function createLobbyNameplateSprite(actor: StageActorSlot): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 84;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Sleek dark obsidian tag with squad-color accent bar
  ctx.fillStyle = 'rgba(8, 13, 24, 0.86)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 356, 56, 12);
  ctx.fill();

  ctx.strokeStyle = actor.isMe ? '#fbbf24' : actor.color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(14, 14, 356, 56, 12);
  ctx.stroke();

  // Slot number badge
  ctx.fillStyle = actor.color;
  ctx.beginPath();
  ctx.roundRect(24, 24, 34, 36, 7);
  ctx.fill();
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillStyle = '#070b14';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(actor.slot), 41, 43);

  // Player name
  const displayName = actor.name.length > 13 ? `${actor.name.slice(0, 12)}…` : actor.name;
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.fillText(displayName, 70, 43);

  // Status glyph on right (Host crown / Ready check / Waiting)
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.textAlign = 'right';
  if (actor.isHost) {
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('★ HOST', 354, 43);
  } else if (actor.ready) {
    ctx.fillStyle = '#34d399';
    ctx.fillText('✓ READY', 354, 43);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('WAIT', 354, 43);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.36, 0.3, 1);
  sprite.position.set(0, 2.04, 0);
  sprite.renderOrder = 10;
  return sprite;
}

function createStageDeckTexture(maxAnisotropy: number, lowRam = false): THREE.CanvasTexture {
  const size = lowRam ? 256 : 512;
  const scale = size / 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const cx = 256;
  const cy = 256;
  const grad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 250);
  grad.addColorStop(0, '#1e2942');
  grad.addColorStop(0.65, '#131b2e');
  grad.addColorStop(1, '#0c1220');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concentric tactical radar rings
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.2)';
  ctx.lineWidth = 2;
  for (const r of [72, 140, 206, 242]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Radial compass spokes
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
    ctx.lineTo(cx + Math.cos(a) * 242, cy + Math.sin(a) * 242);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function buildDinajpurHeritageArch(
  brickMat: THREE.Material,
  trimMat: THREE.Material,
  darkMat: THREE.Material,
  lanternMat: THREE.Material
): THREE.Group {
  const arch = new THREE.Group();

  // Left & Right stepped heritage columns
  for (const sx of [-1.25, 1.25]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.62), trimMat);
    plinth.position.set(sx, 0.17, 0);
    arch.add(plinth);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.46, 3.25, 0.46), brickMat);
    shaft.position.set(sx, 1.92, 0);
    arch.add(shaft);

    const band = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.54), trimMat);
    band.position.set(sx, 2.35, 0);
    arch.add(band);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.22, 0.64), trimMat);
    cap.position.set(sx, 3.62, 0);
    arch.add(cap);
  }

  // Corbeled heritage cornice beam spanning the arch
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.34, 0.58), brickMat);
  lintel.position.set(0, 3.88, 0);
  arch.add(lintel);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.16, 0.68), trimMat);
  crown.position.set(0, 4.12, 0);
  arch.add(crown);

  // Recessed terracotta arch spandrel panels
  for (const sx of [-0.72, 0.72]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.34), trimMat);
    bracket.position.set(sx, 3.48, 0);
    arch.add(bracket);
  }

  // Hanging warm tactical brass lantern in center of arch
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 6), darkMat);
  chain.position.set(0, 3.45, 0);
  arch.add(chain);

  const lanternCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), lanternMat);
  lanternCore.position.set(0, 3.12, 0);
  arch.add(lanternCore);

  return arch;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  selectedCharacterId,
  selectedPoiId,
  quality,
  forceMobileHud,
  playerProfile,
  onSelectCharacter,
  onSelectPoi,
  onCycleQuality,
  onToggleTouchHud,
  onStartMatch,
  onOpenProfile,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);
  const pedestalYawRef = useRef(Math.PI - 0.16);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Live 3D Squad Stage refs (updated without tearing down WebGL canvas!)
  const stageApiRef = useRef<{
    syncStage: (actors: StageActorSlot[], maxSlots: number) => void;
  } | null>(null);

  const [activeDrawer, setActiveDrawer] = useState<DrawerId>('');
  const [selectedMode, setSelectedMode] = useState<TeamMode>(() =>
    networkClient.snapshot.inRoom ? networkClient.snapshot.mode : 'duo'
  );
  const [playerName, setPlayerName] = useState(
    playerProfile?.displayName || networkClient.playerName
  );
  useEffect(() => {
    if (playerProfile?.displayName) {
      setPlayerName(playerProfile.displayName);
      networkClient.setPlayerName(playerProfile.displayName);
    }
  }, [playerProfile?.displayName]);
  const [roomCodeInput, setRoomCodeInput] = useState(networkClient.snapshot.roomCode);
  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [muted, setMuted] = useState(audioManager.isMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [globalChatOpen, setGlobalChatOpen] = useState(false);
  const globalChatSnap = useGlobalChatState();
  const copiedCodeTimerRef = useRef<number | null>(null);
  const copiedLinkTimerRef = useRef<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 380
  );
  const [roomSnap, setRoomSnap] = useState<RoomSnapshot>(networkClient.snapshot);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onResizeVw = () => setViewportWidth(window.innerWidth);
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (settingsOpen) setSettingsOpen(false);
      else if (globalChatOpen) setGlobalChatOpen(false);
      else if (activeDrawer) setActiveDrawer('');
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('resize', onResizeVw);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('resize', onResizeVw);
      window.removeEventListener('keydown', onEsc);
    };
  }, [settingsOpen, globalChatOpen, activeDrawer]);

  useEffect(() => {
    return () => {
      if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        await orient?.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if unsupported
    }
  };

  useEffect(() => {
    const unsubRoom = networkClient.subscribe((snap) => {
      setRoomSnap(snap);
      if (snap.roomCode) setRoomCodeInput(snap.roomCode);
      if (snap.inRoom) setSelectedMode(snap.mode);
    });
    return () => {
      unsubRoom();
    };
  }, []);

  // Auto-join if user opened an invite link (?room=DINA-XXXX)
  useEffect(() => {
    const inviteCode = getPendingInviteRoomCode();
    if (inviteCode && !networkClient.snapshot.inRoom) {
      setRoomCodeInput(inviteCode);
      setActiveDrawer('room');
      networkClient.joinCustomRoom(inviteCode, networkClient.playerName, selectedCharacterId, selectedPoiId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomSnap.chat.length]);

  // Build canonical ordered list of 3D heroes to display on the Lobby stage
  const buildStageActors = (
    snap: RoomSnapshot,
    localChar: CharacterId,
    localName: string
  ): { actors: StageActorSlot[]; maxSlots: number } => {
    if (snap.inRoom && snap.players.length > 0) {
      const sorted = [...snap.players].sort((a: RoomPlayerInfo, b: RoomPlayerInfo) => a.slot - b.slot);
      const actors: StageActorSlot[] = sorted.map((p) => {
        const isMe = p.id === snap.myPeerId;
        return {
          key: `peer_${p.id}`,
          charId: isMe ? localChar : p.char_id,
          name: isMe ? localName || p.name : p.name,
          color: p.color || '#38d984',
          slot: p.slot,
          isHost: p.is_host,
          ready: p.ready,
          isMe,
        };
      });
      return { actors, maxSlots: snap.maxPlayers };
    }
    return {
      actors: [
        {
          key: 'solo_local',
          charId: localChar,
          name: localName || 'Survivor',
          color: '#fbbf24',
          slot: 1,
          isHost: true,
          ready: true,
          isMe: true,
        },
      ],
      maxSlots: 1,
    };
  };

  // Sync live 3D teammate models whenever players join, leave, change hero, or toggle Ready!
  useEffect(() => {
    const { actors, maxSlots } = buildStageActors(roomSnap, selectedCharacterId, playerName);
    stageApiRef.current?.syncStage(actors, maxSlots);
  }, [roomSnap, selectedCharacterId, playerName]);

  // Mount Three.js 3D Tactical Heritage Lobby Stage once per quality level
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const renderer = createStudioRenderer(container, quality, isSoftwareGl);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b101e);
    scene.fog = new THREE.FogExp2(0x0b101e, 0.055);
    const envTex = applyStudioEnvironment(renderer, scene, quality);

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.1,
      65
    );
    camera.position.set(0, 1.26, 3.12);
    const camLookAt = new THREE.Vector3(0, 0.96, 0);
    camera.lookAt(camLookAt);

    // Three-point warm-amber + cool-twilight cinema lighting (boost hemi when PMREM is skipped on Smooth/low-RAM)
    const hemi = new THREE.HemisphereLight(0x9fb8eb, 0x161b2c, envTex ? 0.88 : 1.22);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffe9c8, 1.55);
    keyLight.position.set(3.4, 5.2, 4.2);
    if (!isSoftwareGl && quality > 0) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -3.5;
      keyLight.shadow.camera.right = 3.5;
      keyLight.shadow.camera.top = 3.5;
      keyLight.shadow.camera.bottom = -2.0;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const warmRimLight = new THREE.PointLight(0xff8430, 5.5, 13, 1.5);
    warmRimLight.position.set(-3.0, 2.7, -2.8);
    scene.add(warmRimLight);

    const coolRimLight = new THREE.PointLight(0x3b82f6, 3.8, 13, 1.5);
    coolRimLight.position.set(3.2, 2.4, -2.4);
    scene.add(coolRimLight);

    // Extended dark basalt courtyard ground
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0b101c,
      roughness: 0.82,
      metalness: 0.22,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    scene.add(floor);

    // Background Twin Dinajpur Terracotta Archways (composite heritage structures)
    const brickMat = new THREE.MeshStandardMaterial({
      color: 0x6e3127,
      roughness: 0.86,
      metalness: 0.06,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x9c4e36,
      roughness: 0.72,
      metalness: 0.14,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x1c2233,
      roughness: 0.42,
      metalness: 0.78,
    });
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffc65c });

    const leftArch = buildDinajpurHeritageArch(brickMat, trimMat, darkIronMat, lanternMat);
    leftArch.position.set(-2.6, -0.15, -4.4);
    leftArch.rotation.y = 0.24;
    scene.add(leftArch);

    const rightArch = buildDinajpurHeritageArch(brickMat, trimMat, darkIronMat, lanternMat);
    rightArch.position.set(2.6, -0.15, -4.4);
    rightArch.rotation.y = -0.24;
    scene.add(rightArch);

    // Warm horizon backdrop glow disc behind the squad
    const backdropGlowMat = new THREE.MeshBasicMaterial({
      color: 0xd96b27,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const backdropGlow = new THREE.Mesh(new THREE.CircleGeometry(3.8, 36), backdropGlowMat);
    backdropGlow.position.set(0, 1.5, -5.6);
    scene.add(backdropGlow);

    // Wide Octagonal Tactical Squad Dais (frames 1 to 4 heroes cleanly!)
    const pedestalPivot = new THREE.Group();
    pedestalPivot.position.set(0, 0, 0);
    pedestalPivot.rotation.y = pedestalYawRef.current;
    scene.add(pedestalPivot);

    const deckTex = createStageDeckTexture(
      quality === 0 ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy()),
      quality === 0
    );
    const daisTopMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.42,
      metalness: 0.52,
    });
    const daisSideMat = new THREE.MeshStandardMaterial({
      color: 0x1c253b,
      roughness: 0.35,
      metalness: 0.72,
    });
    const daisCyl = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.38, 0.15, 8), [
      daisSideMat,
      daisTopMat,
      daisSideMat,
    ]);
    daisCyl.position.y = -0.075;
    daisCyl.receiveShadow = true;
    pedestalPivot.add(daisCyl);

    const daisTrimRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.18, 0.025, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    daisTrimRing.rotation.x = Math.PI / 2;
    daisTrimRing.position.y = 0.005;
    pedestalPivot.add(daisTrimRing);

    // Shared geometries for per-hero ground rings & contact shadows
    const slotRingGeo = new THREE.RingGeometry(0.36, 0.43, 32);
    slotRingGeo.rotateX(-Math.PI / 2);
    const contactShadowGeo = new THREE.CircleGeometry(0.42, 24);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      color: 0x03060d,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });

    // Empty-slot holographic invite pads (up to 3 empty pads for Duo/Squad preview!)
    const emptyPads: EmptySlotPad[] = [];
    const emptyRingGeo = new THREE.RingGeometry(0.32, 0.37, 28);
    emptyRingGeo.rotateX(-Math.PI / 2);
    const plusBarGeo = new THREE.PlaneGeometry(0.24, 0.045);
    plusBarGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x38d984,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(emptyRingGeo, rMat);
      ring.position.y = 0.015;
      grp.add(ring);

      const barH = new THREE.Mesh(plusBarGeo, rMat);
      barH.position.y = 0.016;
      grp.add(barH);
      const barV = new THREE.Mesh(plusBarGeo, rMat);
      barV.rotation.y = Math.PI / 2;
      barV.position.y = 0.016;
      grp.add(barV);

      pedestalPivot.add(grp);
      emptyPads.push({ mesh: grp, ringMat: rMat });
    }

    // Dynamic Map of Live 3D Squad Rigs
    const activeRigs = new Map<string, ActiveStageRig>();
    let targetCamGoal = getCameraGoalForCount(1);
    let currentStageSlotCount = 1;
    let currentActorCount = 1;

    assetLibrary.startStreaming();

    const disposeStageRig = (entry: ActiveStageRig) => {
      pedestalPivot.remove(entry.wrapper);
      entry.rig.dispose();
      entry.ringMat.dispose();
      const spMat = entry.labelSprite.material as THREE.SpriteMaterial;
      spMat.map?.dispose();
      spMat.dispose();
    };

    const syncStage = (actors: StageActorSlot[], maxSlots: number) => {
      const effectiveSlots = Math.max(actors.length, maxSlots);
      currentStageSlotCount = effectiveSlots;
      currentActorCount = actors.length;
      targetCamGoal = getCameraGoalForCount(effectiveSlots);

      const nextKeys = new Set(actors.map((a) => a.key));
      // Remove players who left the room
      for (const [k, entry] of activeRigs.entries()) {
        if (!nextKeys.has(k)) {
          disposeStageRig(entry);
          activeRigs.delete(k);
        }
      }

      // Add or update every active player on the 3D stage
      actors.forEach((actor, idx) => {
        const pose = getFormationPose(effectiveSlots, idx);
        const labelSig = `${actor.slot}|${actor.name}|${actor.color}|${actor.isHost}|${actor.ready}|${actor.isMe}`;
        let entry = activeRigs.get(actor.key);

        if (!entry) {
          const wrapper = new THREE.Group();
          wrapper.position.set(pose.x, 0, pose.z);
          wrapper.rotation.y = pose.yaw;

          const rig = createCharacterRig(actor.charId, true, !isSoftwareGl && quality > 0);
          rig.setWeapon(SLOT_WEAPONS[(actor.slot - 1) % SLOT_WEAPONS.length], true);
          wrapper.add(rig.root);

          const ringMat = new THREE.MeshBasicMaterial({
            color: actor.color,
            transparent: true,
            opacity: 0.78,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          const ringMesh = new THREE.Mesh(slotRingGeo, ringMat);
          ringMesh.position.y = 0.018;
          wrapper.add(ringMesh);

          const shadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
          shadowMesh.position.y = 0.012;
          wrapper.add(shadowMesh);

          const labelSprite = createLobbyNameplateSprite(actor);
          labelSprite.visible = effectiveSlots > 1;
          wrapper.add(labelSprite);

          pedestalPivot.add(wrapper);
          entry = {
            key: actor.key,
            charId: actor.charId,
            labelSig,
            rig,
            wrapper,
            ringMesh,
            ringMat,
            shadowMesh,
            labelSprite,
            targetPos: new THREE.Vector3(pose.x, 0, pose.z),
            targetYaw: pose.yaw,
          };
          activeRigs.set(actor.key, entry);
        } else {
          if (entry.charId !== actor.charId) {
            entry.charId = actor.charId;
            entry.rig.setCharacter(actor.charId);
          }
          entry.ringMat.color.set(actor.color);
          entry.targetPos.set(pose.x, 0, pose.z);
          entry.targetYaw = pose.yaw;
          entry.labelSprite.visible = effectiveSlots > 1;
          if (entry.labelSig !== labelSig) {
            entry.labelSig = labelSig;
            entry.wrapper.remove(entry.labelSprite);
            const oldMat = entry.labelSprite.material as THREE.SpriteMaterial;
            oldMat.map?.dispose();
            oldMat.dispose();
            const nextSprite = createLobbyNameplateSprite(actor);
            nextSprite.visible = effectiveSlots > 1;
            entry.labelSprite = nextSprite;
            entry.wrapper.add(nextSprite);
          }
        }
      });

      // Position empty invite pads for open Duo/Squad slots
      for (let i = 0; i < emptyPads.length; i++) {
        const pad = emptyPads[i];
        const slotIdx = actors.length + i;
        if (effectiveSlots > 1 && slotIdx < effectiveSlots) {
          const pose = getFormationPose(effectiveSlots, slotIdx);
          pad.mesh.position.set(pose.x, 0, pose.z);
          pad.mesh.visible = true;
        } else {
          pad.mesh.visible = false;
        }
      }

      // Snap rotation softly toward front-facing when entering multi-player mode
      if (effectiveSlots > 1 && !draggingRef.current) {
        pedestalYawRef.current = Math.PI;
      }
    };

    stageApiRef.current = { syncStage };

    // Initial stage population right away
    const initData = buildStageActors(networkClient.snapshot, selectedCharacterId, playerName);
    syncStage(initData.actors, initData.maxSlots);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    const loop = startPacedRenderLoop(renderer, isSoftwareGl, () => {
      const dt = Math.min(clock.getDelta(), 0.1);

      if (!draggingRef.current) {
        if (currentStageSlotCount <= 1 && currentActorCount <= 1) {
          // Solo showcase: slow heroic turntable drift
          pedestalYawRef.current += dt * 0.28;
        } else {
          // Duo / Squad: smoothly align squad face-on toward camera while allowing manual drag
          const shortest =
            ((Math.PI - pedestalYawRef.current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          pedestalYawRef.current += shortest * (1 - Math.exp(-3.8 * dt));
        }
      }
      pedestalPivot.rotation.y = pedestalYawRef.current;

      // Smoothly frame 1, 2, 3, or 4 squad members with exponential damping
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamGoal.y, 5.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamGoal.z, 5.2, dt);
      camLookAt.y = THREE.MathUtils.damp(camLookAt.y, targetCamGoal.lookY, 5.2, dt);
      camera.lookAt(camLookAt);

      // Update every active 3D teammate rig & smoothly glide to formation slots
      const moveAlpha = 1 - Math.exp(-7.5 * dt);
      for (const entry of activeRigs.values()) {
        entry.wrapper.position.lerp(entry.targetPos, moveAlpha);
        entry.wrapper.rotation.y = THREE.MathUtils.lerp(
          entry.wrapper.rotation.y,
          entry.targetYaw,
          moveAlpha
        );
        entry.rig.update(dt, 0, true, false, false, true);
      }

      renderer.render(scene, camera);
    });

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    let orientationTimer: number | null = null;
    const handleOrientation = () => {
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      orientationTimer = window.setTimeout(() => {
        orientationTimer = null;
        handleResize();
      }, 120);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientation);
    window.visualViewport?.addEventListener('resize', handleResize);

    return () => {
      if (orientationTimer !== null) window.clearTimeout(orientationTimer);
      loop.stop();
      stageApiRef.current = null;
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientation);
      window.visualViewport?.removeEventListener('resize', handleResize);
      for (const entry of activeRigs.values()) {
        disposeStageRig(entry);
      }
      activeRigs.clear();
      for (const pad of emptyPads) {
        pad.ringMat.dispose();
      }
      slotRingGeo.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      emptyRingGeo.dispose();
      plusBarGeo.dispose();
      floor.geometry.dispose();
      backdropGlow.geometry.dispose();
      daisCyl.geometry.dispose();
      daisTrimRing.geometry.dispose();
      (daisTrimRing.material as THREE.Material).dispose();
      for (const arch of [leftArch, rightArch]) {
        arch.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.geometry) {
            mesh.geometry.dispose();
          }
        });
      }
      deckTex.dispose();
      daisTopMat.dispose();
      daisSideMat.dispose();
      floorMat.dispose();
      brickMat.dispose();
      trimMat.dispose();
      darkIronMat.dispose();
      lanternMat.dispose();
      backdropGlowMat.dispose();
      envTex?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  const selectedChar = CHARACTERS[selectedCharacterId];
  const selectedPoi = getPoiById(selectedPoiId);
  const activeLobbyMode: LobbyModeSelection = roomSnap.inRoom ? roomSnap.mode : 'solo';
  const myPlayer = roomSnap.players.find((p) => p.id === roomSnap.myPeerId);
  const amIHost = !roomSnap.inRoom || roomSnap.myPeerId === roomSnap.hostPeerId;
  const readyCount = roomSnap.players.filter((p) => p.ready || p.is_host).length;

  const toggleDrawer = (id: DrawerId) => {
    audioManager.unlock();
    setActiveDrawer((prev) => (prev === id ? '' : id));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    pedestalYawRef.current += dx * 0.01;
  };
  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  // Instant Duo / Squad entry: clicking DUO or SQUAD immediately activates a live room!
  const handleModeTabClick = (mode: LobbyModeSelection) => {
    audioManager.unlock();
    if (mode === 'solo') {
      if (roomSnap.inRoom) networkClient.leaveRoom();
      return;
    }
    setSelectedMode(mode);
    if (roomSnap.inRoom) {
      if (amIHost && roomSnap.mode !== mode) {
        networkClient.setRoomMode(mode);
      }
      setActiveDrawer('room');
    } else {
      // Immediately create a live Duo or Squad room so the 3D squad stage activates right away!
      networkClient.createCustomRoom(playerName, selectedCharacterId, selectedPoiId, mode);
      setActiveDrawer('room');
    }
  };

  const handleStartClick = () => {
    audioManager.unlock();
    networkClient.setPlayerName(playerName);
    if (roomSnap.inRoom) {
      if (amIHost) {
        networkClient.requestStartOnlineMatch(selectedPoiId);
      } else {
        networkClient.toggleReady();
      }
    } else {
      onStartMatch();
    }
  };

  const handleCopyCode = () => {
    if (!roomSnap.roomCode) return;
    navigator.clipboard?.writeText(roomSnap.roomCode).catch(() => {});
    setCopiedCode(true);
    if (copiedCodeTimerRef.current !== null) window.clearTimeout(copiedCodeTimerRef.current);
    copiedCodeTimerRef.current = window.setTimeout(() => {
      copiedCodeTimerRef.current = null;
      setCopiedCode(false);
    }, 1800);
  };

  const handleCopyInviteLink = () => {
    const url = networkClient.getInviteUrl();
    if (!url) return;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
    copiedLinkTimerRef.current = window.setTimeout(() => {
      copiedLinkTimerRef.current = null;
      setCopiedLink(false);
    }, 2000);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    networkClient.sendChat(chatInput);
    setChatInput('');
  };

  const slotCount = roomSnap.inRoom ? roomSnap.maxPlayers : selectedMode === 'duo' ? 2 : 4;
  const startLabel = !roomSnap.inRoom
    ? 'START MATCH'
    : amIHost
    ? `START ${roomSnap.mode === 'duo' ? 'DUO' : 'SQUAD'} (${roomSnap.players.length}/${roomSnap.maxPlayers})`
    : myPlayer?.ready
    ? 'প্রস্তুত ✓ (বাতিল)'
    : 'প্রস্তুত হোন (READY)';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b101e] safe-mobile-pad">
      {/* Unobstructed 3D Heritage Tactical Squad Stage */}
      <div
        ref={mountRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="absolute inset-0 cursor-grab active:cursor-grabbing touch-none"
      />

      {/* Subtle Cinema Top/Bottom Framing Gradients (no blur, zero WebGL stall) */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-24 z-10"
        style={{ background: 'linear-gradient(to bottom, rgba(7,11,20,0.78), rgba(7,11,20,0))' }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 z-10"
        style={{ background: 'linear-gradient(to top, rgba(7,11,20,0.82), rgba(7,11,20,0))' }}
      />

      {/* 1. Clean Minimalist Tactical Top Bar */}
      <header className="pointer-events-auto absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="truncate text-sm sm:text-xl font-black tracking-wider text-amber-300">
            বাংলা ব্যাটল
          </h1>
          <span className="hidden md:inline text-xs font-medium text-slate-300/75 whitespace-nowrap">
            BANGLA BATTLE · দিনাজপুর 3D ব্যাটল রয়্যাল · {activeLobbyMode === 'solo' ? 'সোলো' : activeLobbyMode === 'duo' ? 'ডুও ২-জন' : 'স্কোয়াড ৪-জন'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {playerProfile && onOpenProfile && (
            <button
              type="button"
              onClick={onOpenProfile}
              title="আমার প্রোফাইল ও ম্যাচ হিস্ট্রি"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-[#101c2c]/95 hover:bg-emerald-700/80 h-8 px-2.5 text-[11px] sm:text-xs font-bold text-emerald-200 hover:text-white transition max-w-[130px] sm:max-w-[175px]"
            >
              <User className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
              <span className="truncate">{playerProfile.displayName}</span>
              <span className="hidden md:inline text-[10px] text-amber-300 font-black">
                · {playerProfile.totalMatches}M
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              audioManager.unlock();
              setGlobalChatOpen((v) => !v);
            }}
            title="সবাইর চ্যাট (Chat)"
            className={`relative flex items-center gap-1 rounded-lg border h-8 px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold transition whitespace-nowrap ${
              globalChatOpen
                ? 'border-amber-300 bg-amber-500 text-[#090d16]'
                : 'border-sky-400/55 bg-[#101b30]/95 hover:bg-[#192b4a] text-sky-200 hover:text-white'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>চ্যাট</span>
            {!globalChatOpen && globalChatSnap.unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-[9px] font-black text-white flex items-center justify-center shadow">
                {globalChatSnap.unreadCount > 9 ? '9+' : globalChatSnap.unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !muted;
              audioManager.setMuted(next);
              setMuted(next);
            }}
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
            className="flex items-center justify-center rounded-lg border border-slate-700/90 bg-[#10182b]/92 hover:bg-[#1a2642] h-8 w-8 text-white transition"
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5 text-rose-400" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-amber-300" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Fullscreen Mode"
            className="flex items-center justify-center rounded-lg border border-slate-700/90 bg-[#10182b]/92 hover:bg-[#1a2642] h-8 w-8 text-sky-300 transition"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              audioManager.unlock();
              setSettingsOpen(true);
            }}
            title="ডেস্কটপ ও মোবাইল সেটিংস"
            className="flex items-center gap-1.5 rounded-lg border border-amber-400/55 bg-[#1b1f2e]/95 hover:bg-amber-600/90 h-8 px-2.5 text-[11px] sm:text-xs font-bold text-amber-200 hover:text-white transition whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">সেটিংস</span>
          </button>

          <button
            type="button"
            onClick={onCycleQuality}
            className="hidden sm:flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#10182b]/92 hover:bg-[#1a2642] h-8 px-2.5 text-[11px] sm:text-xs font-semibold text-sky-200 transition whitespace-nowrap"
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>{QUALITY_NAMES[quality]}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTouchHud}
            className="flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#10182b]/92 hover:bg-[#1a2642] h-8 px-2.5 text-[11px] sm:text-xs font-semibold text-emerald-300 transition whitespace-nowrap"
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{forceMobileHud ? 'Touch: ON' : 'PC Mode'}</span>
            <span className="sm:hidden">{forceMobileHud ? 'TOUCH' : 'PC'}</span>
          </button>
        </div>
      </header>

      {/* 2. Slim Left Command Rail */}
      <nav className="pointer-events-auto absolute top-14 sm:top-16 left-3 sm:left-5 z-20 flex flex-col gap-2 w-44 sm:w-52">
        <button
          type="button"
          onClick={() => toggleDrawer('hero')}
          className={`flex items-center justify-between gap-2 h-10 px-3 rounded-lg border text-left text-xs font-bold transition ${
            activeDrawer === 'hero'
              ? 'border-amber-400 bg-[#1c263e] text-white'
              : 'border-slate-700/80 bg-[#0d1424]/88 hover:bg-[#17223a] text-slate-100'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <User className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="truncate">{selectedChar.shortName}</span>
          </span>
          <span className="text-[10px] font-semibold text-slate-400">হিরো</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('drop')}
          className={`flex items-center justify-between gap-2 h-10 px-3 rounded-lg border text-left text-xs font-bold transition ${
            activeDrawer === 'drop'
              ? 'border-sky-400 bg-[#1c263e] text-white'
              : 'border-slate-700/80 bg-[#0d1424]/88 hover:bg-[#17223a] text-slate-100'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="truncate">{selectedPoi.name}</span>
          </span>
          <span className="text-[10px] font-semibold text-slate-400">ম্যাপ</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('room')}
          className={`flex items-center justify-between gap-2 h-10 px-3 rounded-lg border text-left text-xs font-bold transition ${
            activeDrawer === 'room' || roomSnap.inRoom
              ? 'border-emerald-400/80 bg-[#102620]/94 text-white'
              : 'border-slate-700/80 bg-[#0d1424]/88 hover:bg-[#17223a] text-slate-100'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">
              {roomSnap.inRoom
                ? `${roomSnap.mode === 'duo' ? 'DUO' : 'SQUAD'} · ${roomSnap.roomCode}`
                : 'DUO / SQUAD টিম'}
            </span>
          </span>
          {roomSnap.inRoom && (
            <span className="text-[11px] font-extrabold text-emerald-300 tabular-nums shrink-0">
              {roomSnap.players.length}/{roomSnap.maxPlayers}
            </span>
          )}
        </button>

        {/* Compact Live Teammate Roster Strip on Stage when in a room */}
        {roomSnap.inRoom && activeDrawer === '' && (
          <div className="rounded-xl border border-emerald-500/35 bg-[#0b1322]/90 p-2.5 shadow-xl">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300 mb-2">
              <span>{roomSnap.mode === 'duo' ? 'DUO লবি (২ জন)' : 'SQUAD লবি (৪ জন)'}</span>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="flex items-center gap-1 rounded bg-emerald-600 hover:bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white transition"
              >
                <Link2 className="w-3 h-3" />
                <span>{copiedLink ? 'কপিড!' : 'ইনভাইট'}</span>
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {Array.from({ length: roomSnap.maxPlayers }).map((_, idx) => {
                const slotNum = idx + 1;
                const p = roomSnap.players.find((pl) => pl.slot === slotNum);
                if (!p) {
                  return (
                    <button
                      key={slotNum}
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="flex items-center gap-1.5 rounded-md border border-dashed border-slate-700 bg-[#10182b]/80 hover:border-emerald-400/60 px-2 py-1 text-[11px] text-slate-400 transition"
                    >
                      <UserPlus className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="truncate">স্লট {slotNum} — বন্ধু ইনভাইট</span>
                    </button>
                  );
                }
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-md bg-[#141f35] px-2 py-1 text-[11px]"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        style={{ backgroundColor: p.color }}
                        className="w-4 h-4 rounded text-[10px] font-extrabold text-[#070b14] flex items-center justify-center shrink-0"
                      >
                        {p.slot}
                      </span>
                      <span className="truncate font-semibold text-white">{p.name}</span>
                    </span>
                    {p.is_host ? (
                      <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : p.ready ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <span className="text-[10px] text-slate-400">WAIT</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Backdrop to close active drawer */}
      {activeDrawer !== '' && (
        <div onClick={() => setActiveDrawer('')} className="absolute inset-0 z-20 bg-black/30" />
      )}

      {/* Drawer A: HERO SELECTOR */}
      {activeDrawer === 'hero' && (
        <div className="pointer-events-auto absolute top-14 sm:top-16 left-3 sm:left-60 z-30 w-[308px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-xl border border-amber-400/50 bg-[#0c1322]/96 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="text-xs font-extrabold tracking-wider text-amber-300 uppercase">
              SELECT HERO · হিরো বাছুন
            </h2>
            <button
              type="button"
              onClick={() => setActiveDrawer('')}
              className="rounded-md bg-slate-800 hover:bg-rose-700 p-1 text-slate-200 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            {CHARACTER_ORDER.map((cid) => {
              const c = CHARACTERS[cid];
              const isSelected = cid === selectedCharacterId;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => {
                    onSelectCharacter(cid);
                    networkClient.syncLobbySelection(cid, selectedPoiId);
                    setActiveDrawer('');
                  }}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-bold transition ${
                    isSelected
                      ? 'border-amber-400 bg-[#1c2842] text-white'
                      : 'border-slate-700/80 bg-[#111a2e] hover:bg-[#192642] text-slate-200'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      style={{ backgroundColor: c.primaryColor }}
                      className="w-3 h-3 rounded-sm shrink-0"
                    />
                    <span className="truncate">{c.shortName}</span>
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400 shrink-0">{c.role}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 border-t border-slate-800 pt-2.5">
            <div className="text-sm font-bold text-white">{selectedChar.name}</div>
            <div className="mt-1 text-xs text-slate-300 leading-relaxed">
              <span className="font-bold text-amber-300">
                {selectedChar.skillName} ({selectedChar.cooldown}s):
              </span>{' '}
              {selectedChar.skillDesc}
            </div>
          </div>
        </div>
      )}

      {/* Drawer B: DROP ZONE & DINAJPUR MAP */}
      {activeDrawer === 'drop' && (
        <div className="pointer-events-auto absolute top-14 sm:top-16 left-3 sm:left-60 z-30 w-[384px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-xl border border-sky-400/50 bg-[#0c1322]/96 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-extrabold tracking-wider text-sky-300 uppercase">
              DROP ZONE · নামার জায়গা বাছুন
            </h2>
            <button
              type="button"
              onClick={() => setActiveDrawer('')}
              className="rounded-md bg-slate-800 hover:bg-rose-700 p-1 text-slate-200 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-xs font-semibold text-amber-300 mb-2">
            {selectedPoi.name} · {selectedPoi.enName} ({selectedPoi.tier})
          </div>

          <div className="flex justify-center mb-2.5">
            <MinimapCanvas
              width={Math.min(340, Math.max(220, viewportWidth - 48))}
              height={140}
              highlightPoiId={selectedPoiId}
              onSelectPoi={(pid) => {
                onSelectPoi(pid);
                networkClient.syncLobbySelection(selectedCharacterId, pid);
              }}
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {DINAJPUR_POIS.map((poi) => {
              const active = poi.id === selectedPoiId;
              return (
                <button
                  key={poi.id}
                  type="button"
                  onClick={() => {
                    onSelectPoi(poi.id);
                    networkClient.syncLobbySelection(selectedCharacterId, poi.id);
                    setActiveDrawer('');
                  }}
                  className={`truncate rounded-md border px-2 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'border-amber-400 bg-[#1f3154] text-amber-200'
                      : 'border-slate-700 bg-[#121c30] hover:bg-[#1a2946] text-slate-200'
                  }`}
                >
                  {poi.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Drawer C: LIVE DUO / SQUAD MULTIPLAYER ROOM */}
      {activeDrawer === 'room' && (
        <div className="pointer-events-auto absolute top-14 sm:top-16 left-3 sm:left-60 z-30 w-[420px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-76px)] overflow-y-auto rounded-xl border border-emerald-400/50 bg-[#0c1322]/96 p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <div>
              <h2 className="text-xs font-extrabold tracking-wider text-emerald-300 uppercase">
                LIVE DUO & SQUAD LOBBY
              </h2>
              <p className="text-[11px] text-slate-400">
                ২ জন (Duo) বা ৪ জন (Squad) জয়েন করলে সবাই একসাথে 3D লবিতে দেখাবে
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawer('')}
              className="rounded-md bg-slate-800 hover:bg-rose-700 p-1 text-slate-200 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Duo / Squad Mode Switcher */}
          <div className="grid grid-cols-2 gap-1.5 mb-2.5 p-1 rounded-lg bg-[#080d18] border border-slate-800">
            <button
              type="button"
              disabled={roomSnap.inRoom && (!amIHost || roomSnap.players.length > 2)}
              onClick={() => {
                setSelectedMode('duo');
                if (roomSnap.inRoom && amIHost) networkClient.setRoomMode('duo');
              }}
              className={`rounded-md py-1.5 text-xs font-bold transition disabled:opacity-45 ${
                (roomSnap.inRoom ? roomSnap.mode : selectedMode) === 'duo'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              DUO (২ জন)
            </button>
            <button
              type="button"
              disabled={roomSnap.inRoom && !amIHost}
              onClick={() => {
                setSelectedMode('squad');
                if (roomSnap.inRoom && amIHost) networkClient.setRoomMode('squad');
              }}
              className={`rounded-md py-1.5 text-xs font-bold transition disabled:opacity-45 ${
                (roomSnap.inRoom ? roomSnap.mode : selectedMode) === 'squad'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              SQUAD (৪ জন)
            </button>
          </div>

          {/* Player Name Input */}
          <div className="flex items-center gap-2 mb-2.5">
            <User className="w-4 h-4 text-sky-300 shrink-0" />
            <input
              type="text"
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                networkClient.setPlayerName(e.target.value);
              }}
              onBlur={() => networkClient.syncLobbySelection(selectedCharacterId, selectedPoiId)}
              placeholder="আপনার নাম লিখুন"
              maxLength={18}
              className="flex-1 rounded-lg border border-slate-700 bg-[#121c30] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-400"
            />
          </div>

          {/* Active Room Header or Create Controls */}
          {!roomSnap.inRoom ? (
            <div className="grid grid-cols-2 gap-2 mb-2.5">
              <button
                type="button"
                disabled={roomSnap.connecting}
                onClick={() =>
                  networkClient.createCustomRoom(playerName, selectedCharacterId, selectedPoiId, selectedMode)
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 py-2 text-xs font-bold text-white"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{selectedMode === 'duo' ? 'Duo রুম বানান' : 'Squad রুম বানান'}</span>
              </button>
              <button
                type="button"
                disabled={roomSnap.connecting}
                onClick={() =>
                  networkClient.quickMatchOnline(playerName, selectedCharacterId, selectedPoiId, selectedMode)
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-violet-400/50 bg-violet-700 hover:bg-violet-600 disabled:opacity-60 py-2 text-xs font-bold text-white"
              >
                <Zap className="w-3.5 h-3.5 text-amber-200" />
                <span>অটো টিম ম্যাচ</span>
              </button>
            </div>
          ) : (
            <div className="mb-2.5 rounded-lg border border-emerald-500/40 bg-[#0d1f1c] p-2.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-emerald-300/80 font-semibold">
                    ROOM CODE · {roomSnap.mode === 'duo' ? 'DUO' : 'SQUAD'}
                  </div>
                  <div className="text-base font-extrabold tracking-widest text-amber-300">
                    {roomSnap.roomCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => networkClient.leaveRoom()}
                  className="flex items-center gap-1 rounded-lg bg-rose-700/90 hover:bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>বের হন</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-[#17253d] hover:bg-[#223557] py-1.5 text-xs font-semibold text-white"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'কোড কপিড!' : 'কোড কপি'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="flex items-center justify-center gap-1.5 rounded-md border border-emerald-400/50 bg-emerald-700 hover:bg-emerald-600 py-1.5 text-xs font-semibold text-white"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-amber-300" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'লিংক কপিড!' : 'ইনভাইট লিংক'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Always-Available Join Friend's Room Code Row */}
          <div className="flex items-center gap-1.5 mb-3">
            <input
              type="text"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="বন্ধুর রুম কোড (যেমন: DINA-7K2P)"
              className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#121c30] px-2.5 py-1.5 text-xs text-white uppercase outline-none focus:border-sky-400"
            />
            <button
              type="button"
              disabled={roomSnap.connecting || !roomCodeInput.trim()}
              onClick={() =>
                networkClient.joinCustomRoom(roomCodeInput, playerName, selectedCharacterId, selectedPoiId)
              }
              className="rounded-lg border border-sky-400/50 bg-sky-700 hover:bg-sky-600 disabled:opacity-50 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap"
            >
              জয়েন করুন
            </button>
          </div>

          {/* Visual 2-Slot (Duo) or 4-Slot (Squad) Team Roster Grid */}
          <div className="mb-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mb-1.5">
              <span>
                টিম রোস্টার ({roomSnap.inRoom ? `${roomSnap.players.length}/${roomSnap.maxPlayers}` : `0/${slotCount}`})
              </span>
              {roomSnap.inRoom && (
                <span className="text-emerald-300">
                  প্রস্তুত: {readyCount}/{roomSnap.players.length}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {Array.from({ length: slotCount }).map((_, idx) => {
                const slotNum = idx + 1;
                const p = roomSnap.players.find((pl) => pl.slot === slotNum);
                if (!p) {
                  return (
                    <button
                      key={slotNum}
                      type="button"
                      disabled={!roomSnap.inRoom}
                      onClick={handleCopyInviteLink}
                      className="flex flex-col items-center justify-center gap-1 h-16 rounded-lg border border-dashed border-slate-700 bg-[#091020] hover:border-emerald-400/60 disabled:opacity-75 text-[11px] text-slate-400 transition"
                    >
                      <UserPlus className="w-4 h-4 text-emerald-400/80" />
                      <span>{roomSnap.inRoom ? `স্লট ${slotNum} · ইনভাইট` : `খালি স্লট ${slotNum}`}</span>
                    </button>
                  );
                }
                const heroName = CHARACTERS[p.char_id]?.shortName ?? 'Hero';
                const isMe = p.id === roomSnap.myPeerId;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between h-16 rounded-lg border p-2 ${
                      isMe ? 'border-amber-400/70 bg-[#18243d]' : 'border-slate-700 bg-[#121c30]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          style={{ backgroundColor: p.color }}
                          className="w-4 h-4 rounded text-[10px] font-extrabold text-[#070b14] flex items-center justify-center shrink-0"
                        >
                          {p.slot}
                        </span>
                        <span className="truncate text-xs font-bold text-white">{p.name}</span>
                      </span>
                      {p.is_host ? (
                        <span className="flex items-center gap-0.5 text-[10px] font-bold text-amber-300 shrink-0">
                          <Crown className="w-3 h-3" /> হোস্ট
                        </span>
                      ) : p.ready ? (
                        <span className="text-[10px] font-bold text-emerald-400 shrink-0">প্রস্তুত ✓</span>
                      ) : (
                        <span className="text-[10px] text-slate-400 shrink-0">অপেক্ষা</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-300">
                      <span className="truncate">{heroName}</span>
                      {isMe && <span className="text-amber-300 font-semibold">(আপনি)</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {roomSnap.inRoom && (
            <div className="mb-3">
              <button
                type="button"
                onClick={handleStartClick}
                className={`w-full flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-extrabold text-white transition ${
                  amIHost
                    ? 'bg-[#eb6915] hover:bg-[#ff7b24] border border-amber-300/60'
                    : myPlayer?.ready
                    ? 'bg-emerald-700 hover:bg-emerald-600 border border-emerald-300/50'
                    : 'bg-sky-700 hover:bg-sky-600 border border-sky-300/50'
                }`}
              >
                {amIHost ? <Play className="w-4 h-4 fill-white" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{startLabel}</span>
              </button>
            </div>
          )}

          {/* Live Squad Lobby Chat */}
          {roomSnap.inRoom && (
            <div className="mb-2.5 rounded-lg border border-slate-800 bg-[#080d18] p-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300 mb-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>টিম চ্যাট (লাইভ)</span>
              </div>
              <div className="h-24 overflow-y-auto space-y-1 pr-1 mb-1.5 text-[11px]">
                {roomSnap.chat.length === 0 ? (
                  <div className="text-slate-500 text-center py-4">
                    টিমমেটদের সাথে কথা বলুন — নামার জায়গা ঠিক করুন!
                  </div>
                ) : (
                  roomSnap.chat.map((m) => (
                    <div key={m.id} className="leading-snug break-words">
                      <span style={{ color: m.senderColor }} className="font-bold">
                        {m.senderName}:{' '}
                      </span>
                      <span className="text-slate-200">{m.text}</span>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleSendChat} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="মেসেজ লিখুন..."
                  maxLength={120}
                  className="flex-1 min-w-0 rounded border border-slate-700 bg-[#121c30] px-2 py-1 text-xs text-white outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="flex items-center justify-center rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-white"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}

          <div
            className={`rounded-md bg-[#080d18] px-2.5 py-2 text-xs leading-snug ${
              roomSnap.isError ? 'text-rose-400' : roomSnap.inRoom ? 'text-emerald-300' : 'text-slate-300'
            }`}
          >
            {roomSnap.statusMessage}
          </div>
        </div>
      )}

      {/* 3. Clean Bottom-Left Hero Identity & Asset Streamer (zero pill clutter) */}
      <div className="pointer-events-none absolute bottom-3.5 left-3.5 sm:left-5 z-20 flex flex-col items-start gap-1.5 max-w-[46vw]">
        <AssetStreamingBar />
        <div className="hidden sm:flex items-center gap-2 text-xs font-bold text-white">
          <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{selectedChar.name}</span>
          <span className="text-slate-400 font-normal">·</span>
          <span className="text-amber-300 font-semibold">{selectedChar.skillName}</span>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400">
          <Crosshair className="w-3 h-3 text-slate-400 shrink-0" />
          <span>ড্র্যাগ করে ঘোরান · {selectedPoi.name} · WASD + Mouse</span>
        </div>
      </div>

      {/* 4. Bottom-Right Mode Selector (SOLO | DUO | SQUAD) & Dominant Launch CTA */}
      <div className="pointer-events-auto absolute bottom-3 right-3 sm:bottom-4 sm:right-5 z-20 flex flex-col items-end gap-2">
        <div className="grid grid-cols-3 gap-1 w-52 sm:w-64 rounded-lg border border-slate-700/90 bg-[#0b1120]/94 p-1 shadow-xl">
          {(['solo', 'duo', 'squad'] as LobbyModeSelection[]).map((m) => {
            const active = activeLobbyMode === m;
            const label = m === 'solo' ? 'SOLO' : m === 'duo' ? 'DUO (২)' : 'SQUAD (৪)';
            return (
              <button
                key={m}
                type="button"
                onClick={() => handleModeTabClick(m)}
                className={`rounded-md py-1.5 text-[10px] sm:text-[11px] font-extrabold tracking-wide transition ${
                  active
                    ? m === 'solo'
                      ? 'bg-[#284b7a] text-white'
                      : 'bg-emerald-700 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-semibold text-slate-300">
          {roomSnap.inRoom
            ? `${roomSnap.mode === 'duo' ? 'DUO' : 'SQUAD'} রুম ${roomSnap.roomCode} · ${roomSnap.players.length}/${roomSnap.maxPlayers} জন`
            : 'Solo রেডি · Duo বা Squad চাপলেই টিম লবি খুলবে'}
        </div>

        <button
          type="button"
          onClick={handleStartClick}
          className={`flex items-center justify-center gap-2 w-52 sm:w-64 h-12 sm:h-14 rounded-xl border text-base sm:text-lg font-black tracking-wider text-white shadow-2xl transition active:scale-[0.98] ${
            roomSnap.inRoom && !amIHost
              ? myPlayer?.ready
                ? 'border-emerald-300/70 bg-emerald-700 hover:bg-emerald-600'
                : 'border-sky-300/70 bg-sky-700 hover:bg-sky-600'
              : 'border-amber-300/80 bg-[#ea580c] hover:bg-[#f97316]'
          }`}
        >
          {roomSnap.inRoom && !amIHost ? (
            <CheckCircle2 className="w-5 h-5" />
          ) : (
            <Play className="w-5 h-5 fill-white" />
          )}
          <span className="truncate">{startLabel}</span>
        </button>
      </div>

      {/* Compact Floating Global Chat */}
      <GlobalChatWidget
        open={globalChatOpen}
        onClose={() => setGlobalChatOpen(false)}
        playerName={playerName}
        placement="lobby"
      />

      {/* Desktop & Mobile Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          mobileControlsEnabled={forceMobileHud}
          onToggleTouchHud={onToggleTouchHud}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};
