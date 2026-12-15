import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { CharacterId, QualityPreset } from './gameData';
import { HudSettingsState } from './hudSettings';
import {
  OperationType,
  buildFirestoreErrorInfo,
  db,
  ensurePlayerAuth,
  testFirestoreConnection,
} from './firebaseClient';

export const NAME_SIMILARITY_THRESHOLD = 0.9;
const LOCAL_PROFILE_STORAGE_KEY = 'bengal_battle_active_profile_v1';
const LOCAL_FALLBACK_ACCOUNTS_KEY = 'bengal_battle_local_accounts_v1';
const MAX_RECENT_MATCHES = 20;

export interface MatchHistoryRecord {
  playedAt: string;
  mode: 'solo' | 'duo' | 'squad';
  rank: number;
  totalPlayers: number;
  kills: number;
  damage: number;
  victory: boolean;
  characterId: CharacterId;
  dropPoi: string;
}

export interface PlayerProfile {
  accountId: string;
  displayName: string;
  normalizedName: string;
  pinHash: string;
  ownerUid: string;
  selectedCharacterId: CharacterId;
  selectedPoiId: string;
  quality: QualityPreset;
  hudSettings?: HudSettingsState;
  totalMatches: number;
  totalKills: number;
  totalWins: number;
  totalDamage: number;
  bestRank: number | null;
  recentMatches: MatchHistoryRecord[];
  createdAt: string;
  lastLoginAt: string;
  lastPlayedAt: string | null;
  /** True when synced with Firestore; false if running local-only fallback while rules are not yet published. */
  cloudSynced?: boolean;
}

export interface PlayerLoginResult {
  profile: PlayerProfile;
  matchedExisting: boolean;
  similarity: number;
  cloudWarning?: string;
}

export interface AdminHealthSummary {
  onlinePlayers: number;
  activeRooms: number;
  openRooms: number;
}

export interface AdminDashboardData {
  players: PlayerProfile[];
  health: AdminHealthSummary;
}

/**
 * Normalizes a player's name for fuzzy comparison:
 * - Unicode NFKC normalization
 * - Lowercases Latin letters
 * - Strips all spaces, punctuation, and invisible formatting chars so "Rahim Mia" === "rahimmia"
 */
export function normalizePlayerName(raw: string): string {
  return raw
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s\-_.'"`~!?@#$%^&*()+=[\]{}|\\/:;<>،।]+/g, '');
}

function levenshteinDistance(a: string, b: string): number {
  const aChars = Array.from(a);
  const bChars = Array.from(b);
  const m = aChars.length;
  const n = bChars.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = aChars[i - 1];
    for (let j = 1; j <= n; j++) {
      const cost = ca === bChars[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

/**
 * Computes Levenshtein similarity in [0, 1] after normalizing whitespace/punctuation/case.
 * Examples:
 * - "রহিম মিয়া" vs "রহিমমিয়া" => 1.0 (>= 0.90 -> same account)
 * - "RahimIslam" vs "Rahim Islm" => 0.90 (>= 0.90 -> same account)
 * - "Rahim" vs "Karim" => 0.60 (< 0.90 -> different account)
 */
export function computeNameSimilarity(a: string, b: string): number {
  const na = normalizePlayerName(a);
  const nb = normalizePlayerName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const maxLen = Math.max(Array.from(na).length, Array.from(nb).length);
  if (maxLen === 0) return 0;
  const dist = levenshteinDistance(na, nb);
  return Math.max(0, 1 - dist / maxLen);
}

export function isValidPin(pin: string): boolean {
  return /^\d{5}$/.test(pin.trim());
}

/**
 * Pure-JS SHA-256 fallback for insecure HTTP contexts where crypto.subtle may be absent.
 */
function sha256Fallback(message: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const totalLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(totalLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export async function hashPin(pin: string): Promise<string> {
  const input = `bengal_battle_pin_v1:${pin.trim()}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const data = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback below
    }
  }
  return sha256Fallback(input);
}

function generateAccountId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `bb_${ts}_${rand}`;
}

function saveLocalActiveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(LOCAL_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalActiveProfile(): PlayerProfile | null {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlayerProfile;
    if (!parsed || typeof parsed.accountId !== 'string' || typeof parsed.displayName !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedPlayerSession(): void {
  try {
    localStorage.removeItem(LOCAL_PROFILE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function loadLocalFallbackAccounts(): PlayerProfile[] {
  try {
    const raw = localStorage.getItem(LOCAL_FALLBACK_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PlayerProfile[]) : [];
  } catch {
    return [];
  }
}

function saveLocalFallbackAccount(profile: PlayerProfile): void {
  try {
    const list = loadLocalFallbackAccounts();
    const idx = list.findIndex((p) => p.accountId === profile.accountId);
    if (idx >= 0) list[idx] = profile;
    else list.push(profile);
    localStorage.setItem(LOCAL_FALLBACK_ACCOUNTS_KEY, JSON.stringify(list.slice(-30)));
  } catch {
    // ignore
  }
}

/**
 * Finds the best existing account matching the same PIN hash with >= 90% name similarity.
 */
export function findBestMatchingProfile(
  candidates: PlayerProfile[],
  inputName: string,
  threshold = NAME_SIMILARITY_THRESHOLD
): { profile: PlayerProfile; similarity: number } | null {
  let best: { profile: PlayerProfile; similarity: number } | null = null;
  for (const candidate of candidates) {
    const sim = computeNameSimilarity(inputName, candidate.displayName);
    if (sim >= threshold && (!best || sim > best.similarity)) {
      best = { profile: candidate, similarity: sim };
    }
  }
  return best;
}

function sanitizeFirestoreDoc(data: Record<string, unknown>, fallbackId: string): PlayerProfile {
  const recentRaw = Array.isArray(data.recentMatches) ? data.recentMatches : [];
  return {
    accountId: typeof data.accountId === 'string' ? data.accountId : fallbackId,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Player',
    normalizedName: typeof data.normalizedName === 'string' ? data.normalizedName : '',
    pinHash: typeof data.pinHash === 'string' ? data.pinHash : '',
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : '',
    selectedCharacterId: (typeof data.selectedCharacterId === 'string'
      ? data.selectedCharacterId
      : 'rocky') as CharacterId,
    selectedPoiId: typeof data.selectedPoiId === 'string' ? data.selectedPoiId : 'kantajew',
    quality: (typeof data.quality === 'number' ? data.quality : 1) as QualityPreset,
    hudSettings:
      data.hudSettings && typeof data.hudSettings === 'object'
        ? (data.hudSettings as HudSettingsState)
        : undefined,
    totalMatches: typeof data.totalMatches === 'number' ? data.totalMatches : 0,
    totalKills: typeof data.totalKills === 'number' ? data.totalKills : 0,
    totalWins: typeof data.totalWins === 'number' ? data.totalWins : 0,
    totalDamage: typeof data.totalDamage === 'number' ? data.totalDamage : 0,
    bestRank: typeof data.bestRank === 'number' ? data.bestRank : null,
    recentMatches: recentRaw.slice(0, MAX_RECENT_MATCHES) as MatchHistoryRecord[],
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : new Date().toISOString(),
    lastPlayedAt: typeof data.lastPlayedAt === 'string' ? data.lastPlayedAt : null,
    cloudSynced: true,
  };
}

/**
 * Logs into an existing account if 5-digit PIN is provided AND name similarity >= 90%,
 * otherwise registers a new separate account (PIN is optional).
 */
export async function loginOrRegisterPlayer(
  rawName: string,
  rawPin: string,
  initialDefaults: {
    selectedCharacterId: CharacterId;
    selectedPoiId: string;
    quality: QualityPreset;
    hudSettings: HudSettingsState;
  }
): Promise<PlayerLoginResult> {
  const displayName = rawName.trim().slice(0, 24);
  const normalizedName = normalizePlayerName(displayName);
  if (normalizedName.length < 2) {
    throw new Error('কমপক্ষে ২ অক্ষরের একটি নাম লিখুন।');
  }

  const trimmedPin = rawPin.trim();
  const hasPin = trimmedPin.length > 0;
  if (hasPin && !isValidPin(trimmedPin)) {
    throw new Error('পিন দিলে ঠিক ৫ সংখ্যার পিন দিন (অথবা ফাঁকা রাখুন)।');
  }

  const accountId = generateAccountId();
  const pinHash = hasPin
    ? await hashPin(trimmedPin)
    : await hashPin(`no_pin:${accountId}`);
  const nowIso = new Date().toISOString();

  try {
    void testFirestoreConnection();
    const user = await ensurePlayerAuth();

    if (hasPin) {
      const q = query(
        collection(db, 'players'),
        where('pinHash', '==', pinHash),
        limit(30)
      );
      const snap = await getDocs(q);
      const candidates: PlayerProfile[] = snap.docs.map((d) =>
        sanitizeFirestoreDoc(d.data() as Record<string, unknown>, d.id)
      );

      const bestMatch = findBestMatchingProfile(candidates, displayName, NAME_SIMILARITY_THRESHOLD);

      if (bestMatch) {
        const updated: PlayerProfile = {
          ...bestMatch.profile,
          ownerUid: user.uid,
          lastLoginAt: nowIso,
          cloudSynced: true,
        };
        await updateDoc(doc(db, 'players', updated.accountId), {
          ownerUid: user.uid,
          lastLoginAt: nowIso,
        });
        saveLocalActiveProfile(updated);
        return {
          profile: updated,
          matchedExisting: true,
          similarity: bestMatch.similarity,
        };
      }
    }

    // Create a brand new separate account (either no PIN, different PIN, or <90% similar name)
    const newProfile: PlayerProfile = {
      accountId,
      displayName,
      normalizedName,
      pinHash,
      ownerUid: user.uid,
      selectedCharacterId: initialDefaults.selectedCharacterId,
      selectedPoiId: initialDefaults.selectedPoiId,
      quality: initialDefaults.quality,
      hudSettings: initialDefaults.hudSettings,
      totalMatches: 0,
      totalKills: 0,
      totalWins: 0,
      totalDamage: 0,
      bestRank: null,
      recentMatches: [],
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastPlayedAt: null,
      cloudSynced: true,
    };

    await setDoc(doc(db, 'players', accountId), {
      accountId: newProfile.accountId,
      displayName: newProfile.displayName,
      normalizedName: newProfile.normalizedName,
      pinHash: newProfile.pinHash,
      ownerUid: newProfile.ownerUid,
      selectedCharacterId: newProfile.selectedCharacterId,
      selectedPoiId: newProfile.selectedPoiId,
      quality: newProfile.quality,
      hudSettings: newProfile.hudSettings,
      totalMatches: 0,
      totalKills: 0,
      totalWins: 0,
      totalDamage: 0,
      bestRank: null,
      recentMatches: [],
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastPlayedAt: null,
    });

    saveLocalActiveProfile(newProfile);
    return {
      profile: newProfile,
      matchedExisting: false,
      similarity: 0,
    };
  } catch (error) {
    const info = buildFirestoreErrorInfo(error, OperationType.WRITE, 'players');
    console.error('Firestore Login Fallback:', JSON.stringify(info));

    if (hasPin) {
      const localCandidates = loadLocalFallbackAccounts().filter((p) => p.pinHash === pinHash);
      const localMatch = findBestMatchingProfile(localCandidates, displayName, NAME_SIMILARITY_THRESHOLD);
      if (localMatch) {
        const updated: PlayerProfile = {
          ...localMatch.profile,
          lastLoginAt: nowIso,
          cloudSynced: false,
        };
        saveLocalFallbackAccount(updated);
        saveLocalActiveProfile(updated);
        return {
          profile: updated,
          matchedExisting: true,
          similarity: localMatch.similarity,
          cloudWarning:
            'ক্লাউড সিঙ্ক সাময়িকভাবে বন্ধ আছে। এই ডিভাইসে লোকাল প্রোফাইল চালু হয়েছে।',
        };
      }
    }

    const fallbackProfile: PlayerProfile = {
      accountId,
      displayName,
      normalizedName,
      pinHash,
      ownerUid: 'local',
      selectedCharacterId: initialDefaults.selectedCharacterId,
      selectedPoiId: initialDefaults.selectedPoiId,
      quality: initialDefaults.quality,
      hudSettings: initialDefaults.hudSettings,
      totalMatches: 0,
      totalKills: 0,
      totalWins: 0,
      totalDamage: 0,
      bestRank: null,
      recentMatches: [],
      createdAt: nowIso,
      lastLoginAt: nowIso,
      lastPlayedAt: null,
      cloudSynced: false,
    };
    saveLocalFallbackAccount(fallbackProfile);
    saveLocalActiveProfile(fallbackProfile);
    return {
      profile: fallbackProfile,
      matchedExisting: false,
      similarity: 0,
      cloudWarning:
        'ক্লাউড সিঙ্ক সাময়িকভাবে বন্ধ আছে। এই ডিভাইসে লোকাল প্রোফাইল তৈরি হয়েছে।',
    };
  }
}

/**
 * Restores a previously logged-in player session on page refresh,
 * fetching their latest cloud stats & HUD settings from Firestore.
 */
export async function restoreSavedPlayerSession(): Promise<PlayerProfile | null> {
  const cached = loadLocalActiveProfile();
  if (!cached) return null;

  try {
    const user = await ensurePlayerAuth();
    const ref = doc(db, 'players', cached.accountId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return cached;
    }
    const fresh = sanitizeFirestoreDoc(snap.data() as Record<string, unknown>, snap.id);
    const nowIso = new Date().toISOString();
    const updated: PlayerProfile = {
      ...fresh,
      ownerUid: user.uid,
      lastLoginAt: nowIso,
      cloudSynced: true,
    };
    updateDoc(ref, { ownerUid: user.uid, lastLoginAt: nowIso }).catch(() => {});
    saveLocalActiveProfile(updated);
    return updated;
  } catch {
    return cached;
  }
}

export async function savePlayerPreferences(
  profile: PlayerProfile,
  prefs: {
    selectedCharacterId: CharacterId;
    selectedPoiId: string;
    quality: QualityPreset;
    hudSettings: HudSettingsState;
  }
): Promise<PlayerProfile> {
  const nextProfile: PlayerProfile = {
    ...profile,
    selectedCharacterId: prefs.selectedCharacterId,
    selectedPoiId: prefs.selectedPoiId,
    quality: prefs.quality,
    hudSettings: prefs.hudSettings,
  };
  saveLocalActiveProfile(nextProfile);
  if (!profile.cloudSynced) {
    saveLocalFallbackAccount(nextProfile);
    return nextProfile;
  }

  try {
    const user = await ensurePlayerAuth();
    await updateDoc(doc(db, 'players', profile.accountId), {
      ownerUid: user.uid,
      selectedCharacterId: prefs.selectedCharacterId,
      selectedPoiId: prefs.selectedPoiId,
      quality: prefs.quality,
      hudSettings: prefs.hudSettings,
    });
    return { ...nextProfile, ownerUid: user.uid, cloudSynced: true };
  } catch (error) {
    console.error(
      'savePlayerPreferences warning:',
      JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, `players/${profile.accountId}`))
    );
    return nextProfile;
  }
}

export async function recordPlayerMatchResult(
  profile: PlayerProfile,
  match: Omit<MatchHistoryRecord, 'playedAt'>
): Promise<PlayerProfile> {
  const nowIso = new Date().toISOString();
  const entry: MatchHistoryRecord = {
    ...match,
    kills: Math.max(0, Math.round(match.kills)),
    damage: Math.max(0, Math.round(match.damage)),
    rank: Math.max(1, Math.round(match.rank)),
    totalPlayers: Math.max(1, Math.round(match.totalPlayers)),
    playedAt: nowIso,
  };

  const nextTotalMatches = profile.totalMatches + 1;
  const nextTotalKills = profile.totalKills + entry.kills;
  const nextTotalWins = profile.totalWins + (entry.victory ? 1 : 0);
  const nextTotalDamage = profile.totalDamage + entry.damage;
  const nextBestRank =
    profile.bestRank === null ? entry.rank : Math.min(profile.bestRank, entry.rank);
  const nextRecent = [entry, ...profile.recentMatches].slice(0, MAX_RECENT_MATCHES);

  const updated: PlayerProfile = {
    ...profile,
    totalMatches: nextTotalMatches,
    totalKills: nextTotalKills,
    totalWins: nextTotalWins,
    totalDamage: nextTotalDamage,
    bestRank: nextBestRank,
    recentMatches: nextRecent,
    lastPlayedAt: nowIso,
  };

  saveLocalActiveProfile(updated);
  if (!profile.cloudSynced) {
    saveLocalFallbackAccount(updated);
    return updated;
  }

  try {
    const user = await ensurePlayerAuth();
    await updateDoc(doc(db, 'players', profile.accountId), {
      ownerUid: user.uid,
      totalMatches: nextTotalMatches,
      totalKills: nextTotalKills,
      totalWins: nextTotalWins,
      totalDamage: nextTotalDamage,
      bestRank: nextBestRank,
      recentMatches: nextRecent,
      lastPlayedAt: nowIso,
    });
    return { ...updated, ownerUid: user.uid, cloudSynced: true };
  } catch (error) {
    console.error(
      'recordPlayerMatchResult warning:',
      JSON.stringify(buildFirestoreErrorInfo(error, OperationType.UPDATE, `players/${profile.accountId}`))
    );
    return updated;
  }
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardData> {
  const playersQuery = query(
    collection(db, 'players'),
    orderBy('lastLoginAt', 'desc'),
    limit(200)
  );
  const snap = await getDocs(playersQuery);
  const players = snap.docs.map((d) =>
    sanitizeFirestoreDoc(d.data() as Record<string, unknown>, d.id)
  );

  let health: AdminHealthSummary = {
    onlinePlayers: 0,
    activeRooms: 0,
    openRooms: 0,
  };
  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const json = (await res.json()) as {
        players?: number;
        rooms?: number;
        openRooms?: number;
      };
      health = {
        onlinePlayers: Number(json.players || 0),
        activeRooms: Number(json.rooms || 0),
        openRooms: Number(json.openRooms || 0),
      };
    }
  } catch {
    // ignore if offline
  }

  return { players, health };
}
