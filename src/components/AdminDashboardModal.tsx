import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Crown,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  ADMIN_EMAILS,
  FIRESTORE_RULES_SNIPPET,
  auth,
  isAdminUser,
  signInAdminWithGoogle,
  signOutAdmin,
} from '../game/firebaseClient';
import {
  AdminDashboardData,
  PlayerProfile,
  fetchAdminDashboardData,
} from '../game/playerProfileService';

interface AdminDashboardModalProps {
  onClose: () => void;
  standalone?: boolean;
}

type SortKey = 'lastLoginAt' | 'totalMatches' | 'totalKills' | 'totalWins' | 'createdAt';

function formatDateBn(iso: string | null): string {
  if (!iso) return '—';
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

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  onClose,
  standalone = false,
}) => {
  const [authUser, setAuthUser] = useState<User | null>(() => auth.currentUser);
  const [authLoading, setAuthLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('lastLoginAt');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showRulesBox, setShowRulesBox] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const isAdmin = isAdminUser(authUser);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setAuthUser(u);
    });
  }, []);

  const loadData = useCallback(async () => {
    setDataLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminDashboardData();
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        setErrorMsg(
          'Firestore Rules এখনও পাবলিশ করা হয়নি। নিচের "Firestore Rules কপি করুন" বাটনে ক্লিক করে Firebase Console → Firestore → Rules-এ পেস্ট করে Publish করুন।'
        );
        setShowRulesBox(true);
      } else {
        setErrorMsg(`ডেটা লোড করতে সমস্যা হয়েছে: ${msg}`);
      }
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      void loadData();
    }
  }, [isAdmin, loadData]);

  const handleAdminGoogleLogin = async () => {
    setAuthLoading(true);
    setErrorMsg('');
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setErrorMsg(
          `এই ডোমেইন (${host}) Firebase Authentication-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ "${host}" যোগ করুন।`
        );
      } else if (raw.includes('auth/operation-not-allowed')) {
        setErrorMsg(
          'Firebase Console → Authentication → Sign-in method থেকে Google Provider চালু (Enable) করুন।'
        );
      } else if (raw.includes('auth/popup-closed-by-user')) {
        setErrorMsg('Google লগইন পপআপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।');
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    await signOutAdmin().catch(() => {});
    setData(null);
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_SNIPPET);
      setCopiedRules(true);
      window.setTimeout(() => setCopiedRules(false), 2200);
    } catch {
      // ignore
    }
  };

  const summary = useMemo(() => {
    const players = data?.players ?? [];
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();

    let joinedToday = 0;
    let totalMatches = 0;
    let totalKills = 0;
    let totalWins = 0;
    for (const p of players) {
      if (Date.parse(p.createdAt) >= todayMs) joinedToday += 1;
      totalMatches += p.totalMatches;
      totalKills += p.totalKills;
      totalWins += p.totalWins;
    }
    return {
      totalPlayers: players.length,
      joinedToday,
      totalMatches,
      totalKills,
      totalWins,
    };
  }, [data]);

  const filteredPlayers = useMemo(() => {
    const list = [...(data?.players ?? [])];
    const q = searchQuery.trim().toLowerCase();
    const matched = q
      ? list.filter(
          (p) =>
            p.displayName.toLowerCase().includes(q) ||
            p.normalizedName.includes(q) ||
            p.accountId.toLowerCase().includes(q)
        )
      : list;

    matched.sort((a: PlayerProfile, b: PlayerProfile) => {
      if (sortBy === 'lastLoginAt') return Date.parse(b.lastLoginAt) - Date.parse(a.lastLoginAt);
      if (sortBy === 'createdAt') return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (sortBy === 'totalMatches') return b.totalMatches - a.totalMatches;
      if (sortBy === 'totalKills') return b.totalKills - a.totalKills;
      return b.totalWins - a.totalWins;
    });
    return matched;
  }, [data, searchQuery, sortBy]);

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto ${
        standalone ? 'bg-[#070b16]' : 'bg-black/80'
      }`}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-amber-400/40 bg-[#0d1426] text-slate-100 shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base sm:text-lg font-black text-amber-300">
                বাংলা ব্যাটল · অ্যাডমিন ড্যাশবোর্ড
              </h2>
              <p className="truncate text-[11px] text-slate-400">
                {isAdmin
                  ? `লগইনকৃত অ্যাডমিন: ${authUser?.email}`
                  : `শুধুমাত্র অনুমোদিত অ্যাডমিন (${ADMIN_EMAILS[0]})`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  disabled={dataLoading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-sky-300 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${dataLoading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">রিফ্রেশ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAdminLogout()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/60 px-2.5 py-1.5 text-xs font-bold text-rose-200 transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">লগআউট</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              title={standalone ? 'গেমে ফিরে যান' : 'বন্ধ করুন'}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 h-8 text-xs font-bold text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              {standalone ? <span>গেমে ফিরুন</span> : <X className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
          {!isAdmin ? (
            <div className="mx-auto max-w-md py-6 text-center space-y-4">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <Shield className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">অ্যাডমিন ভেরিফিকেশন প্রয়োজন</h3>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  কতজন প্লেয়ার গেমে ঢুকেছে, কে কয়টা ম্যাচ খেলেছে ও লাইভ অনলাইন সংখ্যা দেখতে আপনার
                  অ্যাডমিন Google অ্যাকাউন্ট (<span className="text-amber-300">{ADMIN_EMAILS[0]}</span>) দিয়ে
                  সাইন-ইন করুন।
                </p>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-left text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleAdminGoogleLogin()}
                disabled={authLoading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 py-3 text-sm font-black text-slate-950 transition"
              >
                {authLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Google দিয়ে যাচাই হচ্ছে...</span>
                  </>
                ) : (
                  <span>অ্যাডমিন Google লগইন করুন</span>
                )}
              </button>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Users className="w-3.5 h-3.5 text-amber-300" />
                    <span>মোট প্লেয়ার</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-white">{summary.totalPlayers}</div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Users className="w-3.5 h-3.5 text-emerald-300" />
                    <span>আজ নতুন</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-emerald-300">
                    +{summary.joinedToday}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Activity className="w-3.5 h-3.5 text-sky-300" />
                    <span>এখন অনলাইন</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-sky-300">
                    {data?.health.onlinePlayers ?? 0}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    রুম: {data?.health.activeRooms ?? 0}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Trophy className="w-3.5 h-3.5 text-indigo-300" />
                    <span>মোট ম্যাচ</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-indigo-200">
                    {summary.totalMatches}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Crosshair className="w-3.5 h-3.5 text-rose-400" />
                    <span>মোট কিল</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-rose-300">
                    {summary.totalKills}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Crown className="w-3.5 h-3.5 text-yellow-300" />
                    <span>মোট Booyah</span>
                  </div>
                  <div className="mt-1 text-xl font-black text-amber-300">
                    {summary.totalWins}
                  </div>
                </div>
              </div>

              {/* Search + Sort Bar */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="প্লেয়ারের নাম দিয়ে খুঁজুন..."
                    className="w-full rounded-xl border border-slate-700 bg-[#080e1c] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="rounded-xl border border-slate-700 bg-[#080e1c] px-3 py-2 text-xs font-semibold text-slate-200 focus:border-amber-400 focus:outline-none"
                >
                  <option value="lastLoginAt">সর্বশেষ অ্যাক্টিভ</option>
                  <option value="createdAt">নতুন যোগদান</option>
                  <option value="totalMatches">সবচেয়ে বেশি ম্যাচ</option>
                  <option value="totalKills">সবচেয়ে বেশি কিল</option>
                  <option value="totalWins">সবচেয়ে বেশি Booyah</option>
                </select>
              </div>

              {/* Player List */}
              {dataLoading && !data ? (
                <div className="flex items-center justify-center py-10 text-xs text-slate-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                  <span>প্লেয়ার তালিকা লোড হচ্ছে...</span>
                </div>
              ) : filteredPlayers.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#090f1f] py-8 text-center text-xs text-slate-400">
                  কোনো প্লেয়ার পাওয়া যায়নি।
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredPlayers.map((p) => {
                    const isOpen = expandedId === p.accountId;
                    return (
                      <div
                        key={p.accountId}
                        className="rounded-xl border border-slate-800 bg-[#090f1f] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : p.accountId)}
                          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-800/40 transition"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-black text-white">
                                {p.displayName}
                              </span>
                              {p.totalWins > 0 && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  {p.totalWins} Booyah
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              যোগদান: {formatDateBn(p.createdAt)} · শেষ লগইন:{' '}
                              {formatDateBn(p.lastLoginAt)}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 sm:gap-5 shrink-0 text-xs">
                            <div className="text-right">
                              <div className="font-bold text-slate-200">{p.totalMatches} ম্যাচ</div>
                              <div className="text-[10px] text-slate-400">
                                সেরা: {p.bestRank ? `#${p.bestRank}` : '--'}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-rose-300">{p.totalKills} কিল</div>
                              <div className="text-[10px] text-slate-400">
                                {p.totalDamage.toLocaleString()} DMG
                              </div>
                            </div>
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="border-t border-slate-800/80 bg-[#070c19] px-3.5 py-3 text-xs space-y-2">
                            <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                              <span>হিরো: {p.selectedCharacterId}</span>
                              <span>ড্রপ জোন: {p.selectedPoiId}</span>
                              <span>শেষ ম্যাচ: {formatDateBn(p.lastPlayedAt)}</span>
                            </div>

                            {p.recentMatches.length === 0 ? (
                              <p className="text-[11px] text-slate-500">
                                এই প্লেয়ার এখনও কোনো ম্যাচ শেষ করেনি।
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {p.recentMatches.slice(0, 6).map((m, i) => (
                                  <div
                                    key={`${m.playedAt}-${i}`}
                                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0c1324] px-2.5 py-1.5 text-[11px]"
                                  >
                                    <div>
                                      <span
                                        className={
                                          m.victory
                                            ? 'font-bold text-amber-300'
                                            : 'font-semibold text-slate-200'
                                        }
                                      >
                                        {m.victory ? 'BOOYAH #1' : `#${m.rank}/${m.totalPlayers}`}
                                      </span>
                                      <span className="ml-1.5 text-slate-400">
                                        ({m.mode}) · {formatDateBn(m.playedAt)}
                                      </span>
                                    </div>
                                    <span className="font-bold text-rose-300">
                                      {m.kills} কিল
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Collapsible Firestore Rules Copy Helper */}
              <div className="rounded-xl border border-slate-800 bg-[#090f1f] p-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRulesBox((v) => !v)}
                    className="text-xs font-bold text-slate-300 hover:text-amber-300 transition"
                  >
                    {showRulesBox ? '▼' : '▶'} Firebase Firestore Rules (কপি করার জন্য)
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyRules()}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition"
                  >
                    {copiedRules ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-300" />
                        <span>কপি হয়েছে!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Firestore Rules কপি করুন</span>
                      </>
                    )}
                  </button>
                </div>

                {showRulesBox && (
                  <pre className="mt-2.5 max-h-48 overflow-auto rounded-lg border border-slate-800 bg-[#050811] p-3 text-[11px] text-emerald-300 select-all">
                    {FIRESTORE_RULES_SNIPPET}
                  </pre>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
