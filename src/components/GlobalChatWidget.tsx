import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { GlobalChatSnapshot, globalChatClient } from '../game/globalChatClient';

const QUICK_CHIPS = ['হ্যালো!', 'আসো খেলি', 'ভালো খেলেছো!', 'সাহায্য করো!'];

function formatChatTime(ts: number): string {
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  } catch {
    return '';
  }
}

export function useGlobalChatState(): GlobalChatSnapshot {
  const [snap, setSnap] = useState<GlobalChatSnapshot>(globalChatClient.snapshot);
  useEffect(() => {
    return globalChatClient.subscribe((next) => setSnap(next));
  }, []);
  return snap;
}

interface GlobalChatWidgetProps {
  open: boolean;
  onClose: () => void;
  playerName?: string;
  placement?: 'lobby' | 'match';
}

export const GlobalChatWidget: React.FC<GlobalChatWidgetProps> = ({
  open,
  onClose,
  playerName,
  placement = 'lobby',
}) => {
  const chatSnap = useGlobalChatState();
  const [inputText, setInputText] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    globalChatClient.setOpenState(open);
    return () => {
      globalChatClient.setOpenState(false);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [open, chatSnap.messages.length]);

  if (!open) return null;

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = inputText.trim();
    if (!clean) return;
    const ok = globalChatClient.sendMessage(clean, playerName);
    if (ok) {
      setInputText('');
    }
  };

  const handleQuickChip = (chip: string) => {
    globalChatClient.sendMessage(chip, playerName);
    inputRef.current?.focus();
  };

  const positionClass =
    placement === 'match'
      ? 'top-11 right-2 sm:top-14 sm:right-3'
      : 'top-13 right-2.5 sm:top-14 sm:right-5';

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`pointer-events-auto fixed ${positionClass} z-40 w-[268px] sm:w-[308px] max-w-[calc(100vw-16px)] rounded-xl border border-amber-400/45 bg-[#0b1324]/95 shadow-2xl flex flex-col overflow-hidden`}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 border-b border-slate-700/75 bg-[#111c33]/95">
        <div className="flex items-center gap-1.5 min-w-0">
          <MessageCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="text-xs font-extrabold text-white tracking-wide truncate">
            সবাইর চ্যাট
          </span>
          <span className="flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                chatSnap.connected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {chatSnap.connected ? `${chatSnap.onlineCount} অনলাইন` : 'কানেক্ট...'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="চ্যাট বন্ধ করুন"
          className="flex items-center justify-center w-6 h-6 rounded-md bg-slate-800/90 hover:bg-rose-600/80 text-slate-200 hover:text-white transition shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live Messages Feed */}
      <div className="h-[155px] sm:h-[195px] overflow-y-auto px-2.5 py-2 space-y-1.5 text-[11px] sm:text-xs select-text">
        {chatSnap.messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 px-3">
            <p className="font-semibold text-slate-300">এখনো কোনো মেসেজ নেই</p>
            <p className="text-[10px] mt-0.5">সবার সাথে কথা বলতে নিচে মেসেজ লিখুন!</p>
          </div>
        ) : (
          chatSnap.messages.map((msg) => {
            const isMine =
              Boolean(playerName) &&
              msg.senderName.trim().toLowerCase() === playerName?.trim().toLowerCase();
            return (
              <div
                key={msg.id}
                className={`rounded-lg px-2 py-1 leading-snug break-words ${
                  isMine
                    ? 'bg-amber-500/12 border border-amber-400/25'
                    : 'bg-[#152038]/85 border border-slate-700/45'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    style={{ color: msg.senderColor }}
                    className="font-extrabold text-[10px] sm:text-[11px] truncate"
                  >
                    {msg.senderName}
                    {isMine ? ' (আপনি)' : ''}
                  </span>
                  <span className="text-[9px] text-slate-400 shrink-0 tabular-nums">
                    {formatChatTime(msg.ts)}
                  </span>
                </div>
                <p className="text-slate-100 mt-0.5">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Quick Bengali One-Tap Chips */}
      <div className="flex items-center gap-1 px-2 py-1 border-t border-slate-800/80 bg-[#0d1629] overflow-x-auto">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleQuickChip(chip)}
            className="shrink-0 rounded border border-slate-700/80 bg-[#17233d] hover:bg-[#223357] hover:border-amber-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 transition"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Message Input Bar */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-1.5 p-2 border-t border-slate-700/75 bg-[#0f182c]"
      >
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          maxLength={160}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              onClose();
            }
          }}
          onKeyUp={(e) => e.stopPropagation()}
          placeholder="মেসেজ লিখুন..."
          className="flex-1 min-w-0 h-8 rounded-lg border border-slate-600/80 bg-[#09101f] px-2.5 text-xs text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none select-text"
        />
        <button
          type="submit"
          disabled={!inputText.trim() || !chatSnap.connected}
          title="পাঠান"
          className="flex items-center justify-center h-8 w-8 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:hover:bg-amber-500 text-[#090d16] transition shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
