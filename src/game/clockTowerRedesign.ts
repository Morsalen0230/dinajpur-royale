import * as THREE from 'three';

/**
 * Generates a high-resolution Dinajpur Heritage terracotta & warm sandstone masonry texture
 * for the redesigned Clock Tower shaft and architectural trim.
 */
function createHeritageMasonryTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Warm heritage sandstone plaster base
    ctx.fillStyle = '#c8a982';
    ctx.fillRect(0, 0, size, size);

    // Subtle stone grain noise
    for (let i = 0; i < 6000; i++) {
      const gx = (i * 197) % size;
      const gy = (i * 353) % size;
      const shade = i % 3 === 0 ? 'rgba(92,62,38,0.09)' : 'rgba(255,244,224,0.08)';
      ctx.fillStyle = shade;
      ctx.fillRect(gx, gy, 3, 2);
    }

    // Horizontal ashlar stone & Dinajpur terracotta brick courses
    const rows = 16;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const isTerracottaBand = r % 4 === 1 || r % 4 === 2;
      const cols = isTerracottaBand ? 8 : 4;
      const colW = size / cols;
      const offset = (r % 2) * (colW * 0.5);

      for (let c = -1; c <= cols; c++) {
        const x = c * colW + offset;
        const hash = ((r * 31 + c * 17) & 15) / 15;
        if (isTerracottaBand) {
          // Kantajew-inspired warm burnt terracotta brick
          const R = Math.round(156 + hash * 28);
          const G = Math.round(74 + hash * 18);
          const B = Math.round(48 + hash * 12);
          ctx.fillStyle = `rgb(${R},${G},${B})`;
        } else {
          // Warm Dinajpur sandstone block
          const R = Math.round(206 + hash * 22);
          const G = Math.round(182 + hash * 20);
          const B = Math.round(146 + hash * 18);
          ctx.fillStyle = `rgb(${R},${G},${B})`;
        }
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

        // Subtle bevel highlight & shadow
        ctx.fillStyle = 'rgba(255,248,232,0.14)';
        ctx.fillRect(x + 2, y + 2, colW - 4, 2);
        ctx.fillStyle = 'rgba(42,26,16,0.22)';
        ctx.fillRect(x + 2, y + rowH - 4, colW - 4, 2);
      }

      // Carved stone cornice molding line between sandstone & terracotta bands
      if (r % 4 === 0) {
        ctx.fillStyle = '#e7d2b0';
        ctx.fillRect(0, y, size, 5);
        ctx.fillStyle = 'rgba(54,32,20,0.38)';
        ctx.fillRect(0, y + 5, size, 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 4.5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an ornate ribbed copper-gold & terracotta lotus dome texture for the Clock Tower crown.
 */
function createHeritageDomeTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, '#d9a441');
    grad.addColorStop(0.28, '#b56a2c');
    grad.addColorStop(0.68, '#8d3b24');
    grad.addColorStop(1.0, '#5a2316');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fluted vertical dome ribs
    const ribs = 16;
    const ribW = size / ribs;
    for (let i = 0; i < ribs; i++) {
      const rx = i * ribW;
      const rGrad = ctx.createLinearGradient(rx, 0, rx + ribW, 0);
      rGrad.addColorStop(0.0, 'rgba(30,12,6,0.34)');
      rGrad.addColorStop(0.38, 'rgba(255,222,150,0.24)');
      rGrad.addColorStop(0.62, 'rgba(255,212,130,0.16)');
      rGrad.addColorStop(1.0, 'rgba(25,10,5,0.36)');
      ctx.fillStyle = rGrad;
      ctx.fillRect(rx, 0, ribW, size);
    }

    // Ornamental golden lotus collar band near base of dome
    ctx.fillStyle = '#e5b858';
    ctx.fillRect(0, size - 44, size, 12);
    ctx.fillStyle = '#3b1a10';
    ctx.fillRect(0, size - 32, size, 6);
    ctx.fillStyle = '#d49a3a';
    ctx.fillRect(0, size - 26, size, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp illuminated antique Bengali-heritage clock face dial with Roman numerals & brass rim.
 */
function createClockDialTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const R = size * 0.46;

    ctx.clearRect(0, 0, size, size);

    // Outer antique bronze-gold bezel
    ctx.beginPath();
    ctx.arc(cx, cy, R + 16, 0, Math.PI * 2);
    ctx.fillStyle = '#4a2b16';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, R + 8, 0, Math.PI * 2);
    ctx.fillStyle = '#d4a346';
    ctx.fill();

    // Warm ivory illuminated dial face
    const dialGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, R);
    dialGrad.addColorStop(0, '#fff9e6');
    dialGrad.addColorStop(0.75, '#f6e4bc');
    dialGrad.addColorStop(1, '#d8b779');
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = dialGrad;
    ctx.fill();

    // Inner decorative chapter ring
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.84, 0, Math.PI * 2);
    ctx.strokeStyle = '#3a2414';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.64, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(138, 72, 34, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 60 minute ticks
    for (let m = 0; m < 60; m++) {
      const ang = (m / 60) * Math.PI * 2 - Math.PI / 2;
      const isHour = m % 5 === 0;
      const r0 = R * (isHour ? 0.84 : 0.90);
      const r1 = R * 0.96;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.strokeStyle = '#24140a';
      ctx.lineWidth = isHour ? 6 : 2.5;
      ctx.stroke();
    }

    // Roman numerals
    const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#1f1208';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let h = 0; h < 12; h++) {
      const ang = (h / 12) * Math.PI * 2 - Math.PI / 2;
      const nr = R * 0.74;
      ctx.fillText(numerals[h], cx + Math.cos(ang) * nr, cy + Math.sin(ang) * nr);
    }

    // Center decorative rosette
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.strokeStyle = '#9c5424';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Hour hand (pointing to ~10:10 iconic watchmaker pose)
    const drawHand = (angleRad: number, len: number, width: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.fillStyle = '#160d06';
      ctx.beginPath();
      ctx.moveTo(-width * 0.5, 22);
      ctx.lineTo(width * 0.5, 22);
      ctx.lineTo(width * 0.28, -len);
      ctx.lineTo(0, -len - 18);
      ctx.lineTo(-width * 0.28, -len);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawHand(-Math.PI * 0.31, R * 0.48, 18); // ~10 o'clock
    drawHand(Math.PI * 0.33, R * 0.68, 12);  // ~10 minutes

    // Center brass cap
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#d4a346';
    ctx.fill();
    ctx.strokeStyle = '#24140a';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a custom multi-tiered Dinajpur Heritage Clock Tower Crown (balcony parapet,
 * 4-sided illuminated clock belfry, octagonal Chhatri cupola with bronze bell,
 * ribbed terracotta-gold lotus dome, and brass Kalash spire finial).
 * Pivot sits cleanly at y = 0 (mounted at exact Clock Tower cornice top (-4.794, 15.55, -15.826)).
 */
function buildHeritageClockTowerCrown(
  masonryMat: THREE.MeshStandardMaterial,
  terracottaMat: THREE.MeshStandardMaterial,
  sandstoneMat: THREE.MeshStandardMaterial,
  brassMat: THREE.MeshStandardMaterial,
  domeMat: THREE.MeshStandardMaterial,
  clockDialMat: THREE.MeshStandardMaterial
): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'DinajpurClockTowerCrown';

  // --- TIER 1: Cantilevered Sandstone Cornice & Carved Terracotta Balcony Parapet (y = 0 .. 1.05) ---
  const corniceSlab = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.36, 4.45), sandstoneMat);
  corniceSlab.position.y = 0.18;
  crown.add(corniceSlab);

  const friezeBand = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.26, 4.15), terracottaMat);
  friezeBand.position.y = 0.48;
  crown.add(friezeBand);

  // Corner balustrade stone posts + low crenellated rails around the viewing ledge
  for (const sx of [-1.96, 1.96]) {
    for (const sz of [-1.96, 1.96]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.92, 0.46), sandstoneMat);
      post.position.set(sx, 0.80, sz);
      crown.add(post);

      const postCap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 4), brassMat);
      postCap.rotation.y = Math.PI * 0.25;
      postCap.position.set(sx, 1.46, sz);
      crown.add(postCap);
    }
  }
  const railLongN = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.48, 0.24), terracottaMat);
  railLongN.position.set(0, 0.78, -1.96);
  const railLongS = railLongN.clone();
  railLongS.position.z = 1.96;
  const railLongW = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 3.6), terracottaMat);
  railLongW.position.set(-1.96, 0.78, 0);
  const railLongE = railLongW.clone();
  railLongE.position.x = 1.96;
  crown.add(railLongN, railLongS, railLongW, railLongE);

  // --- TIER 2: 4-Sided Illuminated Heritage Clock Chamber (y = 0.6 .. 4.15) ---
  const clockBox = new THREE.Mesh(new THREE.BoxGeometry(3.36, 3.55, 3.36), masonryMat);
  clockBox.position.y = 2.38;
  crown.add(clockBox);

  // 4 Vertical Sandstone Corner Pilasters framing the clock chamber
  for (const sx of [-1.62, 1.62]) {
    for (const sz of [-1.62, 1.62]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.65, 0.42), sandstoneMat);
      pilaster.position.set(sx, 2.40, sz);
      crown.add(pilaster);
    }
  }

  // 4 Large Illuminated Clock Dials (North, South, East, West) with protruding bronze rims
  const dialGeo = new THREE.CircleGeometry(1.16, 28);
  const rimGeo = new THREE.TorusGeometry(1.18, 0.08, 10, 28);
  const dialDirs: Array<{ pos: [number, number, number]; rotY: number }> = [
    { pos: [0, 2.45, 1.72], rotY: 0 },
    { pos: [0, 2.45, -1.72], rotY: Math.PI },
    { pos: [1.72, 2.45, 0], rotY: Math.PI * 0.5 },
    { pos: [-1.72, 2.45, 0], rotY: -Math.PI * 0.5 },
  ];
  for (const d of dialDirs) {
    const dial = new THREE.Mesh(dialGeo, clockDialMat);
    dial.position.set(d.pos[0], d.pos[1], d.pos[2]);
    dial.rotation.y = d.rotY;
    crown.add(dial);

    const rim = new THREE.Mesh(rimGeo, brassMat);
    rim.position.set(d.pos[0], d.pos[1], d.pos[2]);
    rim.rotation.y = d.rotY;
    crown.add(rim);
  }

  // Upper Clock Chamber Terracotta Eave (Chhajja) & Cornice (y = 4.15 .. 4.65)
  const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(3.92, 0.34, 3.92), sandstoneMat);
  upperCornice.position.y = 4.30;
  crown.add(upperCornice);

  const chhajja = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.68, 0.36, 8), terracottaMat);
  chhajja.rotation.y = Math.PI / 8;
  chhajja.position.y = 4.58;
  crown.add(chhajja);

  // --- TIER 3: Open-Air Octagonal Heritage Chhatri Belfry Pavilion (y = 4.7 .. 6.7) ---
  const belfryBase = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.88, 0.32, 8), sandstoneMat);
  belfryBase.position.y = 4.86;
  crown.add(belfryBase);

  const colGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.85, 8);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const col = new THREE.Mesh(colGeo, sandstoneMat);
    col.position.set(Math.cos(ang) * 1.48, 5.88, Math.sin(ang) * 1.48);
    crown.add(col);
  }

  // Hanging antique brass temple/clock bell inside the open pavilion
  const bellPoints = [
    new THREE.Vector2(0.02, 0.72),
    new THREE.Vector2(0.18, 0.65),
    new THREE.Vector2(0.28, 0.42),
    new THREE.Vector2(0.36, 0.16),
    new THREE.Vector2(0.48, 0.0),
  ];
  const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellPoints, 16), brassMat);
  bellMesh.position.y = 5.45;
  crown.add(bellMesh);

  // Pavilion entablature ring
  const pavCrown = new THREE.Mesh(new THREE.CylinderGeometry(1.96, 1.80, 0.38, 8), terracottaMat);
  pavCrown.position.y = 6.88;
  crown.add(pavCrown);

  // --- TIER 4: Sculpted Ribbed Terracotta-Gold Heritage Lotus Dome + Brass Kalash Spire (y = 7.05 .. 11.1) ---
  const domeProfile = [
    new THREE.Vector2(1.72, 0.0),
    new THREE.Vector2(1.86, 0.38),
    new THREE.Vector2(1.78, 0.92),
    new THREE.Vector2(1.42, 1.52),
    new THREE.Vector2(0.88, 2.02),
    new THREE.Vector2(0.38, 2.38),
    new THREE.Vector2(0.16, 2.60),
    new THREE.Vector2(0.02, 2.72),
  ];
  const domeMesh = new THREE.Mesh(new THREE.LatheGeometry(domeProfile, 24), domeMat);
  domeMesh.position.y = 7.04;
  crown.add(domeMesh);

  // Ornamental Golden Brass Kalash & Spire Finial
  const kalashProfile = [
    new THREE.Vector2(0.34, 0.0),
    new THREE.Vector2(0.20, 0.14),
    new THREE.Vector2(0.30, 0.34),
    new THREE.Vector2(0.12, 0.56),
    new THREE.Vector2(0.20, 0.74),
    new THREE.Vector2(0.06, 0.96),
    new THREE.Vector2(0.025, 1.75),
    new THREE.Vector2(0.0, 1.92),
  ];
  const kalashMesh = new THREE.Mesh(new THREE.LatheGeometry(kalashProfile, 16), brassMat);
  kalashMesh.position.y = 9.65;
  crown.add(kalashMesh);

  return crown;
}

/**
 * Applies our redesigned Dinajpur Heritage terracotta & sandstone texture to `clean_clock_tower.glb`
 * and swaps the old plain spire top (y > 15.65 on the tower shaft primitive) for a custom
 * 4-faced illuminated Bengali-heritage Clock Tower crown, Chhatri pavilion, and lotus dome.
 */
export function applyDinajpurClockTowerRedesign(clockTowerRoot: THREE.Object3D): void {
  const masonryTex = createHeritageMasonryTexture();
  const domeTex = createHeritageDomeTexture();
  const clockDialTex = createClockDialTexture();

  const towerMasonryMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockTowerMasonry',
    map: masonryTex,
    color: new THREE.Color(0xffffff),
    roughness: 0.84,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const terracottaMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockTerracotta',
    color: new THREE.Color(0x9e4327),
    roughness: 0.80,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });

  const sandstoneMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockSandstone',
    color: new THREE.Color(0xdec59b),
    roughness: 0.82,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockBrass',
    color: new THREE.Color(0xdba942),
    roughness: 0.34,
    metalness: 0.68,
    emissive: new THREE.Color(0x3a2408),
    emissiveIntensity: 0.18,
  });

  const domeMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockDome',
    map: domeTex,
    color: new THREE.Color(0xffffff),
    roughness: 0.42,
    metalness: 0.44,
    side: THREE.DoubleSide,
  });

  const clockDialMat = new THREE.MeshStandardMaterial({
    name: 'DinajpurClockDial',
    map: clockDialTex,
    color: new THREE.Color(0xffffff),
    emissive: new THREE.Color(0xffe7aa),
    emissiveMap: clockDialTex,
    emissiveIntensity: 0.48,
    roughness: 0.35,
    metalness: 0.08,
  });

  let towerTrimmed = false;

  clockTowerRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;

    // Identify the tall Clock Tower spire sub-mesh (primitive #1 in clean_clock_tower.glb:
    // spans x ∈ [-6.8, -2.8], z ∈ [-17.8, -13.8], y ∈ [5.4, 23.2])
    const isTallSpireMesh =
      bb !== null &&
      bb.max.y > 20.0 &&
      bb.min.x > -8.5 &&
      bb.max.x < -1.0 &&
      bb.min.z > -20.0 &&
      bb.max.z < -12.0;

    if (isTallSpireMesh) {
      // Trim away the old plain pointed steeple above the y = 15.65 balcony cornice!
      const pos = geo.getAttribute('position');
      if (pos) {
        const cutoffY = 15.65;
        if (geo.index) {
          const src = geo.index.array;
          const kept: number[] = [];
          for (let t = 0; t + 2 < src.length; t += 3) {
            const a = src[t];
            const b = src[t + 1];
            const c = src[t + 2];
            if (pos.getY(a) > cutoffY || pos.getY(b) > cutoffY || pos.getY(c) > cutoffY) continue;
            kept.push(a, b, c);
          }
          geo.setIndex(kept);
        } else {
          const kept: number[] = [];
          for (let t = 0; t + 2 < pos.count; t += 3) {
            if (pos.getY(t) > cutoffY || pos.getY(t + 1) > cutoffY || pos.getY(t + 2) > cutoffY) continue;
            kept.push(t, t + 1, t + 2);
          }
          geo.setIndex(kept);
        }
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }
      // Apply the brand-new warm terracotta-sandstone masonry material to the tower shaft!
      mesh.material = towerMasonryMat;
      towerTrimmed = true;
      return;
    }

    // Warm-grade the surrounding Clock Tower compound stone/walls/roofs so the whole landmark
    // harmonizes with Dinajpur's warm terracotta & sandstone heritage palette
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.color) {
        std.color.multiply(new THREE.Color(1.08, 0.97, 0.86));
      }
      std.side = THREE.DoubleSide;
      std.needsUpdate = true;
    }
  });

  // Mount our redesigned multi-tiered Dinajpur Heritage Clock Tower Crown right atop the tower cornice!
  const crown = buildHeritageClockTowerCrown(
    towerMasonryMat,
    terracottaMat,
    sandstoneMat,
    brassMat,
    domeMat,
    clockDialMat
  );
  crown.position.set(-4.794, towerTrimmed ? 15.55 : 15.55, -15.826);
  clockTowerRoot.add(crown);
}
