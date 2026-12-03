import { DEFAULT_WEIGHTS, DEFAULT_WORKPLACES } from '../engine/presets';
import type {
  AppSettings,
  CandidateHouse,
  DataSourceMode,
  MorningDepartureTime,
  WeightConfig,
  Workplace,
} from '../types/rental';

const KEYS = {
  CANDIDATES: 'sh_rental_candidates_v1',
  WORKPLACES: 'sh_rental_workplaces_v1',
  WEIGHTS: 'sh_rental_weights_v1',
  SETTINGS: 'sh_rental_settings_v1',
};

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const DEFAULT_TARGET_BUDGET = 6000;

export function sanitizeTargetBudget(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_TARGET_BUDGET;
  return Math.max(1500, Math.min(100000, Math.round(num)));
}

function sanitizeDepartureTime(val: unknown): MorningDepartureTime {
  if (
    val === '07:30' ||
    val === '08:00' ||
    val === '08:30' ||
    val === '09:00' ||
    val === '09:30'
  ) {
    return val;
  }
  return '08:30';
}

function sanitizeBrandList(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getEnvDefaultSettings(): AppSettings {
  const envKey = String(import.meta.env.VITE_AMAP_KEY || '').trim();
  const envSec = String(import.meta.env.VITE_AMAP_SECURITY_CODE || '').trim();
  const envMode = String(import.meta.env.VITE_AMAP_MODE || '').trim() as DataSourceMode;

  let mode: DataSourceMode = 'demo';
  if (envMode === 'rest' || envMode === 'jsapi' || envMode === 'demo') {
    mode = envMode;
  } else if (envKey && envSec) {
    mode = 'jsapi';
  } else if (envKey) {
    mode = 'rest';
  }

  return {
    mode,
    amapKey: envKey,
    amapSecurityCode: envSec,
    includeRiskDeduction: true,
    customCoffeeBrands: [],
    customSupermarketBrands: [],
    morningDepartureTime: '08:30',
    targetMonthlyBudget: DEFAULT_TARGET_BUDGET,
  };
}

export function loadSettings(): AppSettings {
  const defaults = getEnvDefaultSettings();
  const saved = safeParse<Partial<AppSettings>>(
    localStorage.getItem(KEYS.SETTINGS),
    {}
  );
  const mode: DataSourceMode =
    saved.mode === 'rest' || saved.mode === 'jsapi' || saved.mode === 'demo'
      ? saved.mode
      : defaults.mode;

  return {
    mode,
    amapKey: typeof saved.amapKey === 'string' && saved.amapKey.trim() ? saved.amapKey : defaults.amapKey,
    amapSecurityCode:
      typeof saved.amapSecurityCode === 'string' && saved.amapSecurityCode.trim()
        ? saved.amapSecurityCode
        : defaults.amapSecurityCode,
    includeRiskDeduction:
      typeof saved.includeRiskDeduction === 'boolean'
        ? saved.includeRiskDeduction
        : defaults.includeRiskDeduction,
    customCoffeeBrands: sanitizeBrandList(saved.customCoffeeBrands),
    customSupermarketBrands: sanitizeBrandList(saved.customSupermarketBrands),
    morningDepartureTime: sanitizeDepartureTime(saved.morningDepartureTime),
    targetMonthlyBudget: sanitizeTargetBudget(saved.targetMonthlyBudget),
  };
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function loadWeights(): WeightConfig {
  const saved = safeParse<Partial<WeightConfig>>(
    localStorage.getItem(KEYS.WEIGHTS),
    {}
  );
  // If stored weights are from an older schema without amenities/floorplan, reset cleanly to 6-dim defaults
  if (typeof saved.amenities !== 'number' || typeof saved.floorplan !== 'number') {
    return { ...DEFAULT_WEIGHTS };
  }
  return {
    commute: typeof saved.commute === 'number' ? saved.commute : DEFAULT_WEIGHTS.commute,
    living: typeof saved.living === 'number' ? saved.living : DEFAULT_WEIGHTS.living,
    amenities: saved.amenities,
    parking: typeof saved.parking === 'number' ? saved.parking : DEFAULT_WEIGHTS.parking,
    noise: typeof saved.noise === 'number' ? saved.noise : DEFAULT_WEIGHTS.noise,
    floorplan: saved.floorplan,
  };
}

export function saveWeights(weights: WeightConfig): void {
  localStorage.setItem(KEYS.WEIGHTS, JSON.stringify(weights));
}

export function loadWorkplaces(): Workplace[] {
  const raw = localStorage.getItem(KEYS.WORKPLACES);
  if (raw === null) {
    return DEFAULT_WORKPLACES.map((w) => ({ ...w, coord: { ...w.coord } }));
  }
  const saved = safeParse<unknown>(raw, []);
  if (!Array.isArray(saved)) return [];
  return saved
    .filter(
      (w): w is Omit<Workplace, 'commuteMode' | 'departureTime'> & {
        commuteMode?: unknown;
        departureTime?: unknown;
      } =>
        Boolean(w) &&
        typeof w.id === 'string' &&
        typeof w.name === 'string' &&
        typeof w.label === 'string' &&
        typeof w.coord?.lat === 'number' &&
        typeof w.coord?.lng === 'number'
    )
    .map((w) => {
      const validDep =
        w.departureTime === '07:30' ||
        w.departureTime === '08:00' ||
        w.departureTime === '08:30' ||
        w.departureTime === '09:00' ||
        w.departureTime === '09:30'
          ? w.departureTime
          : undefined;
      return {
        ...w,
        commuteMode: w.commuteMode === 'driving' ? 'driving' : 'transit',
        departureTime: validDep,
      };
    });
}

export function saveWorkplaces(workplaces: Workplace[]): void {
  localStorage.setItem(KEYS.WORKPLACES, JSON.stringify(workplaces));
}

export function isValidCandidateHouse(item: unknown): item is CandidateHouse {
  if (!item || typeof item !== 'object') return false;
  const h = item as Partial<CandidateHouse>;
  return (
    typeof h.id === 'string' &&
    typeof h.customName === 'string' &&
    typeof h.savedAt === 'string' &&
    Boolean(h.raw) &&
    typeof h.raw?.coord?.lat === 'number' &&
    typeof h.raw?.coord?.lng === 'number' &&
    Number.isFinite(h.raw.coord.lat) &&
    Number.isFinite(h.raw.coord.lng) &&
    Boolean(h.raw?.pois)
  );
}

export function loadCandidates(): CandidateHouse[] {
  const saved = safeParse<unknown>(localStorage.getItem(KEYS.CANDIDATES), []);
  if (!Array.isArray(saved)) return [];
  return saved.filter(isValidCandidateHouse);
}

export function saveCandidates(candidates: CandidateHouse[]): void {
  localStorage.setItem(KEYS.CANDIDATES, JSON.stringify(candidates));
}
