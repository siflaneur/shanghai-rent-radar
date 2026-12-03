import { getFloorTierMeta } from './presets';
import type { BuildingType, FloorTier, LatLng, RiskSeverity } from '../types/rental';

export interface RunwayCorridorSpec {
  id: string;
  airportId: 'sha' | 'pvg';
  airportName: string;
  northThreshold: LatLng;
  southThreshold: LatLng;
  halfWidthMeters: number;
  northAreas: string;
  southAreas: string;
  curfewNote: string;
}

export interface FlightNoiseHit {
  airportId: 'sha' | 'pvg';
  airportName: string;
  direction: '北向航道' | '南向航道' | '跑道近侧';
  severity: RiskSeverity;
  endDistanceMeters: number;
  lateralMeters: number;
  deduction: number;
  label: string;
  advice: string;
}

export interface FlightCorridorOverlay {
  id: string;
  airportName: string;
  severePolygon: LatLng[];
  moderatePolygon: LatLng[];
  axisLine: [LatLng, LatLng];
}

const SHANGHAI_COS_LAT = Math.cos((31.2 * Math.PI) / 180);
const METERS_PER_DEG_LAT = 111195;
const METERS_PER_DEG_LNG = METERS_PER_DEG_LAT * SHANGHAI_COS_LAT;

// GCJ-02 runway axis definitions aligned with AMap Shanghai coordinates
export const SHANGHAI_RUNWAY_CORRIDORS: RunwayCorridorSpec[] = [
  {
    id: 'sha-18-36',
    airportId: 'sha',
    airportName: '上海虹桥国际机场',
    northThreshold: { lat: 31.2095, lng: 121.3375 },
    southThreshold: { lat: 31.1805, lng: 121.3415 },
    halfWidthMeters: 220,
    northAreas: '江桥（北虹桥）、华漕、南翔',
    southAreas: '七宝、航华、九亭、莘庄西',
    curfewNote: '虹桥机场通常在 0:00–6:00 执行夜间宵禁，但白天及早晚高峰低空起降频次极高',
  },
  {
    id: 'pvg-17-35',
    airportId: 'pvg',
    airportName: '上海浦东国际机场 (西组跑道)',
    northThreshold: { lat: 31.16, lng: 121.79 },
    southThreshold: { lat: 31.125, lng: 121.801 },
    halfWidthMeters: 220,
    northAreas: '合庆、川沙东、曹路',
    southAreas: '祝桥核心区',
    curfewNote: '浦东机场为 24 小时国际与货运枢纽，深夜及凌晨仍有红眼航班起降',
  },
  {
    id: 'pvg-16-34',
    airportId: 'pvg',
    airportName: '上海浦东国际机场 (东组跑道)',
    northThreshold: { lat: 31.158, lng: 121.816 },
    southThreshold: { lat: 31.124, lng: 121.828 },
    halfWidthMeters: 220,
    northAreas: '合庆东、东海农场',
    southAreas: '祝桥东、滨海区域',
    curfewNote: '浦东机场为 24 小时国际与货运枢纽，深夜及凌晨仍有红眼航班起降',
  },
];

function toMetersOffset(origin: LatLng, p: LatLng): { x: number; y: number } {
  return {
    x: (p.lng - origin.lng) * METERS_PER_DEG_LNG,
    y: (p.lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

function fromMetersOffset(origin: LatLng, x: number, y: number): LatLng {
  return {
    lat: Number((origin.lat + y / METERS_PER_DEG_LAT).toFixed(6)),
    lng: Number((origin.lng + x / METERS_PER_DEG_LNG).toFixed(6)),
  };
}

function evaluateRunway(coord: LatLng, spec: RunwayCorridorSpec): FlightNoiseHit | null {
  const origin = spec.southThreshold;
  const north = toMetersOffset(origin, spec.northThreshold);
  const point = toMetersOffset(origin, coord);

  const len = Math.hypot(north.x, north.y);
  if (len <= 0) return null;

  // Unit vector u from South -> North along runway centerline
  const ux = north.x / len;
  const uy = north.y / len;

  // Signed projection along runway axis from South threshold (0 .. len)
  const proj = point.x * ux + point.y * uy;
  // Perpendicular distance to centerline
  const perp = Math.abs(point.x * -uy + point.y * ux);
  const lateralMeters = Math.max(0, perp - spec.halfWidthMeters);

  let endDistanceMeters: number;
  let direction: FlightNoiseHit['direction'];
  if (proj > len) {
    endDistanceMeters = proj - len;
    direction = '北向航道';
  } else if (proj < 0) {
    endDistanceMeters = -proj;
    direction = '南向航道';
  } else {
    endDistanceMeters = 0;
    direction = '跑道近侧';
  }

  let severity: RiskSeverity | null = null;
  let deduction = 0;

  if (
    (endDistanceMeters <= 5500 && lateralMeters <= 1450) ||
    (endDistanceMeters <= 2200 && lateralMeters <= 2200)
  ) {
    severity = 'high';
    deduction = endDistanceMeters <= 3000 && lateralMeters <= 900 ? 48 : 38;
  } else if (endDistanceMeters <= 9500 && lateralMeters <= 2300) {
    severity = 'medium';
    deduction = 24;
  } else if (endDistanceMeters <= 13500 && lateralMeters <= 3200) {
    severity = 'low';
    deduction = 12;
  }

  if (!severity) return null;

  const endKm = (endDistanceMeters / 1000).toFixed(1);
  const latKm = (lateralMeters / 1000).toFixed(1);
  const tierLabel =
    severity === 'high' ? '重灾区' : severity === 'medium' ? '中度影响区' : '边缘航道区';
  const areaHint =
    direction === '北向航道'
      ? spec.northAreas
      : direction === '南向航道'
        ? spec.southAreas
        : `${spec.northAreas} / ${spec.southAreas}`;

  return {
    airportId: spec.airportId,
    airportName: spec.airportName,
    direction,
    severity,
    endDistanceMeters: Math.round(endDistanceMeters),
    lateralMeters: Math.round(lateralMeters),
    deduction,
    label: `${spec.airportName}·${direction}（飞机噪音${tierLabel}）`,
    advice: `位于${spec.airportName}${direction}（距跑道端头约 ${endKm}km、偏离中轴 ${latKm}km，常见涉及板块：${areaHint}）。${spec.curfewNote}，看房务必关窗实测飞机低空掠过时的低频轰鸣与双层隔音窗效果。`,
  };
}

/**
 * Evaluate whether a GCJ-02 coordinate falls under Shanghai Hongqiao or Pudong airport flight paths.
 * Optional floorTier adjusts perceived acoustic impact (higher unobstructed floors are significantly louder under flight corridors).
 */
export function evaluateFlightNoise(
  coord: LatLng,
  floorTier?: FloorTier,
  buildingType: BuildingType = 'elevator_high_rise'
): FlightNoiseHit | null {
  let worst: FlightNoiseHit | null = null;
  for (const spec of SHANGHAI_RUNWAY_CORRIDORS) {
    const hit = evaluateRunway(coord, spec);
    if (!hit) continue;
    if (!worst || hit.deduction > worst.deduction) {
      worst = hit;
    }
  }
  if (!worst) return null;

  if (!floorTier) {
    return {
      ...worst,
      advice: `${worst.advice} 提示：航道下高楼层(13F+/顶层)因无遮挡比低楼层(1–5F)吵约 5–10 dB，可在详情页切换楼层精准测算。`,
    };
  }

  const meta = getFloorTierMeta(floorTier, buildingType);
  const adjustedDeduction = Math.min(
    72,
    Math.max(8, Math.round(worst.deduction * meta.flightNoiseMultiplier))
  );
  const adjustedSeverity: RiskSeverity =
    adjustedDeduction >= 40 ? 'high' : adjustedDeduction >= 24 ? 'medium' : 'low';

  return {
    ...worst,
    severity: adjustedSeverity,
    deduction: adjustedDeduction,
    label: `${worst.label} · ${meta.shortLabel}`,
    advice: `${worst.advice} 当前按「${meta.shortLabel}」测算（${meta.description}，系数 ${meta.flightNoiseMultiplier}×）。`,
  };
}

function buildCorridorRectangle(
  spec: RunwayCorridorSpec,
  endExtensionMeters: number,
  totalHalfWidthMeters: number
): LatLng[] {
  const origin = spec.southThreshold;
  const north = toMetersOffset(origin, spec.northThreshold);
  const len = Math.hypot(north.x, north.y);
  const ux = north.x / len;
  const uy = north.y / len;
  // Perpendicular vector
  const px = -uy;
  const py = ux;

  const minAlong = -endExtensionMeters;
  const maxAlong = len + endExtensionMeters;

  return [
    fromMetersOffset(origin, minAlong * ux - totalHalfWidthMeters * px, minAlong * uy - totalHalfWidthMeters * py),
    fromMetersOffset(origin, maxAlong * ux - totalHalfWidthMeters * px, maxAlong * uy - totalHalfWidthMeters * py),
    fromMetersOffset(origin, maxAlong * ux + totalHalfWidthMeters * px, maxAlong * uy + totalHalfWidthMeters * py),
    fromMetersOffset(origin, minAlong * ux + totalHalfWidthMeters * px, minAlong * uy + totalHalfWidthMeters * py),
  ];
}

export function getFlightCorridorOverlays(): FlightCorridorOverlay[] {
  return SHANGHAI_RUNWAY_CORRIDORS.map((spec) => {
    const origin = spec.southThreshold;
    const north = toMetersOffset(origin, spec.northThreshold);
    const len = Math.hypot(north.x, north.y);
    const ux = north.x / len;
    const uy = north.y / len;

    return {
      id: spec.id,
      airportName: spec.airportName,
      severePolygon: buildCorridorRectangle(spec, 5500, spec.halfWidthMeters + 1450),
      moderatePolygon: buildCorridorRectangle(spec, 9500, spec.halfWidthMeters + 2300),
      axisLine: [
        fromMetersOffset(origin, -9500 * ux, -9500 * uy),
        fromMetersOffset(origin, (len + 9500) * ux, (len + 9500) * uy),
      ],
    };
  });
}
