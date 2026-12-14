import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Gamepad2,
  Keyboard,
  Monitor,
  Move,
  RotateCcw,
  Settings,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CrosshairColorId,
  HUD_ELEMENT_IDS,
  HUD_ELEMENT_META,
  HudPresetId,
  HudSettingsState,
  hudSettingsStore,
} from '../game/hudSettings';
import { audioManager } from '../game/audioManager';
import { CustomHudEditor } from './CustomHudEditor';

interface SettingsModalProps {
  mobileControlsEnabled: boolean;
  onToggleTouchHud?: () => void;
  onClose: () => void;
}

type SettingsTab = 'desktop' | 'hud' | 'sensitivity';

const CROSSHAIR_SWATCHES: Array<{ color: CrosshairColorId; label: string }> = [
  { color: '#ffffff', label: 'সাদা' },
  { color: '#22ff66', label: 'সবুজ' },
  { color: '#38e8ff', label: 'সায়ান' },
  { color: '#ffe042', label: 'সোনালি' },
];

const PC_KEYBINDS: Array<{ key: string; action: string }> = [
  { key: 'W A S D', action: 'চলাফেরা (Move)' },
  { key: 'Shift', action: 'দ্রুত দৌড়ানো (Sprint)' },
  { key: 'Space', action: 'লাফানো (Jump)' },
  { key: 'C / Ctrl', action: 'বসা (Crouch)' },
  { key: 'Left Click', action: 'গুলি করা (Shoot)' },
  { key: 'Right Click', action: 'স্কোপ জুম (Scope)' },
  { key: 'R', action: 'রিলোড (Reload)' },
  { key: '1 / 2 / 3', action: 'অস্ত্র বদল (Weapons)' },
  { key: 'G / X', action: 'পিঠে গান / খালি হাত' },
  { key: 'F', action: 'লুট / এয়ারড্রপ নেওয়া' },
  { key: 'H / 4', action: 'মেডকিট (+HP)' },
  { key: 'E / Q', action: 'হিরো স্কিল চালু' },
  { key: 'V', action: 'টিম পিং (Duo/Squad)' },
  { key: 'M / Tab', action: 'সম্পূর্ণ ম্যাপ' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  mobileControlsEnabled,
  onToggleTouchHud,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(() => (mobileControlsEnabled ? 'hud' : 'desktop'));
  const [hudEditorOpen, setHudEditorOpen] = useState(false);
  const [settings, setSettings] = useState<HudSettingsState>(() => hudSettingsStore.getState());
  const [muted, setMuted] = useState(() => audioManager.isMuted());

  useEffect(() => {
    return hudSettingsStore.subscribe((next) => setSettings(next));
  }, []);

  if (hudEditorOpen) {
    return <CustomHudEditor onClose={() => setHudEditorOpen(false)} />;
  }

  const toggleElementVisibility = (id: (typeof HUD_ELEMENT_IDS)[number]) => {
    const nextLayout = {
      ...settings.layout,
      [id]: { ...settings.layout[id], visible: !settings.layout[id].visible },
    };
    hudSettingsStore.setLayout(nextLayout);
  };

  const handleApplyPreset = (preset: HudPresetId) => {
    hudSettingsStore.applyPreset(preset);
  };

  const toggleMute = () => {
    const next = !muted;
    audioManager.setMuted(next);
    setMuted(next);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 safe-mobile-pad"
    >
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-2xl border border-amber-400/50 bg-[#0c1220] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#080d18]">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm sm:text-base font-extrabold text-amber-300 tracking-wide">
              গেম সেটিংস (ডেস্কটপ ও মোবাইল)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-800 hover:bg-rose-700 p-1.5 text-slate-200 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Platform Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-2 bg-[#090f1c] border-b border-slate-800">
          <button
            type="button"
            onClick={() => setTab('desktop')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
              tab === 'desktop'
                ? 'bg-amber-600 text-white border border-amber-300/60'
                : 'bg-[#131c30] text-slate-300 hover:bg-[#1b2844]'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span>ডেস্কটপ (PC)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('hud')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
              tab === 'hud'
                ? 'bg-[#2563a8] text-white border border-sky-300/60'
                : 'bg-[#131c30] text-slate-300 hover:bg-[#1b2844]'
            }`}
          >
            <Move className="w-3.5 h-3.5 shrink-0" />
            <span>মোবাইল HUD</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('sensitivity')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
              tab === 'sensitivity'
                ? 'bg-[#2563a8] text-white border border-sky-300/60'
                : 'bg-[#131c30] text-slate-300 hover:bg-[#1b2844]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span>টাচ সেনসিটিভিটি</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {tab === 'desktop' && (
            <>
              {/* Mouse Look Sensitivity */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>মাউস সেনসিটিভিটি (Mouse Look Speed)</span>
                  <span className="text-amber-300 tabular-nums">
                    {Math.round(settings.desktop.mouseSens * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={200}
                  value={Math.round(settings.desktop.mouseSens * 100)}
                  onChange={(e) =>
                    hudSettingsStore.updateDesktop({ mouseSens: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              {/* Mouse Scope / ADS Sensitivity */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>স্কোপ / এম মাউস সেনসিটিভিটি (ADS Scope)</span>
                  <span className="text-sky-300 tabular-nums">
                    {Math.round(settings.desktop.mouseScopeSens * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={150}
                  value={Math.round(settings.desktop.mouseScopeSens * 100)}
                  onChange={(e) =>
                    hudSettingsStore.updateDesktop({ mouseScopeSens: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-sky-400"
                />
              </div>

              {/* Camera Field of View (FOV) */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>ক্যামেরা ভিউ অ্যাঙ্গেল (Field of View / FOV)</span>
                  <span className="text-emerald-300 tabular-nums">{settings.desktop.fov}°</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={90}
                  value={settings.desktop.fov}
                  onChange={(e) => hudSettingsStore.updateDesktop({ fov: Number(e.target.value) })}
                  className="w-full accent-emerald-400"
                />
              </div>

              {/* Crosshair Color Picker */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Crosshair className="w-3.5 h-3.5 text-amber-300" />
                    <span>ক্রসহেয়ার রঙ (Crosshair Color)</span>
                  </span>
                  <span className="text-[10px] text-slate-400">এনিমির গায়ে এম গেলে লাল হবে</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {CROSSHAIR_SWATCHES.map((sw) => {
                    const active = settings.desktop.crosshairColor === sw.color;
                    return (
                      <button
                        key={sw.color}
                        type="button"
                        onClick={() => hudSettingsStore.updateDesktop({ crosshairColor: sw.color })}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-bold transition ${
                          active
                            ? 'border-amber-300 bg-[#1d2c4a] text-white'
                            : 'border-slate-700 bg-[#0c1324] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: sw.color }}
                          className="w-3 h-3 rounded-full border border-black/40 shrink-0"
                        />
                        <span>{sw.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Toggles Row: Invert Y, Sound, Key Hints */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111a2e] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-white">ইনভার্ট মাউস Y-Axis</div>
                    <div className="text-[10px] text-slate-400">মাউস উপর-নিচ উল্টো করুন</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hudSettingsStore.updateDesktop({ invertY: !settings.desktop.invertY })
                    }
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold text-white transition ${
                      settings.desktop.invertY
                        ? 'bg-emerald-600 border border-emerald-300/60'
                        : 'bg-slate-700 border border-slate-500/60'
                    }`}
                  >
                    {settings.desktop.invertY ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111a2e] px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-amber-300 shrink-0" />
                    )}
                    <div>
                      <div className="text-xs font-bold text-white">গেম সাউন্ড ও SFX</div>
                      <div className="text-[10px] text-slate-400">গুলি, পায়ের শব্দ ও ইফেক্ট</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold text-white transition ${
                      !muted
                        ? 'bg-emerald-600 border border-emerald-300/60'
                        : 'bg-rose-700 border border-rose-400/60'
                    }`}
                  >
                    {muted ? 'MUTE' : 'ON'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111a2e] px-3 py-2.5 sm:col-span-2">
                  <div>
                    <div className="text-xs font-bold text-white">স্ক্রিনে কন্ট্রোল হিন্ট দেখান</div>
                    <div className="text-[10px] text-slate-400">
                      মাঠে মাউস লক না থাকলে কীবোর্ড নির্দেশিকা বার দেখাবে
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      hudSettingsStore.updateDesktop({ showHints: !settings.desktop.showHints })
                    }
                    className={`rounded-lg px-3 py-1 text-xs font-extrabold text-white transition ${
                      settings.desktop.showHints
                        ? 'bg-emerald-600 border border-emerald-300/60'
                        : 'bg-slate-700 border border-slate-500/60'
                    }`}
                  >
                    {settings.desktop.showHints ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Clean PC Keyboard & Mouse Controls Chart */}
              <div className="rounded-xl border border-slate-800 bg-[#0d1526] p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300 mb-2">
                  <Keyboard className="w-4 h-4" />
                  <span>ডেস্কটপ কীবোর্ড ও মাউস কন্ট্রোল তালিকা</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PC_KEYBINDS.map((kb) => (
                    <div
                      key={kb.key}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#141f36] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-slate-300 truncate">{kb.action}</span>
                      <span className="font-mono font-bold text-amber-300 shrink-0">{kb.key}</span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => hudSettingsStore.resetAll()}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 hover:bg-rose-900/70 py-2 text-xs font-bold text-rose-100 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>সব সেটিংস ডিফল্টে রিসেট করুন</span>
              </button>
            </>
          )}

          {tab === 'hud' && (
            <>
              {/* Hero Launch Button for Fullscreen Drag/Resize Editor */}
              <button
                type="button"
                onClick={() => setHudEditorOpen(true)}
                className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-amber-300/70 bg-[#eb6b15] hover:bg-[#ff7d26] py-3 px-4 text-sm font-extrabold text-white shadow-lg transition active:scale-[0.99]"
              >
                <Move className="w-5 h-5" />
                <span>কাস্টম HUD এডিটর খুলুন (সরান / ছোট-বড় / রিমুভ)</span>
              </button>

              {/* Touch HUD ON/OFF Toggle */}
              {onToggleTouchHud && (
                <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111a2e] px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-white">মোবাইল টাচ বাটন (Touch HUD)</div>
                      <div className="text-[10px] text-slate-400">
                        জয়স্টিক, ফায়ার, লাফানো, দৌড়ানো ও বসা বাটন স্ক্রিনে দেখান
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTouchHud}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold text-white transition ${
                      mobileControlsEnabled
                        ? 'bg-emerald-600 border border-emerald-300/60'
                        : 'bg-slate-700 border border-slate-500/60'
                    }`}
                  >
                    {mobileControlsEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              )}

              {/* Free Fire / PUBG Layout Presets */}
              <div>
                <div className="text-xs font-bold text-amber-200 mb-1.5">রেডিমেড লেআউট প্রিসেট:</div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyPreset('classic_2f')}
                    className="rounded-lg border border-slate-700 bg-[#15223b] hover:bg-[#1e3052] py-2 px-2 text-xs font-bold text-white"
                  >
                    ২-আঙুল ক্লাসিক
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset('claw_3f')}
                    className="rounded-lg border border-slate-700 bg-[#15223b] hover:bg-[#1e3052] py-2 px-2 text-xs font-bold text-white"
                  >
                    ৩-আঙুল ক্ল
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset('pro_4f')}
                    className="rounded-lg border border-slate-700 bg-[#15223b] hover:bg-[#1e3052] py-2 px-2 text-xs font-bold text-white"
                  >
                    ৪-আঙুল প্রো
                  </button>
                </div>
              </div>

              {/* Per-Button Quick Hide / Show Switcher */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-sky-200">
                    সব আইকন ও বাটন চালু / রিমুভ করুন:
                  </span>
                  <button
                    type="button"
                    onClick={() => hudSettingsStore.applyPreset('classic_2f')}
                    className="flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>সব রিসেট</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {HUD_ELEMENT_IDS.map((id) => {
                    const item = settings.layout[id];
                    const meta = HUD_ELEMENT_META[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleElementVisibility(id)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                          item.visible
                            ? 'border-emerald-400/50 bg-[#122624] text-emerald-100'
                            : 'border-rose-500/40 bg-[#24131c] text-rose-200/80'
                        }`}
                      >
                        <span className="truncate">{meta.labelBn}</span>
                        {item.visible ? (
                          <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-rose-400 shrink-0 ml-1" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'sensitivity' && (
            <div className="space-y-3">
              {/* General Sensitivity */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>মোবাইল ক্যামেরা সেনসিটিভিটি</span>
                  <span className="text-amber-300 tabular-nums">
                    {Math.round(settings.sensitivity.general * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={200}
                  value={Math.round(settings.sensitivity.general * 100)}
                  onChange={(e) =>
                    hudSettingsStore.updateSensitivity({ general: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              {/* Scope Sensitivity */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>মোবাইল স্কোপ (Scope) সেনসিটিভিটি</span>
                  <span className="text-sky-300 tabular-nums">
                    {Math.round(settings.sensitivity.scope * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={150}
                  value={Math.round(settings.sensitivity.scope * 100)}
                  onChange={(e) =>
                    hudSettingsStore.updateSensitivity({ scope: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-sky-400"
                />
              </div>

              {/* Drag-Fire Sensitivity */}
              <div className="rounded-xl border border-slate-800 bg-[#111a2e] p-3">
                <div className="flex items-center justify-between text-xs font-bold text-white mb-1.5">
                  <span>ফায়ার বাটন ড্র্যাগ (Drag-Headshot) স্পিড</span>
                  <span className="text-orange-300 tabular-nums">
                    {Math.round(settings.sensitivity.dragFire * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={180}
                  value={Math.round(settings.sensitivity.dragFire * 100)}
                  onChange={(e) =>
                    hudSettingsStore.updateSensitivity({ dragFire: Number(e.target.value) / 100 })
                  }
                  className="w-full accent-orange-400"
                />
              </div>

              {/* Mobile Auto Aim-Assist Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#111a2e] px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-rose-400 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">মোবাইল এম-অ্যাসিস্ট (Touch Assist)</div>
                    <div className="text-[10px] text-slate-400">
                      শুধুমাত্র মোবাইল টাচে কাছাকাছি শত্রুর গায়ে হালকা এম সহায়তা দেয়
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    hudSettingsStore.updateSensitivity({ aimAssist: !settings.sensitivity.aimAssist })
                  }
                  className={`rounded-lg px-3 py-1.5 text-xs font-extrabold text-white transition ${
                    settings.sensitivity.aimAssist
                      ? 'bg-emerald-600 border border-emerald-300/60'
                      : 'bg-slate-700 border border-slate-500/60'
                  }`}
                >
                  {settings.sensitivity.aimAssist ? 'ON' : 'OFF'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => hudSettingsStore.resetAll()}
                className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-950/60 hover:bg-rose-900/70 py-2 text-xs font-bold text-rose-100 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>সব সেটিংস ডিফল্টে রিসেট করুন</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
