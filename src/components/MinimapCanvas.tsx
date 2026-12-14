import React, { useEffect, useRef } from 'react';
import { DINAJPUR_POIS, MAP_SIZE } from '../game/gameData';
import { DINAJPUR_ROAD_ROUTES } from '../game/dinajpurRoads';

export interface MinimapRadarState {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  zoneCenterX: number;
  zoneCenterZ: number;
  zoneRadius: number;
  targetCenterX: number;
  targetCenterZ: number;
  targetRadius: number;
  bots: Array<{ x: number; z: number }>;
  teammates?: Array<{ slot: number; name: string; x: number; z: number; color: string; alive: boolean }>;
  teamPing?: { x: number; z: number; color: string } | null;
  airdrops?: Array<{ x: number; z: number; falling: boolean }>;
  lootHotspots?: Array<{ x: number; z: number }>;
}

interface MinimapCanvasProps {
  width: number;
  height: number;
  showFullMap?: boolean;
  highlightPoiId?: string;
  radarState?: MinimapRadarState;
  onClick?: () => void;
  onSelectPoi?: (poiId: string) => void;
  className?: string;
}

export const MinimapCanvas: React.FC<MinimapCanvasProps> = ({
  width,
  height,
  showFullMap = false,
  highlightPoiId = '',
  radarState,
  onClick,
  onSelectPoi,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const halfMap = MAP_SIZE * 0.5;
    const padX = width * 0.05;
    const padY = height * 0.05;
    const grassPadX = width * 0.075;
    const grassPadY = height * 0.075;
    const grassX = grassPadX;
    const grassY = grassPadY;
    const grassW = width - grassPadX * 2;
    const grassH = height - grassPadY * 2;

    const worldToMap = (wx: number, wz: number): [number, number] => {
      const nx = Math.min(1, Math.max(0, (wx + halfMap) / (halfMap * 2)));
      const ny = Math.min(1, Math.max(0, (wz + halfMap) / (halfMap * 2)));
      return [grassX + nx * grassW, grassY + ny * grassH];
    };

    // Ocean background
    ctx.fillStyle = 'rgba(18, 71, 117, 0.94)';
    ctx.fillRect(0, 0, width, height);

    // Sandy coastline
    ctx.fillStyle = 'rgba(209, 189, 133, 0.95)';
    ctx.fillRect(padX, padY, width - padX * 2, height - padY * 2);

    // Dinajpur green island interior
    ctx.fillStyle = 'rgba(51, 112, 51, 0.96)';
    ctx.fillRect(grassX, grassY, grassW, grassH);

    // Punarbhaba River (x = 36)
    const [riverX] = worldToMap(36, 0);
    ctx.strokeStyle = 'rgba(36, 143, 214, 0.95)';
    ctx.lineWidth = Math.max(3, width * 0.024);
    ctx.beginPath();
    ctx.moveTo(riverX, grassY);
    ctx.lineTo(riverX, grassY + grassH);
    ctx.stroke();

    // Ramsagar Dighi lake
    const [ramX, ramY] = worldToMap(72, 82);
    ctx.fillStyle = '#1f9ed1';
    ctx.fillRect(ramX - 6, ramY - 9, 12, 18);

    // Real 1:1 Dinajpur Paved Road & Route Network (outer asphalt + warm highway centerline)
    const drawRoutePaths = () => {
      for (const route of DINAJPUR_ROAD_ROUTES) {
        if (route.length < 2) continue;
        ctx.beginPath();
        route.forEach(([wx, wz], idx) => {
          const [mx, my] = worldToMap(wx, wz);
          if (idx === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        });
        ctx.stroke();
      }
      // Ramsagar steel-arch bridge link
      const [bx1, by1] = worldToMap(48, 46);
      const [bx2, by2] = worldToMap(48, 86);
      ctx.beginPath();
      ctx.moveTo(bx1, by1);
      ctx.lineTo(bx2, by2);
      ctx.stroke();
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(42, 46, 52, 0.92)';
    ctx.lineWidth = showFullMap ? 4.8 : 2.8;
    drawRoutePaths();

    ctx.strokeStyle = 'rgba(218, 194, 134, 0.72)';
    ctx.lineWidth = showFullMap ? 1.5 : 0.9;
    drawRoutePaths();

    // POIs
    const fontSize = showFullMap ? 12 : 9;
    ctx.font = `600 ${fontSize}px "Hind Siliguri", sans-serif`;
    ctx.textAlign = 'center';
    for (const poi of DINAJPUR_POIS) {
      const [px, py] = worldToMap(poi.x, poi.z);
      const isSel = poi.id === highlightPoiId;
      ctx.fillStyle = isSel ? '#ffe640' : poi.color;
      ctx.beginPath();
      ctx.arc(px, py, isSel ? 6 : 3.6, 0, Math.PI * 2);
      ctx.fill();

      if (isSel) {
        ctx.strokeStyle = '#ffe033';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (showFullMap || width >= 165) {
        const label = showFullMap ? poi.name : poi.enName.split(' ')[0];
        ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
        ctx.fillText(label, px + 1, py - 7);
        ctx.fillStyle = '#fffce0';
        ctx.fillText(label, px, py - 8);
      }
    }

    // Safe Zone, Live Navigation Route, Supply Airdrops & Combatants (during match)
    if (radarState) {
      const [zcx, zcy] = worldToMap(radarState.zoneCenterX, radarState.zoneCenterZ);
      const zr = (radarState.zoneRadius / MAP_SIZE) * grassW;
      ctx.strokeStyle = 'rgba(56, 194, 255, 0.95)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(zcx, zcy, Math.max(2, zr), 0, Math.PI * 2);
      ctx.stroke();

      const [tcx, tcy] = worldToMap(radarState.targetCenterX, radarState.targetCenterZ);
      const tr = (radarState.targetRadius / MAP_SIZE) * grassW;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(tcx, tcy, Math.max(2, tr), 0, Math.PI * 2);
      ctx.stroke();

      const [ppx, ppy] = worldToMap(radarState.playerX, radarState.playerZ);

      // Live dashed Safe-Zone Navigation Route Line when player is outside target circle
      const distToTarget = Math.hypot(
        radarState.playerX - radarState.targetCenterX,
        radarState.playerZ - radarState.targetCenterZ
      );
      if (distToTarget > radarState.targetRadius * 0.92) {
        const dirX = (radarState.targetCenterX - radarState.playerX) / (distToTarget || 1);
        const dirZ = (radarState.targetCenterZ - radarState.playerZ) / (distToTarget || 1);
        const edgeWorldX = radarState.targetCenterX - dirX * (radarState.targetRadius * 0.85);
        const edgeWorldZ = radarState.targetCenterZ - dirZ * (radarState.targetRadius * 0.85);
        const [ex, ey] = worldToMap(edgeWorldX, edgeWorldZ);

        ctx.save();
        ctx.setLineDash(showFullMap ? [7, 5] : [4, 3]);
        ctx.strokeStyle = '#ffea4d';
        ctx.lineWidth = showFullMap ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(ppx, ppy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
      }

      // Nearby high-tier loot hotspots (visible on full map for route planning)
      if (showFullMap && radarState.lootHotspots && radarState.lootHotspots.length > 0) {
        ctx.fillStyle = 'rgba(255, 214, 72, 0.82)';
        for (const spot of radarState.lootHotspots) {
          const [lx, ly] = worldToMap(spot.x, spot.z);
          ctx.beginPath();
          ctx.arc(lx, ly, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Active Sky Supply Airdrop markers (crimson-gold crate square + outer beacon ring)
      if (radarState.airdrops && radarState.airdrops.length > 0) {
        for (const drop of radarState.airdrops) {
          const [ax, ay] = worldToMap(drop.x, drop.z);
          const sz = showFullMap ? 6.5 : 4.6;

          ctx.strokeStyle = drop.falling ? '#ffea4d' : '#ff4d3d';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(ax, ay, sz + 3.2, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#d92626';
          ctx.fillRect(ax - sz * 0.5, ay - sz * 0.5, sz, sz);
          ctx.strokeStyle = '#ffd84d';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(ax - sz * 0.5, ay - sz * 0.5, sz, sz);
        }
      }

      // Nearby bots within 85m
      ctx.fillStyle = '#ff4038';
      for (const bot of radarState.bots) {
        const d = Math.hypot(bot.x - radarState.playerX, bot.z - radarState.playerZ);
        if (d <= 85 || showFullMap) {
          const [bx, by] = worldToMap(bot.x, bot.z);
          ctx.beginPath();
          ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Active Tactical Team Ping ring ([V] ping)
      if (radarState.teamPing) {
        const [tx, ty] = worldToMap(radarState.teamPing.x, radarState.teamPing.z);
        ctx.strokeStyle = radarState.teamPing.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(tx, ty, showFullMap ? 10 : 7.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = radarState.teamPing.color;
        ctx.beginPath();
        ctx.arc(tx, ty, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Live Duo / Squad Teammates (always visible across entire island with numbered slot badge)
      if (radarState.teammates && radarState.teammates.length > 0) {
        for (const mate of radarState.teammates) {
          const [mx, my] = worldToMap(mate.x, mate.z);
          const r = showFullMap ? 7.5 : 5.8;
          ctx.fillStyle = mate.alive ? mate.color : '#64748b';
          ctx.beginPath();
          ctx.arc(mx, my, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.fillStyle = '#090d16';
          ctx.font = `800 ${showFullMap ? 10 : 8}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mate.alive ? String(mate.slot) : '✕', mx, my + 0.5);
        }
        ctx.textBaseline = 'alphabetic';
      }

      // Player directional arrow (forward = (-sin(yaw), -cos(yaw)))
      const fx = -Math.sin(radarState.playerYaw);
      const fz = -Math.cos(radarState.playerYaw);
      const sx = -fz;
      const sz = fx;
      ctx.fillStyle = '#ffeb2e';
      ctx.beginPath();
      ctx.moveTo(ppx + fx * 7.5, ppy + fz * 7.5);
      ctx.lineTo(ppx - fx * 5 + sx * 4.8, ppy - fz * 5 + sz * 4.8);
      ctx.lineTo(ppx - fx * 5 - sx * 4.8, ppy - fz * 5 - sz * 4.8);
      ctx.closePath();
      ctx.fill();
    }

    // Gold border
    ctx.strokeStyle = 'rgba(242, 194, 64, 0.88)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, width - 2, height - 2);
  }, [width, height, showFullMap, highlightPoiId, radarState]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (onSelectPoi && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const halfMap = MAP_SIZE * 0.5;
      const grassX = width * 0.075;
      const grassY = height * 0.075;
      const grassW = width - grassX * 2;
      const grassH = height - grassY * 2;

      let bestPoiId: string | null = null;
      let bestDist = 26;
      for (const poi of DINAJPUR_POIS) {
        const px = grassX + ((poi.x + halfMap) / MAP_SIZE) * grassW;
        const py = grassY + ((poi.z + halfMap) / MAP_SIZE) * grassH;
        const d = Math.hypot(cx - px, cy - py);
        if (d < bestDist) {
          bestDist = d;
          bestPoiId = poi.id;
        }
      }
      if (bestPoiId) {
        onSelectPoi(bestPoiId);
        return;
      }
    }
    onClick?.();
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ width, height }}
      onClick={handleClick}
      className={`rounded-md cursor-pointer ${className}`}
    />
  );
};
