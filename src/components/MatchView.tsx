import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Crosshair,
  Flame,
  Footprints,
  Hand,
  HeartPulse,
  Home,
  MapPin,
  Maximize2,
  MessageCircle,
  Minimize2,
  Package,
  RotateCw,
  Settings,
  Shield,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { CharacterId, QualityPreset, WEAPONS } from '../game/gameData';
import { MatchEngineControls, MatchHudSnapshot, startMatchEngine } from '../game/matchEngine';
import { HudElementId, HudSettingsState, hudSettingsStore } from '../game/hudSettings';
import { audioManager } from '../game/audioManager';
import { MinimapCanvas } from './MinimapCanvas';
import { TouchJoystick } from './TouchJoystick';
import { AssetStreamingBar } from './AssetStreamingBar';
import { SettingsModal } from './SettingsModal';
import { GlobalChatWidget, useGlobalChatState } from './GlobalChatWidget';
import { MatchHistoryRecord } from '../game/playerProfileService';

interface MatchViewProps {
  characterId: CharacterId;
  dropPoiId: string;
  quality: QualityPreset;
  playerName?: string;
  mobileControlsEnabled: boolean;
  landscapeBlocked?: boolean;
  onToggleTouchHud: () => void;
  onReturnLobby: () => void;
  onPlayAgain: () => void;
  onRecordMatchResult?: (match: Omit<MatchHistoryRecord, 'playedAt'>) => void;
}

export const MatchView: React.FC<MatchViewProps> = ({
  characterId,
  dropPoiId,
  quality,
  playerName,
  mobileControlsEnabled,
  landscapeBlocked = false,
  onToggleTouchHud,
  onReturnLobby,
  onPlayAgain,
  onRecordMatchResult,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MatchEngineControls | null>(null);
  const lookPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const fireDragPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const leftFirePointerIdRef = useRef<number | null>(null);

  const [hud, setHud] = useState<MatchHudSnapshot | null>(null);
  const [hudSettings, setHudSettings] = useState<HudSettingsState>(() => hudSettingsStore.getState());
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const globalChatSnap = useGlobalChatState();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 600,
  }));

  useEffect(() => {
    return hudSettingsStore.subscribe((next) => setHudSettings(next));
  }, []);

  useEffect(() => {
    const syncVp = () => {
      const vv = window.visualViewport;
      setViewport({
        w: Math.round(vv?.width || window.innerWidth),
        h: Math.round(vv?.height || window.innerHeight),
      });
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const releaseAllTouchPointers = () => {
      lookPointerRef.current = null;
      fireDragPointerRef.current = null;
      leftFirePointerIdRef.current = null;
      engineRef.current?.setMobileFiring(false);
      engineRef.current?.setMobileMove(0, 0);
    };
    const onVis = () => {
      if (document.hidden) releaseAllTouchPointers();
    };
    window.addEventListener('resize', syncVp);
    window.addEventListener('orientationchange', syncVp);
    window.visualViewport?.addEventListener('resize', syncVp);
    document.addEventListener('fullscreenchange', syncVp);
    window.addEventListener('blur', releaseAllTouchPointers);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('resize', syncVp);
      window.removeEventListener('orientationchange', syncVp);
      window.visualViewport?.removeEventListener('resize', syncVp);
      document.removeEventListener('fullscreenchange', syncVp);
      window.removeEventListener('blur', releaseAllTouchPointers);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        await orient?.lock?.('landscape').catch(() => {});
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if browser blocks fullscreen/orientation lock
    }
  }, []);

  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  const toggleFullMap = useCallback(() => {
    if (settingsOpenRef.current) return;
    setFullMapOpen((prev) => {
      const next = !prev;
      if (next) engineRef.current?.exitPointerLock();
      return next;
    });
  }, []);

  const openSettings = () => {
    engineRef.current?.exitPointerLock();
    engineRef.current?.setMobileFiring(false);
    setChatOpen(false);
    setSettingsOpen(true);
  };

  const toggleChat = () => {
    setChatOpen((prev) => {
      const next = !prev;
      if (next) {
        engineRef.current?.exitPointerLock();
        engineRef.current?.setMobileFiring(false);
      }
      return next;
    });
  };

  const initialMobileRef = useRef(mobileControlsEnabled);
  initialMobileRef.current = mobileControlsEnabled;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controls = startMatchEngine({
      container,
      characterId,
      dropPoiId,
      quality,
      mobileControlsEnabled: initialMobileRef.current,
      onHudUpdate: (snap) => setHud(snap),
      onToggleFullMap: toggleFullMap,
    });
    engineRef.current = controls;

    return () => {
      controls.dispose();
      engineRef.current = null;
    };
  }, [characterId, dropPoiId, quality, toggleFullMap]);

  // Seamlessly switch Touch HUD ON/OFF mid-match without resetting the 3D match!
  useEffect(() => {
    lookPointerRef.current = null;
    fireDragPointerRef.current = null;
    leftFirePointerIdRef.current = null;
    engineRef.current?.setMobileControlsEnabled(mobileControlsEnabled);
  }, [mobileControlsEnabled]);

  // Pause combat inputs & release any held touch pointers when Settings, Full Map, or Match End is active
  const matchEnded = Boolean(hud?.matchEnded);
  const recordedMatchRef = useRef(false);
  useEffect(() => {
    if (!hud?.matchEnded || recordedMatchRef.current || !onRecordMatchResult) return;
    recordedMatchRef.current = true;
    onRecordMatchResult({
      mode: hud.teamMode,
      rank: hud.finalRank,
      totalPlayers: hud.initialTotalPlayers,
      kills: hud.kills,
      damage: hud.totalDamage,
      victory: hud.victory,
      characterId,
      dropPoi: dropPoiId,
    });
  }, [hud, characterId, dropPoiId, onRecordMatchResult]);

  useEffect(() => {
    const paused = settingsOpen || fullMapOpen || landscapeBlocked || chatOpen;
    engineRef.current?.setInputPaused(paused);
    if (paused || matchEnded) {
      lookPointerRef.current = null;
      fireDragPointerRef.current = null;
      leftFirePointerIdRef.current = null;
      engineRef.current?.setMobileFiring(false);
      engineRef.current?.setMobileMove(0, 0);
    }
  }, [settingsOpen, fullMapOpen, landscapeBlocked, chatOpen, matchEnded]);

  // Allow Escape key to close Settings, Chat, or Full Map cleanly
  useEffect(() => {
    if (!settingsOpen && !fullMapOpen && !chatOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (chatOpen) setChatOpen(false);
        else if (fullMapOpen) setFullMapOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [settingsOpen, fullMapOpen, chatOpen]);

  const baseTouchSens = 0.0046;
  const dragFireMult = hudSettings.sensitivity.dragFire;

  // Multi-touch open-area camera drag look
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioManager.unlock();
    if (!mobileControlsEnabled || lookPointerRef.current) return;
    lookPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = lookPointerRef.current;
    if (!cur || cur.id !== e.pointerId) return;
    const dx = e.clientX - cur.x;
    const dy = e.clientY - cur.y;
    cur.x = e.clientX;
    cur.y = e.clientY;
    engineRef.current?.applyLookDelta(dx, dy, baseTouchSens);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerRef.current?.id === e.pointerId) {
      lookPointerRef.current = null;
    }
  };

  // Free Fire Style Right Big Fire Button: Hold to Shoot + Drag Thumb Simultaneously to Aim!
  const handleRightFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    audioManager.unlock();
    if (fireDragPointerRef.current) return;
    fireDragPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    engineRef.current?.setMobileFiring(true);
  };

  const handleRightFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const cur = fireDragPointerRef.current;
    if (!cur || cur.id !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - cur.x;
    const dy = e.clientY - cur.y;
    cur.x = e.clientX;
    cur.y = e.clientY;
    engineRef.current?.applyLookDelta(dx, dy, baseTouchSens * dragFireMult);
  };

  const stopRightFire = (pointerId?: number) => {
    if (pointerId !== undefined && fireDragPointerRef.current?.id !== pointerId) return;
    fireDragPointerRef.current = null;
    if (leftFirePointerIdRef.current === null) {
      engineRef.current?.setMobileFiring(false);
    }
  };

  const handleLeftFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    audioManager.unlock();
    if (leftFirePointerIdRef.current !== null) return;
    leftFirePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    engineRef.current?.setMobileFiring(true);
  };

  const stopLeftFire = (pointerId?: number) => {
    if (pointerId !== undefined && leftFirePointerIdRef.current !== pointerId) return;
    leftFirePointerIdRef.current = null;
    if (!fireDragPointerRef.current) {
      engineRef.current?.setMobileFiring(false);
    }
  };

  const isCompactPhone = mobileControlsEnabled && (viewport.h < 500 || viewport.w < 780);
  const isPortraitPhone = mobileControlsEnabled && viewport.h > viewport.w && viewport.w < 600;
  const minimapSize = mobileControlsEnabled ? (isPortraitPhone ? 78 : isCompactPhone ? 88 : 112) : 156;

  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100)) : 100;
  const armorPct = hud ? Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100)) : 50;

  const layout = hudSettings.layout;
  const hudPosStyle = (id: HudElementId): React.CSSProperties => {
    const cfg = layout[id];
    let x = cfg.x;
    let y = cfg.y;
    let scale = cfg.scale;

    // Prevent HUD edge clipping on narrow portrait phones (e.g. 360px-430px wide)
    if (isPortraitPhone) {
      scale = cfg.scale * 0.82;
      if (id === 'minimap') {
        x = Math.max(x, 16);
        y = Math.max(y, 13);
      } else if (id === 'statusBar') {
        x = Math.min(x, 74);
        y = Math.max(y, 5.5);
      } else if (id === 'weapons') {
        x = Math.min(x, 81);
      } else if (id === 'joystick') {
        x = Math.max(x, 18);
      } else if (id === 'scope' || id === 'jump' || id === 'crouch') {
        x = Math.min(x, 90);
      }
    } else if (isCompactPhone) {
      scale = cfg.scale * 0.92;
      if (id === 'minimap') x = Math.max(x, 11);
      if (id === 'statusBar') x = Math.min(x, 84);
    }

    return {
      left: `${x}%`,
      top: `${y}%`,
      transform: `translate(-50%, -50%) scale(${scale})`,
      opacity: cfg.opacity,
    };
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#5594d4] select-none safe-mobile-pad">
      {/* 3D WebGL Match Canvas */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Subtle Zero-Cost 35mm Vintage Optical Cinema Vignette */}
      <div
        className="pointer-events-none absolute inset-0 z-[5]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(16,12,8,0.28) 100%)',
        }}
      />

      {/* Mobile Full-Area Camera Look Drag Pad */}
      {mobileControlsEnabled && !fullMapOpen && !settingsOpen && !chatOpen && !hud?.matchEnded && (
        <div
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          onLostPointerCapture={() => {
            lookPointerRef.current = null;
          }}
          className="absolute inset-0 z-10 touch-none"
        />
      )}

      {/* 1. Customizable Minimap + Zone Status + Squad Roster */}
      {hud && layout.minimap.visible && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={hudPosStyle('minimap')}
          className="pointer-events-auto absolute z-20 flex flex-col items-start gap-1"
        >
          <MinimapCanvas
            width={minimapSize}
            height={minimapSize}
            radarState={hud.radar}
            onClick={toggleFullMap}
          />
          <div
            className={`max-w-[170px] sm:max-w-[220px] rounded bg-[#0a101d]/82 px-1.5 py-0.5 text-[10px] font-semibold truncate ${
              hud.outsideZone ? 'text-[#ffd647]' : 'text-[#94e0ff]'
            }`}
          >
            {hud.zoneStatusText}
          </div>
          {hud.activeAirdropDist !== null && (
            <div className="flex items-center gap-1 max-w-[170px] rounded border border-amber-400/50 bg-[#2b1014]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#ffe066]">
              <Package className="w-3 h-3 text-rose-400 shrink-0" />
              <span className="truncate">এয়ারড্রপ: {hud.activeAirdropDist}m</span>
            </div>
          )}

          {/* Live Duo / Squad Teammate Roster HUD */}
          {hud.teamMode !== 'solo' && hud.teammates.length > 0 && (
            <div className="mt-0.5 w-[138px] sm:w-[186px] rounded-lg border border-emerald-400/45 bg-[#09111f]/86 p-1 sm:p-1.5 shadow-lg">
              <div className="flex items-center justify-between text-[9px] sm:text-[10px] font-bold text-emerald-300 mb-0.5 px-0.5">
                <span className="flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  <span>{hud.teamMode === 'duo' ? 'DUO' : 'SQUAD'}</span>
                </span>
                <span className="text-amber-300/90">{hud.roomCode}</span>
              </div>
              <div className="flex flex-col gap-0.5 sm:gap-1">
                {hud.teammates.map((m) => {
                  const mHpPct = Math.max(0, Math.min(100, (m.hp / m.maxHp) * 100));
                  const mArmPct = Math.max(0, Math.min(100, m.armor));
                  return (
                    <div
                      key={m.id}
                      className={`rounded px-1.5 py-0.5 ${
                        m.alive ? 'bg-[#121e33]/90' : 'bg-[#1a1822]/80 opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] leading-tight mb-0.5">
                        <span className="flex items-center gap-1 min-w-0">
                          <span
                            style={{ backgroundColor: m.alive ? m.color : '#64748b' }}
                            className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded text-[8px] sm:text-[9px] font-extrabold text-[#090d16] flex items-center justify-center shrink-0"
                          >
                            {m.slot}
                          </span>
                          <span className="truncate font-bold text-white">
                            {m.name}
                            {m.isMe && !isCompactPhone ? ' (আপনি)' : ''}
                          </span>
                        </span>
                        <span className="text-[9px] font-semibold text-slate-300 shrink-0">
                          {!m.alive ? 'মৃত' : m.isMe ? `${m.kills}K` : `${m.distanceM}m`}
                        </span>
                      </div>
                      <div className="w-full h-1 sm:h-1.5 rounded bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${mHpPct}%`, backgroundColor: mHpPct > 45 ? m.color : '#ef4444' }}
                          className="h-full transition-all duration-100"
                        />
                      </div>
                      {m.alive && mArmPct > 0 && !isCompactPhone && (
                        <div className="w-full h-0.5 rounded bg-slate-800 overflow-hidden mt-0.5">
                          <div style={{ width: `${mArmPct}%` }} className="h-full bg-sky-400" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!isCompactPhone && <AssetStreamingBar className="mt-1" />}
        </div>
      )}

      {/* Damage Edge Vignette Flash */}
      {hud?.damageFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: 'inset 0 0 90px 26px rgba(235, 38, 38, 0.55)',
          }}
        />
      )}

      {/* 2. Customizable Tactical Compass */}
      {hud && !hud.matchEnded && !fullMapOpen && layout.compass.visible && (() => {
        const heading = Math.round(hud.headingDeg) % 360;
        const cardinals: Array<{ deg: number; label: string; major?: boolean }> = [
          { deg: 0, label: 'N', major: true },
          { deg: 45, label: 'NE' },
          { deg: 90, label: 'E', major: true },
          { deg: 135, label: 'SE' },
          { deg: 180, label: 'S', major: true },
          { deg: 225, label: 'SW' },
          { deg: 270, label: 'W', major: true },
          { deg: 315, label: 'NW' },
        ];
        const relDeg = (target: number) => {
          let diff = ((target - hud.headingDeg + 540) % 360) - 180;
          if (diff < -180) diff += 360;
          return diff;
        };
        const airdropDiff =
          hud.airdropBearingDeg !== null ? relDeg(hud.airdropBearingDeg) : null;

        return (
          <div
            style={hudPosStyle('compass')}
            className="pointer-events-none absolute z-20"
          >
            <div className="relative w-44 sm:w-72 h-6 sm:h-7 rounded-md border border-amber-300/35 bg-[#09111f]/82 overflow-hidden shadow">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent border-t-[#ffd84d]" />
              {cardinals.map((c) => {
                const diff = relDeg(c.deg);
                if (Math.abs(diff) > 78) return null;
                const pct = 50 + (diff / 78) * 50;
                return (
                  <span
                    key={c.label}
                    style={{ left: `${pct}%` }}
                    className={`absolute top-1 sm:top-1.5 -translate-x-1/2 leading-none font-bold ${
                      c.major ? 'text-[10px] sm:text-[11px] text-[#ffe270]' : 'text-[8px] sm:text-[9px] text-slate-300'
                    }`}
                  >
                    {c.label}
                  </span>
                );
              })}
              {airdropDiff !== null && Math.abs(airdropDiff) <= 78 && (
                <span
                  style={{ left: `${50 + (airdropDiff / 78) * 50}%` }}
                  className="absolute bottom-0.5 -translate-x-1/2 w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-sm bg-[#e62e2e] border border-[#ffe042]"
                />
              )}
              <span className="absolute bottom-0.5 right-1 text-[8px] sm:text-[9px] font-bold text-slate-300 tabular-nums">
                {String(heading).padStart(3, '0')}°
              </span>
            </div>
          </div>
        );
      })()}

      {/* 2B. Top-Center Banners, Team Ping & Killfeed */}
      <div className="pointer-events-none absolute top-14 sm:top-16 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 w-[min(64vw,460px)] text-center">
        {hud?.bannerText && (
          <div className="whitespace-pre-line rounded-lg bg-[#0b1220]/85 px-3 py-1 text-xs sm:text-base font-bold text-[#ffe040] border border-amber-400/50">
            {hud.bannerText}
          </div>
        )}
        {hud?.teamPingText && (
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/65 bg-[#0a1f1c]/90 px-2.5 py-0.5 text-[11px] sm:text-xs font-bold text-emerald-200 shadow">
            <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>{hud.teamPingText}</span>
          </div>
        )}
        {hud?.killfeedText && (
          <div className="rounded bg-[#0b1220]/80 px-2.5 py-0.5 text-[11px] sm:text-sm font-semibold text-[#ff8f47]">
            {hud.killfeedText}
          </div>
        )}
        {!mobileControlsEnabled &&
          hudSettings.desktop.showHints &&
          hud &&
          !hud.pointerLocked &&
          !hud.matchEnded &&
          !fullMapOpen &&
          !settingsOpen &&
          !chatOpen && (
            <div className="rounded bg-[#0b1220]/80 px-3 py-1 text-[11px] text-slate-200 border border-slate-500/40">
              Click 3D viewport to Lock Aim • WASD Move • Left Click Shoot • F Loot • V Ping • M Map
            </div>
          )}
      </div>

      {/* 3A. Customizable Status Bar (ALIVE / KILLS / Settings Gear / Fullscreen / Home) */}
      {hud && layout.statusBar.visible ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={hudPosStyle('statusBar')}
          className="pointer-events-auto absolute z-20 flex items-center gap-1 sm:gap-1.5 whitespace-nowrap"
        >
          <div className="rounded-md bg-[#e65c24] px-2 sm:px-2.5 py-1 text-[10px] sm:text-sm font-bold text-white shadow">
            ALIVE: {hud.aliveCount}
          </div>
          <div className="rounded-md bg-[#2e3d5c] px-2 sm:px-2.5 py-1 text-[10px] sm:text-sm font-bold text-white shadow">
            KILLS: {hud.kills}
          </div>
          <button
            type="button"
            onClick={toggleChat}
            title="সবাইর চ্যাট (Chat)"
            className={`relative flex items-center justify-center gap-1 h-7 sm:h-8 px-1.5 sm:px-2 rounded-md border text-[10px] sm:text-xs font-bold transition ${
              chatOpen
                ? 'border-amber-300 bg-amber-500 text-[#090d16]'
                : 'border-sky-300/55 bg-[#1b2d4d]/95 hover:bg-[#27406b] text-sky-100'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">চ্যাট</span>
            {!chatOpen && globalChatSnap.unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-3.5 px-1 rounded-full bg-rose-500 text-[9px] font-black text-white flex items-center justify-center shadow">
                {globalChatSnap.unreadCount > 9 ? '9+' : globalChatSnap.unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={openSettings}
            title="সেটিংস ও কাস্টম HUD"
            className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md border border-amber-300/60 bg-[#2b3754] hover:bg-[#3a4a70] text-amber-200"
          >
            <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          {mobileControlsEnabled && (
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Fullscreen"
              className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md border border-slate-400/40 bg-[#283854] active:bg-[#395075] text-white"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onReturnLobby}
            title="Return to Lobby"
            className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-md border border-slate-400/40 bg-[#40475c] hover:bg-[#525b75] text-white"
          >
            <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      ) : (
        /* Escape hatch so Chat, Settings & Home remain reachable even if Status Bar was hidden */
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute top-2 right-2 z-20 flex items-center gap-1"
        >
          <button
            type="button"
            onClick={toggleChat}
            title="সবাইর চ্যাট (Chat)"
            className={`relative flex items-center justify-center w-7 h-7 rounded-md border ${
              chatOpen
                ? 'border-amber-300 bg-amber-500 text-[#090d16]'
                : 'border-sky-300/55 bg-[#1b2d4d]/90 text-sky-100'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {!chatOpen && globalChatSnap.unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-500 text-[9px] font-black text-white flex items-center justify-center">
                {globalChatSnap.unreadCount > 9 ? '9+' : globalChatSnap.unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={openSettings}
            title="সেটিংস ও কাস্টম HUD"
            className="flex items-center justify-center w-7 h-7 rounded-md border border-amber-300/60 bg-[#2b3754]/90 text-amber-200"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReturnLobby}
            title="Lobby"
            className="flex items-center justify-center w-7 h-7 rounded-md border border-slate-400/40 bg-[#40475c]/90 text-white"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3B. Customizable Weapon Slots (+ Desktop Holster/Crouch/Ping helpers) */}
      {hud && layout.weapons.visible && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={hudPosStyle('weapons')}
          className={`pointer-events-auto absolute z-20 flex flex-col gap-1 ${
            isCompactPhone ? 'w-32' : 'w-36 sm:w-48'
          }`}
        >
          {hud.weaponSlots.map((wid, idx) => {
            const spec = WEAPONS[wid];
            const isActive = hud.isGunEquipped && hud.activeSlot === idx;
            const reloadTxt = isActive && hud.isReloading ? ' ...' : '';
            return (
              <button
                key={`${wid}-${idx}`}
                type="button"
                onClick={() => engineRef.current?.switchWeaponSlot(idx)}
                className={`flex items-center justify-between rounded-md border px-2 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-white transition ${
                  isActive
                    ? 'border-amber-300 bg-[#384d70]'
                    : 'border-slate-500/40 bg-[#1f2b42]/90 hover:bg-[#2c3c5c]'
                }`}
              >
                <span className="truncate">
                  {isActive ? '> ' : ''}
                  {mobileControlsEnabled ? spec.name : `${idx + 1}: ${spec.name}`}
                </span>
                <span className="text-amber-300 shrink-0 ml-1">
                  [{hud.clipAmmo[idx]}]{reloadTxt}
                </span>
              </button>
            );
          })}

          {!mobileControlsEnabled && (
            <>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleHolster()}
                className="rounded-md border border-amber-500/50 bg-[#8c5724]/90 hover:bg-[#a3662b] px-2.5 py-1 text-xs font-bold text-white text-left"
              >
                {hud.isGunEquipped ? 'পিঠে গান [G]' : '> খালি হাত [G]'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleCrouch()}
                className="rounded-md border border-cyan-400/50 bg-[#2e6670]/90 hover:bg-[#387d8a] px-2.5 py-1 text-xs font-bold text-white text-left"
              >
                {hud.isCrouching ? '> বসে আছেন [C]' : 'বসুন [C]'}
              </button>
              {hud.teamMode !== 'solo' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.sendQuickPing('এখানে আসো / শত্রু আছে!')}
                  className="flex items-center gap-1.5 rounded-md border border-emerald-400/55 bg-[#1e6e4b]/90 hover:bg-[#26875d] px-2.5 py-1 text-xs font-bold text-white text-left"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                  <span>টিম পিং [V]</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* 4. Center Dynamic Crosshair */}
      {hud && !hud.matchEnded && !fullMapOpen && !settingsOpen && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10">
          <svg width="64" height="64" viewBox="0 0 64 64">
            {(() => {
              const col = hud.isTargetLocked ? '#ff332e' : hudSettings.desktop.crosshairColor;
              const gap = hud.isScoped ? 5 : 8;
              const len = 9;
              return (
                <>
                  <line x1={32 - gap - len} y1="32" x2={32 - gap} y2="32" stroke={col} strokeWidth="2.2" />
                  <line x1={32 + gap} y1="32" x2={32 + gap + len} y2="32" stroke={col} strokeWidth="2.2" />
                  <line x1="32" y1={32 - gap - len} x2="32" y2={32 - gap} stroke={col} strokeWidth="2.2" />
                  <line x1="32" y1={32 + gap} x2="32" y2={32 + gap + len} stroke={col} strokeWidth="2.2" />
                  <circle cx="32" cy="32" r="2.2" fill={col} />
                  {hud.hitMarker && (() => {
                    const hCol = hud.hitHeadshot ? '#ff332e' : '#ffe042';
                    return (
                      <>
                        <line x1="21" y1="21" x2="27" y2="27" stroke={hCol} strokeWidth="2.6" strokeLinecap="round" />
                        <line x1="43" y1="21" x2="37" y2="27" stroke={hCol} strokeWidth="2.6" strokeLinecap="round" />
                        <line x1="21" y1="43" x2="27" y2="37" stroke={hCol} strokeWidth="2.6" strokeLinecap="round" />
                        <line x1="43" y1="43" x2="37" y2="37" stroke={hCol} strokeWidth="2.6" strokeLinecap="round" />
                      </>
                    );
                  })()}
                  {hud.isScoped && (
                    <circle cx="32" cy="32" r="24" fill="none" stroke={col} strokeWidth="1.6" />
                  )}
                </>
              );
            })()}
          </svg>
        </div>
      )}

      {/* 4B. Loot Pickup Toast & Nearby [F] Quick-Loot Prompt */}
      {hud && !hud.matchEnded && (hud.lootToastText || hud.nearbyLootPrompt) && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-none absolute bottom-[26%] left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 w-[min(80vw,360px)]"
        >
          {hud.lootToastText && (
            <div className="rounded-lg border border-amber-400/70 bg-[#0d1628]/92 px-3 py-1 text-[11px] sm:text-sm font-bold text-[#ffe46b] shadow-lg text-center">
              {hud.lootToastText}
            </div>
          )}
          {hud.nearbyLootPrompt && (
            <button
              type="button"
              onClick={() => engineRef.current?.pickupNearbyLoot()}
              className="pointer-events-auto flex items-center gap-1.5 rounded-lg border-2 border-amber-300 bg-[#a82323]/95 active:scale-95 hover:bg-[#c22b2b] px-3.5 py-1.5 text-xs sm:text-sm font-bold text-white shadow-xl"
            >
              <Package className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{hud.nearbyLootPrompt}</span>
            </button>
          )}
        </div>
      )}

      {/* 5A. Individually Moveable / Resizable Medkit Button */}
      {hud && layout.medkit.visible && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => engineRef.current?.useMedkit()}
          style={hudPosStyle('medkit')}
          className="pointer-events-auto absolute z-20 flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/60 bg-[#298f47]/95 active:scale-95 hover:bg-[#32ab55] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-md whitespace-nowrap"
        >
          <HeartPulse className="w-3.5 h-3.5 shrink-0" />
          <span>{mobileControlsEnabled ? `+HP (${hud.medkits})` : `+Medkit (${hud.medkits}) [H]`}</span>
        </button>
      )}

      {/* 5B. Individually Moveable / Resizable Hero Skill Button */}
      {hud && layout.skill.visible && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => engineRef.current?.activateSkill()}
          style={hudPosStyle('skill')}
          className="pointer-events-auto absolute z-20 flex items-center justify-center gap-1.5 rounded-lg border border-amber-300/65 bg-[#c7701f]/95 active:scale-95 hover:bg-[#de7f26] px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-md whitespace-nowrap"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
          <span>
            {hud.skillActiveLeft > 0
              ? `ACTIVE ${hud.skillActiveLeft.toFixed(1)}s`
              : hud.skillCooldownLeft > 0
              ? `CD ${Math.ceil(hud.skillCooldownLeft)}s`
              : mobileControlsEnabled
              ? 'SKILL'
              : 'Skill Ready [E]'}
          </span>
        </button>
      )}

      {/* 5C. Individually Moveable / Resizable HP + Vest Bar */}
      {hud && layout.hpPanel.visible && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={hudPosStyle('hpPanel')}
          className="pointer-events-auto absolute z-20 w-[196px] sm:w-[270px] rounded-xl border-2 border-[#ffc738]/75 bg-[#0d1424]/88 px-2.5 py-1.5 shadow-lg"
        >
          <div className="w-full h-1 sm:h-1.5 rounded bg-slate-800 overflow-hidden mb-1">
            <div style={{ width: `${armorPct}%` }} className="h-full bg-sky-400 transition-all duration-100" />
          </div>
          <div className="w-full h-2.5 sm:h-3.5 rounded bg-slate-800 overflow-hidden mb-0.5">
            <div style={{ width: `${hpPct}%` }} className="h-full bg-[#f2db38] transition-all duration-100" />
          </div>
          <div className="flex items-center justify-center gap-2.5 text-[10px] sm:text-[11px] font-semibold text-slate-200">
            <span>
              HP {hud.hp}/{hud.maxHp}
            </span>
            <span className="flex items-center gap-0.5 text-sky-300">
              <Shield className="w-3 h-3" /> Vest {hud.armor}%
            </span>
          </div>
        </div>
      )}

      {/* 6. Individually Positioned / Resized / Removable Mobile Touch Controls */}
      {mobileControlsEnabled && hud && !hud.matchEnded && (
        <>
          {/* Joystick */}
          {layout.joystick.visible && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              style={hudPosStyle('joystick')}
              className="pointer-events-auto absolute z-20"
            >
              <TouchJoystick
                compact={isCompactPhone}
                onChange={(x, y) => engineRef.current?.setMobileMove(x, y)}
              />
            </div>
          )}

          {/* Sprint / Run Button */}
          {layout.sprint.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.toggleMobileSprint()}
              style={hudPosStyle('sprint')}
              aria-label="Sprint"
              className={`pointer-events-auto absolute z-20 w-12 h-12 rounded-full border-2 flex items-center justify-center active:scale-95 ${
                hud.mobileSprinting
                  ? 'border-amber-300 bg-[#2e75ad] text-amber-300'
                  : 'border-white/55 bg-[#2e75ad]/85 text-white'
              }`}
            >
              <Footprints className="w-5 h-5" />
            </button>
          )}

          {/* Left Fire Button */}
          {layout.fireLeft.visible && (
            <button
              type="button"
              onPointerDown={handleLeftFireDown}
              onPointerUp={(e) => {
                e.stopPropagation();
                stopLeftFire(e.pointerId);
              }}
              onPointerCancel={(e) => stopLeftFire(e.pointerId)}
              onLostPointerCapture={() => stopLeftFire()}
              style={hudPosStyle('fireLeft')}
              aria-label="Left Fire"
              className="pointer-events-auto absolute z-20 w-12 h-12 rounded-full border-2 border-amber-200/80 bg-[#e04819]/90 active:scale-95 flex items-center justify-center text-white shadow-lg touch-none"
            >
              <Flame className="w-5 h-5" />
            </button>
          )}

          {/* Right Main Drag-to-Aim Fire Button */}
          {layout.fireRight.visible && (
            <button
              type="button"
              onPointerDown={handleRightFireDown}
              onPointerMove={handleRightFireMove}
              onPointerUp={(e) => {
                e.stopPropagation();
                stopRightFire(e.pointerId);
              }}
              onPointerCancel={(e) => stopRightFire(e.pointerId)}
              onLostPointerCapture={() => stopRightFire()}
              style={hudPosStyle('fireRight')}
              aria-label="Fire and Drag to Aim"
              className="pointer-events-auto absolute z-20 w-20 h-20 rounded-full border-2 border-white/85 bg-[#eb4d1a]/92 active:scale-95 flex items-center justify-center text-white shadow-xl touch-none"
            >
              <Flame className="w-9 h-9" />
            </button>
          )}

          {/* Scope Button */}
          {layout.scope.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.toggleScope()}
              style={hudPosStyle('scope')}
              aria-label="Scope"
              className={`pointer-events-auto absolute z-20 w-13 h-13 rounded-full border-2 flex items-center justify-center active:scale-95 ${
                hud.isScoped
                  ? 'border-amber-300 bg-[#2e61a3] text-amber-300'
                  : 'border-white/55 bg-[#2e61a3]/85 text-white'
              }`}
            >
              <Crosshair className="w-5 h-5" />
            </button>
          )}

          {/* Jump Button */}
          {layout.jump.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.triggerJump()}
              style={hudPosStyle('jump')}
              aria-label="Jump"
              className="pointer-events-auto absolute z-20 w-13 h-13 rounded-full border-2 border-white/55 bg-[#33805c]/88 active:scale-95 flex items-center justify-center text-white"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          )}

          {/* Crouch Button */}
          {layout.crouch.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.toggleCrouch()}
              style={hudPosStyle('crouch')}
              aria-label="Crouch"
              className={`pointer-events-auto absolute z-20 w-13 h-13 rounded-full border-2 flex items-center justify-center active:scale-95 ${
                hud.isCrouching
                  ? 'border-amber-300 bg-[#3d5275] text-amber-300'
                  : 'border-white/55 bg-[#3d5275]/88 text-white'
              }`}
            >
              <UserCheck className="w-5 h-5" />
            </button>
          )}

          {/* Reload Button */}
          {layout.reload.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.startReload()}
              style={hudPosStyle('reload')}
              aria-label="Reload"
              className="pointer-events-auto absolute z-20 w-12 h-12 rounded-full border-2 border-white/55 bg-[#755729]/88 active:scale-95 flex items-center justify-center text-white"
            >
              <RotateCw className="w-5 h-5" />
            </button>
          )}

          {/* Holster Button */}
          {layout.holster.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.toggleHolster()}
              style={hudPosStyle('holster')}
              aria-label="Holster"
              className="pointer-events-auto absolute z-20 w-12 h-12 rounded-full border-2 border-white/55 bg-[#8c5724]/88 active:scale-95 flex items-center justify-center text-white"
            >
              <Hand className="w-5 h-5" />
            </button>
          )}

          {/* Team Ping Button */}
          {layout.ping.visible && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => engineRef.current?.sendQuickPing('এখানে আসো / শত্রু আছে!')}
              style={hudPosStyle('ping')}
              aria-label="Team Ping"
              className="pointer-events-auto absolute z-20 w-11 h-11 rounded-full border-2 border-emerald-300/75 bg-[#1b6e49]/90 active:scale-95 flex items-center justify-center text-white"
            >
              <MapPin className="w-5 h-5" />
            </button>
          )}
        </>
      )}

      {/* 7. Fullscreen Dinajpur Map Modal */}
      {fullMapOpen && hud && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-3"
        >
          <div className="rounded-xl border-2 border-[#ffc740] bg-[#0d1424]/95 p-3 shadow-2xl max-w-full max-h-[94dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-[#ffd647]">দিনাজপুর ম্যাপ [M]</span>
              <button
                type="button"
                onClick={toggleFullMap}
                className="flex items-center gap-1 rounded-md bg-[#a63333] hover:bg-[#bf3d3d] px-2.5 py-1 text-xs font-bold text-white"
              >
                <X className="w-3.5 h-3.5" /> Close
              </button>
            </div>
            <MinimapCanvas
              width={Math.min(460, viewport.w - 48)}
              height={Math.min(380, viewport.h - 140)}
              showFullMap
              radarState={hud.radar}
            />
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] sm:text-[11px] font-semibold text-slate-200">
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-1 rounded bg-[#dac286] border border-slate-700" />
                পাকা রাস্তা (রুট)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3.5 h-0.5 border-t-2 border-dashed border-[#ffea4d]" />
                সেফ জোন রুট
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 bg-[#d92626] border border-[#ffd84d]" />
                সাপ্লাই এয়ারড্রপ
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-[#ffd648]" />
                হাই-টিয়ার লুট
              </span>
              {hud.teamMode !== 'solo' && (
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#38d984] border border-slate-900" />
                  টিমমেট (১-৪)
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 8. Compact Floating Global Chat (Accessible Live Mid-Match!) */}
      <GlobalChatWidget
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        playerName={playerName}
        placement="match"
      />

      {/* 9. Settings & Custom HUD Modal (Accessible Live Mid-Match!) */}
      {settingsOpen && (
        <SettingsModal
          mobileControlsEnabled={mobileControlsEnabled}
          onToggleTouchHud={onToggleTouchHud}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 9. #1 BOOYAH! / ELIMINATED Match End Modal */}
      {hud?.matchEnded && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-[#ffc72e] bg-[#0f1426]/95 p-5 sm:p-6 text-center shadow-2xl">
            <h2
              className={`text-2xl sm:text-3xl font-extrabold tracking-wide mb-2.5 ${
                hud.victory ? 'text-[#ffd62e]' : 'text-[#ff6152]'
              }`}
            >
              {hud.victory
                ? hud.teamMode === 'duo'
                  ? 'DUO BOOYAH! #1'
                  : hud.teamMode === 'squad'
                  ? 'SQUAD BOOYAH! #1'
                  : 'BOOYAH! #1'
                : `ELIMINATED (#${hud.finalRank})`}
            </h2>

            {!hud.victory && hud.eliminatedBy && (
              <p className="text-sm text-rose-300 mb-1">Eliminated by: {hud.eliminatedBy}</p>
            )}

            <p className="text-sm sm:text-base font-semibold text-slate-100 mb-2">
              Rank: #{hud.finalRank} / {hud.initialTotalPlayers} &nbsp;|&nbsp; Kills: {hud.kills} &nbsp;|&nbsp; Damage:{' '}
              {hud.totalDamage}
            </p>

            {hud.teamMode !== 'solo' && (
              <p className="text-xs font-bold text-emerald-300 mb-4">
                {hud.teamMode === 'duo' ? 'DUO' : 'SQUAD'} মোট কিল: {hud.squadTotalKills} • রুম: {hud.roomCode}
              </p>
            )}

            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={onPlayAgain}
                className="rounded-xl border border-amber-300/60 bg-[#e6701f] hover:bg-[#f57c29] px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition"
              >
                আবার খেলুন (Play Again)
              </button>
              <button
                type="button"
                onClick={onReturnLobby}
                className="rounded-xl border border-sky-300/50 bg-[#335c94] hover:bg-[#3e6eb0] px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition"
              >
                {hud.teamMode !== 'solo' ? 'টিম লবিতে যান' : 'লবিতে যান (Lobby)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
