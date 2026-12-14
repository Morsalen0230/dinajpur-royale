import { HALF_EXTENT } from './gameData';

export const GRID_RES = 181;

export class TerrainHeightmap {
  public gridRes = GRID_RES;
  public halfExtent = HALF_EXTENT;
  public waterLevelY = 0.45;
  public heights: Float32Array;
  public loadedFromBin = false;

  constructor() {
    this.heights = new Float32Array(GRID_RES * GRID_RES);
    this.fillProceduralFallback();
  }

  public async loadFromBinary(url = '/assets/models/terrain_heights.bin'): Promise<boolean> {
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 12) return false;
      const view = new DataView(buf);
      const savedRes = view.getInt32(0, true);
      if (savedRes !== GRID_RES) return false;
      const waterY = view.getFloat32(4, true);
      const byteLen = view.getInt32(8, true);
      if (byteLen !== GRID_RES * GRID_RES * 4 || buf.byteLength < 12 + byteLen) {
        return false;
      }
      this.waterLevelY = waterY;
      this.heights = new Float32Array(buf.slice(12, 12 + byteLen));
      this.loadedFromBin = true;
      return true;
    } catch {
      return false;
    }
  }

  private fillProceduralFallback(): void {
    const step = (this.halfExtent * 2) / (this.gridRes - 1);
    for (let gz = 0; gz < this.gridRes; gz++) {
      const wz = -this.halfExtent + gz * step;
      for (let gx = 0; gx < this.gridRes; gx++) {
        const wx = -this.halfExtent + gx * step;
        const edgeDist = Math.max(Math.abs(wx), Math.abs(wz)) / this.halfExtent;
        let h =
          2.6 +
          Math.sin(wx * 0.025) * 2.2 +
          Math.cos(wz * 0.028) * 2.0 +
          Math.sin((wx + wz) * 0.045) * 1.1;

        // Punarbhaba river channel near x = 36
        const riverDist = Math.abs(wx - 36 - Math.sin(wz * 0.02) * 8);
        if (riverDist < 11) {
          h -= (1 - riverDist / 11) * 4.2;
        }

        // Ramsagar Dighi lake basin near (72, 82)
        const lakeDist = Math.hypot(wx - 72, wz - 82);
        if (lakeDist < 20) {
          h -= (1 - lakeDist / 20) * 4.0;
        }

        // Island coastline dropoff
        if (edgeDist > 0.84) {
          h -= ((edgeDist - 0.84) / 0.16) * 6.0;
        }

        this.heights[gz * this.gridRes + gx] = h;
      }
    }
  }

  public getGroundHeight(wx: number, wz: number): number {
    const fx = Math.min(0.999, Math.max(0, (wx + this.halfExtent) / (this.halfExtent * 2))) * (this.gridRes - 1);
    const fz = Math.min(0.999, Math.max(0, (wz + this.halfExtent) / (this.halfExtent * 2))) * (this.gridRes - 1);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const ix1 = Math.min(this.gridRes - 1, ix + 1);
    const iz1 = Math.min(this.gridRes - 1, iz + 1);
    const tx = fx - ix;
    const tz = fz - iz;

    const h00 = this.heights[iz * this.gridRes + ix];
    const h10 = this.heights[iz * this.gridRes + ix1];
    const h01 = this.heights[iz1 * this.gridRes + ix];
    const h11 = this.heights[iz1 * this.gridRes + ix1];
    const top = h00 + (h10 - h00) * tx;
    const bot = h01 + (h11 - h01) * tx;
    return top + (bot - top) * tz;
  }

  public findDryLandPos(wx: number, wz: number, yOffset = 0.2): { x: number; y: number; z: number } {
    const h0 = this.getGroundHeight(wx, wz);
    if (h0 > this.waterLevelY + 0.65) {
      return { x: wx, y: h0 + yOffset, z: wz };
    }

    const radii = [8, 16, 26, 38, 52];
    for (const r of radii) {
      for (let step = 0; step < 12; step++) {
        const ang = ((Math.PI * 2) / 12) * step;
        const tx = Math.max(-160, Math.min(160, wx + Math.cos(ang) * r));
        const tz = Math.max(-160, Math.min(160, wz + Math.sin(ang) * r));
        const th = this.getGroundHeight(tx, tz);
        if (th > this.waterLevelY + 0.75) {
          return { x: tx, y: th + yOffset, z: tz };
        }
      }
    }

    return { x: wx, y: Math.max(h0, this.waterLevelY) + yOffset, z: wz };
  }
}
