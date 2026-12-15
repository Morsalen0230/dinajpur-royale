import * as THREE from 'three';
import {
  DINAJPUR_POIS,
  HALF_EXTENT,
  LootType,
  QualityPreset,
  WeaponId,
  getLootColor,
  getLootLabel,
} from './gameData';
import { TerrainHeightmap } from './terrainHeightmap';
import { assetLibrary, BuildingGlbKey } from './assetLibrary';
import { SpatialMeshCollider } from './worldCollision';
import { buildDinajpurRoadNetwork, RoadNetworkHandle } from './dinajpurRoads';
import { AtmosphereHandle, buildDinajpurAtmosphere } from './dinajpurAtmosphere';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  active?: boolean;
  /** Optional 2D Oriented Bounding Box (OBB) for accurate rotated fences/walls/trucks/containers */
  cx?: number;
  cz?: number;
  halfX?: number;
  halfZ?: number;
  cosR?: number;
  sinR?: number;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export interface WorldLootCrate {
  id: number;
  type: LootType;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  group: THREE.Group;
  spinner: THREE.Object3D;
  crateSlot: THREE.Group;
  hasGlbCrate: boolean;
  hasGlbWeapon: boolean;
  isAirdrop?: boolean;
  falling?: boolean;
  targetY?: number;
  parachute?: THREE.Group;
  beacon?: THREE.Mesh;
}

export interface DinajpurWorldData {
  colliders: ColliderBox[];
  walkableSurfaces: WalkableSurface[];
  meshCollider: SpatialMeshCollider;
  sampleRoadFloor: (x: number, z: number, footY: number, maxStepUp?: number) => number;
  isClearOfBuildings: (wx: number, wz: number, pad?: number) => boolean;
  lootCrates: WorldLootCrate[];
  waterMesh: THREE.Mesh;
  skySprites: THREE.Sprite[];
  spawnLootCrateAt: (x: number, y: number, z: number, type: LootType) => WorldLootCrate;
  spawnSupplyAirdropAt: (x: number, z: number) => WorldLootCrate;
  update: (dt: number, elapsed: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

interface BuildingAnchor {
  archetype: BuildingGlbKey;
  anchorGroup: THREE.Group;
  placeholder: THREE.Group;
  placeholderColliderIdx: number;
  targetMetric: number;
  castShadow: boolean;
  upgraded: boolean;
}

type DecorColMode = 'box' | 'trunk' | 'cylinder' | 'bridge' | 'pole' | 'gate_pillars' | 'none';

interface DecorPlacement {
  x: number;
  y: number;
  z: number;
  rotYRad: number;
  scale: number;
  colMode: DecorColMode;
  colliderAdded: boolean;
}

function getLootWeaponId(type: LootType): WeaponId | null {
  switch (type) {
    case LootType.WEAPON_AR:
      return 'ar47';
    case LootType.WEAPON_SMG:
      return 'ump';
    case LootType.WEAPON_SHOTGUN:
      return 'm1887';
    case LootType.WEAPON_SNIPER:
      return 'awm';
    default:
      return null;
  }
}

function createTextSprite(text: string, colorHex: string, fontSize = 36, scaleX = 16, scaleY = 4.2): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = `700 ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = text.split('\n');
    const lineH = fontSize * 1.25;
    const startY = canvas.height / 2 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, idx) => {
      const y = startY + idx * lineH;
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(10, 14, 24, 0.92)';
      ctx.strokeText(line, canvas.width / 2, y);
      ctx.fillStyle = colorHex;
      ctx.fillText(line, canvas.width / 2, y);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  return sprite;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 1:1 Faithful Port of `src/world/dinajpur_map.gd` using ALL 13 pre-baked GitHub repo 3D models:
 * - `clean_terrain.glb` (exact 820m sculpted Erangel hills + OceanWater)
 * - `clean_clock_tower.glb` (exact 92m Free Fire Peak / Clock Tower fortress + walkable terrace & stairs)
 * - `clean_ff_house.glb`, `clean_motel.glb`, `clean_colorful.glb`, `clean_store.glb`
 * - `clean_dinajpur_decor.glb` (all 31 GPU-instanced trees, palms, bridge, boats, train, crane, tanks, vehicles, houses, cover)
 * - `clean_palm.glb` (legacy single palm batch) + `clean_loot_box.glb` (Free Fire skull loot crate)
 */
export function buildDinajpurWorld(
  scene: THREE.Scene,
  terrain: TerrainHeightmap,
  quality: QualityPreset
): DinajpurWorldData {
  const colliders: ColliderBox[] = [];
  const walkableSurfaces: WalkableSurface[] = [];
  const meshCollider = new SpatialMeshCollider(3.5);
  const lootCrates: WorldLootCrate[] = [];
  const skySprites: THREE.Sprite[] = [];
  const keepouts: Array<{ x: number; z: number; r: number }> = [];
  const buildingAnchors: BuildingAnchor[] = [];
  const decorQueues = new Map<string, DecorPlacement[]>();
  const committedDecorProps = new Set<string>();
  const decorInstancedMeshes: THREE.InstancedMesh[] = [];
  let nextLootId = 1;
  let disposed = false;

  const isClearOfBuildings = (wx: number, wz: number, pad = 2.0): boolean => {
    for (const k of keepouts) {
      if (Math.hypot(wx - k.x, wz - k.z) < k.r + pad) return false;
    }
    return true;
  };

  const addBoxCollider = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    rotYRad = 0
  ): number => {
    const hx = sx * 0.5;
    const hz = sz * 0.5;
    if (Math.abs(rotYRad) > 1e-4) {
      const cosR = Math.cos(rotYRad);
      const sinR = Math.sin(rotYRad);
      const extX = Math.abs(cosR) * hx + Math.abs(sinR) * hz;
      const extZ = Math.abs(sinR) * hx + Math.abs(cosR) * hz;
      colliders.push({
        minX: cx - extX,
        maxX: cx + extX,
        minY: cy - sy * 0.5,
        maxY: cy + sy * 0.5,
        minZ: cz - extZ,
        maxZ: cz + extZ,
        active: true,
        cx,
        cz,
        halfX: hx,
        halfZ: hz,
        cosR,
        sinR,
      });
    } else {
      colliders.push({
        minX: cx - hx,
        maxX: cx + hx,
        minY: cy - sy * 0.5,
        maxY: cy + sy * 0.5,
        minZ: cz - hz,
        maxZ: cz + hz,
        active: true,
      });
    }
    return colliders.length - 1;
  };

  const addWalkableSurface = (cx: number, cz: number, sx: number, sz: number, topY: number) => {
    walkableSurfaces.push({
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      topY,
    });
  };

  // Snap all 9 Dinajpur POIs to dry land exactly like `dinajpur_map.gd::_snap_dinajpur_pois_to_dry_land`
  const snappedPois = new Map<string, { x: number; y: number; z: number }>();
  for (const poi of DINAJPUR_POIS) {
    snappedPois.set(poi.id, terrain.findDryLandPos(poi.x, poi.z, 0));
  }
  const getPoiPos = (id: string) => snappedPois.get(id) ?? terrain.findDryLandPos(0, -18, 0);

  // ===========================================================================
  // 1. EXACT REPO 820m SCULPTED TERRAIN (`clean_terrain.glb`) + INSTANT FALLBACK
  // ===========================================================================
  const segs = quality === 0 ? 72 : 108;
  const fallbackTerrainGeo = new THREE.PlaneGeometry(HALF_EXTENT * 2, HALF_EXTENT * 2, segs, segs);
  fallbackTerrainGeo.rotateX(-Math.PI / 2);
  const posAttr = fallbackTerrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);
    const hy = terrain.getGroundHeight(wx, wz);
    posAttr.setY(i, hy);
    if (hy <= terrain.waterLevelY + 0.45) tmpColor.setRGB(0.76, 0.72, 0.52);
    else if (hy < terrain.waterLevelY + 4.0) tmpColor.setRGB(0.36, 0.52, 0.28);
    else tmpColor.setRGB(0.42, 0.54, 0.30);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  fallbackTerrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  fallbackTerrainGeo.computeVertexNormals();

  const fallbackTerrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02,
  });
  const fallbackTerrainMesh = new THREE.Mesh(fallbackTerrainGeo, fallbackTerrainMat);
  fallbackTerrainMesh.receiveShadow = true;
  scene.add(fallbackTerrainMesh);

  // Extended ocean horizon plane (sits 0.08m below clean_terrain OceanWater to avoid z-fighting while covering far horizon)
  const waterGeo = new THREE.PlaneGeometry(1800, 1800);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1a72a8,
    roughness: 0.24,
    metalness: 0.28,
    transparent: true,
    opacity: 0.9,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = terrain.waterLevelY;
  scene.add(waterMesh);

  let repoTerrainNode: THREE.Group | null = null;
  let roadNetwork: RoadNetworkHandle | null = null;
  let atmosphere: AtmosphereHandle | null = null;

  const tryMountRepoTerrain = () => {
    if (repoTerrainNode || !assetLibrary.hasTerrain()) return;
    const tGlb = assetLibrary.cloneTerrainGlb();
    if (!tGlb) return;
    repoTerrainNode = tGlb;
    scene.add(repoTerrainNode);
    fallbackTerrainMesh.visible = false;
    // OceanWater inside clean_terrain.glb now spans 1960m cleanly — hide fallback waterMesh to eliminate double-alpha seam
    waterMesh.visible = false;
    // Snap every 3D highway vertex, roundabout, signboard & lamp directly onto the real rendered clean_terrain.glb mesh!
    roadNetwork?.snapToTerrainMesh(repoTerrainNode);
    atmosphere?.upgradeRepoWater(repoTerrainNode);
  };
  tryMountRepoTerrain();

  // ===========================================================================
  // 2. SHARED ARCHITECTURAL MATERIALS (Plinths, Clock Tower Terrace, Kantajew Shrine)
  // ===========================================================================
  // Procedural stone masonry texture for building foundation plinths (crisp wall-brick scale)
  const createStonePlinthTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#736d63';
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * 32;
        for (let col = -1; col <= 4; col++) {
          const x = col * 64 + off;
          const y = r * rh;
          const v = ((r * 19 + col * 11) & 7) * 3;
          ctx.fillStyle = `rgb(${114 + v},${108 + v},${98 + v})`;
          ctx.fillRect(x + 2, y + 2, 60, rh - 4);
          ctx.fillStyle = 'rgba(255,248,235,0.10)';
          ctx.fillRect(x + 2, y + 2, 60, 2);
          ctx.fillStyle = 'rgba(24,20,16,0.18)';
          ctx.fillRect(x + 2, y + rh - 4, 60, 2);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 2);
    return tex;
  };

  // Fine-grained sandstone cobblestone paving texture for the large 69m Clock Tower plaza
  // (tiled 24x24 so pavers stay realistic ~1.4m flagstones instead of stretched giant squares!)
  const createPlazaPavingTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#8b8375';
      ctx.fillRect(0, 0, 256, 256);
      const rows = 8;
      const cols = 8;
      const rw = 256 / cols;
      const rh = 256 / rows;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (rw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const x = col * rw + off;
          const y = r * rh;
          const h = ((r * 37 + col * 19) & 15) - 7;
          ctx.fillStyle = `rgb(${142 + h},${135 + h},${121 + h})`;
          ctx.fillRect(x + 1.5, y + 1.5, rw - 3, rh - 3);
        }
      }
      // Subtle natural grit speckles so large plazas feel organic, never plastic
      for (let i = 0; i < 1600; i++) {
        const gx = (i * 137) % 256;
        const gy = (i * 251) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(40,35,28,0.08)' : 'rgba(255,248,236,0.06)';
        ctx.fillRect(gx, gy, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    return tex;
  };

  const plinthStoneTex = createStonePlinthTexture();
  const plazaPavingTex = createPlazaPavingTexture();

  const mats = {
    stonePlinth: new THREE.MeshStandardMaterial({
      map: plinthStoneTex,
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.04,
    }),
    ctStone: new THREE.MeshStandardMaterial({
      map: plazaPavingTex,
      color: 0xffffff,
      roughness: 0.90,
      metalness: 0.03,
    }),
    ctStep: new THREE.MeshStandardMaterial({ color: 0x978e7f, roughness: 0.88, metalness: 0.04 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0xb24a2c, roughness: 0.82, metalness: 0.05 }),
    terraTrim: new THREE.MeshStandardMaterial({ color: 0xd8a872, roughness: 0.78, metalness: 0.08 }),
    placeholderWall: new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.85, metalness: 0.04 }),
    placeholderRoof: new THREE.MeshStandardMaterial({ color: 0x3b5875, roughness: 0.72, metalness: 0.15 }),
  };

  const addSolidBox = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    rotYDeg = 0,
    walkable = false,
    solidCollider = false,
    addToMeshCollider = false
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, cy, cz);
    if (rotYDeg !== 0) mesh.rotation.y = THREE.MathUtils.degToRad(rotYDeg);
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (walkable && rotYDeg === 0) {
      addWalkableSurface(cx, cz, sx, sz, cy + sy * 0.5);
    }
    if (solidCollider) {
      addBoxCollider(cx, cy, cz, sx, sy, sz);
    }
    if (addToMeshCollider) {
      mesh.updateMatrixWorld(true);
      meshCollider.addObjectMeshes(mesh);
    }
    return mesh;
  };

  // Kantajew Shrine monument with deep ground-hugging stone foundation skirt (zero floating corners!)
  const buildKantajewShrineAccent = (origin: { x: number; y: number; z: number }) => {
    keepouts.push({ x: origin.x, z: origin.z, r: 9.5 });
    let minH = origin.y;
    for (const [ox, oz] of [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]]) {
      minH = Math.min(minH, terrain.getGroundHeight(origin.x + ox, origin.z + oz));
    }
    const baseTop = origin.y + 0.9;
    const baseH = Math.max(1.4, baseTop - (minH - 0.7));
    addSolidBox(origin.x, baseTop - baseH * 0.5, origin.z, 11.0, baseH, 11.0, mats.stonePlinth, 0, true, false);
    addSolidBox(origin.x, baseTop + 1.7, origin.z, 7.6, 3.4, 7.6, mats.terracotta, 0, false, true);
    addSolidBox(origin.x, baseTop + 4.3, origin.z, 4.8, 2.2, 4.8, mats.terracotta, 0, false, false);
    addSolidBox(origin.x, baseTop + 6.2, origin.z, 2.2, 1.8, 2.2, mats.terraTrim, 0, false, false);
  };

  // Dedicated 3D Creator Tribute Billboard (double-sided, illuminated, with photo, name & WhatsApp)
  const creatorDisposableGeos: THREE.BufferGeometry[] = [];
  const creatorDisposableMats: THREE.Material[] = [];
  const creatorDisposableTexs: THREE.Texture[] = [];

  const buildCreatorBillboard = (origin: { x: number; y: number; z: number }, rotYDeg = 18) => {
    keepouts.push({ x: origin.x, z: origin.z, r: 8.5 });

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 560;
    const ctx = canvas.getContext('2d');

    const drawBillboardCanvas = (portraitImg?: HTMLImageElement) => {
      if (!ctx) return;
      const W = canvas.width;
      const H = canvas.height;

      // Rich tactical dark navy gradient background
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#0a1224');
      bg.addColorStop(0.55, '#121f3d');
      bg.addColorStop(1, '#091020');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle diagonal tactical accent stripe
      ctx.fillStyle = 'rgba(245, 184, 52, 0.08)';
      ctx.beginPath();
      ctx.moveTo(W * 0.62, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, H * 0.42);
      ctx.closePath();
      ctx.fill();

      // Double golden outer border
      ctx.strokeStyle = '#f5b834';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, W - 28, H - 28);
      ctx.strokeStyle = 'rgba(245, 184, 52, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(26, 26, W - 52, H - 52);

      // Top golden header bar
      ctx.fillStyle = '#f5b834';
      ctx.fillRect(36, 36, W - 72, 56);
      ctx.fillStyle = '#091020';
      ctx.font = '900 28px "Hind Siliguri", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('বাংলা ব্যাটল (BANGLA BATTLE) · গেম নির্মাতা', W * 0.5, 65);

      // Portrait frame on left side
      const px = 56;
      const py = 118;
      const pw = 310;
      const ph = 390;

      ctx.save();
      ctx.fillStyle = '#1b2640';
      ctx.fillRect(px, py, pw, ph);

      if (portraitImg && portraitImg.naturalWidth > 0) {
        // Object-cover center-top crop so portrait fills frame sharply without distortion
        const imgAspect = portraitImg.naturalWidth / portraitImg.naturalHeight;
        const boxAspect = pw / ph;
        let sx = 0;
        let sy = 0;
        let sw = portraitImg.naturalWidth;
        let sh = portraitImg.naturalHeight;
        if (imgAspect > boxAspect) {
          sw = portraitImg.naturalHeight * boxAspect;
          sx = (portraitImg.naturalWidth - sw) * 0.5;
        } else {
          sh = portraitImg.naturalWidth / boxAspect;
          sy = (portraitImg.naturalHeight - sh) * 0.15;
        }
        ctx.drawImage(portraitImg, sx, sy, sw, sh, px, py, pw, ph);
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 24px "Hind Siliguri", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CREATOR', px + pw * 0.5, py + ph * 0.5);
      }
      ctx.restore();

      // Portrait gold border
      ctx.strokeStyle = '#f5b834';
      ctx.lineWidth = 6;
      ctx.strokeRect(px, py, pw, ph);

      // Right side creator details
      const rx = 404;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 24px "Hind Siliguri", system-ui, sans-serif';
      ctx.fillText('GAME CREATOR & DEVELOPER', rx, 174);

      // Creator Name in bold Bengali
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px "Hind Siliguri", system-ui, sans-serif';
      ctx.fillText('মোরসালিন ইসলাম আপেল', rx, 248);

      // Accent divider line
      ctx.fillStyle = '#f5b834';
      ctx.fillRect(rx, 272, 240, 5);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 25px "Hind Siliguri", system-ui, sans-serif';
      ctx.fillText('দিনাজপুর ৩ডি ব্যাটল রয়্যাল নির্মাতা', rx, 326);

      // WhatsApp emerald badge
      const wx = rx;
      const wy = 368;
      const ww = 548;
      const wh = 96;
      ctx.fillStyle = '#15803d';
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, wy, ww, wh);

      // WhatsApp circular icon
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(wx + 52, wy + wh * 0.5, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WA', wx + 52, wy + wh * 0.5 + 1);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#bbf7d0';
      ctx.font = '700 21px "Hind Siliguri", system-ui, sans-serif';
      ctx.fillText('WhatsApp যোগাযোগ', wx + 98, wy + 31);

      ctx.fillStyle = '#ffffff';
      ctx.font = '900 40px system-ui, sans-serif';
      ctx.fillText('01762783339', wx + 98, wy + 68);
    };

    drawBillboardCanvas();
    const billboardTex = new THREE.CanvasTexture(canvas);
    billboardTex.colorSpace = THREE.SRGBColorSpace;
    billboardTex.anisotropy = 4;
    creatorDisposableTexs.push(billboardTex);

    // Load creator portrait photo asynchronously and refresh billboard texture when ready
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (disposed) return;
      drawBillboardCanvas(img);
      billboardTex.needsUpdate = true;
    };
    img.src = '/assets/aistudio/1764167667787__4__1b47fa11.jpg';

    const rotYRad = THREE.MathUtils.degToRad(rotYDeg);
    const group = new THREE.Group();
    let minH = origin.y;
    for (const [ox, oz] of [[-4.2, -1.2], [4.2, -1.2], [-4.2, 1.2], [4.2, 1.2]]) {
      minH = Math.min(minH, terrain.getGroundHeight(origin.x + ox, origin.z + oz));
    }
    const groundY = origin.y;
    group.position.set(origin.x, groundY, origin.z);
    group.rotation.y = rotYRad;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.65,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5b834,
      roughness: 0.35,
      metalness: 0.55,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: billboardTex,
      emissiveMap: billboardTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.12,
      roughness: 0.55,
      metalness: 0.02,
    });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c2 });
    creatorDisposableMats.push(steelMat, goldMat, faceMat, lampMat);

    // Ground-hugging concrete base plinth
    const plinthH = Math.max(1.2, groundY + 0.65 - (minH - 0.6));
    const plinthGeo = new THREE.BoxGeometry(8.8, plinthH, 2.0);
    creatorDisposableGeos.push(plinthGeo);
    const plinthMesh = new THREE.Mesh(plinthGeo, mats.stonePlinth);
    plinthMesh.position.set(0, 0.65 - plinthH * 0.5, 0);
    plinthMesh.receiveShadow = true;
    group.add(plinthMesh);

    // Twin steel support columns — seated cleanly into plinth (y=0.60) and ending right under bottom trim (y=2.65)
    const pillarGeo = new THREE.BoxGeometry(0.36, 2.05, 0.34);
    creatorDisposableGeos.push(pillarGeo);
    for (const px of [-3.2, 3.2]) {
      const pillar = new THREE.Mesh(pillarGeo, steelMat);
      pillar.position.set(px, 1.625, 0);
      group.add(pillar);
    }

    // Main steel billboard housing (8.6m wide x 4.75m tall)
    const frameGeo = new THREE.BoxGeometry(8.7, 4.85, 0.36);
    creatorDisposableGeos.push(frameGeo);
    const frameMesh = new THREE.Mesh(frameGeo, steelMat);
    frameMesh.position.set(0, 5.15, 0);
    group.add(frameMesh);

    // Golden top & bottom trim bars
    const trimGeo = new THREE.BoxGeometry(8.82, 0.14, 0.44);
    creatorDisposableGeos.push(trimGeo);
    const topTrim = new THREE.Mesh(trimGeo, goldMat);
    topTrim.position.set(0, 7.62, 0);
    group.add(topTrim);
    const botTrim = new THREE.Mesh(trimGeo, goldMat);
    botTrim.position.set(0, 2.68, 0);
    group.add(botTrim);

    // Double-sided crisp canvas display panels (front + back)
    const panelGeo = new THREE.PlaneGeometry(8.4, 4.6);
    creatorDisposableGeos.push(panelGeo);
    const frontPanel = new THREE.Mesh(panelGeo, faceMat);
    frontPanel.position.set(0, 5.15, 0.195);
    group.add(frontPanel);

    const backPanel = new THREE.Mesh(panelGeo, faceMat);
    backPanel.position.set(0, 5.15, -0.195);
    backPanel.rotation.y = Math.PI;
    group.add(backPanel);

    // Top spotlight brackets + warm bulbs (connected cleanly to top trim on front & back)
    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 0.56);
    const bulbGeo = new THREE.BoxGeometry(0.55, 0.1, 0.16);
    creatorDisposableGeos.push(armGeo, bulbGeo);
    for (const lx of [-2.8, 0, 2.8]) {
      for (const side of [1, -1]) {
        const arm = new THREE.Mesh(armGeo, steelMat);
        arm.position.set(lx, 7.66, side * 0.34);
        group.add(arm);
        const bulb = new THREE.Mesh(bulbGeo, lampMat);
        bulb.position.set(lx, 7.64, side * 0.6);
        group.add(bulb);
      }
    }

    scene.add(group);
    addBoxCollider(origin.x, groundY + 1.8, origin.z, 8.6, 3.6, 1.9, rotYRad);
  };

  // Exact Clock Tower street terrace seated flush at cottage foundation level (y = 0.85..0.90)
  // so ZERO cottage doors/windows get swallowed and ZERO corners float on the hillside!
  const buildClockTowerStreetTerrace = (ctX: number, ctY: number, ctZ: number) => {
    // 1. Deep sub-grade base slab under main courtyard & stairs (top surface = ctY + 0.32, bottom extends -2.2m into hill)
    addSolidBox(ctX - 11.5, ctY - 0.95, ctZ - 1.0, 69.0, 2.54, 68.0, mats.ctStone, 0, true, false);
    // 2. East Street Terrace under the right-hand houses (top surface = ctY + 0.90 matching pi=6 EastMinY = 0.85, deep skirt)
    addSolidBox(ctX + 29.3, ctY - 0.60, ctZ + 4.6, 33.8, 3.0, 62.2, mats.ctStone, 0, true, false);
    // South-Center House Foundation extension (top surface = ctY + 0.86)
    addSolidBox(ctX + 7.2, ctY - 0.54, ctZ + 23.5, 13.6, 2.8, 24.2, mats.ctStone, 0, true, false);
    // 3. Walkable wide gradual stone steps / ramps on South, North, and West edges
    for (let stepI = 0; stepI < 5; stepI++) {
      const frac = (stepI + 1) / 5.0;
      const topY = THREE.MathUtils.lerp(0.34, 0.90, frac);
      const outExt = (5 - stepI) * 0.65;
      addSolidBox(ctX + 24.0, ctY + topY * 0.5 - 0.35, ctZ + 35.6 + outExt * 0.5, 44.0, topY + 0.7, outExt + 0.4, mats.ctStep, 0, true, false);
      addSolidBox(ctX + 29.3, ctY + topY * 0.5 - 0.35, ctZ - 26.4 - outExt * 0.5, 33.6, topY + 0.7, outExt + 0.4, mats.ctStep, 0, true, false);
      addSolidBox(ctX + 12.5 - outExt * 0.5, ctY + topY * 0.5 - 0.35, ctZ - 6.0, outExt + 0.4, topY + 0.7, 38.0, mats.ctStep, 0, true, false);
    }
  };

  // ===========================================================================
  // 3. EXACT REPO GLB BUILDING COMPOUNDS (`dinajpur_map.gd` lines 337–482)
  // ===========================================================================
  const tryUpgradeBuildingAnchor = (anchor: BuildingAnchor) => {
    if (anchor.upgraded || !assetLibrary.hasBuilding(anchor.archetype)) return;
    const glbInst = assetLibrary.cloneBuildingGlb(anchor.archetype, anchor.targetMetric, anchor.castShadow);
    if (!glbInst) return;
    anchor.placeholder.visible = false;
    anchor.anchorGroup.remove(anchor.placeholder);
    anchor.anchorGroup.add(glbInst);
    anchor.anchorGroup.updateMatrixWorld(true);
    // Replace coarse placeholder box with exact rotated 3D mesh wall/floor/stair collision!
    if (anchor.placeholderColliderIdx >= 0 && colliders[anchor.placeholderColliderIdx]) {
      colliders[anchor.placeholderColliderIdx].active = false;
    }
    meshCollider.addObjectMeshes(glbInst);
    anchor.upgraded = true;
  };

  // Exact scaled GLB footprint sizes (matching clean_*.glb exact meshes) so foundation plinths &
  // terrain slope checks fit every rotated house/motel/store flush with ZERO floating or buried corners!
  const BUILDING_FOOTPRINTS: Record<BuildingGlbKey, { ref: number; sx: number; sz: number }> = {
    clock_tower: { ref: 92.0, sx: 92.0, sz: 71.32 },
    house: { ref: 11.2, sx: 11.21, sz: 15.52 },
    motel: { ref: 8.6, sx: 45.12, sz: 53.67 },
    colorful: { ref: 40.0, sx: 40.0, sz: 12.60 },
    store: { ref: 23.0, sx: 22.91, sz: 23.0 },
  };

  const sampleRotatedFootprint = (cx: number, cz: number, hw: number, hd: number, rotYRad: number) => {
    const cosR = Math.cos(rotYRad);
    const sinR = Math.sin(rotYRad);
    let minH = Infinity;
    let maxH = -Infinity;
    let sumH = 0;
    const pts: Array<[number, number]> = [
      [0, 0],
      [-hw, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
      [0, -hd],
      [0, hd],
      [-hw, 0],
      [hw, 0],
    ];
    for (const [lx, lz] of pts) {
      const rx = cx + lx * cosR + lz * sinR;
      const rz = cz - lx * sinR + lz * cosR;
      const h = terrain.getGroundHeight(rx, rz);
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      sumH += h;
    }
    return { minH, maxH, avgH: sumH / pts.length, centerH: terrain.getGroundHeight(cx, cz) };
  };

  const placeGlbBuilding = (
    archetype: BuildingGlbKey,
    wx: number,
    wz: number,
    targetMetric: number,
    rotYDeg: number,
    plinthW: number,
    plinthD: number
  ) => {
    const isClockTower = archetype === 'clock_tower';
    const fpSpec = BUILDING_FOOTPRINTS[archetype];
    const scaleRatio = targetMetric / fpSpec.ref;
    const exactW = fpSpec.sx * scaleRatio;
    const exactD = fpSpec.sz * scaleRatio;
    const hw = exactW * 0.5;
    const hd = exactD * 0.5;
    const rotYRad = THREE.MathUtils.degToRad(rotYDeg);

    let keepoutR = Math.max(exactW, exactD) * 0.54;
    if (isClockTower) keepoutR = 44.0;
    else if (archetype === 'motel') keepoutR = Math.max(hw, hd) * 0.92;
    else if (archetype === 'store') keepoutR = 14.5;
    else if (keepoutR < 8.5) keepoutR = 9.5;

    let placedPt = terrain.findDryLandPos(wx, wz, 0);

    // Smart local flat-pad micro-snap (within ±6m) for all houses/motels/stores so every single corner
    // sits on dry, level ground clear of neighboring buildings and water edges!
    if (!isClockTower) {
      let bestX = placedPt.x;
      let bestZ = placedPt.z;
      let bestScore = Infinity;
      const offsets = [0, -3, 3, -6, 6];
      for (const ox of offsets) {
        for (const oz of offsets) {
          const tx = placedPt.x + ox;
          const tz = placedPt.z + oz;
          if (!isClearOfBuildings(tx, tz, Math.min(hw, hd) * 0.72)) continue;
          const s = sampleRotatedFootprint(tx, tz, hw, hd, rotYRad);
          const waterPenalty = s.minH <= terrain.waterLevelY + 0.45 ? 100 + (terrain.waterLevelY + 0.45 - s.minH) * 50 : 0;
          const slope = s.maxH - s.minH;
          const moveDist = Math.hypot(ox, oz);
          const score = waterPenalty + slope * 1.4 + moveDist * 0.045;
          if (score < bestScore) {
            bestScore = score;
            bestX = tx;
            bestZ = tz;
          }
        }
      }
      placedPt = { x: bestX, y: terrain.getGroundHeight(bestX, bestZ), z: bestZ };
    }

    keepouts.push({ x: placedPt.x, z: placedPt.z, r: keepoutR });

    const foot = sampleRotatedFootprint(placedPt.x, placedPt.z, hw, hd, rotYRad);
    // Level every non-Clock-Tower building cleanly right into the hillside (slightly above average grade)
    // so it NEVER perches awkwardly high on a hill peak, while an ALWAYS-present deep stone foundation
    // skirt (-2.2m below minH) guarantees ZERO corners can ever float on any terrain slope!
    const seatY = isClockTower ? placedPt.y - 0.34 : Math.max(foot.avgH + 0.05, foot.maxH - 0.24);

    if (!isClockTower) {
      const plinthTop = seatY + 0.02;
      const plinthBottom = foot.minH - 2.2;
      const padH = Math.max(1.2, plinthTop - plinthBottom);
      // Deep flush rotated stone foundation pad extending well underground (zero air gaps anywhere!)
      addSolidBox(
        placedPt.x,
        plinthTop - padH * 0.5,
        placedPt.z,
        exactW + 0.42,
        padH,
        exactD + 0.42,
        mats.stonePlinth,
        rotYDeg,
        false,
        false,
        true
      );

      // Smooth 0.26m-rise wrap-around stone entrance stairs on ALL 4 sides so players walk straight
      // onto every veranda & through every open doorway effortlessly from any hillside approach!
      const drop = seatY - foot.minH;
      if (drop > 0.22) {
        const tierCount = Math.min(4, Math.max(1, Math.ceil(drop / 0.26)));
        for (let t = 1; t <= tierCount; t++) {
          const stepTop = seatY - t * 0.26;
          if (stepTop <= foot.minH - 0.2) break;
          const stepBottom = foot.minH - 1.4;
          const stepH = Math.max(0.35, stepTop - stepBottom);
          const margin = 0.42 + t * 1.15;
          addSolidBox(
            placedPt.x,
            stepTop - stepH * 0.5,
            placedPt.z,
            exactW + margin,
            stepH,
            exactD + margin,
            mats.ctStep,
            rotYDeg,
            false,
            false,
            true
          );
        }
      }
    }

    const anchorGroup = new THREE.Group();
    anchorGroup.position.set(placedPt.x, seatY, placedPt.z);
    anchorGroup.rotation.y = rotYRad;

    // Lightweight placeholder visible only for the brief instant before the repo GLB finishes streaming
    const placeholder = new THREE.Group();
    if (isClockTower) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(36, 7, 26), mats.placeholderWall);
      base.position.set(-4, 3.5, 0);
      const spire = new THREE.Mesh(new THREE.BoxGeometry(7, 22, 7), mats.placeholderWall);
      spire.position.set(-4, 12, -2);
      placeholder.add(base, spire);
    } else {
      const phW = Math.max(7, exactW * 0.85);
      const phD = Math.max(7, exactD * 0.85);
      const phH = archetype === 'store' ? 7.5 : archetype === 'motel' ? 8.2 : 7.0;
      const body = new THREE.Mesh(new THREE.BoxGeometry(phW, phH, phD), mats.placeholderWall);
      body.position.y = phH * 0.5;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(phW + 0.6, 0.8, phD + 0.6), mats.placeholderRoof);
      roof.position.y = phH + 0.4;
      placeholder.add(body, roof);
    }
    anchorGroup.add(placeholder);
    scene.add(anchorGroup);

    let placeholderColliderIdx = -1;
    if (isClockTower) {
      buildClockTowerStreetTerrace(placedPt.x, seatY, placedPt.z);
    } else {
      // Temporary collider disabled as soon as real GLB triangles load into SpatialMeshCollider
      const rotAbs = Math.abs(Math.sin(rotYRad));
      const effW = (plinthW || exactW) * (1 - rotAbs) + (plinthD || exactD) * rotAbs;
      const effD = (plinthD || exactD) * (1 - rotAbs) + (plinthW || exactW) * rotAbs;
      const colH = archetype === 'motel' ? 9.0 : archetype === 'store' ? 11.0 : 9.5;
      placeholderColliderIdx = addBoxCollider(placedPt.x, seatY + colH * 0.5, placedPt.z, effW * 0.58, colH, effD * 0.58);
    }

    const anchor: BuildingAnchor = {
      archetype,
      anchorGroup,
      placeholder,
      placeholderColliderIdx,
      targetMetric,
      castShadow: quality === 2,
      upgraded: false,
    };
    buildingAnchors.push(anchor);
    tryUpgradeBuildingAnchor(anchor);
  };

  // === ALL 9 DINAJPUR POIs + 4 RURAL HOUSES (Verified zero-overlap, dry-shore, flush-seated layout!) ===
  // 1. Kantajew & Clock Tower (Center Hot Drop)
  const pKantajew = getPoiPos('kantajew');
  placeGlbBuilding('clock_tower', pKantajew.x, pKantajew.z, 92.0, 0.0, 44.0, 34.0);
  buildKantajewShrineAccent(terrain.findDryLandPos(pKantajew.x - 58.0, pKantajew.z + 48.0, 0.0));
  placeGlbBuilding('house', pKantajew.x + 56.0, pKantajew.z - 42.0, 10.5, -35.0, 16.0, 16.0);

  // 2. Dinajpur Rajbari (NW)
  const pRajbari = getPoiPos('rajbari');
  placeGlbBuilding('colorful', pRajbari.x, pRajbari.z, 40.0, 20.0, 36.0, 14.0);
  placeGlbBuilding('house', pRajbari.x - 24.0, pRajbari.z + 22.0, 11.2, 90.0, 18.0, 18.0);
  placeGlbBuilding('house', pRajbari.x + 24.0, pRajbari.z + 20.0, 11.2, -90.0, 18.0, 18.0);
  // Subtle roadside creator billboard placed along the Rajbari–HSTU road (away from default Kantajew landing!)
  buildCreatorBillboard(terrain.findDryLandPos(pRajbari.x + 2.0, pRajbari.z + 34.0, 0.0), -22);

  // 3. Ramsagar Dighi (SE) — house(ram2) shifted cleanly onto flat dry shore clear of water!
  const pRamsagar = getPoiPos('ramsagar');
  placeGlbBuilding('house', pRamsagar.x - 16.0, pRamsagar.z - 12.0, 11.2, 15.0, 18.0, 18.0);
  placeGlbBuilding('house', pRamsagar.x + 24.0, pRamsagar.z - 4.0, 11.2, -140.0, 18.0, 18.0);
  placeGlbBuilding('store', pRamsagar.x + 2.0, pRamsagar.z - 32.0, 22.0, 0.0, 19.0, 19.0);

  // 4. HSTU Campus (West)
  const pHstu = getPoiPos('hstu');
  placeGlbBuilding('motel', pHstu.x - 24.0, pHstu.z - 22.0, 7.2, 0.0, 32.0, 38.0);
  placeGlbBuilding('motel', pHstu.x + 32.0, pHstu.z + 24.0, 7.2, 90.0, 38.0, 32.0);
  placeGlbBuilding('house', pHstu.x - 28.0, pHstu.z + 30.0, 11.2, 45.0, 18.0, 18.0);

  // 5. Barapukuria Coal Mine (NE)
  const pMine = getPoiPos('barapukuria');
  placeGlbBuilding('store', pMine.x - 15.0, pMine.z - 10.0, 23.0, 10.0, 20.0, 20.0);
  placeGlbBuilding('store', pMine.x + 18.0, pMine.z + 14.0, 23.0, -80.0, 20.0, 20.0);
  placeGlbBuilding('house', pMine.x + 14.0, pMine.z - 26.0, 11.2, 180.0, 18.0, 18.0);

  // 6. Swapnapuri Park (East)
  const pSwapna = getPoiPos('swapnapuri');
  placeGlbBuilding('colorful', pSwapna.x, pSwapna.z, 38.0, -40.0, 34.0, 13.0);
  placeGlbBuilding('house', pSwapna.x - 24.0, pSwapna.z + 20.0, 11.2, 60.0, 18.0, 18.0);

  // 7. Boro Math & Rail Station (SW)
  const pBoro = getPoiPos('boromath');
  placeGlbBuilding('motel', pBoro.x + 22.0, pBoro.z, 8.6, -90.0, 42.0, 36.0);
  placeGlbBuilding('house', pBoro.x - 22.0, pBoro.z + 22.0, 11.2, 20.0, 18.0, 18.0);

  // 8. Punarbhaba Bridge Outpost
  const pBridge = getPoiPos('punarbhaba');
  placeGlbBuilding('house', pBridge.x - 6.0, pBridge.z - 6.0, 11.2, 0.0, 18.0, 18.0);
  placeGlbBuilding('store', pBridge.x + 20.0, pBridge.z + 16.0, 22.0, 130.0, 19.0, 19.0);

  // 9. Dinajpur Litchi Bagan (South Orchard Village)
  const pLitchi = getPoiPos('litchibagan');
  placeGlbBuilding('house', pLitchi.x - 18.0, pLitchi.z - 10.0, 11.2, 35.0, 18.0, 18.0);
  placeGlbBuilding('house', pLitchi.x + 18.0, pLitchi.z + 12.0, 11.2, -120.0, 18.0, 18.0);

  // Extra scattered rural Free Fire village houses — verified 100% clear of Peak, HSTU Motel & Ramsagar Bridge!
  for (const [vx, vz] of [
    [-48.0, -50.0],
    [34.0, -92.0],
    [-76.0, 66.0],
    [22.0, 38.0],
  ]) {
    placeGlbBuilding('house', vx, vz, 10.8, vx * 2.5, 17.5, 17.5);
  }

  // ===========================================================================
  // 4. EXACT 31-PROP DINAJPUR DECOR PACK + TREES + PALMS + BOULDERS (`dinajpur_map.gd` lines 559–933)
  // ===========================================================================
  // Conservative clearance pads used before decor GLB box sizes finish streaming
  const APPROX_CLEARANCE: Record<string, number> = {
    crane: 5.0,
    bigtank: 5.5,
    silotank: 4.5,
    barrack: 4.5,
    barn1: 4.0,
    house1: 3.5,
    watchtower: 3.0,
    container_long: 3.8,
    container_short: 2.8,
    military_truck: 3.2,
    work_truck: 3.0,
    suv_vehicle: 2.4,
    litchi_tree: 2.0,
    coconut_palm: 1.8,
    legacy_palm: 1.8,
    deadwood_tree: 2.0,
  };

  const STRUCTURAL_DECOR_RADIUS: Record<string, number> = {
    house1: 2.6,
    barn1: 3.4,
    barrack: 3.6,
    watchtower: 2.0,
    booth: 1.4,
    gate: 2.2,
    container_long: 3.2,
    container_short: 2.0,
    bigtank: 4.0,
    silotank: 3.0,
    crane: 3.5,
  };

  const queueDecor = (
    propId: string,
    wx: number,
    wz: number,
    rotYDeg = 0.0,
    scaleMult = 1.0,
    colMode: DecorColMode = 'box',
    requireBuildingClearance = true,
    fixedY = -9999.0
  ): boolean => {
    let px = wx;
    let py = fixedY;
    let pz = wz;
    if (fixedY <= -9000.0) {
      const gh = terrain.getGroundHeight(wx, wz);
      if (gh > terrain.waterLevelY + 0.42) {
        py = gh - 0.05;
      } else {
        const dry = terrain.findDryLandPos(wx, wz, -0.05);
        px = dry.x;
        py = dry.y;
        pz = dry.z;
      }
      // Seat architectural decor props (huts, barns, barracks, gates, booths, containers, tanks)
      // deeply onto their lowest footprint corner (-0.22m embed) so NONE ever float off a hillside!
      const sr = STRUCTURAL_DECOR_RADIUS[propId];
      if (sr) {
        let minCornerH = py + 0.05;
        for (const [ox, oz] of [[-sr, -sr], [sr, -sr], [-sr, sr], [sr, sr], [0, -sr], [0, sr], [-sr, 0], [sr, 0]]) {
          minCornerH = Math.min(minCornerH, terrain.getGroundHeight(px + ox, pz + oz));
        }
        py = Math.min(py, minCornerH - 0.22);
      }
    }

    if (requireBuildingClearance) {
      const pad = APPROX_CLEARANCE[propId] ?? 1.8;
      if (!isClearOfBuildings(px, pz, pad)) return false;
    }

    let list = decorQueues.get(propId);
    if (!list) {
      list = [];
      decorQueues.set(propId, list);
    }
    list.push({
      x: px,
      y: py,
      z: pz,
      rotYRad: THREE.MathUtils.degToRad(rotYDeg),
      scale: scaleMult,
      colMode,
      colliderAdded: false,
    });
    return true;
  };

  // --- 1. Kantajew & Clock Tower Perimeter Outpost ---
  queueDecor('watchtower', pKantajew.x - 52.0, pKantajew.z - 46.0, 35.0);
  queueDecor('military_truck', pKantajew.x - 46.0, pKantajew.z - 34.0, 25.0);
  queueDecor('suv_vehicle', pKantajew.x + 48.0, pKantajew.z + 38.0, -55.0);
  queueDecor('gate', pKantajew.x - 47.0, pKantajew.z + 36.0, 40.0, 1.0, 'gate_pillars', false);
  queueDecor('booth', pKantajew.x - 43.0, pKantajew.z + 35.0, 40.0, 1.0, 'box', false);
  for (const [hx, hz, hrot, htype] of [
    [pKantajew.x - 46.0, pKantajew.z + 10.0, 90.0, 'halfwall'],
    [pKantajew.x + 48.0, pKantajew.z + 12.0, 85.0, 'sandbag'],
    [pKantajew.x + 12.0, pKantajew.z + 56.0, 0.0, 'halfwall'],
    [pKantajew.x - 16.0, pKantajew.z + 56.0, 12.0, 'sandbag'],
    [pKantajew.x + 36.0, pKantajew.z - 54.0, -20.0, 'roadblock'],
    [pKantajew.x - 32.0, pKantajew.z - 54.0, 18.0, 'sandbag'],
  ] as Array<[number, number, number, string]>) {
    queueDecor(htype, hx, hz, hrot);
  }
  for (const [lx, lz] of [
    [pKantajew.x - 48.0, pKantajew.z - 12.0],
    [pKantajew.x - 48.0, pKantajew.z + 18.0],
    [pKantajew.x + 50.0, pKantajew.z - 12.0],
    [pKantajew.x + 50.0, pKantajew.z + 20.0],
  ]) {
    queueDecor('streetlamp', lx, lz, 0.0, 1.0, 'pole');
  }

  // --- 2. Dinajpur Rajbari ---
  queueDecor('gate', pRajbari.x, pRajbari.z + 34.0, 0.0, 1.15, 'gate_pillars');
  queueDecor('booth', pRajbari.x + 4.2, pRajbari.z + 34.0, 0.0);
  queueDecor('well1', pRajbari.x, pRajbari.z + 16.0, 15.0);
  queueDecor('suv_vehicle', pRajbari.x + 16.0, pRajbari.z + 34.0, -25.0);
  queueDecor('house1', pRajbari.x - 34.0, pRajbari.z - 14.0, 70.0);
  queueDecor('woodfence', pRajbari.x - 10.0, pRajbari.z + 34.0, 90.0);
  queueDecor('woodfence', pRajbari.x + 10.0, pRajbari.z + 34.0, 90.0);
  queueDecor('halfwall', pRajbari.x - 12.0, pRajbari.z + 14.0, 15.0);
  queueDecor('sandbag', pRajbari.x + 12.0, pRajbari.z + 14.0, -15.0);
  queueDecor('streetlamp', pRajbari.x - 7.0, pRajbari.z + 24.0, 90.0, 1.0, 'pole');
  queueDecor('streetlamp', pRajbari.x + 7.0, pRajbari.z + 24.0, -90.0, 1.0, 'pole');

  // --- 3. Ramsagar Dighi + Steel-Arch River Crossing Bridge + Moored Boats ---
  const northBankY = terrain.getGroundHeight(48.0, 50.0);
  const southBankY = terrain.getGroundHeight(48.0, 82.0);
  const bridgeBaseY = Math.max(terrain.waterLevelY + 0.75, (northBankY + southBankY) * 0.5) - 1.58;
  queueDecor('bridge_span', 48.0, 66.0, 90.0, 1.0, 'bridge', false, bridgeBaseY);
  keepouts.push({ x: 48.0, z: 66.0, r: 17.0 });
  queueDecor('booth', 43.5, 48.5, 0.0);
  queueDecor('roadblock', 51.5, 49.0, -15.0);
  queueDecor('sandbag', 44.0, 83.5, 10.0);

  for (const [bx, bz, brot] of [
    [62.0, 66.0, 28.0],
    [92.0, 68.0, -42.0],
    [98.0, 86.0, 115.0],
    [-34.0, 102.0, 15.0],
  ]) {
    if (terrain.getGroundHeight(bx, bz) <= terrain.waterLevelY + 0.15) {
      queueDecor('boat', bx, bz, brot, 1.0, 'box', false, terrain.waterLevelY - 0.14);
    }
  }
  queueDecor('house1', pRamsagar.x + 28.0, pRamsagar.z - 8.0, -95.0);
  queueDecor('well1', pRamsagar.x + 4.0, pRamsagar.z + 4.0, 0.0);
  queueDecor('woodfence', pRamsagar.x - 6.0, pRamsagar.z + 18.0, 40.0);
  queueDecor('woodbox', pRamsagar.x + 6.0, pRamsagar.z - 14.0, 22.0);
  queueDecor('halfwall', pRamsagar.x - 24.0, pRamsagar.z + 12.0, 65.0);

  // --- 4. HSTU Campus ---
  queueDecor('gate', pHstu.x + 6.0, pHstu.z - 34.0, 0.0, 1.2, 'gate_pillars');
  queueDecor('booth', pHstu.x + 10.5, pHstu.z - 34.0, 0.0);
  queueDecor('barrack', pHstu.x + 26.0, pHstu.z - 18.0, -90.0);
  queueDecor('suv_vehicle', pHstu.x + 12.0, pHstu.z - 12.0, 18.0);
  queueDecor('halfwall', pHstu.x + 2.0, pHstu.z + 4.0, 0.0);
  queueDecor('sandbag', pHstu.x - 6.0, pHstu.z + 14.0, 90.0);
  queueDecor('roadblock', pHstu.x + 14.0, pHstu.z + 36.0, -10.0);
  for (const [hlx, hlz] of [
    [pHstu.x + 2.0, pHstu.z - 22.0],
    [pHstu.x + 2.0, pHstu.z - 6.0],
    [pHstu.x + 2.0, pHstu.z + 12.0],
    [pHstu.x + 2.0, pHstu.z + 28.0],
  ]) {
    queueDecor('streetlamp', hlx, hlz, 0.0, 1.0, 'pole');
  }

  // --- 5. Barapukuria Coal Mine ---
  queueDecor('crane', pMine.x + 2.0, pMine.z + 30.0, -35.0, 1.0, 'box', false);
  queueDecor('bigtank', pMine.x - 36.0, pMine.z + 18.0, 0.0, 1.0, 'cylinder', false);
  queueDecor('silotank', pMine.x - 36.0, pMine.z - 6.0, 0.0, 1.0, 'cylinder', false);
  queueDecor('silotank', pMine.x - 30.0, pMine.z - 12.0, 0.0, 1.0, 'cylinder', false);
  queueDecor('generator', pMine.x - 2.0, pMine.z + 8.0, 45.0);
  queueDecor('container_long', pMine.x + 36.0, pMine.z - 8.0, 12.0);
  queueDecor('container_long', pMine.x + 38.0, pMine.z + 4.0, -78.0);
  queueDecor('container_short', pMine.x - 16.0, pMine.z + 32.0, 25.0);
  queueDecor('work_truck', pMine.x + 32.0, pMine.z - 22.0, -40.0);
  queueDecor('work_truck', pMine.x - 28.0, pMine.z - 28.0, 65.0);
  queueDecor('watchtower', pMine.x + 36.0, pMine.z + 28.0, -135.0);
  queueDecor('halfwall', pMine.x + 4.0, pMine.z - 10.0, 0.0);
  queueDecor('sandbag', pMine.x - 4.0, pMine.z + 20.0, 20.0);
  queueDecor('woodbox', pMine.x + 8.0, pMine.z + 18.0, 10.0);
  for (const [dwx, dwz] of [
    [pMine.x - 44.0, pMine.z - 22.0],
    [pMine.x - 42.0, pMine.z + 34.0],
    [pMine.x + 44.0, pMine.z - 28.0],
    [pMine.x + 18.0, pMine.z + 40.0],
  ]) {
    queueDecor('deadwood_tree', dwx, dwz, dwx * 3.0, 7.6, 'trunk');
  }

  // --- 6. Swapnapuri Park ---
  queueDecor('gate', pSwapna.x - 22.0, pSwapna.z - 18.0, 45.0, 1.15, 'gate_pillars');
  queueDecor('booth', pSwapna.x - 18.5, pSwapna.z - 20.5, 45.0);
  queueDecor('house1', pSwapna.x + 22.0, pSwapna.z + 22.0, -130.0);
  queueDecor('house1', pSwapna.x + 24.0, pSwapna.z - 18.0, -60.0);
  queueDecor('well1', pSwapna.x - 6.0, pSwapna.z + 28.0, 0.0);
  queueDecor('woodfence', pSwapna.x - 14.0, pSwapna.z - 10.0, 45.0);
  queueDecor('woodfence', pSwapna.x + 12.0, pSwapna.z + 28.0, -25.0);
  queueDecor('halfwall', pSwapna.x - 8.0, pSwapna.z - 24.0, 30.0);
  queueDecor('streetlamp', pSwapna.x - 12.0, pSwapna.z - 4.0, 0.0, 1.0, 'pole');
  queueDecor('streetlamp', pSwapna.x + 12.0, pSwapna.z + 12.0, 0.0, 1.0, 'pole');

  // --- 7. Boro Math & Rail Station ---
  for (const rOff of [-14.2, 0.0, 14.2]) {
    queueDecor('train_rails', pBoro.x + rOff - 12.0, pBoro.z - 26.0, 0.0, 1.0, 'none', false);
  }
  queueDecor('train_engine', pBoro.x - 10.0, pBoro.z - 26.0, 0.0, 1.0, 'box', false);
  queueDecor('container_long', pBoro.x - 26.0, pBoro.z - 32.0, 0.0);
  queueDecor('container_short', pBoro.x + 4.0, pBoro.z - 32.0, 0.0);
  queueDecor('booth', pBoro.x - 4.0, pBoro.z - 19.0, 0.0);
  queueDecor('work_truck', pBoro.x - 32.0, pBoro.z - 16.0, 25.0);
  for (const [bx, bz, brot, btype] of [
    [pBoro.x - 12.0, pBoro.z - 4.0, 0.0, 'halfwall'],
    [pBoro.x - 26.0, pBoro.z - 10.0, 35.0, 'sandbag'],
    [pBoro.x - 34.0, pBoro.z + 4.0, 90.0, 'halfwall'],
    [pBoro.x - 8.0, pBoro.z + 14.0, -25.0, 'sandbag'],
    [pBoro.x - 18.0, pBoro.z - 22.0, 10.0, 'roadblock'],
  ] as Array<[number, number, number, string]>) {
    queueDecor(btype, bx, bz, brot);
  }
  for (const [blx, blz] of [
    [pBoro.x - 2.0, pBoro.z - 14.0],
    [pBoro.x - 2.0, pBoro.z + 8.0],
    [pBoro.x - 2.0, pBoro.z + 26.0],
  ]) {
    queueDecor('streetlamp', blx, blz, 90.0, 1.0, 'pole');
  }

  // --- 8. Punarbhaba Bridge Outpost ---
  queueDecor('watchtower', pBridge.x - 22.0, pBridge.z + 16.0, 45.0);
  queueDecor('barrack', pBridge.x + 18.0, pBridge.z - 16.0, -30.0);
  queueDecor('military_truck', pBridge.x - 20.0, pBridge.z - 18.0, 50.0);
  queueDecor('booth', pBridge.x + 4.0, pBridge.z - 20.0, 0.0);
  queueDecor('roadblock', pBridge.x + 8.0, pBridge.z - 21.0, 12.0);
  queueDecor('roadblock', pBridge.x + 1.0, pBridge.z + 20.0, -15.0);
  queueDecor('sandbag', pBridge.x - 14.0, pBridge.z + 6.0, 80.0);
  queueDecor('halfwall', pBridge.x + 6.0, pBridge.z + 8.0, -20.0);

  // --- 9. Dinajpur Litchi Bagan ---
  queueDecor('barn1', pLitchi.x + 2.0, pLitchi.z - 24.0, 10.0);
  queueDecor('house1', pLitchi.x - 28.0, pLitchi.z + 16.0, 55.0);
  queueDecor('house1', pLitchi.x + 28.0, pLitchi.z - 12.0, -110.0);
  queueDecor('well1', pLitchi.x + 2.0, pLitchi.z + 2.0, 0.0);
  queueDecor('work_truck', pLitchi.x + 12.0, pLitchi.z - 22.0, -15.0);
  queueDecor('woodbox', pLitchi.x - 4.0, pLitchi.z - 18.0, 18.0);
  queueDecor('woodbox', pLitchi.x - 2.5, pLitchi.z - 17.5, -25.0);
  for (const [fx, fz, frot] of [
    [pLitchi.x - 12.0, pLitchi.z + 24.0, 0.0],
    [pLitchi.x - 8.5, pLitchi.z + 24.0, 4.0],
    [pLitchi.x + 10.0, pLitchi.z + 26.0, -8.0],
    [pLitchi.x - 28.0, pLitchi.z - 2.0, 85.0],
  ]) {
    queueDecor('woodfence', fx, fz, frot);
  }

  // --- 10. Scenic Rural Hamlets Between POIs ---
  for (const [hx, hz, hrot] of [
    [-42.0, -92.0, 25.0],
    [38.0, -98.0, -40.0],
    [-124.0, -34.0, 75.0],
    [128.0, -38.0, -110.0],
    [-42.0, 26.0, 15.0],
    [36.0, 18.0, -65.0],
  ]) {
    if (queueDecor('house1', hx, hz, hrot)) {
      queueDecor('woodfence', hx + 4.2, hz + 2.5, hrot + 90.0);
      queueDecor('sandbag', hx - 4.5, hz - 2.5, hrot);
      queueDecor('woodbox', hx + 2.8, hz - 3.2, hrot + 20.0);
    }
  }

  // --- 11. Trees, Litchi Orchards, Coconut Palms, Legacy Palms & Hillside Boulders ---
  const rng = mulberry32(20260889);
  const randRange = (min: number, max: number) => min + rng() * (max - min);

  // A. Structured Dinajpur Litchi Bagan Orchard Rows
  for (const ox of [-34.0, -22.0, -10.0, 2.0, 14.0, 26.0, 36.0]) {
    for (const oz of [-34.0, -18.0, -4.0, 12.0, 26.0, 38.0]) {
      if (Math.abs(ox) < 8.0 && Math.abs(oz) < 8.0) continue;
      const jx = pLitchi.x + ox + randRange(-2.2, 2.2);
      const jz = pLitchi.z + oz + randRange(-2.2, 2.2);
      if (terrain.getGroundHeight(jx, jz) > terrain.waterLevelY + 0.55) {
        queueDecor('litchi_tree', jx, jz, randRange(0, 360), randRange(6.4, 8.8), 'trunk');
      }
    }
  }

  // Campus, Palace, Resort & Lakeside Shady Avenues
  for (const [ax, az] of [
    [pHstu.x - 8.0, pHstu.z - 16.0],
    [pHstu.x - 8.0, pHstu.z + 2.0],
    [pHstu.x - 8.0, pHstu.z + 20.0],
    [pHstu.x + 16.0, pHstu.z - 26.0],
    [pHstu.x + 16.0, pHstu.z + 8.0],
    [pRajbari.x - 20.0, pRajbari.z - 18.0],
    [pRajbari.x + 20.0, pRajbari.z - 18.0],
    [pRajbari.x - 18.0, pRajbari.z + 38.0],
    [pRajbari.x + 18.0, pRajbari.z + 38.0],
    [pSwapna.x - 18.0, pSwapna.z - 4.0],
    [pSwapna.x + 18.0, pSwapna.z + 6.0],
    [pRamsagar.x - 26.0, pRamsagar.z - 22.0],
    [pRamsagar.x + 26.0, pRamsagar.z + 24.0],
  ]) {
    queueDecor('litchi_tree', ax, az, randRange(0, 360), randRange(7.0, 9.6), 'trunk');
  }

  // Primary Coconut Palms along Ramsagar Dighi shoreline, riverbanks & Swapnapuri
  for (const [px, pz] of [
    [pRamsagar.x - 26.0, pRamsagar.z - 6.0],
    [pRamsagar.x - 18.0, pRamsagar.z + 22.0],
    [pRamsagar.x + 8.0, pRamsagar.z + 26.0],
    [pRamsagar.x + 28.0, pRamsagar.z + 4.0],
    [58.0, 50.0],
    [36.0, 52.0],
    [62.0, 82.0],
    [34.0, 84.0],
    [86.0, 54.0],
    [106.0, 62.0],
    [112.0, 94.0],
    [pSwapna.x + 14.0, pSwapna.z - 24.0],
    [pSwapna.x - 28.0, pSwapna.z + 6.0],
    [-22.0, 74.0],
    [-46.0, 82.0],
    [-64.0, 108.0],
  ]) {
    if (terrain.getGroundHeight(px, pz) > terrain.waterLevelY + 0.35) {
      queueDecor('coconut_palm', px, pz, randRange(0, 360), randRange(8.5, 11.8), 'trunk');
    }
  }

  // Legacy single palms (`clean_palm.glb`)
  for (let i = 0; i < 24; i++) {
    const lx = randRange(-148.0, 148.0);
    const lz = randRange(-148.0, 148.0);
    if (terrain.getGroundHeight(lx, lz) <= terrain.waterLevelY + 0.5) continue;
    queueDecor('legacy_palm', lx, lz, randRange(0, 360), randRange(8.8, 12.0), 'trunk');
  }

  // B. Secondary Woodland Broadleaf Trees & Coastal Coconut Palms across hills (ALL solid trunk colliders!)
  const extraTreeCount = quality === 0 ? 22 : 44;
  for (let i = 0; i < extraTreeCount; i++) {
    const tx = randRange(-154.0, 154.0);
    const tz = randRange(-154.0, 154.0);
    const th = terrain.getGroundHeight(tx, tz);
    if (th <= terrain.waterLevelY + 0.55) continue;
    if (th < terrain.waterLevelY + 2.6) {
      queueDecor('coconut_palm', tx, tz, randRange(0, 360), randRange(8.2, 11.4), 'trunk');
    } else {
      queueDecor('litchi_tree', tx, tz, randRange(0, 360), randRange(6.8, 9.8), 'trunk');
    }
  }

  // C. Natural Hillside Boulders & Tactical Squat Cover Rocks
  for (let b = 0; b < 38; b++) {
    const rx = randRange(-148.0, 148.0);
    const rz = randRange(-148.0, 148.0);
    const rh = terrain.getGroundHeight(rx, rz);
    if (rh <= terrain.waterLevelY + 0.85) continue;
    queueDecor(b % 2 === 0 ? 'boulder1' : 'boulder2', rx, rz, randRange(0, 360), randRange(0.85, 1.35), 'box');
  }

  // Commit queued decor props into GPU-instanced THREE.InstancedMesh batches as soon as repo GLBs arrive!
  const dummy = new THREE.Object3D();
  const commitAvailableDecorBatches = () => {
    for (const [propId, placements] of decorQueues.entries()) {
      if (committedDecorProps.has(propId) || placements.length === 0) continue;
      const entry = assetLibrary.getDecorEntry(propId);
      if (!entry || entry.parts.length === 0) continue;

      const [bx, by, bz] = entry.boxSize;
      const [bcx, bcy, bcz] = entry.boxCenter;
      for (const p of placements) {
        if (p.colliderAdded) continue;
        p.colliderAdded = true;
        const sx = bx * p.scale;
        const sy = by * p.scale;
        const sz = bz * p.scale;
        const cosR = Math.cos(p.rotYRad);
        const sinR = Math.sin(p.rotYRad);
        const localOffX = bcx * p.scale;
        const localOffZ = bcz * p.scale;
        const worldCx = p.x + localOffX * cosR + localOffZ * sinR;
        const worldCz = p.z - localOffX * sinR + localOffZ * cosR;
        const worldCy = p.y + (Math.abs(bcy) > 0.05 ? bcy * p.scale : sy * 0.48);

        if (p.colMode === 'box') {
          addBoxCollider(
            worldCx,
            worldCy,
            worldCz,
            Math.max(0.42, sx * 0.94),
            Math.max(0.45, sy * 0.96),
            Math.max(0.42, sz * 0.94),
            p.rotYRad
          );
        } else if (p.colMode === 'trunk') {
          const r = THREE.MathUtils.clamp(p.scale * 0.06, 0.38, 0.68);
          addBoxCollider(p.x, p.y + 2.0, p.z, r * 2, 4.0, r * 2);
        } else if (p.colMode === 'pole') {
          addBoxCollider(p.x, p.y + 2.6, p.z, 0.38, 5.2, 0.38);
        } else if (p.colMode === 'gate_pillars') {
          // Solid left & right gate columns while keeping central gateway completely walkable!
          const halfSpan = Math.max(1.85, Math.max(sx, sz) * 0.42);
          const pillarW = Math.max(0.65, Math.min(sx, sz) * 0.55);
          const pillarH = Math.max(3.2, sy * 0.95);
          for (const side of [-1, 1]) {
            const ox = side * halfSpan;
            const px = worldCx + ox * cosR;
            const pz = worldCz - ox * sinR;
            addBoxCollider(px, p.y + pillarH * 0.5, pz, pillarW, pillarH, pillarW, p.rotYRad);
          }
        } else if (p.colMode === 'cylinder') {
          const d = Math.max(0.85, Math.max(sx, sz) * 0.94);
          addBoxCollider(worldCx, worldCy, worldCz, d, Math.max(0.5, sy * 0.96), d);
        } else if (p.colMode === 'bridge') {
          // Walkable bridge roadway deck at y = p.y + 1.70 * scale + smooth stepped approach ramps on North & South ends!
          const deckTop = p.y + 1.7 * p.scale;
          const rotAbs = Math.abs(Math.sin(p.rotYRad));
          const effX = sx * (1 - rotAbs) + sz * rotAbs;
          const effZ = sz * (1 - rotAbs) + sx * rotAbs;
          addWalkableSurface(p.x, p.z, effX * 0.92, effZ * 1.04, deckTop);
          // Smooth approach ramps connecting bridge deck seamlessly to riverbanks
          for (let rStep = 1; rStep <= 4; rStep++) {
            const rampY = deckTop - rStep * 0.34;
            const zOut = effZ * 0.52 + rStep * 1.25;
            addWalkableSurface(p.x, p.z - zOut, effX * 0.88, 1.5, rampY);
            addWalkableSurface(p.x, p.z + zOut, effX * 0.88, 1.5, rampY);
          }
          // Twin side guardrails so players stay on the bridge deck safely
          addBoxCollider(p.x - effX * 0.45, deckTop + 0.55, p.z, 0.45, 1.1, effZ * 0.98);
          addBoxCollider(p.x + effX * 0.45, deckTop + 0.55, p.z, 0.45, 1.1, effZ * 0.98);
        }
      }

      for (const part of entry.parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        for (let i = 0; i < placements.length; i++) {
          const p = placements[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rotYRad, 0);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        scene.add(inst);
        decorInstancedMeshes.push(inst);
      }

      committedDecorProps.add(propId);
    }
  };
  commitAvailableDecorBatches();

  // ===========================================================================
  // 5. SKY POI MARKER LABELS
  // ===========================================================================
  for (const poi of DINAJPUR_POIS) {
    const pt = getPoiPos(poi.id);
    const isPeak = poi.id === 'kantajew';
    const sp = createTextSprite(
      `${poi.name}\n(${poi.enName})`,
      poi.color,
      isPeak ? 36 : 32,
      isPeak ? 22 : 18,
      isPeak ? 5.4 : 4.6
    );
    sp.position.set(pt.x, pt.y + (isPeak ? 32 : 20), pt.z);
    scene.add(sp);
    skySprites.push(sp);
  }

  // ===========================================================================
  // 5B. 3D SOLID TERRAIN-HUGGING DINAJPUR HIGHWAYS, ROUNDABOUTS & ATMOSPHERE
  // ===========================================================================
  roadNetwork = buildDinajpurRoadNetwork(scene, terrain, isClearOfBuildings);
  for (const pc of roadNetwork.propColliders) {
    addBoxCollider(pc.cx, pc.cy, pc.cz, pc.sx, pc.sy, pc.sz);
  }
  atmosphere = buildDinajpurAtmosphere(
    scene,
    terrain,
    waterMesh,
    new THREE.Vector3(78, 66, 52),
    quality,
    isClearOfBuildings
  );
  if (repoTerrainNode) {
    roadNetwork.snapToTerrainMesh(repoTerrainNode);
    atmosphere.upgradeRepoWater(repoTerrainNode);
  }

  // ===========================================================================
  // 6. LOOT CRATE SPAWNER (`clean_loot_box.glb` + rarity beams + Sky Supply Airdrops!)
  // ===========================================================================
  const crateBoxGeo = new THREE.BoxGeometry(0.7, 0.42, 0.48);
  const crateBandGeo = new THREE.BoxGeometry(0.74, 0.1, 0.52);
  const padGeo = new THREE.CylinderGeometry(0.72, 0.82, 0.05, 16);
  const ringGeo = new THREE.RingGeometry(0.72, 0.92, 24);
  const beamGeo = new THREE.CylinderGeometry(0.11, 0.36, 4.4, 12, 1, true);
  const spinnerGeo = new THREE.OctahedronGeometry(0.22, 0);

  // Shared Supply Airdrop geometries
  const airdropBodyGeo = new THREE.BoxGeometry(1.38, 1.24, 1.38);
  const airdropTrimGeo = new THREE.BoxGeometry(1.44, 0.18, 1.44);
  const airdropStripeGeo = new THREE.BoxGeometry(0.22, 1.26, 1.42);
  const airdropBeaconGeo = new THREE.CylinderGeometry(0.32, 1.12, 38, 14, 1, true);
  const chuteCanopyGeo = new THREE.SphereGeometry(2.85, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const chuteCordGeo = new THREE.CylinderGeometry(0.02, 0.02, 4.1, 5);

  const tryUpgradeLootCrate = (crate: WorldLootCrate) => {
    if (crate.collected || crate.isAirdrop) return;

    if (!crate.hasGlbCrate && assetLibrary.hasLootBox()) {
      const boxGlb = assetLibrary.cloneLootBoxGlb();
      if (boxGlb) {
        crate.crateSlot.clear();
        boxGlb.position.y = 0.04;
        crate.crateSlot.add(boxGlb);
        crate.hasGlbCrate = true;
      }
    }

    const wid = getLootWeaponId(crate.type);
    if (wid && !crate.hasGlbWeapon && assetLibrary.hasWeapon(wid)) {
      const wGlb = assetLibrary.cloneWeaponGlb(wid);
      if (wGlb) {
        crate.spinner.clear();
        wGlb.scale.multiplyScalar(0.92);
        crate.spinner.add(wGlb);
        crate.hasGlbWeapon = true;
      }
    }
  };

  const spawnLootCrateAt = (x: number, y: number, z: number, type: LootType): WorldLootCrate => {
    const colHex = getLootColor(type);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const pad = new THREE.Mesh(
      padGeo,
      new THREE.MeshBasicMaterial({ color: colHex, transparent: true, opacity: 0.42 })
    );
    pad.position.y = 0.03;
    group.add(pad);

    // Crisp flat glowing rarity halo ring
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: colHex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    // Vertical translucent rarity light beam for instant loot visibility
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: colHex,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beam.position.y = 2.25;
    group.add(beam);

    const crateSlot = new THREE.Group();
    group.add(crateSlot);

    const crateMesh = new THREE.Mesh(
      crateBoxGeo,
      new THREE.MeshStandardMaterial({ color: 0x2a2f3d, roughness: 0.55, metalness: 0.35 })
    );
    crateMesh.position.y = 0.24;
    crateSlot.add(crateMesh);

    const bandMesh = new THREE.Mesh(
      crateBandGeo,
      new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.35, metalness: 0.5 })
    );
    bandMesh.position.y = 0.28;
    crateSlot.add(bandMesh);

    const spinnerGroup = new THREE.Group();
    spinnerGroup.position.y = 0.86;
    const fallbackGem = new THREE.Mesh(
      spinnerGeo,
      new THREE.MeshStandardMaterial({
        color: colHex,
        emissive: new THREE.Color(colHex),
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.4,
      })
    );
    spinnerGroup.add(fallbackGem);
    group.add(spinnerGroup);

    const lbl = createTextSprite(getLootLabel(type), colHex, 42, 2.2, 0.65);
    lbl.position.y = 1.48;
    group.add(lbl);

    scene.add(group);
    const crate: WorldLootCrate = {
      id: nextLootId++,
      type,
      x,
      y,
      z,
      collected: false,
      group,
      spinner: spinnerGroup,
      crateSlot,
      hasGlbCrate: false,
      hasGlbWeapon: false,
      beacon: beam,
    };
    tryUpgradeLootCrate(crate);
    lootCrates.push(crate);
    return crate;
  };

  const spawnSupplyAirdropAt = (x: number, z: number): WorldLootCrate => {
    const dryPt = terrain.findDryLandPos(x, z, 0);
    const roadY = roadNetwork ? roadNetwork.sampleRoadFloor(dryPt.x, dryPt.z, dryPt.y, 2.5) : -9999;
    const targetY = Math.max(dryPt.y, roadY);
    const startY = targetY + 68;

    const group = new THREE.Group();
    group.position.set(dryPt.x, startY, dryPt.z);

    // Iconic crimson-and-gold Free Fire Supply Airdrop metal crate
    const crateSlot = new THREE.Group();
    group.add(crateSlot);

    const body = new THREE.Mesh(
      airdropBodyGeo,
      new THREE.MeshStandardMaterial({ color: 0xb81d24, roughness: 0.42, metalness: 0.35 })
    );
    body.position.y = 0.62;
    body.castShadow = quality >= 1;
    body.receiveShadow = true;
    crateSlot.add(body);

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xffc83b,
      emissive: new THREE.Color(0x804d00),
      emissiveIntensity: 0.25,
      roughness: 0.32,
      metalness: 0.55,
    });
    const topTrim = new THREE.Mesh(airdropTrimGeo, trimMat);
    topTrim.position.y = 1.18;
    crateSlot.add(topTrim);

    const botTrim = new THREE.Mesh(airdropTrimGeo, trimMat);
    botTrim.position.y = 0.12;
    crateSlot.add(botTrim);

    const stripe1 = new THREE.Mesh(airdropStripeGeo, trimMat);
    stripe1.position.y = 0.62;
    crateSlot.add(stripe1);

    const stripe2 = new THREE.Mesh(airdropStripeGeo, trimMat);
    stripe2.position.y = 0.62;
    stripe2.rotation.y = Math.PI / 2;
    crateSlot.add(stripe2);

    // Tall 38m red-gold smoke/beacon pillar visible from anywhere on Dinajpur island
    const beacon = new THREE.Mesh(
      airdropBeaconGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff3b28,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    beacon.position.y = 19.5;
    group.add(beacon);

    // Rotating golden crown gem above crate
    const spinnerGroup = new THREE.Group();
    spinnerGroup.position.y = 1.65;
    const crownGem = new THREE.Mesh(
      spinnerGeo,
      new THREE.MeshStandardMaterial({
        color: 0xffe042,
        emissive: new THREE.Color(0xff9800),
        emissiveIntensity: 0.65,
        roughness: 0.22,
        metalness: 0.6,
      })
    );
    crownGem.scale.setScalar(1.45);
    spinnerGroup.add(crownGem);
    group.add(spinnerGroup);

    // 3D Parachute canopy & suspension lines (detaches cleanly upon landing)
    const parachute = new THREE.Group();
    parachute.position.y = 1.25;
    const canopy = new THREE.Mesh(
      chuteCanopyGeo,
      new THREE.MeshStandardMaterial({
        color: 0xd93025,
        roughness: 0.72,
        side: THREE.DoubleSide,
      })
    );
    canopy.position.y = 3.7;
    canopy.scale.set(1, 0.72, 1);
    parachute.add(canopy);

    const cordMat = new THREE.MeshBasicMaterial({ color: 0xe8e4d8 });
    const cordOffsets: Array<[number, number]> = [
      [-0.58, -0.58],
      [0.58, -0.58],
      [-0.58, 0.58],
      [0.58, 0.58],
    ];
    for (const [cx, cz] of cordOffsets) {
      const cord = new THREE.Mesh(chuteCordGeo, cordMat);
      cord.position.set(cx * 1.9, 2.05, cz * 1.9);
      cord.rotation.z = -cx * 0.42;
      cord.rotation.x = cz * 0.42;
      parachute.add(cord);
    }
    group.add(parachute);

    const lbl = createTextSprite('সাপ্লাই এয়ারড্রপ\n[F] লুট নিন', '#ffe042', 36, 4.8, 1.35);
    lbl.position.y = 2.65;
    group.add(lbl);

    scene.add(group);
    const crate: WorldLootCrate = {
      id: nextLootId++,
      type: LootType.WEAPON_SNIPER,
      x: dryPt.x,
      y: startY,
      z: dryPt.z,
      collected: false,
      group,
      spinner: spinnerGroup,
      crateSlot,
      hasGlbCrate: true,
      hasGlbWeapon: true,
      isAirdrop: true,
      falling: true,
      targetY,
      parachute,
      beacon,
    };
    lootCrates.push(crate);
    return crate;
  };

  // Guaranteed High-Tier Loot Ring right around Clock Tower Courtyard & Approach
  const peakLootRing: Array<[number, number, LootType]> = [
    [pKantajew.x - 10, pKantajew.z + 42, LootType.WEAPON_AR],
    [pKantajew.x + 12, pKantajew.z + 42, LootType.WEAPON_SNIPER],
    [pKantajew.x - 26, pKantajew.z + 24, LootType.WEAPON_SHOTGUN],
    [pKantajew.x + 28, pKantajew.z + 26, LootType.WEAPON_SMG],
    [pKantajew.x, pKantajew.z + 48, LootType.ARMOR_VEST],
    [pKantajew.x + 8, pKantajew.z - 42, LootType.MEDKIT],
    // Curated roadside & highway junction loot stops along the Dinajpur route network
    [-46, 36, LootType.WEAPON_AR],
    [48, 44, LootType.ARMOR_VEST],
    [48, 88, LootType.MEDKIT],
    [-86, -42, LootType.WEAPON_SMG],
    [-104, 14, LootType.WEAPON_SHOTGUN],
    [102, 24, LootType.WEAPON_SNIPER],
    [-6, 106, LootType.MEDKIT],
    [108, -74, LootType.WEAPON_AR],
  ];
  for (const [lx, lz, ltype] of peakLootRing) {
    const pt = terrain.findDryLandPos(lx, lz, 0);
    const roadY = roadNetwork ? roadNetwork.sampleRoadFloor(pt.x, pt.z, pt.y, 2.5) : -9999;
    spawnLootCrateAt(pt.x, Math.max(pt.y, roadY), pt.z, ltype);
  }

  // Spawn interior loot crates right inside enterable houses, stores, motels & Clock Tower halls!
  for (let idx = 0; idx < buildingAnchors.length; idx++) {
    const a = buildingAnchors[idx];
    if (a.archetype === 'clock_tower') {
      // Interior courtyard & ground-floor Clock Tower loot
      const ctPos = a.anchorGroup.position;
      spawnLootCrateAt(ctPos.x - 4.0, ctPos.y + 0.4, ctPos.z + 2.0, LootType.WEAPON_AR);
      spawnLootCrateAt(ctPos.x + 8.5, ctPos.y + 0.92, ctPos.z + 4.5, LootType.ARMOR_VEST);
      continue;
    }
    const bx = a.anchorGroup.position.x;
    const by = a.anchorGroup.position.y + 0.08;
    const bz = a.anchorGroup.position.z;
    const interiorType = (idx % 6) as LootType;
    spawnLootCrateAt(bx, by, bz, interiorType);
  }

  // Spawn loot crates across all 9 Dinajpur POIs
  const lootRng = mulberry32(884211);
  for (const poi of DINAJPUR_POIS) {
    const poiPos = getPoiPos(poi.id);
    const count = poi.tier === 'HIGH LOOT' ? 6 : 4;
    for (let i = 0; i < count; i++) {
      const ang = lootRng() * Math.PI * 2;
      const dist = (poi.id === 'kantajew' ? 38 : 12) + lootRng() * (poi.radius * 0.72);
      const lx = poiPos.x + Math.cos(ang) * dist;
      const lz = poiPos.z + Math.sin(ang) * dist;
      if (!isClearOfBuildings(lx, lz, 1.5)) continue;
      const pt = terrain.findDryLandPos(lx, lz, 0);
      const ltype = Math.floor(lootRng() * 6) as LootType;
      spawnLootCrateAt(pt.x, pt.y, pt.z, ltype);
    }
  }

  // Subscribe to progressive GLB streaming updates to hot-swap every repo model in-place!
  const unsubAssets = assetLibrary.subscribeAssets((kind, key) => {
    if (disposed) return;
    if (kind === 'terrain') {
      tryMountRepoTerrain();
    } else if (kind === 'building' && key) {
      for (const anchor of buildingAnchors) {
        if (anchor.archetype === key) {
          tryUpgradeBuildingAnchor(anchor);
        }
      }
    } else if (kind === 'decor' || kind === 'palm') {
      commitAvailableDecorBatches();
    } else if (kind === 'loot' || kind === 'weapon') {
      for (const crate of lootCrates) {
        tryUpgradeLootCrate(crate);
      }
    }
  });

  return {
    colliders,
    walkableSurfaces,
    meshCollider,
    sampleRoadFloor: (x: number, z: number, footY: number, maxStepUp = 1.45) =>
      roadNetwork ? roadNetwork.sampleRoadFloor(x, z, footY, maxStepUp) : -9999,
    isClearOfBuildings,
    lootCrates,
    waterMesh,
    skySprites,
    spawnLootCrateAt,
    spawnSupplyAirdropAt,
    update: (dt: number, elapsed: number, playerX: number, playerZ: number) => {
      atmosphere?.update(dt, elapsed, playerX, playerZ);
    },
    dispose: () => {
      disposed = true;
      unsubAssets();
      roadNetwork?.dispose();
      atmosphere?.dispose();
      fallbackTerrainGeo.dispose();
      fallbackTerrainMat.dispose();
      waterGeo.dispose();
      waterMat.dispose();
      crateBoxGeo.dispose();
      crateBandGeo.dispose();
      padGeo.dispose();
      ringGeo.dispose();
      beamGeo.dispose();
      spinnerGeo.dispose();
      airdropBodyGeo.dispose();
      airdropTrimGeo.dispose();
      airdropStripeGeo.dispose();
      airdropBeaconGeo.dispose();
      chuteCanopyGeo.dispose();
      chuteCordGeo.dispose();
      for (const sp of skySprites) {
        const mat = sp.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
      const isInsideNode = (obj: THREE.Object3D, ancestor: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (cur === ancestor) return true;
          cur = cur.parent;
        }
        return false;
      };
      const disposedLootMats = new Set<THREE.Material>();
      for (const crate of lootCrates) {
        crate.group.traverse((obj) => {
          const sp = obj as THREE.Sprite;
          if (sp.isSprite) {
            const sm = sp.material as THREE.SpriteMaterial;
            if (!disposedLootMats.has(sm)) {
              disposedLootMats.add(sm);
              sm.map?.dispose();
              sm.dispose();
            }
            return;
          }
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.material) {
            // Never dispose shared template materials owned by assetLibrary GLBs
            if (
              (crate.hasGlbCrate && !crate.isAirdrop && isInsideNode(obj, crate.crateSlot)) ||
              (crate.hasGlbWeapon && !crate.isAirdrop && isInsideNode(obj, crate.spinner))
            ) {
              return;
            }
            const ms = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of ms) {
              if (m && !disposedLootMats.has(m)) {
                disposedLootMats.add(m);
                m.dispose();
              }
            }
          }
        });
      }
      for (const im of decorInstancedMeshes) {
        im.dispose();
      }
      for (const g of creatorDisposableGeos) g.dispose();
      for (const m of creatorDisposableMats) m.dispose();
      for (const t of creatorDisposableTexs) t.dispose();
      plinthStoneTex.dispose();
      plazaPavingTex.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
}
