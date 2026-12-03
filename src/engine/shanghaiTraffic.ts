import type {
  CommuteDirectionType,
  DrivingPeakSource,
  LatLng,
  MorningDepartureTime,
} from '../types/rental';

export const MORNING_DEPARTURE_OPTIONS: MorningDepartureTime[] = [
  '07:30',
  '08:00',
  '08:30',
  '09:00',
  '09:30',
];

export const PEAK_SOURCE_LABELS: Record<DrivingPeakSource, string> = {
  amap_etd_v4: 'v4未来预测',
  amap_live_peak: '早高峰实时',
  amap_v3_segment: 'v3分段去噪',
  demo_segment: '演示分段',
};

export const DIRECTION_LABELS: Record<CommuteDirectionType, string> = {
  inbound_cbd: '顺峰进城/跨江',
  cross_city: '市区/跨区',
  reverse_outbound: '逆向出城',
  suburban_local: '郊区短途',
};

const SHANGHAI_CENTER: LatLng = { lat: 31.2304, lng: 121.4737 };
const SHANGHAI_UTC_OFFSET_MS = 8 * 3600 * 1000;

function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface CongestedCorridorSpec {
  name: string;
  patterns: string[];
}

/**
 * Shanghai morning-peak congested expressways & river crossings
 * (based on Baidu/AMap Traffic Reports & Shanghai Annual Transport Reports).
 */
export const SHANGHAI_CONGESTED_CORRIDORS: CongestedCorridorSpec[] = [
  { name: '南北高架路', patterns: ['南北高架', '共和新路高架', '鲁班立交'] },
  { name: '延安高架路', patterns: ['延安高架', '延安西路高架', '延安中路高架', '延安东路高架'] },
  { name: '内环高架路', patterns: ['内环高架', '内环路', '漕溪立交', '大柏树立交'] },
  { name: '沪闵高架路', patterns: ['沪闵高架'] },
  { name: '中环高架路', patterns: ['中环路', '中环高架'] },
  { name: '逸仙高架路', patterns: ['逸仙高架'] },
  { name: '北翟高架路', patterns: ['北翟高架'] },
  { name: '外环高速(S20)', patterns: ['外环高速', 'S20'] },
  { name: '入城高速瓶颈段', patterns: ['沪渝高速', 'G50', '沪昆高速', 'G60', '京沪高速', 'G2', '沪嘉高速', 'S5'] },
  { name: '延安东路隧道', patterns: ['延安东路隧道'] },
  { name: '复兴东路隧道', patterns: ['复兴东路隧道'] },
  { name: '大连路隧道', patterns: ['大连路隧道'] },
  { name: '新建路隧道', patterns: ['新建路隧道'] },
  { name: '人民路隧道', patterns: ['人民路隧道'] },
  { name: '打浦路隧道', patterns: ['打浦路隧道'] },
  { name: '西藏南路隧道', patterns: ['西藏南路隧道'] },
  { name: '南浦大桥', patterns: ['南浦大桥'] },
  { name: '杨浦大桥', patterns: ['杨浦大桥'] },
  { name: '卢浦大桥', patterns: ['卢浦大桥'] },
  { name: '翔殷路/军工路隧道', patterns: ['翔殷路隧道', '军工路隧道'] },
];

/**
 * Calculate Shanghai Metro single-ride fare based on the Dec 1, 2026 tiered fare schedule:
 * - 0–4 km: 3 RMB
 * - +1 RMB for each increment of 4, 4, 4, 7, 7, 10, 10 km (up to 50 km -> 10 RMB)
 * - Above 50 km: +1 RMB per 15 km
 */
export function calculateShanghaiMetroFare(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 3;
  const km = distanceMeters / 1000;
  if (km <= 4) return 3;
  if (km <= 8) return 4;
  if (km <= 12) return 5;
  if (km <= 16) return 6;
  if (km <= 23) return 7;
  if (km <= 30) return 8;
  if (km <= 40) return 9;
  if (km <= 50) return 10;
  return 10 + Math.ceil((km - 50) / 15);
}

/**
 * Scan navigation step road names / instructions for Shanghai morning-peak congested corridors.
 */
export function detectCongestedRoads(roadTexts: Array<string | undefined>): string[] {
  const joined = roadTexts.filter(Boolean).join(' ');
  if (!joined) return [];
  const matched: string[] = [];
  for (const spec of SHANGHAI_CONGESTED_CORRIDORS) {
    if (spec.patterns.some((p) => joined.includes(p))) {
      matched.push(spec.name);
    }
  }
  return matched;
}

export interface MorningPeakEstimate {
  freeFlowMinutes: number;
  morningPeakMinutes: number;
  peakMultiplier: number;
  congestedRoads: string[];
  congestedSharePct: number;
  directionType: CommuteDirectionType;
  peakSource: DrivingPeakSource;
}

export interface DrivingStepTmc {
  distance: number;
  status: string;
}

export interface DrivingStepInput {
  road?: string;
  instruction?: string;
  distanceMeters: number;
  durationSeconds: number;
  tmcs?: DrivingStepTmc[];
}

export function getDepartureTimeIntensity(
  departureTime: MorningDepartureTime = '08:30'
): number {
  switch (departureTime) {
    case '07:30':
      return 0.78;
    case '08:00':
      return 0.95;
    case '08:30':
      return 1.0;
    case '09:00':
      return 0.76;
    case '09:30':
      return 0.55;
  }
}

function parseHHMM(t: MorningDepartureTime): { hh: number; mm: number } {
  const [hh, mm] = t.split(':').map(Number);
  return {
    hh: Number.isFinite(hh) ? hh : 8,
    mm: Number.isFinite(mm) ? mm : 30,
  };
}

/**
 * Resolve the next Shanghai (UTC+8) weekday departure timestamp (>= 10 min in future)
 * so both AMap transit `date+time` and `/v4/etd/driving` `firsttime` stay valid regardless of client timezone.
 */
export function getNextWorkdayDeparture(
  departureTime: MorningDepartureTime = '08:30',
  now: Date = new Date()
): { dateStr: string; timeStr: MorningDepartureTime; unixSeconds: number } {
  const { hh, mm } = parseHHMM(departureTime);
  const nowSec = Math.floor(now.getTime() / 1000);

  for (let dayOffset = 0; dayOffset <= 6; dayOffset++) {
    const shDay = new Date(now.getTime() + SHANGHAI_UTC_OFFSET_MS + dayOffset * 86400_000);
    const weekday = shDay.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    const year = shDay.getUTCFullYear();
    const month = shDay.getUTCMonth();
    const day = shDay.getUTCDate();
    const targetUtcMs = Date.UTC(year, month, day, hh, mm, 0) - SHANGHAI_UTC_OFFSET_MS;
    const unixSeconds = Math.floor(targetUtcMs / 1000);

    if (unixSeconds >= nowSec + 600) {
      const mmStr = String(month + 1).padStart(2, '0');
      const ddStr = String(day).padStart(2, '0');
      return {
        dateStr: `${year}-${mmStr}-${ddStr}`,
        timeStr: departureTime,
        unixSeconds,
      };
    }
  }

  // Unreachable within 7 days, safe fallback
  return {
    dateStr: '2026-12-07',
    timeStr: departureTime,
    unixSeconds: nowSec + 86400,
  };
}

/**
 * True when current Shanghai wall-clock time is within ±35 minutes of the selected weekday departure window.
 */
export function isCurrentlyShanghaiMorningPeak(
  departureTime: MorningDepartureTime = '08:30',
  now: Date = new Date()
): boolean {
  const shNow = new Date(now.getTime() + SHANGHAI_UTC_OFFSET_MS);
  const weekday = shNow.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;

  const nowMins = shNow.getUTCHours() * 60 + shNow.getUTCMinutes();
  const { hh, mm } = parseHHMM(departureTime);
  const targetMins = hh * 60 + mm;
  return Math.abs(nowMins - targetMins) <= 35;
}

export function isCurrentlyShanghaiEveningPeak(now: Date = new Date()): boolean {
  const shNow = new Date(now.getTime() + SHANGHAI_UTC_OFFSET_MS);
  const weekday = shNow.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const nowMins = shNow.getUTCHours() * 60 + shNow.getUTCMinutes();
  return nowMins >= 17 * 60 && nowMins <= 20 * 60;
}

export function classifyShanghaiCommuteDirection(
  from: LatLng,
  to: LatLng
): { type: CommuteDirectionType; factor: number; label: string } {
  const rFrom = haversineKm(from, SHANGHAI_CENTER);
  const rTo = haversineKm(to, SHANGHAI_CENTER);
  const tripKm = haversineKm(from, to);

  if (rFrom > 11 && rTo > 11 && tripKm <= 10) {
    return {
      type: 'suburban_local',
      factor: 0.45,
      label: DIRECTION_LABELS.suburban_local,
    };
  }
  if (rTo - rFrom >= 3.5 && rTo > 10) {
    return {
      type: 'reverse_outbound',
      factor: 0.42,
      label: DIRECTION_LABELS.reverse_outbound,
    };
  }
  if (
    (rFrom - rTo >= 2.5 && rTo <= 12) ||
    (from.lng < 121.49 && to.lng > 121.5 && rTo <= 15)
  ) {
    return {
      type: 'inbound_cbd',
      factor: 1.0,
      label: DIRECTION_LABELS.inbound_cbd,
    };
  }
  return {
    type: 'cross_city',
    factor: 0.78,
    label: DIRECTION_LABELS.cross_city,
  };
}

function tmcStatusFactor(status: string): number {
  if (status.includes('严重拥堵')) return 2.65;
  if (status.includes('拥堵')) return 1.95;
  if (status.includes('缓行')) return 1.35;
  return 1.0;
}

function getStepLiveTmcFactor(tmcs?: DrivingStepTmc[]): number {
  if (!tmcs || tmcs.length === 0) return 1.0;
  let totalDist = 0;
  let weighted = 0;
  for (const seg of tmcs) {
    const d = seg.distance > 0 ? seg.distance : 1;
    totalDist += d;
    weighted += d * tmcStatusFactor(seg.status || '');
  }
  return totalDist > 0 ? weighted / totalDist : 1.0;
}

/**
 * Segment-based AMap v3 de-biasing + Shanghai morning-peak projection:
 * 1. If currently inside Shanghai morning peak (±35m of target departureTime), keeps AMap live duration directly.
 * 2. Otherwise removes live TMC delay per step (e.g. evening peak jam) to reconstruct true free-flow time,
 *    then adds morning-peak congestion weighted by bottleneck-corridor step length, direction, and departure time.
 */
export function estimateMorningPeakFromSteps(params: {
  from?: LatLng;
  to?: LatLng;
  totalDistanceMeters: number;
  apiDurationMinutes: number;
  steps: DrivingStepInput[];
  departureTime?: MorningDepartureTime;
  now?: Date;
}): MorningPeakEstimate {
  const {
    from,
    to,
    totalDistanceMeters,
    apiDurationMinutes,
    steps,
    departureTime = '08:30',
    now = new Date(),
  } = params;

  const roadTexts = steps.flatMap((s) => [s.road, s.instruction]);
  const congestedRoads = detectCongestedRoads(roadTexts);

  if (steps.length === 0 || steps.every((s) => s.durationSeconds <= 0)) {
    return estimateMorningPeakDriving(totalDistanceMeters, apiDurationMinutes, congestedRoads, {
      from,
      to,
      departureTime,
      now,
      peakSource: isCurrentlyShanghaiMorningPeak(departureTime, now)
        ? 'amap_live_peak'
        : 'amap_v3_segment',
    });
  }

  const hasAnyTmc = steps.some((s) => (s.tmcs?.length ?? 0) > 0);
  const eveningNoTmc = !hasAnyTmc && isCurrentlyShanghaiEveningPeak(now);

  let rawStepSecSum = 0;
  let totalStepDist = 0;
  let congestedDist = 0;
  const parsedSteps = steps.map((s) => {
    const dMeters = Math.max(0, Number(s.distanceMeters) || 0);
    const durSec = Math.max(0, Number(s.durationSeconds) || 0);
    rawStepSecSum += durSec;
    totalStepDist += dMeters;

    const isBottleneck = detectCongestedRoads([s.road, s.instruction]).length > 0;
    if (isBottleneck) congestedDist += dMeters;

    let liveFactor = getStepLiveTmcFactor(s.tmcs);
    if (eveningNoTmc && dMeters > 0 && durSec > 0) {
      const speedKmh = dMeters / 1000 / (durSec / 3600);
      if (speedKmh < 26) liveFactor = 1.18;
    }

    let freeSec = liveFactor > 0 ? durSec / liveFactor : durSec;
    if (dMeters > 0) {
      const minFreeSec = dMeters / (110 / 3.6);
      freeSec = Math.max(minFreeSec, Math.min(durSec, freeSec));
    }
    return {
      dMeters,
      durSec,
      freeSec,
      isBottleneck,
    };
  });

  const apiTotalSec = apiDurationMinutes > 0 ? apiDurationMinutes * 60 : rawStepSecSum;
  const calibrationScale = rawStepSecSum > 0 ? apiTotalSec / rawStepSecSum : 1;

  const totalFreeSec = parsedSteps.reduce((acc, s) => acc + s.freeSec * calibrationScale, 0);
  const freeFlowMinutes = Math.max(3, Math.round(totalFreeSec / 60));

  const denomDist = totalDistanceMeters > 0 ? totalDistanceMeters : totalStepDist;
  const congestedSharePct =
    denomDist > 0 ? Math.min(100, Math.round((congestedDist / denomDist) * 100)) : 0;

  const dir =
    from && to
      ? classifyShanghaiCommuteDirection(from, to)
      : { type: 'cross_city' as CommuteDirectionType, factor: 0.78, label: DIRECTION_LABELS.cross_city };

  if (isCurrentlyShanghaiMorningPeak(departureTime, now) && apiDurationMinutes > 0) {
    const livePeakMin = Math.max(freeFlowMinutes, Math.round(apiDurationMinutes));
    return {
      freeFlowMinutes,
      morningPeakMinutes: livePeakMin,
      peakMultiplier: Number((livePeakMin / freeFlowMinutes).toFixed(2)),
      congestedRoads,
      congestedSharePct,
      directionType: dir.type,
      peakSource: 'amap_live_peak',
    };
  }

  const timeFactor = getDepartureTimeIntensity(departureTime);
  let totalPeakSec = 0;
  for (const s of parsedSteps) {
    const stepFreeSec = s.freeSec * calibrationScale;
    const speedKmh =
      s.dMeters > 0 && stepFreeSec > 0 ? s.dMeters / 1000 / (stepFreeSec / 3600) : 30;
    const extraRatio = s.isBottleneck
      ? 0.95 * dir.factor * timeFactor
      : speedKmh < 34
        ? 0.28 * dir.factor * timeFactor
        : 0.12 * dir.factor * timeFactor;
    totalPeakSec += stepFreeSec * (1 + extraRatio);
  }

  const morningPeakMinutes = Math.max(freeFlowMinutes, Math.round(totalPeakSec / 60));
  return {
    freeFlowMinutes,
    morningPeakMinutes,
    peakMultiplier: Number((morningPeakMinutes / freeFlowMinutes).toFixed(2)),
    congestedRoads,
    congestedSharePct,
    directionType: dir.type,
    peakSource: 'amap_v3_segment',
  };
}

/**
 * Fallback/demo estimator when step-level TMC telemetry is unavailable.
 * Applies directionality, departure-time intensity, and estimated corridor share instead of fixed whole-trip multipliers.
 */
export function estimateMorningPeakDriving(
  distanceMeters: number,
  apiDurationMinutes: number,
  congestedRoads: string[],
  options?: {
    from?: LatLng;
    to?: LatLng;
    departureTime?: MorningDepartureTime;
    now?: Date;
    peakSource?: DrivingPeakSource;
  }
): MorningPeakEstimate {
  const distKm = Math.max(0.5, (Number(distanceMeters) || 0) / 1000);
  const departureTime = options?.departureTime ?? '08:30';
  const now = options?.now ?? new Date();
  const minPhysMinutes = Math.max(3, Math.round((distKm / 75) * 60 + 1));
  const theoreticalFreeFlow = Math.max(4, Math.round((distKm / (distKm > 12 ? 38 : 30)) * 60 + 3));

  const rawBaseMinutes =
    apiDurationMinutes > 0
      ? Math.max(minPhysMinutes, Math.round(apiDurationMinutes))
      : theoreticalFreeFlow;

  const isDemo = options?.peakSource === 'demo_segment';
  const isLiveMorning = !isDemo && isCurrentlyShanghaiMorningPeak(departureTime, now);
  const freeFlowMinutes =
    !isDemo && !isLiveMorning && isCurrentlyShanghaiEveningPeak(now)
      ? Math.max(minPhysMinutes, Math.round(rawBaseMinutes / 1.18))
      : rawBaseMinutes;

  const dir =
    options?.from && options?.to
      ? classifyShanghaiCommuteDirection(options.from, options.to)
      : { type: 'cross_city' as CommuteDirectionType, factor: 0.78, label: DIRECTION_LABELS.cross_city };

  const count = congestedRoads.length;
  const estCongestedShare = count >= 3 ? 0.7 : count === 2 ? 0.55 : count === 1 ? 0.35 : 0;
  const congestedSharePct = Math.round(estCongestedShare * 100);

  if (isLiveMorning && apiDurationMinutes > 0) {
    const livePeakMin = Math.max(freeFlowMinutes, Math.round(apiDurationMinutes));
    return {
      freeFlowMinutes,
      morningPeakMinutes: livePeakMin,
      peakMultiplier: Number((livePeakMin / freeFlowMinutes).toFixed(2)),
      congestedRoads,
      congestedSharePct,
      directionType: dir.type,
      peakSource: options?.peakSource ?? 'amap_live_peak',
    };
  }

  const timeFactor = getDepartureTimeIntensity(departureTime);
  const baseExtra = estCongestedShare * 0.95 + (1 - estCongestedShare) * 0.22;
  const peakMultiplierRaw = 1 + baseExtra * dir.factor * timeFactor;
  const morningPeakMinutes = Math.max(
    freeFlowMinutes,
    Math.round(freeFlowMinutes * peakMultiplierRaw)
  );

  return {
    freeFlowMinutes,
    morningPeakMinutes,
    peakMultiplier: Number((morningPeakMinutes / freeFlowMinutes).toFixed(2)),
    congestedRoads,
    congestedSharePct,
    directionType: dir.type,
    peakSource: options?.peakSource ?? 'demo_segment',
  };
}

/**
 * Approximate congested corridors for Demo Mode routes based on Shanghai geography.
 */
export function estimateDemoCongestedRoads(from: LatLng, to: LatLng): string[] {
  const roads: string[] = [];
  const crossesRiver =
    (from.lng < 121.49 && to.lng > 121.505) || (to.lng < 121.49 && from.lng > 121.505);
  if (crossesRiver) {
    roads.push(from.lat + to.lat > 62.48 ? '杨浦大桥' : '延安东路隧道');
  }
  const latSpan = Math.abs(from.lat - to.lat);
  const lngSpan = Math.abs(from.lng - to.lng);
  if (lngSpan > 0.08 && (from.lat + to.lat) / 2 > 31.18 && (from.lat + to.lat) / 2 < 31.26) {
    roads.push('延安高架路');
  }
  if (latSpan > 0.07 && (from.lng + to.lng) / 2 > 121.42 && (from.lng + to.lng) / 2 < 121.50) {
    roads.push('南北高架路');
  }
  if (Math.min(from.lat, to.lat) < 31.14 && Math.max(from.lat, to.lat) > 31.19) {
    roads.push('沪闵高架路');
  }
  return roads;
}
