import React, { useEffect, useState } from 'react';
import { assetLibrary, AssetProgressSnapshot } from '../game/assetLibrary';

interface AssetStreamingBarProps {
  className?: string;
}

export const AssetStreamingBar: React.FC<AssetStreamingBarProps> = ({ className = '' }) => {
  const [snap, setSnap] = useState<AssetProgressSnapshot>(assetLibrary.progress);
  const [visible, setVisible] = useState(!assetLibrary.progress.complete);

  useEffect(() => {
    assetLibrary.startStreaming();
    let hideTimer: number | null = null;
    const unsub = assetLibrary.subscribeProgress((next) => {
      setSnap(next);
      if (next.complete) {
        hideTimer = window.setTimeout(() => setVisible(false), 1200);
      } else {
        setVisible(true);
      }
    });
    return () => {
      unsub();
      if (hideTimer !== null) window.clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`pointer-events-none select-none rounded-lg border border-white/15 bg-[#0b101c]/85 px-3 py-1.5 text-xs text-slate-100 shadow-lg transition-opacity duration-300 ${
        snap.complete ? 'opacity-0' : 'opacity-100'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-3 mb-1">
        <span className="truncate font-medium text-slate-200">{snap.label}</span>
        <span className="font-semibold tabular-nums text-amber-300">{snap.percent}%</span>
      </div>
      <div className="h-1 w-44 overflow-hidden rounded-full bg-slate-700/80">
        <div
          className="h-full bg-[#f97316] transition-all duration-200"
          style={{ width: `${snap.percent}%` }}
        />
      </div>
    </div>
  );
};
