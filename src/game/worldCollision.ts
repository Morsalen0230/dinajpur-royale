import * as THREE from 'three';

interface TriEntry {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface RayHitResult {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

/**
 * Lightweight 2D-grid spatial triangle collider built from real loaded GLB building/landmark meshes.
 * Enables sub-millisecond walkable stairs/floors, solid wall sliding (while leaving doorways/archways open!),
 * camera spring-arm wall avoidance, and accurate bullet-vs-architecture raycasting.
 */
export class SpatialMeshCollider {
  private cellSize: number;
  private tris: TriEntry[] = [];
  private grid = new Map<number, number[]>();
  private visitedStamp: Uint32Array = new Uint32Array(0);
  private stampCounter = 1;

  constructor(cellSize = 3.5) {
    this.cellSize = cellSize;
  }

  private hashCell(gx: number, gz: number): number {
    // Supports coordinates up to ±32000 cells cleanly
    return ((gx + 32768) << 16) | ((gz + 32768) & 0xffff);
  }

  public addObjectMeshes(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const n = new THREE.Vector3();

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const geo = mesh.geometry;
      const posAttr = geo.getAttribute('position');
      if (!posAttr) return;
      const indexAttr = geo.index;
      const matWorld = mesh.matrixWorld;
      const count = indexAttr ? indexAttr.count : posAttr.count;

      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = indexAttr ? indexAttr.getX(i) : i;
        const i1 = indexAttr ? indexAttr.getX(i + 1) : i + 1;
        const i2 = indexAttr ? indexAttr.getX(i + 2) : i + 2;

        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(matWorld);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(matWorld);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(matWorld);

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        n.crossVectors(e1, e2);
        const lenSq = n.lengthSq();
        if (lenSq < 1e-8) continue;
        n.multiplyScalar(1 / Math.sqrt(lenSq));

        const minX = Math.min(vA.x, vB.x, vC.x);
        const maxX = Math.max(vA.x, vB.x, vC.x);
        const minY = Math.min(vA.y, vB.y, vC.y);
        const maxY = Math.max(vA.y, vB.y, vC.y);
        const minZ = Math.min(vA.z, vB.z, vC.z);
        const maxZ = Math.max(vA.z, vB.z, vC.z);

        const triIdx = this.tris.length;
        this.tris.push({
          ax: vA.x,
          ay: vA.y,
          az: vA.z,
          bx: vB.x,
          by: vB.y,
          bz: vB.z,
          cx: vC.x,
          cy: vC.y,
          cz: vC.z,
          nx: n.x,
          ny: n.y,
          nz: n.z,
          minX,
          maxX,
          minY,
          maxY,
          minZ,
          maxZ,
        });

        const gx0 = Math.floor(minX / this.cellSize);
        const gx1 = Math.floor(maxX / this.cellSize);
        const gz0 = Math.floor(minZ / this.cellSize);
        const gz1 = Math.floor(maxZ / this.cellSize);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const key = this.hashCell(gx, gz);
            let bucket = this.grid.get(key);
            if (!bucket) {
              bucket = [];
              this.grid.set(key, bucket);
            }
            bucket.push(triIdx);
          }
        }
      }
    });

    if (this.visitedStamp.length < this.tris.length) {
      this.visitedStamp = new Uint32Array(Math.max(this.tris.length + 1024, this.visitedStamp.length * 2));
    }
  }

  public clear(): void {
    this.tris.length = 0;
    this.grid.clear();
    this.stampCounter = 1;
    if (this.visitedStamp.length > 0) {
      this.visitedStamp.fill(0);
    }
  }

  private nextStamp(): number {
    this.stampCounter++;
    if (this.stampCounter >= 0xfffffffe) {
      this.visitedStamp.fill(0);
      this.stampCounter = 1;
    }
    return this.stampCounter;
  }

  /**
   * Finds highest walkable architectural floor/stair/road surface under (x, z) reachable from current footY.
   */
  public sampleWalkableFloor(x: number, z: number, footY: number, maxStepUp = 0.72): number {
    if (this.tris.length === 0) return -9999;
    const gx = Math.floor(x / this.cellSize);
    const gz = Math.floor(z / this.cellSize);
    const bucket = this.grid.get(this.hashCell(gx, gz));
    if (!bucket) return -9999;

    let bestY = -9999;
    const maxYAllowed = footY + maxStepUp;

    for (let k = 0; k < bucket.length; k++) {
      const t = this.tris[bucket[k]];
      // Walkable slope check (normal Y >= 0.55 => slope <= ~56 deg, includes stairs, roads & ramps)
      if (Math.abs(t.ny) < 0.55) continue;
      if (x < t.minX - 0.04 || x > t.maxX + 0.04 || z < t.minZ - 0.04 || z > t.maxZ + 0.04) continue;
      if (t.minY > maxYAllowed) continue;

      const denom = (t.bz - t.cz) * (t.ax - t.cx) + (t.cx - t.bx) * (t.az - t.cz);
      if (Math.abs(denom) < 1e-6) continue;
      const invD = 1 / denom;
      const w0 = ((t.bz - t.cz) * (x - t.cx) + (t.cx - t.bx) * (z - t.cz)) * invD;
      const w1 = ((t.cz - t.az) * (x - t.cx) + (t.ax - t.cx) * (z - t.cz)) * invD;
      const w2 = 1 - w0 - w1;
      if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
        const hy = w0 * t.ay + w1 * t.by + w2 * t.cy;
        if (hy <= maxYAllowed && hy > bestY) {
          bestY = hy;
        }
      }
    }
    return bestY;
  }

  /**
   * Swept horizontal anti-tunneling check against steep 3D wall triangles (`|ny| < 0.58`).
   * Prevents characters from passing through thin single-sided GLB building/fence walls on fast sprints
   * or low FPS frames, sliding remaining motion smoothly along the entry side of the wall.
   */
  public preventWallTunneling(
    prevX: number,
    prevZ: number,
    pos: THREE.Vector3,
    radius: number,
    stepHeight = 0.44,
    height = 1.62
  ): void {
    if (this.tris.length === 0) return;
    const mx = pos.x - prevX;
    const mz = pos.z - prevZ;
    const moveDist = Math.hypot(mx, mz);
    if (moveDist < 1e-4) return;

    const dirX = mx / moveDist;
    const dirZ = mz / moveDist;
    const probeDist = moveDist + radius + 0.04;

    const segMinX = Math.min(prevX, pos.x) - radius - 0.1;
    const segMaxX = Math.max(prevX, pos.x) + radius + 0.1;
    const segMinZ = Math.min(prevZ, pos.z) - radius - 0.1;
    const segMaxZ = Math.max(prevZ, pos.z) + radius + 0.1;
    const minY = pos.y + stepHeight;
    const maxY = pos.y + height;

    const gx0 = Math.floor(segMinX / this.cellSize);
    const gx1 = Math.floor(segMaxX / this.cellSize);
    const gz0 = Math.floor(segMinZ / this.cellSize);
    const gz1 = Math.floor(segMaxZ / this.cellSize);

    const sampleHeights = [
      pos.y + stepHeight + 0.08,
      pos.y + Math.min(height - 0.45, stepHeight + 0.52),
      pos.y + height - 0.22,
    ];

    const stamp = this.nextStamp();
    let bestT = probeDist;
    let hitNx = 0;
    let hitNz = 0;
    let hitFound = false;

    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const bucket = this.grid.get(this.hashCell(gx, gz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (this.visitedStamp[idx] === stamp) continue;
          this.visitedStamp[idx] = stamp;

          const t = this.tris[idx];
          if (Math.abs(t.ny) >= 0.58) continue;
          if (t.maxY < minY || t.minY > maxY) continue;
          if (t.maxX < segMinX || t.minX > segMaxX || t.maxZ < segMinZ || t.minZ > segMaxZ) continue;

          for (let hIdx = 0; hIdx < sampleHeights.length; hIdx++) {
            const sy = sampleHeights[hIdx];
            if (sy < t.minY - 0.03 || sy > t.maxY + 0.03) continue;
            const d = intersectRayTri(prevX, sy, prevZ, dirX, 0, dirZ, t, bestT);
            if (d > 0.001 && d < bestT) {
              const nLen = Math.hypot(t.nx, t.nz);
              if (nLen > 1e-4) {
                let hnx = t.nx / nLen;
                let hnz = t.nz / nLen;
                // Orient horizontal wall normal strictly back toward the entry (prev) side
                if (hnx * dirX + hnz * dirZ > 0) {
                  hnx = -hnx;
                  hnz = -hnz;
                }
                bestT = d;
                hitNx = hnx;
                hitNz = hnz;
                hitFound = true;
              }
            }
          }
        }
      }
    }

    if (hitFound) {
      const safeDist = Math.max(0, bestT - radius - 0.015);
      const hitX = prevX + dirX * safeDist;
      const hitZ = prevZ + dirZ * safeDist;
      const remX = pos.x - hitX;
      const remZ = pos.z - hitZ;
      // Remove inward component along wall normal so player slides cleanly along the entry side
      const intoWall = remX * hitNx + remZ * hitNz;
      if (intoWall < 0) {
        pos.x = hitX + (remX - hitNx * intoWall);
        pos.z = hitZ + (remZ - hitNz * intoWall);
      } else {
        pos.x = hitX;
        pos.z = hitZ;
      }
    }
  }

  /**
   * Pushes a vertical character cylinder (pos.y + stepHeight .. pos.y + height) smoothly out of
   * steep architectural walls (`|ny| < 0.58`), sampling multiple body heights and preserving
   * entry side so thin GLB walls can NEVER shove a character through to the opposite side!
   */
  public resolveWallCollision(
    pos: THREE.Vector3,
    radius: number,
    stepHeight = 0.44,
    height = 1.62,
    prevX?: number,
    prevZ?: number
  ): void {
    if (this.tris.length === 0) return;
    const minY = pos.y + stepHeight;
    const maxY = pos.y + height;
    const rSq = radius * radius;
    const hasPrev = prevX !== undefined && prevZ !== undefined;

    // 3 relaxation passes with fresh cell bounds for crisp corner sliding
    for (let pass = 0; pass < 3; pass++) {
      const gx0 = Math.floor((pos.x - radius) / this.cellSize);
      const gx1 = Math.floor((pos.x + radius) / this.cellSize);
      const gz0 = Math.floor((pos.z - radius) / this.cellSize);
      const gz1 = Math.floor((pos.z + radius) / this.cellSize);
      const stamp = this.nextStamp();

      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const bucket = this.grid.get(this.hashCell(gx, gz));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const idx = bucket[k];
            if (this.visitedStamp[idx] === stamp) continue;
            this.visitedStamp[idx] = stamp;

            const t = this.tris[idx];
            // Only steep wall triangles block horizontal motion
            if (Math.abs(t.ny) >= 0.58) continue;
            if (t.maxY < minY || t.minY > maxY) continue;
            if (pos.x + radius < t.minX || pos.x - radius > t.maxX) continue;
            if (pos.z + radius < t.minZ || pos.z - radius > t.maxZ) continue;

            // Sample BOTH lower-torso and upper-chest heights so half-walls, sills & angled walls all block!
            const yLow = Math.max(t.minY, Math.min(t.maxY, pos.y + stepHeight + 0.16));
            const yHigh = Math.max(t.minY, Math.min(t.maxY, pos.y + height - 0.34));
            const cp1 = closestPointOnTriangle(pos.x, yLow, pos.z, t);
            let dx = pos.x - cp1[0];
            let dz = pos.z - cp1[2];
            let dSq = dx * dx + dz * dz;

            if (Math.abs(yHigh - yLow) > 0.05) {
              const cp2 = closestPointOnTriangle(pos.x, yHigh, pos.z, t);
              const dx2 = pos.x - cp2[0];
              const dz2 = pos.z - cp2[2];
              const dSq2 = dx2 * dx2 + dz2 * dz2;
              if (dSq2 < dSq) {
                dx = dx2;
                dz = dz2;
                dSq = dSq2;
              }
            }

            if (dSq < rSq) {
              const nLen = Math.hypot(t.nx, t.nz);
              let pushX = 0;
              let pushZ = 0;
              if (dSq > 1e-8) {
                const dist = Math.sqrt(dSq);
                pushX = dx / dist;
                pushZ = dz / dist;
                // Guard against thin-wall flip: if prev position was on the opposite side of this plane, push BACK to prev side!
                if (hasPrev && nLen > 1e-4) {
                  const hnx = t.nx / nLen;
                  const hnz = t.nz / nLen;
                  const prevSide = (prevX! - t.ax) * hnx + (prevZ! - t.az) * hnz;
                  const curSide = (pos.x - t.ax) * hnx + (pos.z - t.az) * hnz;
                  if (prevSide * curSide < -1e-4 && Math.abs(prevSide) > 0.01) {
                    const sign = prevSide >= 0 ? 1 : -1;
                    const pushBack = Math.abs(curSide) + radius;
                    pos.x += hnx * sign * pushBack;
                    pos.z += hnz * sign * pushBack;
                    continue;
                  }
                }
                const push = radius - dist;
                pos.x += pushX * push;
                pos.z += pushZ * push;
              } else if (nLen > 1e-4) {
                let hnx = t.nx / nLen;
                let hnz = t.nz / nLen;
                if (hasPrev) {
                  const prevSide = (prevX! - t.ax) * hnx + (prevZ! - t.az) * hnz;
                  if (prevSide < 0) {
                    hnx = -hnx;
                    hnz = -hnz;
                  }
                }
                pos.x += hnx * radius;
                pos.z += hnz * radius;
              }
            }
          }
        }
      }
    }
  }

  /**
   * Exact Möller–Trumbore raycast stepped along 2D grid cells (DDA) for bullets & camera wall avoidance.
   */
  public raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): RayHitResult | null {
    if (this.tris.length === 0 || maxDist <= 0.001) return null;

    const stamp = this.nextStamp();
    let bestT = maxDist;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let hitFound = false;

    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;

    // 2D grid DDA traversal in XZ
    let gx = Math.floor(ox / this.cellSize);
    let gz = Math.floor(oz / this.cellSize);
    const stepX = dx >= 0 ? 1 : -1;
    const stepZ = dz >= 0 ? 1 : -1;
    const tDeltaX = Math.abs(dx) > 1e-6 ? Math.abs(this.cellSize / dx) : 1e9;
    const tDeltaZ = Math.abs(dz) > 1e-6 ? Math.abs(this.cellSize / dz) : 1e9;
    let tMaxX =
      Math.abs(dx) > 1e-6
        ? ((dx > 0 ? (gx + 1) * this.cellSize : gx * this.cellSize) - ox) / dx
        : 1e9;
    let tMaxZ =
      Math.abs(dz) > 1e-6
        ? ((dz > 0 ? (gz + 1) * this.cellSize : gz * this.cellSize) - oz) / dz
        : 1e9;

    const maxSteps = Math.min(180, Math.ceil((maxDist / this.cellSize) * 2.2) + 4);

    for (let step = 0; step < maxSteps; step++) {
      const bucket = this.grid.get(this.hashCell(gx, gz));
      if (bucket) {
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (this.visitedStamp[idx] === stamp) continue;
          this.visitedStamp[idx] = stamp;

          const t = this.tris[idx];
          const hitDist = intersectRayTri(ox, oy, oz, dx, dy, dz, t, bestT);
          if (hitDist > 0.01 && hitDist < bestT) {
            bestT = hitDist;
            bestNx = t.nx;
            bestNy = t.ny;
            bestNz = t.nz;
            hitFound = true;
          }
        }
      }

      const nextDist = Math.min(tMaxX, tMaxZ);
      if (nextDist > bestT) break;

      if (tMaxX < tMaxZ) {
        tMaxX += tDeltaX;
        gx += stepX;
      } else {
        tMaxZ += tDeltaZ;
        gz += stepZ;
      }
    }

    if (!hitFound) return null;
    return {
      distance: bestT,
      point: new THREE.Vector3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT),
      normal: new THREE.Vector3(bestNx, bestNy, bestNz),
    };
  }
}

function intersectRayTri(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  t: TriEntry,
  maxT: number
): number {
  const e1x = t.bx - t.ax;
  const e1y = t.by - t.ay;
  const e1z = t.bz - t.az;
  const e2x = t.cx - t.ax;
  const e2y = t.cy - t.ay;
  const e2z = t.cz - t.az;

  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;

  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-7) return -1;
  const invDet = 1 / det;

  const tx = ox - t.ax;
  const ty = oy - t.ay;
  const tz = oz - t.az;

  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -0.001 || u > 1.001) return -1;

  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;

  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < -0.001 || u + v > 1.001) return -1;

  const dist = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return dist > 0.01 && dist < maxT ? dist : -1;
}

// Standard Ericson closest point on triangle (returns [x, y, z])
function closestPointOnTriangle(px: number, py: number, pz: number, t: TriEntry): [number, number, number] {
  const abx = t.bx - t.ax, aby = t.by - t.ay, abz = t.bz - t.az;
  const acx = t.cx - t.ax, acy = t.cy - t.ay, acz = t.cz - t.az;
  const apx = px - t.ax, apy = py - t.ay, apz = pz - t.az;

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [t.ax, t.ay, t.az];

  const bpx = px - t.bx, bpy = py - t.by, bpz = pz - t.bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [t.bx, t.by, t.bz];

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [t.ax + v * abx, t.ay + v * aby, t.az + v * abz];
  }

  const cpx = px - t.cx, cpy = py - t.cy, cpz = pz - t.cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [t.cx, t.cy, t.cz];

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [t.ax + w * acx, t.ay + w * acy, t.az + w * acz];
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [t.bx + w * (t.cx - t.bx), t.by + w * (t.cy - t.by), t.bz + w * (t.cz - t.bz)];
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return [t.ax + abx * v + acx * w, t.ay + aby * v + acy * w, t.az + abz * v + acz * w];
}
