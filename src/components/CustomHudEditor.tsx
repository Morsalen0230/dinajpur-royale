import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Flame,
  Footprints,
  Hand,
  HeartPulse,
  MapPin,
  Minus,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Shield,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  HUD_ELEMENT_IDS,
  HUD_ELEMENT_META,
  HudElementConfig,
  HudElementId,
  HudPresetId,
  getPresetLayout,
  hudSettingsStore,
} from '../game/hudSettings';

interface CustomHudEditorProps {
  onClose: () => void;
}

export const CustomHudEditor: React.FC<CustomHudEditorProps> = ({ onClose }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);
  const dragRef = useRef<{
    id: HudElementId;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [draft, setDraft] = useState<Record<HudElementId, HudElementConfig>>(() => {
    const cur = hudSettingsStore.getState().layout;
    const clone = {} as Record<HudElementId, HudElementConfig>;
    for (const id of HUD_ELEMENT_IDS) clone[id] = { ...cur[id] };
    return clone;
  });

  const [selectedId, setSelectedId] = useState<HudElementId>('fireRight');
  const [dockBottom, setDockBottom] = useState(false);
  const [showHiddenDrawer, setShowHiddenDrawer] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const selected = draft[selectedId];
  const hiddenIds = HUD_ELEMENT_IDS.filter((id) => !draft[id].visible);

  const updateItem = (id: HudElementId, patch: Partial<HudElementConfig>) => {
    setDraft((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));
  };

  const handleDragStart = (id: HudElementId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setSelectedId(id);
    setShowHiddenDrawer(false);
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: draft[id].x,
      origY: draft[id].y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const cur = dragRef.current;
    if (!cur || cur.pointerId !== e.pointerId || !stageRef.current) return;
    e.stopPropagation();
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dxPct = ((e.clientX - cur.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - cur.startY) / rect.height) * 100;
    const nx = Math.max(3, Math.min(97, Math.round((cur.origX + dxPct) * 10) / 10));
    const ny = Math.max(3, Math.min(97, Math.round((cur.origY + dyPct) * 10) / 10));
    updateItem(cur.id, { x: nx, y: ny });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const applyPreset = (preset: HudPresetId) => {
    setDraft(getPresetLayout(preset));
  };

  const resetSingle = (id: HudElementId) => {
    const def = getPresetLayout('classic_2f')[id];
    updateItem(id, { ...def });
  };

  const handleSave = () => {
    hudSettingsStore.setLayout(draft);
    setSavedToast(true);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      setSavedToast(false);
      onClose();
    }, 380);
  };

  const renderElementPreview = (id: HudElementId) => {
    switch (id) {
      case 'joystick':
        return (
          <div className="w-28 h-28 rounded-full border-2 border-white/60 bg-[#0c1424]/70 flex items-center justify-center">
            <div className="w-11 h-11 rounded-full border-2 border-amber-300 bg-white/35" />
          </div>
        );
      case 'fireRight':
        return (
          <div className="w-20 h-20 rounded-full border-2 border-white/85 bg-[#eb4d1a]/92 flex items-center justify-center text-white shadow-lg">
            <Flame className="w-9 h-9" />
          </div>
        );
      case 'fireLeft':
        return (
          <div className="w-12 h-12 rounded-full border-2 border-amber-200/85 bg-[#e04819]/90 flex items-center justify-center text-white shadow">
            <Flame className="w-5 h-5" />
          </div>
        );
      case 'sprint':
        return (
          <div className="w-12 h-12 rounded-full border-2 border-white/65 bg-[#2e75ad]/88 flex items-center justify-center text-white">
            <Footprints className="w-5 h-5" />
          </div>
        );
      case 'jump':
        return (
          <div className="w-13 h-13 rounded-full border-2 border-white/65 bg-[#33805c]/88 flex items-center justify-center text-white">
            <ArrowUp className="w-5 h-5" />
          </div>
        );
      case 'crouch':
        return (
          <div className="w-13 h-13 rounded-full border-2 border-white/65 bg-[#3d5275]/88 flex items-center justify-center text-white">
            <UserCheck className="w-5 h-5" />
          </div>
        );
      case 'scope':
        return (
          <div className="w-13 h-13 rounded-full border-2 border-white/65 bg-[#2e61a3]/88 flex items-center justify-center text-white">
            <Crosshair className="w-5 h-5" />
          </div>
        );
      case 'reload':
        return (
          <div className="w-12 h-12 rounded-full border-2 border-white/65 bg-[#755729]/88 flex items-center justify-center text-white">
            <RotateCw className="w-5 h-5" />
          </div>
        );
      case 'holster':
        return (
          <div className="w-12 h-12 rounded-full border-2 border-white/65 bg-[#8c5724]/88 flex items-center justify-center text-white">
            <Hand className="w-5 h-5" />
          </div>
        );
      case 'ping':
        return (
          <div className="w-11 h-11 rounded-full border-2 border-emerald-300/75 bg-[#1b6e49]/90 flex items-center justify-center text-white">
            <MapPin className="w-5 h-5" />
          </div>
        );
      case 'medkit':
        return (
          <div className="flex items-center gap-1 rounded-lg border border-emerald-400/70 bg-[#298f47]/92 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap">
            <HeartPulse className="w-4 h-4" />
            <span>+HP (2)</span>
          </div>
        );
      case 'skill':
        return (
          <div className="flex items-center gap-1 rounded-lg border border-amber-300/75 bg-[#c7701f]/92 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap">
            <Sparkles className="w-4 h-4 text-amber-200" />
            <span>SKILL</span>
          </div>
        );
      case 'hpPanel':
        return (
          <div className="w-48 rounded-lg border-2 border-[#ffc738]/80 bg-[#0d1424]/90 px-2.5 py-1.5">
            <div className="w-full h-1 rounded bg-sky-400 mb-1" />
            <div className="w-full h-2.5 rounded bg-[#f2db38] mb-0.5" />
            <div className="flex items-center justify-center gap-2 text-[10px] font-bold text-slate-200">
              <span>HP 200/200</span>
              <span className="flex items-center gap-0.5 text-sky-300">
                <Shield className="w-3 h-3" /> 100%
              </span>
            </div>
          </div>
        );
      case 'weapons':
        return (
          <div className="w-36 flex flex-col gap-1">
            <div className="rounded border border-amber-300 bg-[#384d70]/92 px-2 py-1 text-[10px] font-bold text-white flex justify-between">
              <span>&gt; AK-47</span>
              <span className="text-amber-300">[30]</span>
            </div>
            <div className="rounded border border-slate-500/60 bg-[#1f2b42]/92 px-2 py-1 text-[10px] font-bold text-white flex justify-between">
              <span>UMP</span>
              <span className="text-amber-300">[36]</span>
            </div>
          </div>
        );
      case 'minimap':
        return (
          <div className="w-24 h-24 rounded-md border-2 border-[#f2c240] bg-[#2a5c32]/90 flex flex-col items-center justify-center text-[10px] font-bold text-amber-200">
            <span>মিনিম্যাপ</span>
            <span className="text-[9px] text-emerald-200">Dinajpur</span>
          </div>
        );
      case 'statusBar':
        return (
          <div className="flex items-center gap-1">
            <span className="rounded bg-[#e65c24] px-2 py-1 text-[10px] font-bold text-white">ALIVE: 12</span>
            <span className="rounded bg-[#2e3d5c] px-2 py-1 text-[10px] font-bold text-white">KILLS: 4</span>
          </div>
        );
      case 'compass':
        return (
          <div className="w-48 h-6 rounded border border-amber-300/60 bg-[#09111f]/90 flex items-center justify-around text-[10px] font-bold text-[#ffe270]">
            <span>W</span>
            <span>NW</span>
            <span>N</span>
            <span>NE</span>
            <span>E</span>
          </div>
        );
    }
  };

  return (
    <div
      ref={stageRef}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-[#080d18]/88 overflow-hidden select-none touch-none safe-mobile-pad"
      style={{
        backgroundImage:
          'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      }}
    >
      {/* Center Crosshair Reference */}
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-40">
        <div className="w-8 h-8 rounded-full border border-dashed border-amber-300 flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full bg-amber-300" />
        </div>
      </div>

      {/* Draggable HUD Elements Layer */}
      {HUD_ELEMENT_IDS.map((id) => {
        const item = draft[id];
        if (!item.visible) return null;
        const isSel = selectedId === id;
        return (
          <div
            key={id}
            onPointerDown={(e) => handleDragStart(id, e)}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onLostPointerCapture={() => {
              dragRef.current = null;
            }}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              transform: `translate(-50%, -50%) scale(${item.scale})`,
              opacity: item.opacity,
            }}
            className={`absolute cursor-grab active:cursor-grabbing touch-none ${
              isSel ? 'z-30' : 'z-10'
            }`}
          >
            <div
              className={`relative rounded-xl p-0.5 transition ${
                isSel
                  ? 'ring-2 ring-[#ffd642] bg-amber-400/15 shadow-[0_0_20px_rgba(255,214,66,0.45)]'
                  : 'ring-1 ring-white/25 hover:ring-sky-300/70'
              }`}
            >
              {renderElementPreview(id)}
              {isSel && (
                <div className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#ffd642] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0b101d] shadow">
                  {HUD_ELEMENT_META[id].labelBn}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Floating Inspector & Control Panel (Can dock Top or Bottom so it NEVER blocks your drag!) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={`absolute left-1/2 -translate-x-1/2 z-40 w-[min(96vw,580px)] rounded-xl border-2 border-[#ffb82e]/85 bg-[#0e1628]/96 px-3 py-2 shadow-2xl ${
          dockBottom ? 'bottom-2.5' : 'top-2.5'
        }`}
      >
        {/* Row 1: Title, Presets, Hidden List, Dock Toggle, Save, Close */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-slate-700/80">
          <div className="flex items-center gap-1.5">
            <Move className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-xs font-extrabold text-[#ffd642]">কাস্টম HUD এডিটর</span>
            <button
              type="button"
              onClick={() => setDockBottom((v) => !v)}
              className="rounded border border-slate-600 bg-[#1a2640] hover:bg-[#243456] px-1.5 py-0.5 text-[10px] font-semibold text-sky-200"
            >
              {dockBottom ? 'উপরে নিন ↑' : 'নিচে নিন ↓'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => applyPreset('classic_2f')}
              className="rounded border border-slate-600 bg-[#1a2640] hover:bg-[#283a61] px-2 py-1 text-[10px] font-bold text-slate-100"
            >
              ২-আঙুল
            </button>
            <button
              type="button"
              onClick={() => applyPreset('claw_3f')}
              className="rounded border border-slate-600 bg-[#1a2640] hover:bg-[#283a61] px-2 py-1 text-[10px] font-bold text-slate-100"
            >
              ৩-আঙুল
            </button>
            <button
              type="button"
              onClick={() => applyPreset('pro_4f')}
              className="rounded border border-slate-600 bg-[#1a2640] hover:bg-[#283a61] px-2 py-1 text-[10px] font-bold text-slate-100"
            >
              ৪-আঙুল
            </button>

            <button
              type="button"
              onClick={() => setShowHiddenDrawer((v) => !v)}
              className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold ${
                hiddenIds.length > 0
                  ? 'border-amber-400/70 bg-amber-600/30 text-amber-200'
                  : 'border-slate-600 bg-[#1a2640] text-slate-300'
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>লুকানো ({hiddenIds.length})</span>
            </button>

            <button
              type="button"
              onClick={() => applyPreset('classic_2f')}
              title="Reset All"
              className="flex items-center gap-1 rounded border border-slate-600 bg-[#2a334a] hover:bg-[#384461] px-2 py-1 text-[10px] font-bold text-white"
            >
              <RotateCcw className="w-3 h-3" />
              <span>রিসেট</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1 rounded border border-emerald-300/70 bg-[#218753] hover:bg-[#29a365] px-2.5 py-1 text-[11px] font-extrabold text-white"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savedToast ? 'সেভ হয়েছে!' : 'সেভ করুন'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded bg-[#8c3338] hover:bg-[#a63d44] p-1 text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Selected Button Controls (Size, Opacity, Remove/Hide, Precision Nudge) */}
        {selected && selected.visible ? (
          <div className="pt-2 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <span className="rounded bg-amber-400/20 border border-amber-300/60 px-2 py-0.5 text-[#ffd642]">
                  {HUD_ELEMENT_META[selected.id].labelBn}
                </span>
                <span className="text-[10px] text-slate-400 tabular-nums">
                  X:{Math.round(selected.x)}% Y:{Math.round(selected.y)}%
                </span>
              </div>

              <div className="flex items-center gap-1">
                {/* 1% Fine Nudge Arrows (like PUBG HUD Editor) */}
                <button
                  type="button"
                  onClick={() => updateItem(selected.id, { x: Math.max(3, selected.x - 1) })}
                  className="rounded bg-[#1b2740] hover:bg-[#27385c] p-1 text-slate-200"
                  title="Left"
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => updateItem(selected.id, { y: Math.max(3, selected.y - 1) })}
                  className="rounded bg-[#1b2740] hover:bg-[#27385c] p-1 text-slate-200"
                  title="Up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => updateItem(selected.id, { y: Math.min(97, selected.y + 1) })}
                  className="rounded bg-[#1b2740] hover:bg-[#27385c] p-1 text-slate-200"
                  title="Down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => updateItem(selected.id, { x: Math.min(97, selected.x + 1) })}
                  className="rounded bg-[#1b2740] hover:bg-[#27385c] p-1 text-slate-200"
                  title="Right"
                >
                  <ArrowRight className="w-3 h-3" />
                </button>

                <button
                  type="button"
                  onClick={() => resetSingle(selected.id)}
                  className="rounded border border-slate-600 bg-[#1e2c47] hover:bg-[#2b3f66] px-2 py-0.5 text-[10px] font-semibold text-slate-200 ml-1"
                >
                  ডিফল্ট
                </button>

                <button
                  type="button"
                  onClick={() => {
                    updateItem(selected.id, { visible: false });
                    const nextVisible = HUD_ELEMENT_IDS.find((id) => id !== selected.id && draft[id].visible);
                    if (nextVisible) setSelectedId(nextVisible);
                  }}
                  className="flex items-center gap-1 rounded border border-rose-400/60 bg-rose-700/85 hover:bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white"
                >
                  <EyeOff className="w-3 h-3" />
                  <span>রিমুভ / লুকান</span>
                </button>
              </div>
            </div>

            {/* Size & Opacity Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 rounded-lg bg-[#090f1d] px-2 py-1 border border-slate-700/70">
                <span className="font-bold text-amber-200 shrink-0">সাইজ:</span>
                <button
                  type="button"
                  onClick={() =>
                    updateItem(selected.id, {
                      scale: Math.max(0.5, Math.round((selected.scale - 0.1) * 100) / 100),
                    })
                  }
                  className="rounded bg-slate-700 hover:bg-slate-600 p-0.5 text-white"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={Math.round(selected.scale * 100)}
                  onChange={(e) => updateItem(selected.id, { scale: Number(e.target.value) / 100 })}
                  className="flex-1 accent-amber-400 h-1.5"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateItem(selected.id, {
                      scale: Math.min(1.8, Math.round((selected.scale + 0.1) * 100) / 100),
                    })
                  }
                  className="rounded bg-slate-700 hover:bg-slate-600 p-0.5 text-white"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <span className="w-9 text-right font-bold text-white tabular-nums">
                  {Math.round(selected.scale * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg bg-[#090f1d] px-2 py-1 border border-slate-700/70">
                <span className="font-bold text-sky-200 shrink-0">স্বচ্ছতা:</span>
                <input
                  type="range"
                  min={25}
                  max={100}
                  value={Math.round(selected.opacity * 100)}
                  onChange={(e) => updateItem(selected.id, { opacity: Number(e.target.value) / 100 })}
                  className="flex-1 accent-sky-400 h-1.5"
                />
                <span className="w-9 text-right font-bold text-white tabular-nums">
                  {Math.round(selected.opacity * 100)}%
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="pt-2 text-center text-xs text-slate-300">
            যেকোনো বাটনে ট্যাপ করে ড্র্যাগ করুন, ছোট-বড় করুন বা লুকান।
          </div>
        )}

        {/* Hidden / Removed Elements Restore List */}
        {showHiddenDrawer && (
          <div className="mt-2 pt-2 border-t border-slate-700 max-h-36 overflow-y-auto">
            <div className="text-[11px] font-bold text-amber-200 mb-1.5">
              রিমুভ / লুকানো বাটনসমূহ (ট্যাপ করে ফিরিয়ে আনুন):
            </div>
            {hiddenIds.length === 0 ? (
              <div className="text-[11px] text-slate-400">কোনো বাটন লুকানো নেই — সব বাটন স্ক্রিনে চালু আছে।</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {hiddenIds.map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    onClick={() => {
                      updateItem(hid, { visible: true });
                      setSelectedId(hid);
                    }}
                    className="flex items-center gap-1 rounded-md border border-emerald-400/60 bg-emerald-700/40 hover:bg-emerald-600/60 px-2 py-1 text-[11px] font-bold text-emerald-100"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{HUD_ELEMENT_META[hid].labelBn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
