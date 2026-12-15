import * as THREE from 'three';
import { QualityPreset } from './gameData';
import { TerrainHeightmap } from './terrainHeightmap';
import { detectDeviceMemoryProfile } from './webglUtils';

export interface AtmosphereHandle {
  update: (dt: number, elapsed: number, playerX: number, playerZ: number) => void;
  upgradeRepoWater: (terrainRoot: THREE.Object3D) => void;
  dispose: () => void;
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

function createSoftCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    const puffs: Array<[number, number, number, number]> = [
      [78, 72, 52, 0.72],
      [126, 56, 62, 0.88],
      [172, 70, 50, 0.74],
      [104, 78, 46, 0.65],
      [152, 80, 44, 0.62],
    ];
    for (const [cx, cy, r, alpha] of puffs) {
      const grad = ctx.createRadialGradient(cx, cy - r * 0.18, r * 0.1, cx, cy, r);
      grad.addColorStop(0.0, `rgba(255, 249, 236, ${alpha})`);
      grad.addColorStop(0.55, `rgba(248, 236, 218, ${alpha * 0.72})`);
      grad.addColorStop(1.0, 'rgba(232, 214, 194, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassBladeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    // Draw 7 tapered lush Dinajpur grass blades radiating from base
    const blades: Array<[number, number, number, string]> = [
      [24, 126, 12, '#3d702a'],
      [42, 126, 30, '#4b8532'],
      [58, 126, 54, '#5a9c3b'],
      [68, 126, 70, '#67ab42'],
      [82, 126, 92, '#4e8a35'],
      [98, 126, 114, '#3f732c'],
      [64, 126, 60, '#7cc24f'],
    ];
    for (const [bx, by, tipX, col] of blades) {
      const tipY = 14 + Math.abs(bx - 64) * 0.65;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(bx - 6, by);
      ctx.quadraticCurveTo((bx + tipX) * 0.5, (by + tipY) * 0.45, tipX, tipY);
      ctx.quadraticCurveTo((bx + tipX) * 0.5 + 4, (by + tipY) * 0.52, bx + 6, by);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterRippleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1b7bb5';
    ctx.fillRect(0, 0, 256, 256);

    const rng = mulberry32(99173);
    for (let i = 0; i < 180; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const w = 18 + rng() * 44;
      const h = 3 + rng() * 5;
      const bright = rng() > 0.45;
      ctx.fillStyle = bright
        ? `rgba(176, 232, 255, ${0.12 + rng() * 0.16})`
        : `rgba(12, 72, 120, ${0.18 + rng() * 0.18})`;
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 42);
  return tex;
}

/**
 * Builds the rich Dinajpur tropical golden-daylight atmosphere:
 * 1. Custom GLSL Atmospheric Sky Dome with zenith-to-horizon gradient & glowing Sun disc + Mie halo
 * 2. Gently drifting volumetric-style sky clouds
 * 3. Animated sparkling water ripple surface upgrade
 * 4. Instanced lush hillside grass & golden marigold/wildflower clusters (1 draw call each!)
 * 5. Distant soaring birds circling above Clock Tower & Ramsagar Dighi
 */
export function buildDinajpurAtmosphere(
  scene: THREE.Scene,
  terrain: TerrainHeightmap,
  waterMesh: THREE.Mesh,
  sunDirection: THREE.Vector3,
  quality: QualityPreset,
  isClearOfBuildings: (wx: number, wz: number, pad?: number) => boolean
): AtmosphereHandle {
  const group = new THREE.Group();
  const disposables: Array<() => void> = [];

  const memProfile = detectDeviceMemoryProfile();
  const isUltraLite = quality === 0 && memProfile.isUltraLowRam;
  const isLowSpec = quality === 0 || isUltraLite;

  // 1. Mobile-Optimized Custom GLSL Atmospheric Sky Dome
  // Radius 420 stays safely inside mobile camera.far (480) while enveloping the entire 360m island.
  // renderOrder = 10 (with depthTest: true, depthWrite: false, transparent: false) draws the sky
  // AFTER opaque terrain & buildings so mobile Early-Z skips ~65% of occluded sky pixels!
  const skyGeo = new THREE.SphereGeometry(
    420,
    isLowSpec ? 16 : 22,
    isLowSpec ? 10 : 14
  );
  const sunDirNorm = sunDirection.clone().normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirNorm },
      uZenithColor: { value: new THREE.Color(0x1e4e8c) },
      uMidSkyColor: { value: new THREE.Color(0x6da6d6) },
      uHorizonColor: { value: new THREE.Color(0xf5cfa0) },
      uSunColor: { value: new THREE.Color(0xffe4a6) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = position;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Smooth 3-stop tropical daylight sky gradient
        vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenithColor, smoothstep(0.20, 0.85, h));

        // Warm Mie scattering around the sun + crisp solar disc (skip heavy pow away from sun)
        float sunDot = max(dot(dir, uSunDir), 0.0);
        if (sunDot > 0.45) {
          float s2 = sunDot * sunDot;
          float s4 = s2 * s2;
          float halo = (s4 * s4 * s2) * 0.34;
          float corona = sunDot > 0.82 ? pow(sunDot, 96.0) * 0.55 : 0.0;
          float disc = smoothstep(0.9985, 0.9994, sunDot) * 1.15;
          col += uSunColor * (halo + corona + disc);
        }

        // Soft warm horizon haze band right at sea level
        float horizonBand = exp(-abs(dir.y) * 14.0) * 0.16;
        col = mix(col, uHorizonColor, horizonBand);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = 10;
  skyDome.frustumCulled = false;
  group.add(skyDome);
  disposables.push(() => {
    skyGeo.dispose();
    skyMat.dispose();
  });

  // 2. Drifting Soft Tropical Clouds
  const cloudTex = createSoftCloudTexture();
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    fog: false,
  });
  const cloudRng = mulberry32(55219);
  const cloudCount = isUltraLite ? 5 : quality === 0 ? 7 : quality === 1 ? 11 : 14;
  const clouds: Array<{ sprite: THREE.Sprite; speed: number; baseY: number }> = [];
  for (let i = 0; i < cloudCount; i++) {
    const sp = new THREE.Sprite(cloudMat);
    const cx = (cloudRng() - 0.5) * 680;
    const cz = (cloudRng() - 0.5) * 680;
    const cy = 96 + cloudRng() * 54;
    const scaleX = 52 + cloudRng() * 68;
    const scaleY = scaleX * (0.36 + cloudRng() * 0.14);
    sp.position.set(cx, cy, cz);
    sp.scale.set(scaleX, scaleY, 1);
    group.add(sp);
    clouds.push({ sprite: sp, speed: 1.4 + cloudRng() * 2.2, baseY: cy });
  }
  disposables.push(() => {
    cloudTex.dispose();
    cloudMat.dispose();
  });

  // 3. Upgrade Ocean & River Water with Animated Shimmering Ripples
  const waterTex = createWaterRippleTexture();
  const wMat = waterMesh.material as THREE.MeshStandardMaterial;
  wMat.map = waterTex;
  wMat.color.setHex(0xffffff);
  wMat.roughness = 0.18;
  wMat.metalness = 0.32;
  wMat.opacity = 0.92;
  wMat.needsUpdate = true;
  disposables.push(() => {
    waterTex.dispose();
  });

  // 4. Lush Instanced Dinajpur Hillside Grass Tufts & Golden Wildflowers (2 Draw Calls Total!)
  const grassTex = createGrassBladeTexture();
  const grassPlaneA = new THREE.PlaneGeometry(0.95, 0.72);
  grassPlaneA.translate(0, 0.34, 0);
  const grassPlaneB = grassPlaneA.clone();
  grassPlaneB.rotateY(Math.PI / 2);

  // Merge crossed X-card into one tiny 4-triangle BufferGeometry
  const posA = grassPlaneA.attributes.position.array as Float32Array;
  const posB = grassPlaneB.attributes.position.array as Float32Array;
  const uvA = grassPlaneA.attributes.uv.array as Float32Array;
  const uvB = grassPlaneB.attributes.uv.array as Float32Array;
  const mergedPos = new Float32Array(posA.length + posB.length);
  mergedPos.set(posA, 0);
  mergedPos.set(posB, posA.length);
  const mergedUv = new Float32Array(uvA.length + uvB.length);
  mergedUv.set(uvA, 0);
  mergedUv.set(uvB, uvA.length);
  const idxA = Array.from(grassPlaneA.index!.array);
  const idxB = Array.from(grassPlaneB.index!.array).map((v) => v + 4);
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  grassGeo.setAttribute('uv', new THREE.BufferAttribute(mergedUv, 2));
  grassGeo.setIndex([...idxA, ...idxB]);
  grassGeo.computeVertexNormals();
  grassPlaneA.dispose();
  grassPlaneB.dispose();

  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });

  const floraRng = mulberry32(773192);
  const grassMax = isUltraLite ? 85 : quality === 0 ? 150 : quality === 1 ? 320 : 520;
  const grassSpots: Array<{ x: number; y: number; z: number; rot: number; sc: number; shade: number }> = [];
  const flowerSpots: Array<{ x: number; y: number; z: number; sc: number; colIdx: number }> = [];

  for (let i = 0; i < grassMax * 2 && grassSpots.length < grassMax; i++) {
    const gx = (floraRng() - 0.5) * 310;
    const gz = (floraRng() - 0.5) * 310;
    const gh = terrain.getGroundHeight(gx, gz);
    // Keep grass on dry grassy hills, away from sandy beach, water, Clock Tower courtyard & buildings
    if (gh <= terrain.waterLevelY + 0.85) continue;
    if (Math.hypot(gx, gz + 18) < 46) continue; // Keep Clock Tower paved plaza clean
    if (!isClearOfBuildings(gx, gz, 2.2)) continue;

    grassSpots.push({
      x: gx,
      y: gh - 0.04,
      z: gz,
      rot: floraRng() * Math.PI,
      sc: 0.72 + floraRng() * 0.78,
      shade: 0.82 + floraRng() * 0.32,
    });

    if (floraRng() < 0.14 && flowerSpots.length < 95) {
      flowerSpots.push({
        x: gx + (floraRng() - 0.5) * 0.6,
        y: gh + 0.18,
        z: gz + (floraRng() - 0.5) * 0.6,
        sc: 0.7 + floraRng() * 0.65,
        colIdx: Math.floor(floraRng() * 3),
      });
    }
  }

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  if (grassSpots.length > 0) {
    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassSpots.length);
    grassInst.receiveShadow = true;
    for (let i = 0; i < grassSpots.length; i++) {
      const g = grassSpots[i];
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(0, g.rot, 0);
      dummy.scale.set(g.sc, g.sc * (0.85 + (i % 5) * 0.08), g.sc);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);
      tintColor.setRGB(g.shade * 0.92, g.shade * 1.04, g.shade * 0.85);
      grassInst.setColorAt(i, tintColor);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    group.add(grassInst);
    disposables.push(() => grassInst.dispose());
  }

  // Golden marigold, coral & cream wildflowers dotting the Dinajpur countryside
  const flowerGeo = new THREE.DodecahedronGeometry(0.14, 0);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.6,
    emissive: new THREE.Color(0x332200),
    emissiveIntensity: 0.12,
  });
  const flowerPalette = [0xffc933, 0xfff3c4, 0xff7a4d];
  if (flowerSpots.length > 0) {
    const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerSpots.length);
    for (let i = 0; i < flowerSpots.length; i++) {
      const f = flowerSpots[i];
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(f.sc, f.sc * 0.65, f.sc);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      tintColor.setHex(flowerPalette[f.colIdx]);
      flowerInst.setColorAt(i, tintColor);
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    group.add(flowerInst);
    disposables.push(() => flowerInst.dispose());
  }
  disposables.push(() => {
    grassGeo.dispose();
    grassMat.dispose();
    grassTex.dispose();
    flowerGeo.dispose();
    flowerMat.dispose();
  });

  // 5. Soaring Birds High Above Clock Tower & Ramsagar Dighi (Ambient Life)
  const birdWingGeo = new THREE.ConeGeometry(0.16, 0.95, 3);
  birdWingGeo.rotateZ(Math.PI / 2);
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x1c222e });
  const birds: Array<{
    pivot: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    cx: number;
    cz: number;
    radius: number;
    alt: number;
    speed: number;
    phase: number;
  }> = [];

  const birdSpecs = [
    { cx: 0, cz: -18, radius: 52, alt: 46, speed: 0.22, phase: 0.0 },
    { cx: 0, cz: -18, radius: 58, alt: 51, speed: 0.19, phase: 1.9 },
    { cx: 68, cz: 74, radius: 44, alt: 38, speed: 0.26, phase: 3.1 },
    { cx: 68, cz: 74, radius: 50, alt: 42, speed: 0.24, phase: 4.5 },
    { cx: -84, cz: -70, radius: 48, alt: 44, speed: 0.21, phase: 2.3 },
  ];

  const activeBirdSpecs = isUltraLite ? birdSpecs.slice(0, 2) : quality === 0 ? birdSpecs.slice(0, 3) : birdSpecs;

  for (const bs of activeBirdSpecs) {
    const pivot = new THREE.Group();
    const leftWing = new THREE.Mesh(birdWingGeo, birdMat);
    leftWing.position.x = -0.36;
    const rightWing = new THREE.Mesh(birdWingGeo, birdMat);
    rightWing.position.x = 0.36;
    rightWing.rotation.z = -Math.PI / 2;
    pivot.add(leftWing, rightWing);
    group.add(pivot);
    birds.push({ pivot, leftWing, rightWing, ...bs });
  }
  disposables.push(() => {
    birdWingGeo.dispose();
    birdMat.dispose();
  });

  scene.add(group);

  const upgradeRepoWater = (terrainRoot: THREE.Object3D) => {
    terrainRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (/ocean|water/i.test(m.name)) {
          const cloneWaterMat = (mat: THREE.Material): THREE.Material => {
            if (mat && 'map' in mat) {
              const sm = mat.clone() as THREE.MeshStandardMaterial;
              sm.map = waterTex;
              sm.color.setHex(0xffffff);
              sm.roughness = 0.2;
              sm.metalness = 0.3;
              sm.needsUpdate = true;
              disposables.push(() => sm.dispose());
              return sm;
            }
            return mat;
          };
          if (Array.isArray(m.material)) {
            m.material = m.material.map(cloneWaterMat);
          } else if (m.material) {
            m.material = cloneWaterMat(m.material);
          }
        }
      }
    });
  };

  return {
    update: (dt: number, elapsed: number, playerX: number, playerZ: number) => {
      // Keep sky dome centered on player so horizon never shifts
      skyDome.position.set(playerX, 0, playerZ);

      // Gentle cloud drift across Dinajpur sky
      for (const c of clouds) {
        c.sprite.position.x += c.speed * dt;
        if (c.sprite.position.x > 360) c.sprite.position.x = -360;
      }

      // Subtle animated ocean & river ripples
      waterTex.offset.x = (waterTex.offset.x + dt * 0.022) % 1;
      waterTex.offset.y = (waterTex.offset.y + dt * 0.014) % 1;

      // Soaring birds gliding & flapping gently
      for (const b of birds) {
        const ang = elapsed * b.speed + b.phase;
        const bx = b.cx + Math.cos(ang) * b.radius;
        const bz = b.cz + Math.sin(ang) * b.radius;
        const by = b.alt + Math.sin(elapsed * 0.7 + b.phase) * 2.2;
        b.pivot.position.set(bx, by, bz);
        b.pivot.rotation.y = -ang;
        const flap = Math.sin(elapsed * 5.2 + b.phase * 3.0) * 0.42;
        b.leftWing.rotation.z = Math.PI / 2 + flap;
        b.rightWing.rotation.z = -Math.PI / 2 - flap;
      }
    },
    upgradeRepoWater,
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) d();
    },
  };
}
