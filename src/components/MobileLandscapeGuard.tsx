import React, { useCallback, useEffect, useState } from 'react';
import { Maximize2, RotateCw, Smartphone } from 'lucide-react';

interface MobileLandscapeGuardProps {
  onBlockedChange?: (blocked: boolean) => void;
}

export function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const touchCapable = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const minSide = Math.min(
    window.screen?.width || window.innerWidth,
    window.screen?.height || window.innerHeight
  );
  return mobileUa || (touchCapable && (coarse || noHover) && minSide <= 1024);
}

function isCurrentlyPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w > 0 && h > 0) {
    return h > w;
  }
  return window.matchMedia?.('(orientation: portrait)').matches ?? false;
}

export async function tryLockMobileLandscape(): Promise<boolean> {
  if (typeof document === 'undefined' || !isMobileTouchDevice()) return false;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Fullscreen may require direct user gesture or be unsupported on iOS Safari
  }
  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient?.lock) {
      await orient.lock('landscape');
      return true;
    }
  } catch {
    // Some browsers block orientation.lock outside fullscreen or on iOS
  }
  return false;
}

export const MobileLandscapeGuard: React.FC<MobileLandscapeGuardProps> = ({
  onBlockedChange,
}) => {
  const [blocked, setBlocked] = useState<boolean>(
    () => isMobileTouchDevice() && isCurrentlyPortrait()
  );
  const [manualRotateHint, setManualRotateHint] = useState(false);

  useEffect(() => {
    const evaluate = () => {
      const nextBlocked = isMobileTouchDevice() && isCurrentlyPortrait();
      setBlocked(nextBlocked);
      if (!nextBlocked) setManualRotateHint(false);
    };

    evaluate();
    window.addEventListener('resize', evaluate);
    window.addEventListener('orientationchange', evaluate);
    window.visualViewport?.addEventListener('resize', evaluate);
    screen.orientation?.addEventListener?.('change', evaluate);

    return () => {
      window.removeEventListener('resize', evaluate);
      window.removeEventListener('orientationchange', evaluate);
      window.visualViewport?.removeEventListener('resize', evaluate);
      screen.orientation?.removeEventListener?.('change', evaluate);
    };
  }, []);

  useEffect(() => {
    onBlockedChange?.(blocked);
  }, [blocked, onBlockedChange]);

  const handleForceLandscape = useCallback(async () => {
    const locked = await tryLockMobileLandscape();
    if (!locked && isCurrentlyPortrait()) {
      setManualRotateHint(true);
    }
  }, []);

  if (!blocked) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="মোবাইলটি ল্যান্ডস্কেপ করুন"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#070b16] px-6 py-8 text-center text-slate-100 select-none touch-none"
    >
      <div className="w-full max-w-sm rounded-2xl border border-amber-400/45 bg-[#0f172b] p-6 shadow-2xl shadow-black/80">
        <div className="mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/10">
          <div className="relative flex items-center justify-center animate-rotate-phone">
            <Smartphone className="h-14 w-14 text-amber-300" strokeWidth={1.75} />
            <RotateCw className="absolute -right-3 -top-2 h-5 w-5 text-sky-300" />
          </div>
        </div>

        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300/90">
          বাংলা ব্যাটল · LANDSCAPE ONLY
        </p>

        <h2 className="mt-2 text-2xl font-black tracking-wide text-white">
          মোবাইলটি ল্যান্ডস্কেপ করুন
        </h2>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
          মোবাইলে <strong className="text-amber-300">বাংলা ব্যাটল</strong> শুধুমাত্র ল্যান্ডস্কেপ (আড়াআড়ি)
          মোডে খেলা যায়। ফোনটি ঘুরিয়ে ল্যান্ডস্কেপ করুন।
        </p>

        <button
          type="button"
          onClick={() => void handleForceLandscape()}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] px-4 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition"
        >
          <Maximize2 className="h-4 w-4" />
          <span>অটো ল্যান্ডস্কেপ ও ফুলস্ক্রিন করুন</span>
        </button>

        {manualRotateHint && (
          <p className="mt-3 rounded-lg border border-sky-400/35 bg-sky-950/40 px-3 py-2 text-xs font-semibold text-sky-200">
            ফোনের Auto-Rotate চালু করে মোবাইলটি হাতে ঘুরিয়ে আড়াআড়ি (Landscape) ধরুন।
          </p>
        )}
      </div>
    </div>
  );
};
