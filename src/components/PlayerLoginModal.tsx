import React, { useState } from 'react';
import { Crosshair, KeyRound, Loader2, User, X } from 'lucide-react';
import { CharacterId, QualityPreset } from '../game/gameData';
import { hudSettingsStore } from '../game/hudSettings';
import {
  PlayerLoginResult,
  isValidPin,
  loginOrRegisterPlayer,
} from '../game/playerProfileService';

interface PlayerLoginModalProps {
  initialName?: string;
  selectedCharacterId: CharacterId;
  selectedPoiId: string;
  quality: QualityPreset;
  allowClose?: boolean;
  onClose?: () => void;
  onSuccess: (result: PlayerLoginResult) => void;
}

export const PlayerLoginModal: React.FC<PlayerLoginModalProps> = ({
  initialName = '',
  selectedCharacterId,
  selectedPoiId,
  quality,
  allowClose = false,
  onClose,
  onSuccess,
}) => {
  const [name, setName] = useState(initialName);
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handlePinChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 5);
    setPin(digitsOnly);
    if (errorMsg) setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMsg('কমপক্ষে ২ অক্ষরের নাম লিখুন।');
      return;
    }
    if (pin.length > 0 && !isValidPin(pin)) {
      setErrorMsg('পিন দিলে ৫ সংখ্যার দিন, নাহলে ফাঁকা রাখুন।');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const result = await loginOrRegisterPlayer(trimmedName, pin, {
        selectedCharacterId,
        selectedPoiId,
        quality,
        hudSettings: hudSettingsStore.getState(),
      });
      onSuccess(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'লগইন করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
      );
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = !loading && name.trim().length >= 2 && (pin.length === 0 || pin.length === 5);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060a14]/92 p-4 overflow-y-auto">
      <div className="relative w-full max-w-sm rounded-2xl border border-amber-400/35 bg-[#0e1528] shadow-2xl shadow-black/80 p-5 sm:p-6 text-slate-100">
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
            <Crosshair className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-black tracking-wide text-amber-300">
              বাংলা ব্যাটল
            </h2>
            <p className="text-[11px] font-semibold tracking-wider text-slate-400">
              BANGLA BATTLE · 3D ROYALE
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="bb-player-name"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-200"
            >
              <User className="w-3.5 h-3.5 text-amber-300" />
              <span>আপনার নাম</span>
            </label>
            <input
              id="bb-player-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value.slice(0, 24));
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="নাম লিখুন..."
              autoComplete="nickname"
              maxLength={24}
              disabled={loading}
              className="w-full rounded-xl border border-slate-700 bg-[#080e1c] px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none transition"
            />
          </div>

          <div>
            <label
              htmlFor="bb-player-pin"
              className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-200"
            >
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-sky-300" />
                <span>৫ সংখ্যার পিন</span>
              </span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                ঐচ্ছিক
              </span>
            </label>
            <input
              id="bb-player-pin"
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              value={pin}
              onChange={(e) => handlePinChange(e.target.value)}
              placeholder="৫ সংখ্যার পিন (ঐচ্ছিক)"
              autoComplete="one-time-code"
              maxLength={5}
              disabled={loading}
              className="w-full rounded-xl border border-slate-700 bg-[#080e1c] px-3.5 py-2.5 text-base font-black tracking-[0.3em] text-amber-200 placeholder-slate-500 placeholder:text-xs placeholder:font-semibold placeholder:tracking-normal focus:border-sky-400 focus:outline-none transition"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 py-3 text-sm font-black tracking-wide text-slate-950 transition shadow-lg shadow-amber-500/15"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>প্রবেশ হচ্ছে...</span>
              </>
            ) : (
              <span>খেলা শুরু করুন</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
