import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CHARACTERS, CharacterId, WeaponId } from './gameData';
import { applyDinajpurClockTowerRedesign } from './clockTowerRedesign';
import { detectDeviceMemoryProfile } from './webglUtils';

export type AnimStateKey =
  | 'idle_armed'
  | 'run_armed'
  | 'shoot'
  | 'strafe'
  | 'reload'
  | 'walk_unarmed'
  | 'idle_unarmed'
  | 'sprint_unarmed'
  | 'hard_landing'
  | 'crouch_armed'
  | 'swim'
  | 'death';

export type BuildingGlbKey = 'clock_tower' | 'house' | 'motel' | 'colorful' | 'store';

export type AssetKind = 'hero' | 'anim' | 'weapon' | 'building' | 'terrain' | 'decor' | 'palm' | 'loot';

export interface AssetProgressSnapshot {
  loaded: number;
  total: number;
  percent: number;
  done: boolean;
  complete: boolean;
  heroReady: boolean;
  label: string;
}

export interface ClonedHeroInstance {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  rightHandBone: THREE.Object3D | null;
  leftHandBone: THREE.Object3D | null;
  spineBone: THREE.Object3D | null;
  hipsBone: THREE.Object3D | null;
  spineBaseBone: THREE.Object3D | null;
  headBone: THREE.Object3D | null;
  leftUpLegBone: THREE.Object3D | null;
  leftLegBone: THREE.Object3D | null;
  leftFootBone: THREE.Object3D | null;
  rightUpLegBone: THREE.Object3D | null;
  rightLegBone: THREE.Object3D | null;
  rightFootBone: THREE.Object3D | null;
  applyTint: (charId: CharacterId) => void;
  setShadowCasting: (enabled: boolean) => void;
  dispose: () => void;
}

export interface InstancedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

export interface DecorCatalogEntry {
  parts: InstancedMeshPart[];
  boxSize: [number, number, number];
  boxCenter: [number, number, number];
}

// ============================================================================
// EXACT REPOSITORY PRE-BAKED ASSET MANIFEST (converted 1:1 from Godot .scn!)
// ============================================================================
const HERO_FBX_URL = '/assets/characters/hero_base.fbx';
const HERO_DIFFUSE_URL = '/assets/characters/hero_base_0.jpg?v=3';

const ANIM_FBX_SPECS: Array<{ key: AnimStateKey; url: string; inPlace: boolean }> = [
  { key: 'run_armed', url: '/assets/characters/anim_run_forward.fbx', inPlace: true },
  { key: 'shoot', url: '/assets/characters/anim_fire_burst.fbx', inPlace: true },
  { key: 'strafe', url: '/assets/characters/anim_strafe.fbx', inPlace: true },
  { key: 'reload', url: '/assets/characters/anim_reload.fbx', inPlace: true },
  { key: 'walk_unarmed', url: '/assets/characters/anim_start_walking.fbx', inPlace: true },
  { key: 'sprint_unarmed', url: '/assets/characters/anim_running_unarmed.fbx', inPlace: true },
  { key: 'hard_landing', url: '/assets/characters/anim_hard_landing.fbx', inPlace: true },
  { key: 'swim', url: '/assets/characters/anim_swimming.fbx', inPlace: true },
  { key: 'death', url: '/assets/characters/anim_death_forward.fbx', inPlace: false },
];

// Pre-oriented exact repo weapons (barrel already aligned to -Z, exact meter lengths!)
const WEAPON_GLB_SPECS: Record<WeaponId, { url: string; ref: number }> = {
  ar47: { url: '/assets/weapons/repo/clean_ak47.glb', ref: 1.06 },
  ump: { url: '/assets/weapons/repo/clean_ump.glb', ref: 0.78 },
  m1887: { url: '/assets/weapons/repo/clean_m1887.glb', ref: 0.94 },
  awm: { url: '/assets/weapons/repo/clean_awm.glb', ref: 1.18 },
};

// Exact repo buildings from dinajpur_map.gd PREBAKED_BUILDINGS table
const BUILDING_GLB_SPECS: Record<BuildingGlbKey, { url: string; ref: number }> = {
  clock_tower: { url: '/assets/models/repo/clean_clock_tower.glb', ref: 92.0 },
  house: { url: '/assets/models/repo/clean_ff_house.glb', ref: 11.2 },
  motel: { url: '/assets/models/repo/clean_motel.glb', ref: 8.6 },
  colorful: { url: '/assets/models/repo/clean_colorful.glb', ref: 40.0 },
  store: { url: '/assets/models/repo/clean_store.glb', ref: 23.0 },
};

const TERRAIN_GLB_URL = '/assets/models/repo/clean_terrain.glb';
const DECOR_GLB_URL = '/assets/models/repo/clean_dinajpur_decor.glb';
const PALM_GLB_URL = '/assets/models/repo/clean_palm.glb';
const LOOT_BOX_GLB_URL = '/assets/models/repo/clean_loot_box.glb';

// ============================================================================
// Bone-name normalization & animation track helpers
// ============================================================================
function normalizeBoneKey(name: string): string {
  const leaf = name.split('/').pop() ?? name;
  return leaf.replace(/^mixamorig[:_]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function collectBoneMap(root: THREE.Object3D): Map<string, string> {
  const map = new Map<string, string>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone || obj.type === 'Bone') {
      const key = normalizeBoneKey(obj.name);
      if (key && !map.has(key)) map.set(key, obj.name);
    }
  });
  return map;
}

function findHeroBone(root: THREE.Object3D, targetNormalized: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (((obj as THREE.Bone).isBone || obj.type === 'Bone') && normalizeBoneKey(obj.name) === targetNormalized) {
      found = obj;
    }
  });
  return found;
}

function sanitizeClipForSkeleton(
  rawClip: THREE.AnimationClip,
  outName: string,
  boneMap: Map<string, string>,
  inPlace: boolean
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of rawClip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawNode = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    if (prop !== 'position' && prop !== 'quaternion') continue;

    const norm = normalizeBoneKey(rawNode);
    const targetBone = boneMap.get(norm);
    if (!targetBone) continue;

    const cloned = track.clone();
    cloned.name = `${targetBone}.${prop}`;

    if (inPlace && prop === 'position' && norm === 'hips' && cloned.values.length >= 3) {
      const fx = cloned.values[0];
      const fz = cloned.values[2];
      for (let i = 0; i < cloned.values.length; i += 3) {
        cloned.values[i] = fx;
        cloned.values[i + 2] = fz;
      }
    }

    tracks.push(cloned);
  }

  return new THREE.AnimationClip(outName, rawClip.duration, tracks);
}

function subclipSeconds(clip: THREE.AnimationClip, name: string, startSec: number, endSec: number): THREE.AnimationClip {
  const clampedStart = Math.max(0, Math.min(startSec, clip.duration));
  const clampedEnd = Math.max(clampedStart + 0.05, Math.min(endSec, clip.duration));
  const newDur = clampedEnd - clampedStart;
  const newTracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const valSize = track.getValueSize();
    const times = track.times;
    const values = track.values;
    const outTimes: number[] = [];
    const outValues: number[] = [];

    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t >= clampedStart - 0.001 && t <= clampedEnd + 0.001) {
        outTimes.push(Math.max(0, t - clampedStart));
        for (let k = 0; k < valSize; k++) outValues.push(values[i * valSize + k]);
      }
    }

    if (outTimes.length < 2 && times.length >= 1) {
      let nearest = 0;
      let bestDist = Infinity;
      for (let i = 0; i < times.length; i++) {
        const d = Math.abs(times[i] - clampedStart);
        if (d < bestDist) {
          bestDist = d;
          nearest = i;
        }
      }
      outTimes.length = 0;
      outValues.length = 0;
      outTimes.push(0, newDur);
      for (let rep = 0; rep < 2; rep++) {
        for (let k = 0; k < valSize; k++) outValues.push(values[nearest * valSize + k]);
      }
    }

    const TrackCtor = track.constructor as new (
      name: string,
      times: ArrayLike<number>,
      values: ArrayLike<number>
    ) => THREE.KeyframeTrack;
    newTracks.push(new TrackCtor(track.name, outTimes, outValues));
  }

  return new THREE.AnimationClip(name, newDur, newTracks);
}

/**
 * Downscales oversized textures in-memory on 1GB-3GB low-RAM devices so WebGL VRAM
 * stays well inside mobile GPU budgets without altering desktop/high-RAM crispness.
 */
function downscaleTextureForRamBudget(tex: THREE.Texture | null | undefined, maxDim: number): void {
  if (!tex || maxDim >= 2048 || typeof document === 'undefined') return;
  const img = tex.image as (HTMLImageElement | HTMLCanvasElement | ImageBitmap) | undefined;
  if (!img) return;
  const w = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
  if (!w || !h || (w <= maxDim && h <= maxDim)) return;

  const scale = maxDim / Math.max(w, h);
  const nw = Math.max(64, Math.round(w * scale));
  const nh = Math.max(64, Math.round(h * scale));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = nw;
    canvas.height = nh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img as CanvasImageSource, 0, 0, nw, nh);
    // Release ImageBitmap immediately if supported so mobile RAM drops right away
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap && typeof img.close === 'function') {
      img.close();
    }
    tex.image = canvas;
    tex.generateMipmaps = maxDim >= 1024;
    if (!tex.generateMipmaps) {
      tex.minFilter = THREE.LinearFilter;
    }
    tex.needsUpdate = true;
  } catch {
    // Keep original texture if canvas resize is unsupported
  }
}

function disposeObjectHierarchyResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      std.map?.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.emissiveMap?.dispose();
      std.aoMap?.dispose();
      m.dispose();
    }
  });
}

/**
 * Ensures every loaded GLB material has sRGB color texture, sane outdoor PBR roughness/metalness,
 * downscales textures on 1GB-3GB low-RAM devices, and never renders pitch-black.
 */
function polishRepoMaterials(root: THREE.Object3D, doubleSidedOverride?: boolean): void {
  const maxTexDim = detectDeviceMemoryProfile().maxTextureSize;
  const seenTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
        if (!seenTextures.has(std.map)) {
          seenTextures.add(std.map);
          downscaleTextureForRamBudget(std.map, maxTexDim);
        }
        std.map.needsUpdate = true;
      }
      // On 1GB-2GB ultra-low-RAM phones, drop optional secondary PBR maps to save VRAM & shader cost
      if (maxTexDim <= 512) {
        if (std.normalMap) {
          std.normalMap.dispose();
          std.normalMap = null;
        }
        if (std.roughnessMap) {
          std.roughnessMap.dispose();
          std.roughnessMap = null;
        }
        if (std.metalnessMap) {
          std.metalnessMap.dispose();
          std.metalnessMap = null;
        }
      } else {
        for (const extraTex of [std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap]) {
          if (extraTex && !seenTextures.has(extraTex)) {
            seenTextures.add(extraTex);
            downscaleTextureForRamBudget(extraTex, maxTexDim);
          }
        }
      }
      if (typeof std.metalness === 'number') {
        std.metalness = Math.min(std.metalness, 0.45);
      }
      if (typeof std.roughness === 'number' && std.roughness < 0.2) {
        std.roughness = 0.4;
      }
      if (doubleSidedOverride) {
        std.side = THREE.DoubleSide;
      }
      std.needsUpdate = true;
    }
  });
}

function upgradeHeroFbxMaterials(root: THREE.Object3D, fallbackDiffuse: THREE.Texture | null): void {
  const maxTexDim = detectDeviceMemoryProfile().maxTextureSize;
  if (fallbackDiffuse) {
    downscaleTextureForRamBudget(fallbackDiffuse, maxTexDim);
  }

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const reflectorIndices = new Set<number>();

    const upgraded = rawMats.map((rawMat, matIdx) => {
      if (!rawMat) return rawMat;
      const isReflector = /reflector|marker/i.test(rawMat.name || '');
      if (isReflector) {
        reflectorIndices.add(matIdx);
        rawMat.dispose();
        const hidden = new THREE.MeshStandardMaterial({
          name: rawMat.name,
          visible: false,
          transparent: true,
          opacity: 0,
        });
        hidden.needsUpdate = true;
        return hidden;
      }

      const phong = rawMat as THREE.MeshPhongMaterial & THREE.MeshStandardMaterial;
      // Prefer our cleaned lightweight hero_base_0.jpg over the dirty FBX-embedded map, and free replaced embedded maps!
      const cleanMap = fallbackDiffuse ?? phong.map;
      if (fallbackDiffuse && phong.map && phong.map !== fallbackDiffuse) {
        phong.map.dispose();
      }
      if (phong.normalMap) phong.normalMap.dispose();
      if (phong.specularMap) phong.specularMap.dispose();
      if (cleanMap) {
        cleanMap.colorSpace = THREE.SRGBColorSpace;
        if (!fallbackDiffuse) downscaleTextureForRamBudget(cleanMap, maxTexDim);
        cleanMap.needsUpdate = true;
      }
      const next = new THREE.MeshStandardMaterial({
        name: rawMat.name,
        map: cleanMap ?? null,
        color: new THREE.Color(0xffffff),
        roughness: 0.68,
        metalness: 0.08,
        emissive: new THREE.Color(0x1b202b),
        emissiveIntensity: 0.28,
        transparent: false,
        opacity: 1,
        side: THREE.FrontSide,
      });
      next.needsUpdate = true;
      rawMat.dispose();
      return next;
    });

    // Also strip the Reflectors (3D protruding mocap marker spheres) geometry groups so they never cast shadows or render
    if (reflectorIndices.size > 0 && mesh.geometry && mesh.geometry.groups.length > 0) {
      mesh.geometry.groups = mesh.geometry.groups.filter((g) => !reflectorIndices.has(g.materialIndex ?? 0));
    }

    mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
  });
}

/**
 * Strips the Sketchfab AK-47 reload artifacts baked into clean_ak47.glb:
 *  - Duplicate floating second magazine on the left side (x < -0.02)
 *  - Two floating brass bullets hovering above the receiver (y > 0.115)
 * And re-centers the real AK-47 receiver/barrel squarely onto x = 0.0.
 */
function sanitizeAk47Geometry(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;

    const isGarbageVert = (vi: number): boolean => {
      const vx = pos.getX(vi);
      const vy = pos.getY(vi);
      return vx < -0.02 || vy > 0.115;
    };

    if (geo.index) {
      const srcIdx = geo.index.array;
      const kept: number[] = [];
      for (let t = 0; t + 2 < srcIdx.length; t += 3) {
        const a = srcIdx[t];
        const b = srcIdx[t + 1];
        const c = srcIdx[t + 2];
        if (isGarbageVert(a) || isGarbageVert(b) || isGarbageVert(c)) continue;
        kept.push(a, b, c);
      }
      geo.setIndex(kept);
    } else {
      const kept: number[] = [];
      for (let t = 0; t + 2 < pos.count; t += 3) {
        if (isGarbageVert(t) || isGarbageVert(t + 1) || isGarbageVert(t + 2)) continue;
        kept.push(t, t + 1, t + 2);
      }
      geo.setIndex(kept);
    }

    // Main AK-47 body centerline was shifted to x = +0.037 due to the side duplicate magazine; center it on x = 0!
    geo.translate(-0.037, 0, 0);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  });
}

function stripMicroFaceMeshes(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    const nm = obj.name;
    if (nm.includes('Caruncula') || nm.includes('Teeth') || nm.includes('BrowsLashes')) {
      toRemove.push(obj);
    }
  });
  for (const r of toRemove) {
    r.parent?.remove(r);
  }
}

function extractNodeParts(node: THREE.Object3D): InstancedMeshPart[] {
  const parts: InstancedMeshPart[] = [];
  node.updateMatrixWorld(true);
  const invNode = node.matrixWorld.clone().invert();

  node.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const relMat = invNode.clone().multiply(mesh.matrixWorld);
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(relMat);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.length === 1) {
      parts.push({ geometry: geo, material: mats[0] });
    } else if (geo.groups && geo.groups.length > 0 && geo.index) {
      // Split multi-material indexed mesh cleanly into 1 InstancedMesh-compatible BufferGeometry per material
      const posAttr = geo.getAttribute('position');
      const normAttr = geo.getAttribute('normal');
      const uvAttr = geo.getAttribute('uv');
      const idxArr = geo.index.array;
      for (const grp of geo.groups) {
        const subMat = mats[grp.materialIndex ?? 0] ?? mats[0];
        const subIdx = new Uint32Array(grp.count);
        for (let k = 0; k < grp.count; k++) {
          subIdx[k] = idxArr[grp.start + k];
        }
        const subGeo = new THREE.BufferGeometry();
        subGeo.setAttribute('position', posAttr);
        if (normAttr) subGeo.setAttribute('normal', normAttr);
        if (uvAttr) subGeo.setAttribute('uv', uvAttr);
        subGeo.setIndex(new THREE.BufferAttribute(subIdx, 1));
        subGeo.computeBoundingBox();
        subGeo.computeBoundingSphere();
        parts.push({ geometry: subGeo, material: subMat });
      }
      // Dispose the intermediate wrapper geometry (subGeo keeps references to shared attributes)
      geo.index = null;
      geo.attributes = {};
      geo.dispose();
    } else {
      parts.push({ geometry: geo, material: mats[0] });
    }
  });
  return parts;
}

// ============================================================================
// Singleton Progressive Asset Library (100% Authentic GitHub Repo Models!)
// ============================================================================
type ProgressListener = (snap: AssetProgressSnapshot) => void;
type AssetListener = (kind: AssetKind, key?: string) => void;

class AssetLibrary {
  private fbxLoader = new FBXLoader();
  private gltfLoader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();

  private started = false;
  private loadedCount = 0;
  private totalCount = 0;
  private statusLabel = 'Preparing Dinajpur assets...';

  private heroTemplate: THREE.Group | null = null;
  private heroDiffuseTex: THREE.Texture | null = null;
  private heroBoneMap = new Map<string, string>();
  private heroAnimClips = new Map<AnimStateKey, THREE.AnimationClip>();

  private weaponTemplates = new Map<WeaponId, THREE.Group>();
  private buildingTemplates = new Map<BuildingGlbKey, { root: THREE.Group; ref: number }>();
  private terrainTemplate: THREE.Group | null = null;
  private decorCatalog = new Map<string, DecorCatalogEntry>();
  private lootBoxTemplate: THREE.Group | null = null;

  private progressListeners = new Set<ProgressListener>();
  private assetListeners = new Set<AssetListener>();

  public get progress(): AssetProgressSnapshot {
    return this.getProgress();
  }

  public getProgress(): AssetProgressSnapshot {
    const total = Math.max(1, this.totalCount);
    const done = this.started && this.loadedCount >= total;
    const percent = Math.min(100, Math.round((this.loadedCount / total) * 100));
    return {
      loaded: this.loadedCount,
      total,
      percent,
      done,
      complete: done,
      heroReady: this.heroTemplate !== null,
      label: this.statusLabel,
    };
  }

  public subscribeProgress(cb: ProgressListener): () => void {
    this.progressListeners.add(cb);
    cb(this.getProgress());
    return () => this.progressListeners.delete(cb);
  }

  public subscribeAssets(cb: AssetListener): () => void {
    this.assetListeners.add(cb);
    return () => this.assetListeners.delete(cb);
  }

  private emitProgress(label?: string): void {
    if (label) this.statusLabel = label;
    const snap = this.getProgress();
    this.progressListeners.forEach((cb) => cb(snap));
  }

  private bumpProgress(label?: string): void {
    this.loadedCount = Math.min(this.totalCount, this.loadedCount + 1);
    this.emitProgress(label);
  }

  private emitAsset(kind: AssetKind, key?: string): void {
    this.assetListeners.forEach((cb) => cb(kind, key));
  }

  public startStreaming(): void {
    if (this.started) return;
    this.started = true;
    const profile = detectDeviceMemoryProfile();
    const animSpecs = profile.isUltraLowRam
      ? ANIM_FBX_SPECS.filter((s) => s.key !== 'strafe' && s.key !== 'hard_landing' && s.key !== 'swim')
      : ANIM_FBX_SPECS;
    const includeLegacyPalm = !profile.isUltraLowRam;
    // 1 hero + 4 weapons + 1 terrain + 1 clock_tower + 1 decor pack + optional palm + 1 loot + 4 buildings + anims
    this.totalCount = 1 + 4 + 1 + 1 + 1 + (includeLegacyPalm ? 1 : 0) + 1 + 4 + animSpecs.length;
    this.loadedCount = 0;
    this.emitProgress(
      profile.isLowRam
        ? 'Loading Lite Mode 3D Assets (1-3GB RAM)...'
        : 'Loading 3D Hero, Weapons & Dinajpur Map...'
    );
    void this.runStreamPipeline(animSpecs, includeLegacyPalm, profile.assetConcurrency);
  }

  private async runWithConcurrency(tasks: Array<() => Promise<void>>, limit: number): Promise<void> {
    const workers = Math.max(1, Math.min(limit, tasks.length));
    let cursor = 0;
    const runWorker = async () => {
      while (cursor < tasks.length) {
        const idx = cursor++;
        await tasks[idx]();
      }
    };
    await Promise.all(Array.from({ length: workers }, () => runWorker()));
  }

  private async runStreamPipeline(
    animSpecs: Array<{ key: AnimStateKey; url: string; inPlace: boolean }>,
    includeLegacyPalm: boolean,
    concurrency: number
  ): Promise<void> {
    // Tier 1: Hero FBX + Weapons + Terrain + Clock Tower (concurrency-bounded to avoid 1GB/2GB OOM spikes!)
    await this.runWithConcurrency(
      [
        () => this.loadHeroFbx(),
        () => this.loadWeaponGlb('ar47'),
        () => this.loadWeaponGlb('ump'),
        () => this.loadWeaponGlb('m1887'),
        () => this.loadWeaponGlb('awm'),
        () => this.loadTerrainGlb(),
        () => this.loadBuildingGlb('clock_tower'),
      ],
      concurrency
    );

    // Tier 2: Decor Pack + optional Legacy Palm + Loot Box + 4 Building Kits
    this.emitProgress('Loading Dinajpur Trees, Houses & Props...');
    const tier2Tasks: Array<() => Promise<void>> = [
      () => this.loadDecorPackGlb(),
      () => this.loadLootBoxGlb(),
      () => this.loadBuildingGlb('house'),
      () => this.loadBuildingGlb('motel'),
      () => this.loadBuildingGlb('colorful'),
      () => this.loadBuildingGlb('store'),
    ];
    if (includeLegacyPalm) {
      tier2Tasks.splice(1, 0, () => this.loadLegacyPalmGlb());
    }
    await this.runWithConcurrency(tier2Tasks, concurrency);

    // Tier 3: Mixamo FBX Animation Clips (sequentially so temporary FBX geometry is freed immediately)
    this.emitProgress('Loading Character Animations...');
    for (const spec of animSpecs) {
      await this.loadAnimFbx(spec.key, spec.url, spec.inPlace);
    }

    this.emitProgress('All Dinajpur 3D Models Ready!');
  }

  private loadFbx(url: string): Promise<THREE.Group> {
    return new Promise((resolve, reject) => {
      this.fbxLoader.load(url, resolve, undefined, reject);
    });
  }

  private loadGlb(url: string): Promise<THREE.Group> {
    return new Promise((resolve, reject) => {
      this.gltfLoader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
    });
  }

  private loadTexture(url: string): Promise<THREE.Texture | null> {
    return new Promise((resolve) => {
      this.texLoader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
  }

  private async loadHeroFbx(): Promise<void> {
    try {
      const [fbx, diffuseTex] = await Promise.all([
        this.loadFbx(HERO_FBX_URL),
        this.loadTexture(HERO_DIFFUSE_URL),
      ]);
      this.heroDiffuseTex = diffuseTex;
      stripMicroFaceMeshes(fbx);
      upgradeHeroFbxMaterials(fbx, this.heroDiffuseTex);

      this.heroBoneMap = collectBoneMap(fbx);

      const wrapper = new THREE.Group();
      wrapper.name = 'HeroFbxRoot';
      fbx.rotation.y = Math.PI;
      fbx.updateMatrixWorld(true);

      const box = new THREE.Box3().setFromObject(fbx);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const s = size.y > 0.001 ? 1.8 / size.y : 0.01;
      fbx.scale.multiplyScalar(s);
      fbx.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      wrapper.add(fbx);

      if (fbx.animations && fbx.animations.length > 0) {
        const idleClip = sanitizeClipForSkeleton(fbx.animations[0], 'idle_armed', this.heroBoneMap, true);
        if (idleClip.tracks.length > 0) {
          this.heroAnimClips.set('idle_armed', idleClip);
        }
      }

      this.heroTemplate = wrapper;
      this.emitAsset('hero');
    } catch (err) {
      console.warn('[AssetLibrary] hero_base.fbx load failed:', err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadAnimFbx(key: AnimStateKey, url: string, inPlace: boolean): Promise<void> {
    try {
      if (this.heroBoneMap.size === 0) return;
      const fbx = await this.loadFbx(url);
      const rawClip = fbx.animations?.[0];
      if (rawClip) {
        const clean = sanitizeClipForSkeleton(rawClip, key, this.heroBoneMap, inPlace);
        if (clean.tracks.length > 0) {
          if (key === 'walk_unarmed' && clean.duration > 2.2) {
            const idleUnarmed = subclipSeconds(clean, 'idle_unarmed', 0.0, 0.35);
            const steadyWalk = subclipSeconds(clean, 'walk_unarmed', 1.45, Math.min(2.55, clean.duration));
            this.heroAnimClips.set('idle_unarmed', idleUnarmed);
            this.heroAnimClips.set('walk_unarmed', steadyWalk);
          } else if (key === 'hard_landing') {
            // Do NOT slice hard_landing as crouch_armed (that was a head-down fall recovery loop).
            // Tactical upright crouch is driven smoothly via procedural leg/hip pose in characterMesh.ts.
            this.heroAnimClips.set('hard_landing', clean);
          } else {
            this.heroAnimClips.set(key, clean);
          }
          this.emitAsset('anim', key);
        }
      }
      // Free temporary FBX skeleton/mesh/texture memory immediately after extracting the animation clip
      disposeObjectHierarchyResources(fbx);
    } catch (err) {
      console.warn(`[AssetLibrary] Failed to load animation ${key}:`, err);
    } finally {
      this.bumpProgress();
    }
  }

  /**
   * Loads exact pre-baked repo weapon GLB (already centered & barrel-aligned along -Z in Godot!).
   */
  private async loadWeaponGlb(weaponId: WeaponId): Promise<void> {
    const spec = WEAPON_GLB_SPECS[weaponId];
    try {
      const raw = await this.loadGlb(spec.url);
      if (weaponId === 'ar47') {
        sanitizeAk47Geometry(raw);
      }
      polishRepoMaterials(raw, false);
      raw.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
        }
      });
      this.weaponTemplates.set(weaponId, raw);
      this.emitAsset('weapon', weaponId);
    } catch (err) {
      console.warn(`[AssetLibrary] Weapon GLB failed (${weaponId}):`, err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadTerrainGlb(): Promise<void> {
    try {
      const raw = await this.loadGlb(TERRAIN_GLB_URL);
      polishRepoMaterials(raw, false);
      raw.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const isWater = obj.name.toLowerCase().includes('water');
        mesh.castShadow = false;
        mesh.receiveShadow = !isWater;
        if (isWater) {
          // Extend the repo's OceanWater plane seamlessly to the 950m horizon with zero double-layer seam
          mesh.scale.set(2.4, 1, 2.4);
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          if (isWater) {
            std.transparent = true;
            std.opacity = 0.86;
            std.roughness = 0.22;
            std.metalness = 0.24;
            std.side = THREE.DoubleSide;
          } else {
            std.roughness = 0.94;
            std.metalness = 0.02;
          }
          std.needsUpdate = true;
        }
      });
      this.terrainTemplate = raw;
      this.emitAsset('terrain');
    } catch (err) {
      console.warn('[AssetLibrary] Terrain GLB failed:', err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadBuildingGlb(key: BuildingGlbKey): Promise<void> {
    const spec = BUILDING_GLB_SPECS[key];
    try {
      const raw = await this.loadGlb(spec.url);
      // All enterable buildings (Clock Tower, houses, motels, stores) need DoubleSide so interiors & doorways never backface-cull
      polishRepoMaterials(raw, true);
      if (key === 'clock_tower') {
        applyDinajpurClockTowerRedesign(raw);
      }
      this.buildingTemplates.set(key, { root: raw, ref: spec.ref });
      this.emitAsset('building', key);
    } catch (err) {
      console.warn(`[AssetLibrary] Building GLB failed (${key}):`, err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadDecorPackGlb(): Promise<void> {
    try {
      const raw = await this.loadGlb(DECOR_GLB_URL);
      polishRepoMaterials(raw, false);

      // Root node in clean_dinajpur_decor.glb is CleanDinajpurDecor; its children are the 31 named props!
      const container = raw.children.length === 1 && raw.children[0].children.length > 5 ? raw.children[0] : raw;
      for (const child of container.children) {
        const name = child.name;
        if (!name) continue;
        const isFoliage = name.includes('tree') || name.includes('palm');
        if (isFoliage) {
          polishRepoMaterials(child, true);
        }
        const parts = extractNodeParts(child);
        if (parts.length === 0) continue;

        const bounds = new THREE.Box3();
        for (const p of parts) {
          if (p.geometry.boundingBox) bounds.union(p.geometry.boundingBox);
        }
        const bSize = new THREE.Vector3();
        const bCenter = new THREE.Vector3();
        if (!bounds.isEmpty()) {
          bounds.getSize(bSize);
          bounds.getCenter(bCenter);
        }

        let boxSize: [number, number, number] = [
          Math.max(0.2, bSize.x || 1),
          Math.max(0.2, bSize.y || 1),
          Math.max(0.2, bSize.z || 1),
        ];
        const extrasBox = (child.userData as { box_size?: number[] } | undefined)?.box_size;
        if (Array.isArray(extrasBox) && extrasBox.length === 3) {
          boxSize = [extrasBox[0], extrasBox[1], extrasBox[2]];
        }
        const boxCenter: [number, number, number] = [bCenter.x, bCenter.y, bCenter.z];
        this.decorCatalog.set(name, { parts, boxSize, boxCenter });
      }
      this.emitAsset('decor');
    } catch (err) {
      console.warn('[AssetLibrary] Decor pack GLB failed:', err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadLegacyPalmGlb(): Promise<void> {
    try {
      const raw = await this.loadGlb(PALM_GLB_URL);
      polishRepoMaterials(raw, true);
      const parts = extractNodeParts(raw);
      if (parts.length > 0) {
        this.decorCatalog.set('legacy_palm', {
          parts,
          boxSize: [0.54, 1.0, 0.54],
          boxCenter: [0, 0.5, 0],
        });
        this.emitAsset('palm');
      }
    } catch (err) {
      console.warn('[AssetLibrary] Legacy palm GLB failed:', err);
    } finally {
      this.bumpProgress();
    }
  }

  private async loadLootBoxGlb(): Promise<void> {
    try {
      const raw = await this.loadGlb(LOOT_BOX_GLB_URL);
      polishRepoMaterials(raw, false);
      this.lootBoxTemplate = raw;
      this.emitAsset('loot');
    } catch (err) {
      console.warn('[AssetLibrary] Loot box GLB failed:', err);
    } finally {
      this.bumpProgress();
    }
  }

  // ==========================================================================
  // Public Clone / Accessor APIs
  // ==========================================================================
  public hasHero(): boolean {
    return this.heroTemplate !== null;
  }

  public hasWeapon(weaponId: WeaponId): boolean {
    return this.weaponTemplates.has(weaponId);
  }

  public hasBuilding(key: BuildingGlbKey): boolean {
    return this.buildingTemplates.has(key);
  }

  public hasTerrain(): boolean {
    return this.terrainTemplate !== null;
  }

  public hasDecor(propId: string): boolean {
    return this.decorCatalog.has(propId);
  }

  public hasLootBox(): boolean {
    return this.lootBoxTemplate !== null;
  }

  public getDecorEntry(propId: string): DecorCatalogEntry | null {
    return this.decorCatalog.get(propId) ?? null;
  }

  public getAnimClip(key: AnimStateKey): THREE.AnimationClip | null {
    return this.heroAnimClips.get(key) ?? null;
  }

  public getAllAnimClips(): Map<AnimStateKey, THREE.AnimationClip> {
    return this.heroAnimClips;
  }

  public cloneTerrainGlb(): THREE.Group | null {
    if (!this.terrainTemplate) return null;
    return this.terrainTemplate.clone(true);
  }

  public cloneHeroFbx(charId: CharacterId, castShadows: boolean): ClonedHeroInstance | null {
    if (!this.heroTemplate) return null;
    const cloned = SkeletonUtils.clone(this.heroTemplate) as THREE.Group;

    const clonedMats: THREE.Material[] = [];
    const tintableMats: THREE.MeshStandardMaterial[] = [];

    cloned.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadows;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;

      const isBodyOrHat = mesh.name.includes('Body') || mesh.name.includes('Hat') || mesh.name.includes('Suit');
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const dup = m.clone();
          clonedMats.push(dup);
          if (isBodyOrHat && (dup as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            tintableMats.push(dup as THREE.MeshStandardMaterial);
          }
          return dup;
        });
      } else if (mesh.material) {
        const dup = mesh.material.clone();
        clonedMats.push(dup);
        if (isBodyOrHat && (dup as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          tintableMats.push(dup as THREE.MeshStandardMaterial);
        }
        mesh.material = dup;
      }
    });

    const applyTint = (cid: CharacterId) => {
      const spec = CHARACTERS[cid] ?? CHARACTERS.rocky;
      const tint = new THREE.Color(spec.fbxTint);
      for (const m of tintableMats) {
        m.color.copy(tint);
      }
    };
    applyTint(charId);

    const setShadowCasting = (enabled: boolean) => {
      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = enabled;
      });
    };

    const mixer = new THREE.AnimationMixer(cloned);
    const rightHandBone = findHeroBone(cloned, 'righthand');
    const leftHandBone = findHeroBone(cloned, 'lefthand');
    const spineBone = findHeroBone(cloned, 'spine2') ?? findHeroBone(cloned, 'spine1');
    const hipsBone = findHeroBone(cloned, 'hips');
    const spineBaseBone = findHeroBone(cloned, 'spine');
    const headBone = findHeroBone(cloned, 'head');
    const leftUpLegBone = findHeroBone(cloned, 'leftupleg');
    const leftLegBone = findHeroBone(cloned, 'leftleg');
    const leftFootBone = findHeroBone(cloned, 'leftfoot');
    const rightUpLegBone = findHeroBone(cloned, 'rightupleg');
    const rightLegBone = findHeroBone(cloned, 'rightleg');
    const rightFootBone = findHeroBone(cloned, 'rightfoot');

    return {
      root: cloned,
      mixer,
      rightHandBone,
      leftHandBone,
      spineBone,
      hipsBone,
      spineBaseBone,
      headBone,
      leftUpLegBone,
      leftLegBone,
      leftFootBone,
      rightUpLegBone,
      rightLegBone,
      rightFootBone,
      applyTint,
      setShadowCasting,
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(cloned);
        for (const m of clonedMats) m.dispose();
      },
    };
  }

  public cloneWeaponGlb(weaponId: WeaponId): THREE.Group | null {
    const tpl = this.weaponTemplates.get(weaponId);
    if (!tpl) return null;
    return tpl.clone(true);
  }

  public cloneBuildingGlb(key: BuildingGlbKey, targetMetric: number, castShadow: boolean): THREE.Group | null {
    const entry = this.buildingTemplates.get(key);
    if (!entry) return null;
    const inst = entry.root.clone(true);
    const s = targetMetric / entry.ref;
    inst.scale.setScalar(s);
    inst.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
      }
    });
    return inst;
  }

  public cloneLootBoxGlb(): THREE.Group | null {
    if (!this.lootBoxTemplate) return null;
    return this.lootBoxTemplate.clone(true);
  }
}

export const assetLibrary = new AssetLibrary();
