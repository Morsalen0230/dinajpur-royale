import React from 'react';
import {
  Award,
  Crosshair,
  Crown,
  Flame,
  History,
  LogOut,
  Trophy,
  User,
  X,
} from 'lucide-react';
import { CHARACTERS, getPoiById } from '../game/gameData';
import { PlayerProfile } from '../game/playerProfileService';

interface PlayerStatsModalProps {
  profile: PlayerProfile;
  welcomeNotice?: string;
  onClose: () => void;
  onSwitchAccount: () => void;
}

function formatDateTimeBn(iso: string | null): string {
  if (!iso) return 'এখনও খেলেনি';
  try {
    return new Date(iso).toLocaleString('bn-BD', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export const PlayerStatsModal: React.FC<PlayerStatsModalProps> = ({
  profile,
  welcomeNotice,
  onClose,
  onSwitchAccount,
}) => {
  const avgKills =
    profile.totalMatches > 0
      ? (profile.totalKills / profile.totalMatches).toFixed(1)
      : '0.0';
  const winRate =
    profile.totalMatches > 0
      ? Math.round((profile.totalWins / profile.totalMatches) * 100)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 overflow-y-auto">
      <div className="relative flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-amber-400/35 bg-[#0e1528] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base sm:text-lg font-black text-amber-300">
                {profile.displayName}
              </h2>
              <p className="text-[11px] text-slate-400">
                যোগদান: {formatDateTimeBn(profile.createdAt)} ·{' '}
                {profile.cloudSynced ? 'ক্লাউডে সেভ হচ্ছে' : 'লোকাল সেভ'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {welcomeNotice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
              {welcomeNotice}
            </div>
          )}

          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>মোট ম্যাচ</span>
              </div>
              <div className="mt-1 text-xl font-black text-white">{profile.totalMatches}</div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Crown className="w-3.5 h-3.5 text-yellow-300" />
                <span>Booyah জয়</span>
              </div>
              <div className="mt-1 text-xl font-black text-amber-300">
                {profile.totalWins}{' '}
                <span className="text-xs font-bold text-slate-400">({winRate}%)</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                <span>মোট কিল</span>
              </div>
              <div className="mt-1 text-xl font-black text-rose-300">
                {profile.totalKills}{' '}
                <span className="text-xs font-bold text-slate-400">({avgKills}/ম্যাচ)</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Award className="w-3.5 h-3.5 text-sky-300" />
                <span>সেরা র‍্যাঙ্ক</span>
              </div>
              <div className="mt-1 text-xl font-black text-sky-300">
                {profile.bestRank !== null ? `#${profile.bestRank}` : '--'}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#090f1f] px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Flame className="w-4 h-4 text-orange-400" />
              <span>মোট ড্যামেজ (Total Damage)</span>
            </span>
            <span className="font-black text-orange-300">
              {profile.totalDamage.toLocaleString()}
            </span>
          </div>

          {/* Recent Match History */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <History className="w-3.5 h-3.5 text-amber-300" />
                <span>সাম্প্রতিক ম্যাচ ({profile.recentMatches.length})</span>
              </h3>
            </div>

            {profile.recentMatches.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#090f1f] px-4 py-6 text-center text-xs text-slate-400">
                এখনও কোনো ম্যাচ শেষ হয়নি। প্রথম ম্যাচ খেললেই এখানে আপনার পারফরম্যান্স সেভ হয়ে যাবে!
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {profile.recentMatches.map((m, idx) => {
                  const charName = CHARACTERS[m.characterId]?.name || m.characterId;
                  const poiName = getPoiById(m.dropPoi)?.name || m.dropPoi;
                  return (
                    <div
                      key={`${m.playedAt}-${idx}`}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                        m.victory
                          ? 'border-amber-400/40 bg-amber-500/10'
                          : 'border-slate-800 bg-[#090f1f]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-bold">
                          <span
                            className={
                              m.victory ? 'text-amber-300' : 'text-slate-200'
                            }
                          >
                            {m.victory ? 'BOOYAH #1' : `র‍্যাঙ্ক #${m.rank}/${m.totalPlayers}`}
                          </span>
                          <span className="text-[10px] uppercase text-slate-400">
                            {m.mode} · {charName}
                          </span>
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {poiName} · {formatDateTimeBn(m.playedAt)}
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="font-black text-rose-300">{m.kills} কিল</div>
                        <div className="text-[10px] text-slate-400">{m.damage} DMG</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 px-4 sm:px-5 py-3">
          <button
            type="button"
            onClick={onSwitchAccount}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-3 py-1.5 text-xs font-bold text-rose-200 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>অ্যাকাউন্ট বদলান</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-1.5 text-xs font-black text-slate-950 transition"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
};
