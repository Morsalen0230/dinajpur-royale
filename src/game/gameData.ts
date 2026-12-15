export type QualityPreset = 0 | 1 | 2; // 0 = SMOOTH, 1 = STANDARD, 2 = ULTRA

export const QUALITY_NAMES: Record<QualityPreset, string> = {
  0: 'SMOOTH',
  1: 'STANDARD',
  2: 'ULTRA',
};

export type CharacterId = 'rocky' | 'tanha' | 'kabir' | 'arif';
export type WeaponId = 'ar47' | 'ump' | 'm1887' | 'awm';

export interface CharacterSpec {
  id: CharacterId;
  name: string;
  shortName: string;
  role: string;
  skillName: string;
  skillDesc: string;
  cooldown: number;
  duration: number;
  primaryColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  outfitTint: string;
  fbxTint: string;
}

export interface PoiSpec {
  id: string;
  name: string;
  enName: string;
  x: number;
  z: number;
  tier: string;
  color: string;
  radius: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  damage: number;
  fireRate: number;
  range: number;
  magSize: number;
  reloadTime: number;
  pellets: number;
  spread: number;
  fovZoom: number;
  color: string;
}

export enum LootType {
  WEAPON_AR = 0,
  WEAPON_SMG = 1,
  WEAPON_SHOTGUN = 2,
  WEAPON_SNIPER = 3,
  MEDKIT = 4,
  ARMOR_VEST = 5,
}

export const MAP_SIZE = 360;
export const HALF_EXTENT = 190;

export const CHARACTERS: Record<CharacterId, CharacterSpec> = {
  rocky: {
    id: 'rocky',
    name: 'COMMANDO RYAN • রায়ান (Rusher)',
    shortName: 'COMMANDO RYAN',
    role: 'Dinajpur Elite Striker • 3D Tactical',
    skillName: 'Dash Rush',
    skillDesc: '৬ সেকেন্ডের জন্য দৌড়ের স্পিড +45% বাড়িয়ে দেয়',
    cooldown: 16,
    duration: 6,
    primaryColor: '#eb422e',
    accentColor: '#ffc738',
    skinColor: '#c28a61',
    hairColor: '#1a1a1f',
    outfitTint: '#242938',
    fbxTint: '#ffffff',
  },
  tanha: {
    id: 'tanha',
    name: 'MEDIC ZAYN • জায়ান (Medic)',
    shortName: 'MEDIC ZAYN',
    role: 'Medic • Ramsagar Guardian',
    skillName: 'Healing Rhythm',
    skillDesc: '৫ সেকেন্ডে +55 HP রিকভার করে এবং +15% স্পিড দেয় (Alok স্টাইল)',
    cooldown: 20,
    duration: 5,
    primaryColor: '#29ad94',
    accentColor: '#f2eb59',
    skinColor: '#cc946b',
    hairColor: '#241414',
    outfitTint: '#1f3632',
    fbxTint: '#c8ffe2',
  },
  kabir: {
    id: 'kabir',
    name: 'KABIR • কবীর (Defender)',
    shortName: 'KABIR',
    role: 'Defender • Barapukuria Tank',
    skillName: 'Force Dome',
    skillDesc: '৫ সেকেন্ড এনার্জি শিল্ড অন থাকে, এনিমির ৬৫% ড্যামেজ আটকে দেয় (Chrono স্টাইল)',
    cooldown: 22,
    duration: 5,
    primaryColor: '#3370e0',
    accentColor: '#59e0ff',
    skinColor: '#b88059',
    hairColor: '#14141a',
    outfitTint: '#1f2b42',
    fbxTint: '#cce4ff',
  },
  arif: {
    id: 'arif',
    name: 'ARIF • আরিফ (Sniper)',
    shortName: 'ARIF',
    role: 'Marksman • Rajbari Sniper',
    skillName: 'Eagle Focus',
    skillDesc: '৬ সেকেন্ডের জন্য গানের ড্যামেজ +40% এবং নিখুঁত নিশানা দেয়',
    cooldown: 18,
    duration: 6,
    primaryColor: '#8f47d1',
    accentColor: '#ff9433',
    skinColor: '#bf875e',
    hairColor: '#1f1a14',
    outfitTint: '#2c223b',
    fbxTint: '#fff0c4',
  },
};

export const CHARACTER_ORDER: CharacterId[] = ['rocky', 'tanha', 'kabir', 'arif'];

export const DINAJPUR_POIS: PoiSpec[] = [
  {
    id: 'kantajew',
    name: 'কান্তজিউ ও ক্লক টাওয়ার',
    enName: 'Kantajew & Clock Tower',
    x: 0,
    z: -18,
    tier: 'HIGH LOOT',
    color: '#db5c33',
    radius: 38,
  },
  {
    id: 'rajbari',
    name: 'দিনাজপুর রাজবাড়ী',
    enName: 'Dinajpur Rajbari',
    x: -88,
    z: -78,
    tier: 'HIGH LOOT',
    color: '#d69e3d',
    radius: 32,
  },
  {
    id: 'ramsagar',
    name: 'রামসাগর দীঘি',
    enName: 'Ramsagar Dighi',
    x: 72,
    z: 82,
    tier: 'MID LOOT',
    color: '#2e9ed9',
    radius: 38,
  },
  {
    id: 'hstu',
    name: 'হাজী দানেশ (HSTU)',
    enName: 'HSTU Campus',
    x: -82,
    z: 12,
    tier: 'HIGH LOOT',
    color: '#3db870',
    radius: 34,
  },
  {
    id: 'barapukuria',
    name: 'বড়পুকুরিয়া কয়লাখনি',
    enName: 'Barapukuria Mine',
    x: 96,
    z: -82,
    tier: 'HIGH LOOT',
    color: '#737a8f',
    radius: 34,
  },
  {
    id: 'swapnapuri',
    name: 'স্বপ্নপুরী পার্ক',
    enName: 'Swapnapuri',
    x: 102,
    z: 4,
    tier: 'MID LOOT',
    color: '#e052a8',
    radius: 30,
  },
  {
    id: 'boromath',
    name: 'বড়মাঠ ও রেলস্টেশন',
    enName: 'Boro Math & Station',
    x: -84,
    z: 92,
    tier: 'MID LOOT',
    color: '#ebc747',
    radius: 34,
  },
  {
    id: 'punarbhaba',
    name: 'পুনর্ভবা ব্রিজ',
    enName: 'Punarbhaba Bridge',
    x: 74,
    z: -34,
    tier: 'CHOKEPOINT',
    color: '#52bdeb',
    radius: 24,
  },
  {
    id: 'litchibagan',
    name: 'দিনাজপুর লিচু বাগান',
    enName: 'Litchi Orchards',
    x: -6,
    z: 86,
    tier: 'STEALTH',
    color: '#61cc42',
    radius: 30,
  },
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  ar47: {
    id: 'ar47',
    name: 'AK',
    damage: 24,
    fireRate: 0.13,
    range: 115,
    magSize: 30,
    reloadTime: 1.6,
    pellets: 1,
    spread: 0.018,
    fovZoom: 54,
    color: '#e06b29',
  },
  ump: {
    id: 'ump',
    name: 'UMP',
    damage: 19,
    fireRate: 0.095,
    range: 82,
    magSize: 36,
    reloadTime: 1.35,
    pellets: 1,
    spread: 0.022,
    fovZoom: 58,
    color: '#52b8fa',
  },
  m1887: {
    id: 'm1887',
    name: 'M1887',
    damage: 16,
    fireRate: 0.6,
    range: 38,
    magSize: 6,
    reloadTime: 1.85,
    pellets: 6,
    spread: 0.072,
    fovZoom: 62,
    color: '#db383d',
  },
  awm: {
    id: 'awm',
    name: 'AWM',
    damage: 85,
    fireRate: 0.95,
    range: 210,
    magSize: 5,
    reloadTime: 2.2,
    pellets: 1,
    spread: 0.003,
    fovZoom: 28,
    color: '#42c27a',
  },
};

export const BOT_NAMES: string[] = [
  'Bot_Kantajew',
  'Bot_Rajbari',
  'Bot_Ramsagar',
  'Bot_HSTU',
  'Bot_Barapukuria',
  'Bot_Swapnapuri',
  'Bot_BoroMath',
  'Bot_Birganj',
  'Bot_Parbatipur',
  'Bot_Setabganj',
  'Bot_Phulbari',
  'Bot_Biral',
  'Bot_Kaharole',
  'Bot_Chirirbandar',
  'Bot_Hakimpur',
  'Bot_Khansama',
  'Bot_Nawabganj',
  'Bot_Ghoraghat',
  'Bot_Bochaganj',
  'Bot_Punarbhaba',
  'Bot_LitchiKing',
  'Bot_HiliBorder',
  'Bot_DinajpurPro',
  'Bot_Kataribhog',
];

export function getPoiById(id: string): PoiSpec {
  return DINAJPUR_POIS.find((p) => p.id === id) ?? DINAJPUR_POIS[0];
}

export function getLootLabel(type: LootType): string {
  switch (type) {
    case LootType.WEAPON_AR:
      return 'AK';
    case LootType.WEAPON_SMG:
      return 'UMP';
    case LootType.WEAPON_SHOTGUN:
      return 'M1887';
    case LootType.WEAPON_SNIPER:
      return 'AWM';
    case LootType.MEDKIT:
      return '+HP';
    case LootType.ARMOR_VEST:
      return '+Vest';
  }
}

export function getLootColor(type: LootType): string {
  switch (type) {
    case LootType.WEAPON_AR:
      return '#f28026';
    case LootType.WEAPON_SMG:
      return '#52bfff';
    case LootType.WEAPON_SHOTGUN:
      return '#eb3d47';
    case LootType.WEAPON_SNIPER:
      return '#40e085';
    case LootType.MEDKIT:
      return '#38e659';
    case LootType.ARMOR_VEST:
      return '#47adfa';
  }
}
