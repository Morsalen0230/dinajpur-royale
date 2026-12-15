import * as THREE from 'three';
import { TerrainHeightmap } from './terrainHeightmap';
import { SpatialMeshCollider } from './worldCollision';
import { detectDeviceMemoryProfile } from './webglUtils';

/**
 * Shared Dinajpur Island paved road polylines (world X, Z coordinates).
 * Used 1:1 by both the 3D solid highway builder AND MinimapCanvas.tsx
 * so the real 3D roads on the terrain match the minimap routes identically.
 */
export const DINAJPUR_ROAD_ROUTES: Array<Array<[number, number]>> = [
  // 1. West Highway: Rajbari -> HSTU -> Boro Math & Station
  [
    [-88, -42],
    [-108, -22],
    [-110, 12],
    [-108, 56],
    [-86, 110],
  ],
  // 2. South Coastal Highway: Boro Math -> Litchi Orchards -> Ramsagar Bridge South
  [
    [-86, 110],
    [-44, 116],
    [-6, 108],
    [26, 98],
    [48, 86],
  ],
  // 2b. Ramsagar Lakeside Highway (East of Bridge South)
  [
    [48, 86],
    [68, 102],
    [98, 96],
    [116, 70],
  ],
  // 3. East Highway: Ramsagar Bridge North -> Swapnapuri -> Barapukuria Mine
  [
    [48, 46],
    [70, 32],
    [106, 26],
    [124, -14],
    [114, -74],
  ],
  // 4. North Ridge Highway: Barapukuria -> North Pass -> Rajbari
  [
    [114, -74],
    [72, -104],
    [18, -100],
    [-46, -102],
    [-88, -96],
    [-108, -68],
    [-88, -42],
  ],
  // 5. Central Cross-Island Avenue: HSTU -> Clock Tower South Boulevard -> Ramsagar Bridge North
  [
    [-110, 12],
    [-68, 18],
    [-46, 38],
    [0, 46],
    [48, 46],
  ],
  // 6. Central South Link: Clock Tower South Entrance -> Litchi Orchards
  [
    [0, 46],
    [-2, 76],
    [-6, 108],
  ],
  // 7. Central North Link: North Ridge Pass -> Clock Tower North Gate
  [
    [18, -100],
    [4, -78],
    [0, -60],
  ],
  // 8. Punarbhaba River Road: Ramsagar Bridge North -> Punarbhaba Bridge -> Barapukuria
  [
    [48, 46],
    [54, 10],
    [68, -22],
    [80, -46],
    [100, -74],
    [114, -74],
  ],
];

export interface RoadPropColliderSpec {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface RoadNetworkHandle {
  group: THREE.Group;
  snapToTerrainMesh: (terrainMeshRoot: THREE.Object3D) => void;
  sampleRoadFloor: (x: number, z: number, footY: number, maxStepUp?: number) => number;
  propColliders: RoadPropColliderSpec[];
  dispose: () => void;
}

function createAsphaltRoadTexture(): THREE.CanvasTexture {
  const isUltraLite = detectDeviceMemoryProfile().isUltraLowRam;
  const dim = isUltraLite ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(dim / 512, dim / 512);
    // Solid opaque roadbed cross-section:
    // 0..48 & 464..512 = sloped earthen/terracotta brick embankment skirts
    // 48..76 & 436..464 = Dinajpur red-brick highway curb shoulders
    // 76..436 = deep rich weathered charcoal-black tarmac asphalt
    ctx.fillStyle = '#5c4b3a';
    ctx.fillRect(0, 0, 512, 512);

    // Terracotta brick road shoulders
    ctx.fillStyle = '#8f593c';
    ctx.fillRect(42, 0, 38, 512);
    ctx.fillRect(432, 0, 38, 512);
    ctx.fillStyle = '#5e3521';
    for (let y = 0; y < 512; y += 28) {
      ctx.fillRect(42, y, 38, 3);
      ctx.fillRect(432, y, 38, 3);
    }

    // Rich dark charcoal asphalt road surface
    const tarmacGrad = ctx.createLinearGradient(76, 0, 436, 0);
    tarmacGrad.addColorStop(0.0, '#3a3e45');
    tarmacGrad.addColorStop(0.18, '#2d3138');
    tarmacGrad.addColorStop(0.5, '#353a42');
    tarmacGrad.addColorStop(0.82, '#2d3138');
    tarmacGrad.addColorStop(1.0, '#3a3e45');
    ctx.fillStyle = tarmacGrad;
    ctx.fillRect(76, 0, 360, 512);

    // Crisp stone aggregate grain for realistic close-up tarmac detail
    let seed = 41923;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const grainCount = isUltraLite ? 1400 : 4200;
    for (let i = 0; i < grainCount; i++) {
      const gx = 78 + rand() * 356;
      const gy = rand() * 512;
      const tone = 30 + Math.floor(rand() * 48);
      ctx.fillStyle = `rgba(${tone},${tone + 2},${tone + 5},0.36)`;
      ctx.fillRect(gx, gy, 2 + rand() * 2.4, 2 + rand() * 2.4);
    }

    // Worn darker wheel tracks on left & right lanes
    ctx.fillStyle = 'rgba(16, 18, 22, 0.34)';
    ctx.fillRect(142, 0, 46, 512);
    ctx.fillRect(324, 0, 46, 512);

    // Crisp bright white highway lane edge lines
    ctx.fillStyle = '#eceae0';
    ctx.fillRect(88, 0, 10, 512);
    ctx.fillRect(414, 0, 10, 512);

    // High-visibility golden-yellow dashed Dinajpur highway centerline
    ctx.fillStyle = '#ffd24c';
    for (let y = 18; y < 512; y += 128) {
      ctx.fillRect(249, y, 14, 78);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = isUltraLite ? 1 : 2;
  return tex;
}

function createJunctionRoundaboutTexture(): THREE.CanvasTexture {
  const isUltraLite = detectDeviceMemoryProfile().isUltraLowRam;
  const dim = isUltraLite ? 128 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.scale(dim / 256, dim / 256);
    ctx.fillStyle = '#333840';
    ctx.fillRect(0, 0, 256, 256);

    // Brick outer border ring
    ctx.strokeStyle = '#8f593c';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.stroke();

    // White circular lane marking
    ctx.strokeStyle = '#eceae0';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 104, 0, Math.PI * 2);
    ctx.stroke();

    // Golden dashed roundabout guidance ring
    ctx.save();
    ctx.setLineDash([16, 14]);
    ctx.strokeStyle = '#ffd24c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Central painted traffic island
    ctx.fillStyle = '#8f593c';
    ctx.beginPath();
    ctx.arc(128, 128, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4e8a35';
    ctx.beginPath();
    ctx.arc(128, 128, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createHighwaySignTexture(topLine: string, bottomLine: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c5c36';
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = '#f5f7f2';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 228);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(34, 126, 444, 3);

    ctx.font = '700 44px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff9d6';
    ctx.fillText(topLine, 256, 74);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(bottomLine, 256, 180);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface RoadVertexMeta {
  x: number;
  z: number;
  lift: number;
  /** Cross-section group index so edges match crowned center height */
  sliceIdx: number;
  role: 'skirtL' | 'edgeL' | 'center' | 'edgeR' | 'skirtR';
}

interface PlacedPropRef {
  x: number;
  z: number;
  yOffset: number;
  obj?: THREE.Object3D;
  inst?: THREE.InstancedMesh;
  instIdx?: number;
  rotY?: number;
}

/**
 * Builds a real, solid 3D crowned Dinajpur asphalt highway network with sloped brick/earth
 * roadbed embankments, junction roundabouts, Bengali highway signboards, reflector bollards,
 * and boulevard streetlamps. Exposes `snapToTerrainMesh()` to conform millimeter-accurately
 * to `clean_terrain.glb` as soon as the high-detail repo terrain finishes loading.
 */
export function buildDinajpurRoadNetwork(
  scene: THREE.Scene,
  terrain: TerrainHeightmap,
  isClearOfBuildings: (wx: number, wz: number, pad?: number) => boolean
): RoadNetworkHandle {
  const group = new THREE.Group();
  const roadHalfW = 3.25; // 6.5m wide two-lane highway
  const skirtHalfW = 4.15; // 8.3m wide solid embankment base

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertexMeta: RoadVertexMeta[] = [];
  const sliceSamples: Array<{ lx: number; lz: number; cx: number; cz: number; rx: number; rz: number }> = [];
  const bollardSpots: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const placedProps: PlacedPropRef[] = [];

  const waterClearY = terrain.waterLevelY + 0.22;

  const isDryAndRoutable = (x: number, z: number): boolean => {
    const h = terrain.getGroundHeight(x, z);
    if (h <= waterClearY) return false;
    // Skip the steel-arch Ramsagar bridge deck span (the 3D bridge deck itself connects the two road ends!)
    if (Math.abs(x - 48) < 6.2 && z > 49.0 && z < 83.0) return false;
    // Only skip if directly inside a building core (use tight pad = -0.5 so roads smoothly skirt compounds without breaking!)
    if (!isClearOfBuildings(x, z, -0.5)) return false;
    return true;
  };

  let vOffset = 0;

  for (const route of DINAJPUR_ROAD_ROUTES) {
    if (route.length < 2) continue;
    const ctrlPts = route.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'centripetal', 0.45);
    const totalLen = curve.getLength();
    const steps = Math.max(10, Math.ceil(totalLen / 2.4));

    interface CrossSection {
      valid: boolean;
      sliceIdx: number;
      sLx: number;
      sLz: number;
      lx: number;
      lz: number;
      cx: number;
      cz: number;
      rx: number;
      rz: number;
      sRx: number;
      sRz: number;
      baseY: number;
      vCoord: number;
    }

    const sections: CrossSection[] = [];
    let accumDist = 0;
    let prevPt: THREE.Vector3 | null = null;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const lenXZ = Math.hypot(tan.x, tan.z) || 1;
      const tx = tan.x / lenXZ;
      const tz = tan.z / lenXZ;
      // Right perpendicular in XZ: when forward=(0,0,-1), right=(+1,0,0)
      const px = -tz;
      const pz = tx;

      if (prevPt) {
        accumDist += Math.hypot(pt.x - prevPt.x, pt.z - prevPt.z);
      }
      prevPt = pt;

      const sLx = pt.x - px * skirtHalfW;
      const sLz = pt.z - pz * skirtHalfW;
      const lx = pt.x - px * roadHalfW;
      const lz = pt.z - pz * roadHalfW;
      const rx = pt.x + px * roadHalfW;
      const rz = pt.z + pz * roadHalfW;
      const sRx = pt.x + px * skirtHalfW;
      const sRz = pt.z + pz * skirtHalfW;

      const valid = isDryAndRoutable(pt.x, pt.z);
      const hL = terrain.getGroundHeight(lx, lz);
      const hC = terrain.getGroundHeight(pt.x, pt.z);
      const hR = terrain.getGroundHeight(rx, rz);
      const baseY = Math.max(hL, hC, hR);

      const sliceIdx = sliceSamples.length;
      sliceSamples.push({ lx, lz, cx: pt.x, cz: pt.z, rx, rz });

      sections.push({
        valid,
        sliceIdx,
        sLx,
        sLz,
        lx,
        lz,
        cx: pt.x,
        cz: pt.z,
        rx,
        rz,
        sRx,
        sRz,
        baseY,
        vCoord: accumDist / 11.0,
      });

      // Reflective roadside bollards every ~24m on alternating sides
      if (valid && i > 2 && i < steps - 2 && i % 10 === 0) {
        const side = (i / 10) % 2 === 0 ? 1 : -1;
        const bx = pt.x + px * (roadHalfW + 0.72) * side;
        const bz = pt.z + pz * (roadHalfW + 0.72) * side;
        const bh = terrain.getGroundHeight(bx, bz);
        if (bh > waterClearY && isClearOfBuildings(bx, bz, 0.8)) {
          bollardSpots.push({ x: bx, y: bh, z: bz, yaw: Math.atan2(tx, tz) });
        }
      }
    }

    // Stitch consecutive valid sections into a 4-panel-wide solid 3D crowned highway prism
    // 5 vertices per row: [0:skirtL, 1:edgeL, 2:center, 3:edgeR, 4:skirtR]
    // Correct upward (+Y) CCW winding: (a_j, a_{j+1}, b_{j+1}) and (a_j, b_{j+1}, b_j)!
    for (let i = 0; i < sections.length - 1; i++) {
      const a = sections[i];
      const b = sections[i + 1];
      if (!a.valid || !b.valid) continue;

      const base = vOffset;
      const pushRow = (s: CrossSection) => {
        const ySkirt = s.baseY - 0.85;
        const yEdge = s.baseY + 0.12;
        const yCenter = s.baseY + 0.18;
        positions.push(
          s.sLx, ySkirt, s.sLz,
          s.lx, yEdge, s.lz,
          s.cx, yCenter, s.cz,
          s.rx, yEdge, s.rz,
          s.sRx, ySkirt, s.sRz
        );
        uvs.push(
          0.0, s.vCoord,
          0.11, s.vCoord,
          0.5, s.vCoord,
          0.89, s.vCoord,
          1.0, s.vCoord
        );
        vertexMeta.push(
          { x: s.sLx, z: s.sLz, lift: -0.85, sliceIdx: s.sliceIdx, role: 'skirtL' },
          { x: s.lx, z: s.lz, lift: 0.12, sliceIdx: s.sliceIdx, role: 'edgeL' },
          { x: s.cx, z: s.cz, lift: 0.18, sliceIdx: s.sliceIdx, role: 'center' },
          { x: s.rx, z: s.rz, lift: 0.12, sliceIdx: s.sliceIdx, role: 'edgeR' },
          { x: s.sRx, z: s.sRz, lift: -0.85, sliceIdx: s.sliceIdx, role: 'skirtR' }
        );
      };

      pushRow(a);
      pushRow(b);

      // 4 quads across cross-section (skirtL->edgeL, edgeL->center, center->edgeR, edgeR->skirtR)
      for (let j = 0; j < 4; j++) {
        const a0 = base + j;
        const a1 = base + j + 1;
        const b0 = base + 5 + j;
        const b1 = base + 5 + j + 1;
        indices.push(a0, a1, b1, a0, b1, b0);
      }

      vOffset += 10;
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();
  roadGeo.computeBoundingSphere();

  const roadTex = createAsphaltRoadTexture();
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.88,
    metalness: 0.05,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.renderOrder = 2;
  group.add(roadMesh);

  // Solid 3D Asphalt Roundabouts / Intersection Plazas at Major Highway Junctions
  const junctionCenters: Array<[number, number, number]> = [
    [0, 46, 7.6],      // Clock Tower South Main Junction
    [48, 46, 7.2],     // Ramsagar Bridge North Junction
    [48, 86, 6.8],     // Ramsagar Bridge South Junction
    [-110, 12, 6.8],   // HSTU West Highway Junction
    [-88, -42, 6.8],   // Rajbari Main Gate Junction
    [114, -74, 7.0],   // Barapukuria Mine Junction
    [-6, 108, 6.6],    // Litchi Orchards South Junction
    [-86, 110, 6.6],   // Boro Math Station Junction
  ];

  const roundaboutTex = createJunctionRoundaboutTexture();
  const roundaboutTopMat = new THREE.MeshStandardMaterial({
    map: roundaboutTex,
    roughness: 0.86,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const roundaboutSideMat = new THREE.MeshStandardMaterial({
    color: 0x6b4b38,
    roughness: 0.92,
  });
  const roundaboutMeshes: Array<{ mesh: THREE.Mesh; x: number; z: number; geo: THREE.CylinderGeometry }> = [];

  for (const [jx, jz, jr] of junctionCenters) {
    const jh = terrain.getGroundHeight(jx, jz);
    if (jh <= waterClearY) continue;
    const cylGeo = new THREE.CylinderGeometry(jr, jr + 0.85, 1.05, 24);
    const cyl = new THREE.Mesh(cylGeo, [roundaboutSideMat, roundaboutTopMat, roundaboutSideMat]);
    cyl.position.set(jx, jh - 0.32, jz);
    cyl.receiveShadow = true;
    cyl.renderOrder = 3;
    group.add(cyl);
    roundaboutMeshes.push({ mesh: cyl, x: jx, z: jz, geo: cylGeo });
  }

  // Dedicated walkable road/roundabout surface collider so characters & bots NEVER sink into asphalt!
  const roadSurfaceCollider = new SpatialMeshCollider(4.5);
  const rebuildRoadSurfaceCollider = () => {
    roadSurfaceCollider.clear();
    roadMesh.updateMatrixWorld(true);
    roadSurfaceCollider.addObjectMeshes(roadMesh);
    for (const r of roundaboutMeshes) {
      r.mesh.updateMatrixWorld(true);
      roadSurfaceCollider.addObjectMeshes(r.mesh);
    }
  };
  rebuildRoadSurfaceCollider();

  const propColliders: RoadPropColliderSpec[] = [];

  // Instanced Highway Reflector Bollards
  const postGeo = new THREE.BoxGeometry(0.2, 0.78, 0.16);
  const postMat = new THREE.MeshStandardMaterial({ color: 0xebe9e1, roughness: 0.72 });
  const capGeo = new THREE.BoxGeometry(0.22, 0.16, 0.18);
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xffb824,
    emissive: new THREE.Color(0xd97a00),
    emissiveIntensity: 0.42,
    roughness: 0.32,
  });

  let postInst: THREE.InstancedMesh | null = null;
  let capInst: THREE.InstancedMesh | null = null;
  if (bollardSpots.length > 0) {
    postInst = new THREE.InstancedMesh(postGeo, postMat, bollardSpots.length);
    capInst = new THREE.InstancedMesh(capGeo, capMat, bollardSpots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bollardSpots.length; i++) {
      const s = bollardSpots[i];
      dummy.position.set(s.x, s.y + 0.36, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
      placedProps.push({ x: s.x, z: s.z, yOffset: 0.36, inst: postInst, instIdx: i, rotY: s.yaw });

      dummy.position.set(s.x, s.y + 0.68, s.z);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);
      placedProps.push({ x: s.x, z: s.z, yOffset: 0.68, inst: capInst, instIdx: i, rotY: s.yaw });
    }
    postInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    group.add(postInst, capInst);
  }

  // Authentic Bangladesh Green-and-White Bengali Highway Direction Signboards at Key Intersections
  const signPoleGeo = new THREE.CylinderGeometry(0.08, 0.1, 3.6, 8);
  const signPoleMat = new THREE.MeshStandardMaterial({ color: 0xb8bec7, roughness: 0.45, metalness: 0.65 });
  const signBoardGeo = new THREE.BoxGeometry(2.8, 1.4, 0.1);
  const signDisposables: Array<() => void> = [];

  const junctionSigns: Array<{ x: number; z: number; yawDeg: number; top: string; bot: string }> = [
    { x: 8.5, z: 51.5, yawDeg: 180, top: 'ক্লক টাওয়ার ↑', bot: '← HSTU  •  রামসাগর →' },
    { x: 54.5, z: 45.0, yawDeg: -135, top: 'রামসাগর ব্রিজ ↓', bot: '← ক্লক টাওয়ার • স্বপ্নপুরী →' },
    { x: 54.5, z: 89.5, yawDeg: -35, top: 'রামসাগর দীঘি →', bot: '← লিচু বাগান • বড়মাঠ' },
    { x: -102.0, z: 18.0, yawDeg: 75, top: 'হাজী দানেশ (HSTU) ↑', bot: '← রাজবাড়ী • বড়মাঠ →' },
    { x: -81.0, z: -42.0, yawDeg: 20, top: 'দিনাজপুর রাজবাড়ী ↑', bot: '← বড়পুকুরিয়া • HSTU →' },
    { x: 106.0, z: -68.0, yawDeg: -145, top: 'বড়পুকুরিয়া খনি ↑', bot: '← পুনর্ভবা • স্বপ্নপুরী ↓' },
  ];

  for (const s of junctionSigns) {
    const sy = terrain.getGroundHeight(s.x, s.z);
    if (sy <= waterClearY || !isClearOfBuildings(s.x, s.z, 0.6)) continue;
    const signGroup = new THREE.Group();
    signGroup.position.set(s.x, sy, s.z);
    signGroup.rotation.y = THREE.MathUtils.degToRad(s.yawDeg);

    const poleL = new THREE.Mesh(signPoleGeo, signPoleMat);
    poleL.position.set(-0.95, 1.8, 0);
    const poleR = new THREE.Mesh(signPoleGeo, signPoleMat);
    poleR.position.set(0.95, 1.8, 0);

    const tex = createHighwaySignTexture(s.top, s.bot);
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.12 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x2f3b36, roughness: 0.6, metalness: 0.4 });
    const board = new THREE.Mesh(signBoardGeo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat]);
    board.position.set(0, 3.4, 0);

    signGroup.add(poleL, poleR, board);
    group.add(signGroup);
    placedProps.push({ x: s.x, z: s.z, yOffset: 0, obj: signGroup });
    // Solid colliders for left & right steel sign poles
    const radSign = THREE.MathUtils.degToRad(s.yawDeg);
    const cosS = Math.cos(radSign);
    const sinS = Math.sin(radSign);
    for (const side of [-0.95, 0.95]) {
      propColliders.push({
        cx: s.x + side * cosS,
        cy: sy + 1.8,
        cz: s.z - side * sinS,
        sx: 0.36,
        sy: 3.6,
        sz: 0.36,
      });
    }
    signDisposables.push(() => {
      tex.dispose();
      faceMat.dispose();
      sideMat.dispose();
    });
  }

  // Warm Golden Highway Boulevard Streetlamps at Key Junctions & Clock Tower Approach
  const lampPoleGeo = new THREE.CylinderGeometry(0.09, 0.14, 6.2, 8);
  const lampArmGeo = new THREE.BoxGeometry(1.5, 0.12, 0.12);
  const lampBulbGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.5, metalness: 0.6 });
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe699 });

  const lampSpots: Array<[number, number, number]> = [
    [-16, 50, 0],
    [16, 50, 180],
    [-38, 44, -30],
    [36, 50, 175],
    [41, 46, 90],
    [55, 86, -90],
    [-102, 22, 90],
    [-100, -32, 90],
    [102, 30, -90],
    [108, -64, -90],
    [-14, 104, 0],
    [-78, 106, 20],
  ];

  const validLamps = lampSpots.filter(([lx, lz]) => {
    const lh = terrain.getGroundHeight(lx, lz);
    return lh > waterClearY && isClearOfBuildings(lx, lz, 0.6);
  });

  let lampPoleInst: THREE.InstancedMesh | null = null;
  let lampArmInst: THREE.InstancedMesh | null = null;
  let lampBulbInst: THREE.InstancedMesh | null = null;
  if (validLamps.length > 0) {
    lampPoleInst = new THREE.InstancedMesh(lampPoleGeo, lampPoleMat, validLamps.length);
    lampArmInst = new THREE.InstancedMesh(lampArmGeo, lampPoleMat, validLamps.length);
    lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, validLamps.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < validLamps.length; i++) {
      const [lx, lz, rotDeg] = validLamps[i];
      const ly = terrain.getGroundHeight(lx, lz);
      const rad = THREE.MathUtils.degToRad(rotDeg);

      dummy.position.set(lx, ly + 3.05, lz);
      dummy.rotation.set(0, rad, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lampPoleInst.setMatrixAt(i, dummy.matrix);
      placedProps.push({ x: lx, z: lz, yOffset: 3.05, inst: lampPoleInst, instIdx: i, rotY: rad });

      const armOffX = Math.cos(rad) * 0.65;
      const armOffZ = -Math.sin(rad) * 0.65;
      dummy.position.set(lx + armOffX, ly + 6.08, lz + armOffZ);
      dummy.updateMatrix();
      lampArmInst.setMatrixAt(i, dummy.matrix);
      placedProps.push({ x: lx + armOffX, z: lz + armOffZ, yOffset: 6.08, inst: lampArmInst, instIdx: i, rotY: rad });

      dummy.position.set(lx + armOffX * 1.95, ly + 5.92, lz + armOffZ * 1.95);
      dummy.updateMatrix();
      lampBulbInst.setMatrixAt(i, dummy.matrix);
      placedProps.push({ x: lx + armOffX * 1.95, z: lz + armOffZ * 1.95, yOffset: 5.92, inst: lampBulbInst, instIdx: i, rotY: rad });

      // Solid streetlamp pole collider
      propColliders.push({
        cx: lx,
        cy: ly + 2.8,
        cz: lz,
        sx: 0.38,
        sy: 5.6,
        sz: 0.38,
      });
    }
    lampPoleInst.instanceMatrix.needsUpdate = true;
    lampArmInst.instanceMatrix.needsUpdate = true;
    lampBulbInst.instanceMatrix.needsUpdate = true;
    group.add(lampPoleInst, lampArmInst, lampBulbInst);
  }

  scene.add(group);

  /**
   * Conforms every 3D highway vertex, roundabout, signboard, bollard, and streetlamp
   * directly onto the real rendered `clean_terrain.glb` triangles using downward raycasting!
   */
  const snapToTerrainMesh = (terrainMeshRoot: THREE.Object3D) => {
    const terrainMeshes: THREE.Mesh[] = [];
    terrainMeshRoot.updateMatrixWorld(true);
    terrainMeshRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (!/ocean|water/i.test(m.name)) {
          terrainMeshes.push(m);
        }
      }
    });
    if (terrainMeshes.length === 0) return;

    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const origin = new THREE.Vector3();

    const sampleExactY = (x: number, z: number): number => {
      origin.set(x, 120, z);
      raycaster.set(origin, down);
      const hits = raycaster.intersectObjects(terrainMeshes, false);
      if (hits.length > 0) {
        return Math.max(hits[0].point.y, terrain.getGroundHeight(x, z));
      }
      return terrain.getGroundHeight(x, z);
    };

    // Accurate stride-2 terrain raycasting with linear interpolation between slices
    // so roads hug clean_terrain.glb closely and never tower awkwardly above ground dips!
    const totalSlices = sliceSamples.length;
    const sliceBaseY = new Float32Array(totalSlices);
    const stride = 2;
    const keyIndices: number[] = [];
    for (let i = 0; i < totalSlices; i += stride) {
      keyIndices.push(i);
    }
    if (totalSlices > 0 && keyIndices[keyIndices.length - 1] !== totalSlices - 1) {
      keyIndices.push(totalSlices - 1);
    }

    for (const idx of keyIndices) {
      const s = sliceSamples[idx];
      const hC = sampleExactY(s.cx, s.cz);
      const hL = terrain.getGroundHeight(s.lx, s.lz);
      const hR = terrain.getGroundHeight(s.rx, s.rz);
      sliceBaseY[idx] = Math.max(hC, hL, hR);
    }

    for (let k = 0; k < keyIndices.length - 1; k++) {
      const i0 = keyIndices[k];
      const i1 = keyIndices[k + 1];
      const y0 = sliceBaseY[i0];
      const y1 = sliceBaseY[i1];
      const span = i1 - i0;
      for (let j = i0 + 1; j < i1; j++) {
        const t = (j - i0) / span;
        const s = sliceSamples[j];
        const interp = y0 + (y1 - y0) * t;
        sliceBaseY[j] = Math.max(interp, terrain.getGroundHeight(s.cx, s.cz));
      }
    }

    const posAttr = roadGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vertexMeta.length; i++) {
      const meta = vertexMeta[i];
      const base = sliceBaseY[meta.sliceIdx];
      posAttr.setY(i, base + meta.lift);
    }
    posAttr.needsUpdate = true;
    roadGeo.computeVertexNormals();
    roadGeo.computeBoundingSphere();

    // Snap roundabouts to exact terrain height flush with road crown
    for (const r of roundaboutMeshes) {
      const ry = sampleExactY(r.x, r.z);
      r.mesh.position.y = ry - 0.32;
    }

    // Rebuild walkable road surface collider after snapping so player feet match exact final road Y!
    rebuildRoadSurfaceCollider();

    // Snap signboards, bollards & streetlamps to exact terrain height
    const dummy = new THREE.Object3D();
    const touchedInst = new Set<THREE.InstancedMesh>();
    for (const p of placedProps) {
      const gy = sampleExactY(p.x, p.z);
      if (p.obj) {
        p.obj.position.y = gy + p.yOffset;
      } else if (p.inst && p.instIdx !== undefined) {
        dummy.position.set(p.x, gy + p.yOffset, p.z);
        dummy.rotation.set(0, p.rotY ?? 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        p.inst.setMatrixAt(p.instIdx, dummy.matrix);
        touchedInst.add(p.inst);
      }
    }
    for (const inst of touchedInst) {
      inst.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    group,
    snapToTerrainMesh,
    sampleRoadFloor: (x: number, z: number, footY: number, maxStepUp = 1.4) =>
      roadSurfaceCollider.sampleWalkableFloor(x, z, footY, maxStepUp),
    propColliders,
    dispose: () => {
      roadSurfaceCollider.clear();
      scene.remove(group);
      roadGeo.dispose();
      roadTex.dispose();
      roadMat.dispose();
      roundaboutTex.dispose();
      roundaboutTopMat.dispose();
      roundaboutSideMat.dispose();
      for (const r of roundaboutMeshes) r.geo.dispose();
      postGeo.dispose();
      postMat.dispose();
      capGeo.dispose();
      capMat.dispose();
      postInst?.dispose();
      capInst?.dispose();
      signPoleGeo.dispose();
      signPoleMat.dispose();
      signBoardGeo.dispose();
      for (const fn of signDisposables) fn();
      lampPoleGeo.dispose();
      lampArmGeo.dispose();
      lampBulbGeo.dispose();
      lampPoleMat.dispose();
      lampBulbMat.dispose();
      lampPoleInst?.dispose();
      lampArmInst?.dispose();
      lampBulbInst?.dispose();
    },
  };
}
