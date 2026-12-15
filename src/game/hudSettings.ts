export type HudElementId =
  | 'joystick'
  | 'fireRight'
  | 'fireLeft'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'scope'
  | 'reload'
  | 'holster'
  | 'ping'
  | 'medkit'
  | 'skill'
  | 'hpPanel'
  | 'weapons'
  | 'minimap'
  | 'statusBar'
  | 'compass';

export interface HudElementConfig {
  id: HudElementId;
  x: number; // Percentage 0..100 (center anchor)
  y: number; // Percentage 0..100 (center anchor)
  scale: number; // 0.5 .. 1.8
  opacity: number; // 0.25 .. 1.0
  visible: boolean;
}

export interface HudElementMeta {
  id: HudElementId;
  labelBn: string;
  labelEn: string;
  mobileOnly?: boolean;
}

export interface SensitivitySettings {
  general: number; // 0.3 .. 2.0 (1.0 default)
  scope: number; // 0.2 .. 1.5 (0.65 default)
  dragFire: number; // 0.3 .. 1.8 (0.95 default)
  aimAssist: boolean;
}

export type CrosshairColorId = '#ffffff' | '#22ff66' | '#38e8ff' | '#ffe042';

export interface DesktopSettings {
  mouseSens: number; // 0.3 .. 2.0 (1.0 default)
  mouseScopeSens: number; // 0.2 .. 1.5 (0.6 default)
  invertY: boolean;
  fov: number; // 60 .. 90 (70 default)
  crosshairColor: CrosshairColorId;
  showHints: boolean;
}

export interface HudSettingsState {
  layout: Record<HudElementId, HudElementConfig>;
  sensitivity: SensitivitySettings;
  desktop: DesktopSettings;
}

export type HudPresetId = 'classic_2f' | 'claw_3f' | 'pro_4f';

export const HUD_ELEMENT_META: Record<HudElementId, HudElementMeta> = {
  joystick: { id: 'joystick', labelBn: 'জয়স্টিক (চলাফেরা)', labelEn: 'Joystick', mobileOnly: true },
  fireRight: { id: 'fireRight', labelBn: 'ফায়ার বাটন (ডান)', labelEn: 'Fire Right', mobileOnly: true },
  fireLeft: { id: 'fireLeft', labelBn: 'ফায়ার বাটন (বাম)', labelEn: 'Fire Left', mobileOnly: true },
  sprint: { id: 'sprint', labelBn: 'দৌড়ানো (Sprint)', labelEn: 'Run / Sprint', mobileOnly: true },
  jump: { id: 'jump', labelBn: 'লাফানো (Jump)', labelEn: 'Jump', mobileOnly: true },
  crouch: { id: 'crouch', labelBn: 'বসা (Crouch)', labelEn: 'Crouch', mobileOnly: true },
  scope: { id: 'scope', labelBn: 'স্কোপ (Scope)', labelEn: 'Scope', mobileOnly: true },
  reload: { id: 'reload', labelBn: 'রিলোড (Reload)', labelEn: 'Reload', mobileOnly: true },
  holster: { id: 'holster', labelBn: 'খালি হাত / গান', labelEn: 'Holster', mobileOnly: true },
  ping: { id: 'ping', labelBn: 'টিম পিং (Ping)', labelEn: 'Team Ping', mobileOnly: true },
  medkit: { id: 'medkit', labelBn: 'মেডকিট (+HP)', labelEn: 'Medkit' },
  skill: { id: 'skill', labelBn: 'হিরো স্কিল', labelEn: 'Skill' },
  hpPanel: { id: 'hpPanel', labelBn: 'HP ও ভেস্ট বার', labelEn: 'HP & Vest' },
  weapons: { id: 'weapons', labelBn: 'গান স্লট (Weapons)', labelEn: 'Weapon Slots' },
  minimap: { id: 'minimap', labelBn: 'মিনিম্যাপ', labelEn: 'Minimap' },
  statusBar: { id: 'statusBar', labelBn: 'অ্যালাইভ ও কিল', labelEn: 'Alive / Kills' },
  compass: { id: 'compass', labelBn: 'কম্পাস', labelEn: 'Compass' },
};

export const HUD_ELEMENT_IDS: HudElementId[] = [
  'joystick',
  'fireRight',
  'fireLeft',
  'sprint',
  'jump',
  'crouch',
  'scope',
  'reload',
  'holster',
  'ping',
  'medkit',
  'skill',
  'hpPanel',
  'weapons',
  'minimap',
  'statusBar',
  'compass',
];

function makeItem(
  id: HudElementId,
  x: number,
  y: number,
  scale = 1,
  opacity = 0.94,
  visible = true
): HudElementConfig {
  return { id, x, y, scale, opacity, visible };
}

export function getPresetLayout(preset: HudPresetId): Record<HudElementId, HudElementConfig> {
  if (preset === 'claw_3f') {
    return {
      joystick: makeItem('joystick', 14, 77, 1.0, 0.9, true),
      fireLeft: makeItem('fireLeft', 16, 36, 1.25, 0.95, true),
      sprint: makeItem('sprint', 9, 55, 0.95, 0.9, true),
      fireRight: makeItem('fireRight', 83, 73, 1.1, 0.95, true),
      scope: makeItem('scope', 93, 52, 1.05, 0.94, true),
      jump: makeItem('jump', 93, 69, 1.05, 0.94, true),
      crouch: makeItem('crouch', 93, 86, 1.05, 0.94, true),
      reload: makeItem('reload', 72, 66, 0.95, 0.9, true),
      holster: makeItem('holster', 72, 83, 0.92, 0.88, true),
      ping: makeItem('ping', 72, 49, 0.9, 0.88, true),
      medkit: makeItem('medkit', 41, 82, 0.95, 0.95, true),
      skill: makeItem('skill', 57, 82, 0.95, 0.95, true),
      hpPanel: makeItem('hpPanel', 49, 93, 1.0, 0.94, true),
      weapons: makeItem('weapons', 88, 25, 0.95, 0.94, true),
      minimap: makeItem('minimap', 10, 18, 1.0, 0.95, true),
      statusBar: makeItem('statusBar', 87, 7, 1.0, 0.96, true),
      compass: makeItem('compass', 50, 5.5, 1.0, 0.92, true),
    };
  }

  if (preset === 'pro_4f') {
    return {
      joystick: makeItem('joystick', 14, 78, 0.96, 0.88, true),
      fireLeft: makeItem('fireLeft', 18, 24, 1.3, 0.95, true),
      sprint: makeItem('sprint', 8, 56, 0.92, 0.88, true),
      fireRight: makeItem('fireRight', 82, 76, 1.05, 0.92, true),
      scope: makeItem('scope', 80, 24, 1.15, 0.95, true),
      jump: makeItem('jump', 93, 56, 1.1, 0.95, true),
      crouch: makeItem('crouch', 93, 74, 1.1, 0.95, true),
      reload: makeItem('reload', 93, 90, 0.95, 0.9, true),
      holster: makeItem('holster', 71, 88, 0.9, 0.86, true),
      ping: makeItem('ping', 71, 71, 0.88, 0.86, true),
      medkit: makeItem('medkit', 40, 83, 0.92, 0.94, true),
      skill: makeItem('skill', 56, 83, 0.92, 0.94, true),
      hpPanel: makeItem('hpPanel', 48, 93, 0.98, 0.94, true),
      weapons: makeItem('weapons', 50, 17, 0.9, 0.92, true),
      minimap: makeItem('minimap', 8, 16, 0.9, 0.94, true),
      statusBar: makeItem('statusBar', 87, 7, 0.98, 0.95, true),
      compass: makeItem('compass', 50, 5.5, 0.95, 0.9, true),
    };
  }

  // Classic Free Fire 2-Finger Ergonomic Default
  return {
    joystick: makeItem('joystick', 14, 78, 1.0, 0.92, true),
    sprint: makeItem('sprint', 9, 54, 1.0, 0.92, true),
    fireLeft: makeItem('fireLeft', 19, 54, 1.0, 0.92, true),
    fireRight: makeItem('fireRight', 82, 73, 1.08, 0.95, true),
    scope: makeItem('scope', 93, 52, 1.0, 0.94, true),
    jump: makeItem('jump', 93, 69, 1.0, 0.94, true),
    crouch: makeItem('crouch', 93, 86, 1.0, 0.94, true),
    reload: makeItem('reload', 71, 68, 0.96, 0.92, true),
    holster: makeItem('holster', 71, 84, 0.96, 0.92, true),
    ping: makeItem('ping', 71, 51, 0.92, 0.9, true),
    medkit: makeItem('medkit', 41, 83, 0.96, 0.95, true),
    skill: makeItem('skill', 57, 83, 0.96, 0.95, true),
    hpPanel: makeItem('hpPanel', 49, 93, 1.0, 0.95, true),
    weapons: makeItem('weapons', 88, 26, 1.0, 0.95, true),
    minimap: makeItem('minimap', 10, 18, 1.0, 0.96, true),
    statusBar: makeItem('statusBar', 87, 7, 1.0, 0.96, true),
    compass: makeItem('compass', 50, 5.5, 1.0, 0.94, true),
  };
}

export function getDefaultSensitivity(): SensitivitySettings {
  return {
    general: 1.0,
    scope: 0.65,
    dragFire: 0.95,
    aimAssist: true,
  };
}

export function getDefaultDesktop(): DesktopSettings {
  return {
    mouseSens: 1.0,
    mouseScopeSens: 0.6,
    invertY: false,
    fov: 70,
    crosshairColor: '#ffffff',
    showHints: true,
  };
}

const STORAGE_KEY = 'bengal_battlegrounds_hud_settings_v1';
const VALID_CROSSHAIR_COLORS: CrosshairColorId[] = ['#ffffff', '#22ff66', '#38e8ff', '#ffe042'];

function clampFinite(raw: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

function loadSettings(): HudSettingsState {
  const fallback: HudSettingsState = {
    layout: getPresetLayout('classic_2f'),
    sensitivity: getDefaultSensitivity(),
    desktop: getDefaultDesktop(),
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<HudSettingsState>;
    const mergedLayout = getPresetLayout('classic_2f');
    if (parsed.layout && typeof parsed.layout === 'object') {
      for (const id of HUD_ELEMENT_IDS) {
        const saved = parsed.layout[id];
        if (saved && typeof saved === 'object') {
          const def = mergedLayout[id];
          mergedLayout[id] = {
            id,
            x: clampFinite(saved.x, 3, 97, def.x),
            y: clampFinite(saved.y, 3, 97, def.y),
            scale: clampFinite(saved.scale, 0.5, 1.8, def.scale),
            opacity: clampFinite(saved.opacity, 0.25, 1.0, def.opacity),
            visible: typeof saved.visible === 'boolean' ? saved.visible : def.visible,
          };
        }
      }
    }
    const mergedSens: SensitivitySettings = {
      general: clampFinite(parsed.sensitivity?.general, 0.3, 2.0, 1.0),
      scope: clampFinite(parsed.sensitivity?.scope, 0.2, 1.5, 0.65),
      dragFire: clampFinite(parsed.sensitivity?.dragFire, 0.3, 1.8, 0.95),
      aimAssist:
        typeof parsed.sensitivity?.aimAssist === 'boolean'
          ? parsed.sensitivity.aimAssist
          : true,
    };
    const rawCol = parsed.desktop?.crosshairColor;
    const mergedDesktop: DesktopSettings = {
      mouseSens: clampFinite(parsed.desktop?.mouseSens, 0.3, 2.0, 1.0),
      mouseScopeSens: clampFinite(parsed.desktop?.mouseScopeSens, 0.2, 1.5, 0.6),
      invertY: Boolean(parsed.desktop?.invertY ?? false),
      fov: clampFinite(parsed.desktop?.fov, 60, 90, 70),
      crosshairColor:
        rawCol && VALID_CROSSHAIR_COLORS.includes(rawCol) ? rawCol : '#ffffff',
      showHints:
        typeof parsed.desktop?.showHints === 'boolean' ? parsed.desktop.showHints : true,
    };
    return { layout: mergedLayout, sensitivity: mergedSens, desktop: mergedDesktop };
  } catch {
    return fallback;
  }
}

type SettingsListener = (state: HudSettingsState) => void;

class HudSettingsStore {
  private state: HudSettingsState = loadSettings();
  private listeners = new Set<SettingsListener>();

  public getState(): HudSettingsState {
    return this.state;
  }

  public subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persistAndEmit(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage quota errors
    }
    const copy: HudSettingsState = {
      layout: { ...this.state.layout },
      sensitivity: { ...this.state.sensitivity },
      desktop: { ...this.state.desktop },
    };
    this.listeners.forEach((fn) => fn(copy));
  }

  public setLayout(nextLayout: Record<HudElementId, HudElementConfig>): void {
    this.state = {
      ...this.state,
      layout: { ...nextLayout },
    };
    this.persistAndEmit();
  }

  public applyPreset(preset: HudPresetId): void {
    this.state = {
      ...this.state,
      layout: getPresetLayout(preset),
    };
    this.persistAndEmit();
  }

  public updateSensitivity(patch: Partial<SensitivitySettings>): void {
    this.state = {
      ...this.state,
      sensitivity: {
        ...this.state.sensitivity,
        ...patch,
      },
    };
    this.persistAndEmit();
  }

  public updateDesktop(patch: Partial<DesktopSettings>): void {
    this.state = {
      ...this.state,
      desktop: {
        ...this.state.desktop,
        ...patch,
      },
    };
    this.persistAndEmit();
  }

  public hydrateFromCloud(raw: Partial<HudSettingsState> | undefined | null): void {
    if (!raw || typeof raw !== 'object') return;
    const mergedLayout = getPresetLayout('classic_2f');
    if (raw.layout && typeof raw.layout === 'object') {
      for (const id of HUD_ELEMENT_IDS) {
        const saved = raw.layout[id];
        if (saved && typeof saved === 'object') {
          const def = mergedLayout[id];
          mergedLayout[id] = {
            id,
            x: clampFinite(saved.x, 3, 97, def.x),
            y: clampFinite(saved.y, 3, 97, def.y),
            scale: clampFinite(saved.scale, 0.5, 1.8, def.scale),
            opacity: clampFinite(saved.opacity, 0.25, 1.0, def.opacity),
            visible: typeof saved.visible === 'boolean' ? saved.visible : def.visible,
          };
        }
      }
    }
    const mergedSens: SensitivitySettings = {
      general: clampFinite(raw.sensitivity?.general, 0.3, 2.0, 1.0),
      scope: clampFinite(raw.sensitivity?.scope, 0.2, 1.5, 0.65),
      dragFire: clampFinite(raw.sensitivity?.dragFire, 0.3, 1.8, 0.95),
      aimAssist:
        typeof raw.sensitivity?.aimAssist === 'boolean'
          ? raw.sensitivity.aimAssist
          : true,
    };
    const rawCol = raw.desktop?.crosshairColor;
    const mergedDesktop: DesktopSettings = {
      mouseSens: clampFinite(raw.desktop?.mouseSens, 0.3, 2.0, 1.0),
      mouseScopeSens: clampFinite(raw.desktop?.mouseScopeSens, 0.2, 1.5, 0.6),
      invertY: Boolean(raw.desktop?.invertY ?? false),
      fov: clampFinite(raw.desktop?.fov, 60, 90, 70),
      crosshairColor:
        rawCol && VALID_CROSSHAIR_COLORS.includes(rawCol) ? rawCol : '#ffffff',
      showHints:
        typeof raw.desktop?.showHints === 'boolean' ? raw.desktop.showHints : true,
    };
    this.state = {
      layout: mergedLayout,
      sensitivity: mergedSens,
      desktop: mergedDesktop,
    };
    this.persistAndEmit();
  }

  public resetAll(): void {
    this.state = {
      layout: getPresetLayout('classic_2f'),
      sensitivity: getDefaultSensitivity(),
      desktop: getDefaultDesktop(),
    };
    this.persistAndEmit();
  }
}

export const hudSettingsStore = new HudSettingsStore();
