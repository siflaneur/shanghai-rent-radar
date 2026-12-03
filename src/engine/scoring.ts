import { evaluateFlightNoise } from './flightCorridors';
import {
  BUILDING_TYPE_META,
  DIMENSION_META,
  FLOORPLAN_CRITERIA,
  PARKING_EASE_META,
  SHANGHAI_COFFEE_TEA_BRANDS,
  SHANGHAI_SUPERMARKET_BRANDS,
  classifyMetroStationNoise,
  getFloorTierMeta,
  isMajorShanghaiMall,
  matchBrandName,
} from './presets';
import {
  DIRECTION_LABELS,
  PEAK_SOURCE_LABELS,
  calculateShanghaiMetroFare,
  estimateMorningPeakDriving,
} from './shanghaiTraffic';
import type {
  BrandPreferences,
  BuildingType,
  CommuteLeg,
  CommuteMode,
  DimensionKey,
  DimensionScore,
  FloorTier,
  FloorplanRating,
  HouseMeta,
  LocationRawData,
  ParkingEase,
  PoiItem,
  RiskFactor,
  RiskSeverity,
  RiskType,
  ScoreGrade,
  ScoreReport,
  SubMetricScore,
  ValueBreakdown,
  WeightConfig,
} from '../types/rental';

export const DEFAULT_TARGET_MONTHLY_BUDGET = 6000;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function roundScore(val: number): number {
  return Math.round(clamp(val, 0, 100));
}

/**
 * Linear distance decay: 100 at <= fullThreshold, 0 at >= zeroThreshold.
 */
export function decayScore(
  distanceMeters: number | null | undefined,
  fullThreshold: number,
  zeroThreshold: number
): number {
  if (distanceMeters == null || !Number.isFinite(distanceMeters) || distanceMeters < 0) {
    return 0;
  }
  if (distanceMeters <= fullThreshold) return 100;
  if (distanceMeters >= zeroThreshold) return 0;
  return ((zeroThreshold - distanceMeters) / (zeroThreshold - fullThreshold)) * 100;
}

/**
 * Piecewise metro walk decay curve tailored to Shanghai rental sensitivity:
 * <= 400m: 100
 * 400 - 800m: 100 -> 72
 * 800 - 1500m: 72 -> 20
 * 1500 - 2500m: 20 -> 0
 */
export function metroWalkDecay(walkMeters: number | null | undefined): number {
  if (walkMeters == null || !Number.isFinite(walkMeters) || walkMeters < 0) {
    return 0;
  }
  if (walkMeters <= 400) return 100;
  if (walkMeters <= 800) {
    return 100 - ((walkMeters - 400) / 400) * 28;
  }
  if (walkMeters <= 1500) {
    return 72 - ((walkMeters - 800) / 700) * 52;
  }
  if (walkMeters <= 2500) {
    return 20 - ((walkMeters - 1500) / 1000) * 20;
  }
  return 0;
}

/**
 * Logarithmic diminishing returns for POI counts.
 */
export function countScore(count: number, targetCount: number): number {
  if (count <= 0 || targetCount <= 0) return 0;
  const raw = (Math.log(1 + count) / Math.log(1 + targetCount)) * 100;
  return clamp(raw, 0, 100);
}

/**
 * Normalize weights to sum to 100.
 */
export function normalizeWeights(weights: WeightConfig): WeightConfig {
  const keys: DimensionKey[] = [
    'commute',
    'living',
    'amenities',
    'parking',
    'noise',
    'floorplan',
  ];
  const sanitized: WeightConfig = {
    commute: Math.max(0, Number(weights.commute) || 0),
    living: Math.max(0, Number(weights.living) || 0),
    amenities: Math.max(0, Number(weights.amenities) || 0),
    parking: Math.max(0, Number(weights.parking) || 0),
    noise: Math.max(0, Number(weights.noise) || 0),
    floorplan: Math.max(0, Number(weights.floorplan) || 0),
  };
  const total = keys.reduce((acc, k) => acc + sanitized[k], 0);
  if (total <= 0) {
    return {
      commute: 18,
      living: 18,
      amenities: 16,
      parking: 16,
      noise: 16,
      floorplan: 16,
    };
  }
  const result = { ...sanitized };
  let running = 0;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (i === keys.length - 1) {
      result[k] = Number((100 - running).toFixed(2));
    } else {
      result[k] = Number(((sanitized[k] / total) * 100).toFixed(2));
      running += result[k];
    }
  }
  return result;
}

/**
 * Normalize metro station name by stripping parenthetical tags and exit suffixes
 * (e.g. "石龙路地铁站西北入口" / "西南出口" / "东北出口" -> "石龙路", "静安寺地铁站1号口" -> "静安寺").
 */
export function normalizeMetroStationName(name: string): string {
  let s = name.replace(/\(.*?\)|（.*?）/g, '').trim();
  for (let i = 0; i < 3; i++) {
    const next = s
      .replace(/(\d+|[A-Za-z]+)号?(出入口|出口|入口|进站口|出站口|口)$/g, '')
      .replace(/([东南西北]{1,2}|主|侧)?(出入口|出口|入口|进站口|出站口|通道|无障碍电梯|电梯|广场|口)$/g, '')
      .replace(/(地铁站|轨道交通站|轻轨站|地铁|站)$/g, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

/**
 * Extract unique metro line tokens from AMap linesText / POI address / name.
 */
export function extractUniqueMetroLines(metros: PoiItem[], maxDistanceMeters = 1000): string[] {
  const lineSet = new Set<string>();
  const lineRegex = /(\d+号线|磁悬浮|磁浮线|浦江线|市域机场线|金山铁路)/g;
  for (const m of metros) {
    if (m.distance > maxDistanceMeters) continue;
    const text = `${m.linesText ?? ''} ${m.address ?? ''} ${m.name}`;
    const matches = text.match(lineRegex);
    if (matches) {
      for (const token of matches) {
        lineSet.add(token);
      }
    } else if (m.distance <= maxDistanceMeters) {
      // Fallback: count distinct station if no explicit line tag returned
      lineSet.add(`站点:${normalizeMetroStationName(m.name)}`);
    }
  }
  return Array.from(lineSet);
}

function nearestDistance(items: PoiItem[]): number | null {
  if (!items.length) return null;
  return items.reduce((min, item) => (item.distance < min ? item.distance : min), items[0].distance);
}

function durationScore(minutes: number): number {
  if (minutes <= 30) return 100;
  if (minutes <= 60) {
    return 100 - ((minutes - 30) / 30) * 50;
  }
  if (minutes <= 90) {
    return 50 - ((minutes - 60) / 30) * 50;
  }
  return 0;
}

function morningPeakDurationScore(peakMinutes: number): number {
  if (peakMinutes <= 25) return 100;
  if (peakMinutes <= 45) {
    return 100 - ((peakMinutes - 25) / 20) * 35;
  }
  if (peakMinutes <= 70) {
    return 65 - ((peakMinutes - 45) / 25) * 45;
  }
  if (peakMinutes <= 95) {
    return 20 - ((peakMinutes - 70) / 25) * 20;
  }
  return 0;
}

function congestionAvoidanceScore(congestedCount: number): number {
  if (congestedCount <= 0) return 100;
  if (congestedCount === 1) return 70;
  if (congestedCount === 2) return 45;
  return 20;
}

function accessWalkBikeScore(walkMeters: number): number {
  if (walkMeters <= 500) return 100;
  if (walkMeters <= 1000) return 100 - ((walkMeters - 500) / 500) * 25;
  if (walkMeters <= 1800) return 75 - ((walkMeters - 1000) / 800) * 30;
  if (walkMeters <= 3000) return 45 - ((walkMeters - 1800) / 1200) * 30;
  return Math.max(0, 15 - ((walkMeters - 3000) / 200));
}

function transitFareScore(fareYuan: number): number {
  if (fareYuan <= 3) return 100;
  if (fareYuan <= 4) return 88;
  if (fareYuan <= 5) return 75;
  if (fareYuan <= 6) return 62;
  if (fareYuan <= 7) return 48;
  if (fareYuan <= 8) return 35;
  return Math.max(10, 35 - (fareYuan - 8) * 10);
}

export function formatDistanceKm(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '-';
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${Math.round(meters)}m`;
}

function transferScore(transfers: number): number {
  if (transfers <= 0) return 100;
  if (transfers === 1) return 78;
  if (transfers === 2) return 50;
  return 20;
}

export function scoreTransitLeg(t: {
  durationMinutes: number;
  walkingMeters: number;
  transfers: number;
  fareYuan: number;
}): number {
  const durS = durationScore(t.durationMinutes);
  const accessS = accessWalkBikeScore(t.walkingMeters);
  const transS = transferScore(t.transfers);
  const fareS = transitFareScore(t.fareYuan);
  return durS * 0.4 + accessS * 0.25 + transS * 0.2 + fareS * 0.15;
}

export function scoreDrivingLeg(d: {
  morningPeakMinutes: number;
  congestedCount: number;
}): number {
  const peakS = morningPeakDurationScore(d.morningPeakMinutes);
  const congS = congestionAvoidanceScore(d.congestedCount);
  return peakS * 0.65 + congS * 0.35;
}

export function resolveCommuteLeg(
  leg: CommuteLeg,
  workplaceModeMap?: Record<string, CommuteMode>
): CommuteLeg {
  const mode: CommuteMode = workplaceModeMap?.[leg.workplaceId] ?? leg.mode ?? 'transit';

  const rawT = leg.transit;
  const resolvedTransit = rawT
    ? {
        ...rawT,
        fareYuan: rawT.fareYuan ?? calculateShanghaiMetroFare(rawT.distanceMeters),
        bikeMinutes:
          rawT.bikeMinutes ??
          (rawT.walkingMeters >= 600
            ? Math.max(2, Math.round(rawT.walkingMeters / 220))
            : undefined),
      }
    : mode === 'transit'
      ? {
          distanceMeters: leg.distanceMeters ?? 0,
          durationMinutes: leg.durationMinutes,
          walkingMeters: leg.walkingMeters,
          transfers: leg.transfers,
          fareYuan: calculateShanghaiMetroFare(leg.distanceMeters ?? 0),
          bikeMinutes:
            leg.walkingMeters >= 600
              ? Math.max(2, Math.round(leg.walkingMeters / 220))
              : undefined,
        }
      : undefined;

  const rawD = leg.driving;
  const resolvedDriving = rawD
    ? (() => {
        if (rawD.morningPeakMinutes != null && rawD.freeFlowMinutes != null) {
          return {
            ...rawD,
            congestedRoads: rawD.congestedRoads ?? [],
          };
        }
        const est = estimateMorningPeakDriving(
          rawD.distanceMeters,
          rawD.durationMinutes,
          rawD.congestedRoads ?? []
        );
        return {
          ...rawD,
          freeFlowMinutes: est.freeFlowMinutes,
          morningPeakMinutes: est.morningPeakMinutes,
          peakMultiplier: est.peakMultiplier,
          congestedRoads: est.congestedRoads,
          congestedSharePct: est.congestedSharePct,
          directionType: est.directionType,
          peakSource: est.peakSource,
        };
      })()
    : undefined;

  if (mode === 'driving' && resolvedDriving) {
    const peakMin = resolvedDriving.morningPeakMinutes ?? resolvedDriving.durationMinutes;
    const congCount = resolvedDriving.congestedRoads?.length ?? 0;
    const depTag = resolvedDriving.departureTime ? `${resolvedDriving.departureTime}早高峰` : '早高峰';
    const srcTag = resolvedDriving.peakSource
      ? PEAK_SOURCE_LABELS[resolvedDriving.peakSource]
      : '';
    const metaTag = srcTag ? `·${srcTag}` : '';
    const transitPart = resolvedTransit
      ? `（公交 ${formatDistanceKm(resolvedTransit.distanceMeters)}/${resolvedTransit.durationMinutes}分）`
      : '';
    return {
      ...leg,
      mode: 'driving',
      distanceMeters: resolvedDriving.distanceMeters,
      durationMinutes: peakMin,
      walkingMeters: 0,
      transfers: 0,
      transit: resolvedTransit,
      driving: resolvedDriving,
      summary: `自驾 ${formatDistanceKm(resolvedDriving.distanceMeters)} · ${depTag}约 ${peakMin} 分钟(畅通${resolvedDriving.freeFlowMinutes}分${metaTag})${congCount > 0 ? ` · 经${resolvedDriving.congestedRoads!.slice(0, 2).join('/')}` : ''}${transitPart}`,
    };
  }

  const t = resolvedTransit!;
  const transitDep = t.departureTime ? `(${t.departureTime}班次)` : '';
  const drivingPart = resolvedDriving
    ? `（自驾 ${formatDistanceKm(resolvedDriving.distanceMeters)}/早高峰${resolvedDriving.morningPeakMinutes}分）`
    : '';
  return {
    ...leg,
    mode: 'transit',
    distanceMeters: t.distanceMeters,
    durationMinutes: t.durationMinutes,
    walkingMeters: t.walkingMeters,
    transfers: t.transfers,
    transit: resolvedTransit,
    driving: resolvedDriving,
    summary: `公交 ${t.distanceMeters > 0 ? `${formatDistanceKm(t.distanceMeters)} · ` : ''}约 ${t.durationMinutes} 分钟${transitDep} · 换乘 ${t.transfers} 次 · 票价 ¥${t.fareYuan} · 步行 ${t.walkingMeters}m${drivingPart}`,
  };
}

export function scoreCommute(
  raw: LocationRawData,
  workplaceModeMap?: Record<string, CommuteMode>,
  commuteWeightPct?: number
): DimensionScore {
  const metros = [...raw.pois.metro].sort((a, b) => a.distance - b.distance);
  const nearestMetro = metros[0] ?? null;
  const walkMeters =
    raw.nearestMetroWalkMeters ??
    (nearestMetro ? Math.round(nearestMetro.distance * 1.25) : null);

  const walkScore = metroWalkDecay(walkMeters);
  const lines1km = extractUniqueMetroLines(metros, 1000);
  const lineCountScore =
    lines1km.length >= 3
      ? 100
      : lines1km.length === 2
        ? 82
        : lines1km.length === 1
          ? 58
          : metros.some((m) => m.distance <= 1500)
            ? 35
            : 0;

  const resolvedLegs = raw.commuteLegs.map((leg) =>
    resolveCommuteLeg(leg, workplaceModeMap)
  );

  let totalScore: number;
  let summary: string;
  const subMetrics: SubMetricScore[] = [];

  if (resolvedLegs.length === 0) {
    subMetrics.push(
      {
        label: '最近地铁站步行',
        score: roundScore(walkScore),
        detail: nearestMetro
          ? `${nearestMetro.name} · 约 ${walkMeters}m`
          : '1.5km 内暂无地铁站',
      },
      {
        label: '1km 地铁线路覆盖',
        score: roundScore(lineCountScore),
        detail:
          lines1km.length > 0
            ? `${lines1km.length} 条线 (${lines1km.slice(0, 4).join('、')})`
            : '1km 内暂无多线换乘',
      }
    );
    totalScore = walkScore * 0.65 + lineCountScore * 0.35;
    summary = nearestMetro
      ? `距最近地铁 ${nearestMetro.name} 步行约 ${walkMeters}m，1km 内覆盖 ${lines1km.length} 条线路`
      : '1.5km 内未检索到地铁站，主要依赖地面公交或自驾';
  } else {
    const legScores = resolvedLegs.map((leg) => {
      if (leg.mode === 'driving' && leg.driving) {
        return scoreDrivingLeg({
          morningPeakMinutes: leg.driving.morningPeakMinutes ?? leg.durationMinutes,
          congestedCount: leg.driving.congestedRoads?.length ?? 0,
        });
      }
      const fare = leg.transit?.fareYuan ?? calculateShanghaiMetroFare(leg.distanceMeters);
      return scoreTransitLeg({
        durationMinutes: leg.durationMinutes,
        walkingMeters: leg.walkingMeters,
        transfers: leg.transfers,
        fareYuan: fare,
      });
    });

    // Equal-split sum: 1 person => 100% of commute; 2 people => 50% + 50% summed
    totalScore = legScores.reduce((a, b) => a + b, 0) / legScores.length;

    if (resolvedLegs.length === 2) {
      const halfShare =
        commuteWeightPct != null ? `占总分 ${(commuteWeightPct / 2).toFixed(1)}%` : '占通勤 50%';
      resolvedLegs.forEach((leg, idx) => {
        const modeTag = leg.mode === 'driving' ? '自驾' : '公交';
        const srcTag =
          leg.mode === 'driving' && leg.driving?.peakSource
            ? `${PEAK_SOURCE_LABELS[leg.driving.peakSource]}·`
            : '';
        const depPrefix =
          leg.mode === 'driving'
            ? leg.driving?.departureTime
              ? `${leg.driving.departureTime}·`
              : ''
            : leg.transit?.departureTime
              ? `${leg.transit.departureTime}·`
              : '';
        const detail =
          leg.mode === 'driving' && leg.driving
            ? `${depPrefix}早高峰约${leg.driving.morningPeakMinutes}分(${srcTag}畅通${leg.driving.freeFlowMinutes}分)·${leg.driving.congestedRoads?.length ? `经${leg.driving.congestedRoads.slice(0, 2).join('/')}` : '无核心拥堵'}`
            : `${depPrefix}${leg.durationMinutes}分·${leg.transfers}换乘·¥${leg.transit?.fareYuan ?? 3}·步${leg.walkingMeters}m`;
        subMetrics.push({
          label: `${leg.workplaceLabel} [${modeTag} · ${halfShare}]`,
          score: roundScore(legScores[idx]),
          detail,
        });
      });
    } else {
      const leg = resolvedLegs[0];
      if (leg.mode === 'driving' && leg.driving) {
        const d = leg.driving;
        const peakMin = d.morningPeakMinutes ?? d.durationMinutes;
        const congCount = d.congestedRoads?.length ?? 0;
        const depTime = d.departureTime ?? '08:30';
        const srcLabel = d.peakSource ? PEAK_SOURCE_LABELS[d.peakSource] : '分段估算';
        const dirLabel = d.directionType ? DIRECTION_LABELS[d.directionType] : '';
        const sharePart =
          d.congestedSharePct != null && d.congestedSharePct > 0
            ? ` · 拥堵段占里程 ${d.congestedSharePct}%`
            : '';
        subMetrics.push(
          {
            label: '自驾早高峰预估时长 (65%)',
            score: roundScore(morningPeakDurationScore(peakMin)),
            detail: `约 ${peakMin} 分钟（${depTime}出发 · 畅通 ${d.freeFlowMinutes} 分钟 · ×${(d.peakMultiplier ?? 1).toFixed(2)} · ${srcLabel}）`,
          },
          {
            label: '早高峰拥堵路段规避 (35%)',
            score: roundScore(congestionAvoidanceScore(congCount)),
            detail:
              congCount > 0
                ? `${dirLabel ? `${dirLabel} · ` : ''}途经 ${congCount} 处拥堵带：${d.congestedRoads!.join('、')}${sharePart}`
                : `${dirLabel ? `${dirLabel} · ` : ''}未途经主要拥堵高架/跨江隧道`,
          }
        );
      } else {
        const fare = leg.transit?.fareYuan ?? calculateShanghaiMetroFare(leg.distanceMeters);
        const bikeHint = leg.transit?.bikeMinutes ? ` / 骑行约${leg.transit.bikeMinutes}分` : '';
        const transitDepHint = leg.transit?.departureTime ? `${leg.transit.departureTime}班次 · ` : '';
        subMetrics.push(
          {
            label: '公共交通乘坐时长 (40%)',
            score: roundScore(durationScore(leg.durationMinutes)),
            detail: `${transitDepHint}约 ${leg.durationMinutes} 分钟（${formatDistanceKm(leg.distanceMeters)}）`,
          },
          {
            label: '步行 / 骑行接驳距离 (25%)',
            score: roundScore(accessWalkBikeScore(leg.walkingMeters)),
            detail: `步行 ${leg.walkingMeters}m${bikeHint}`,
          },
          {
            label: '换乘次数 (20%)',
            score: roundScore(transferScore(leg.transfers)),
            detail: `换乘 ${leg.transfers} 次`,
          },
          {
            label: '地铁/公交票价 (15%)',
            score: roundScore(transitFareScore(fare)),
            detail: `单程约 ¥${fare}`,
          }
        );
      }
    }

    const legText = resolvedLegs
      .map((l) => {
        const modeTag = l.mode === 'driving' ? '自驾早高峰' : '公交';
        const distPart = l.distanceMeters > 0 ? `${formatDistanceKm(l.distanceMeters)}/` : '';
        return `${l.workplaceLabel}[${modeTag}] ${distPart}${l.durationMinutes}分钟`;
      })
      .join('；');

    summary = `${legText}；最近地铁 ${nearestMetro ? `${nearestMetro.name}(${walkMeters}m)` : '无'}`;
  }

  return {
    key: 'commute',
    label: DIMENSION_META.commute.label,
    score: roundScore(totalScore),
    summary,
    subMetrics,
    matchedPois: metros.slice(0, 8),
  };
}

function mallDistanceScore(distanceMeters: number): number {
  if (distanceMeters <= 1000) return 100;
  if (distanceMeters <= 2000) {
    return 100 - ((distanceMeters - 1000) / 1000) * 15; // 步行 25min 内：100 -> 85
  }
  if (distanceMeters <= 3500) {
    return 85 - ((distanceMeters - 2000) / 1500) * 15; // 开车 10min 内：85 -> 70
  }
  if (distanceMeters <= 5000) {
    return 70 - ((distanceMeters - 3500) / 1500) * 55; // 3.5~5km 快速衰减：70 -> 15
  }
  return 0;
}

export function scoreLiving(
  raw: LocationRawData,
  brandPrefs?: BrandPreferences
): DimensionScore {
  // 1. 周边商场 (30%): 区分大型商业综合体(1.0x) vs 小型社区商业体(0.78x) + 步行25min/开车10min距离分级
  const malls5000 = [...(raw.pois.mall ?? [])]
    .filter((p) => p.distance <= 5000)
    .sort((a, b) => a.distance - b.distance);
  const malls3500 = malls5000.filter((p) => p.distance <= 3500);
  const majorMalls3500 = malls3500.filter((m) => isMajorShanghaiMall(m.name));

  let bestMallItem: PoiItem | null = null;
  let bestMallEffective = 0;
  for (const m of malls5000) {
    const qualityFactor = isMajorShanghaiMall(m.name) ? 1.0 : 0.78;
    const eff = mallDistanceScore(m.distance) * qualityFactor;
    if (eff > bestMallEffective) {
      bestMallEffective = eff;
      bestMallItem = m;
    }
  }
  const majorBonus = majorMalls3500.length >= 2 ? 5 : 0;
  const mallScore = malls5000.length === 0 ? 0 : clamp(bestMallEffective + majorBonus, 0, 100);
  const nearestMall = malls5000[0] ?? null;

  // 2. 1km 品牌商超 + 500m 菜场水果 (25%): 70% 品牌零售 + 30% 500m 菜场/水果
  const freshAll = [...(raw.pois.fresh_market ?? [])].sort((a, b) => a.distance - b.distance);
  const fresh500 = freshAll.filter((p) => p.distance <= 500);
  const fresh1000 = freshAll.filter((p) => p.distance <= 1000);
  const fresh2000 = freshAll.filter((p) => p.distance <= 2000);

  const customMarketBrands = brandPrefs?.customSupermarketBrands ?? [];
  const brandMarkets1km = fresh1000.filter(
    (p) => matchBrandName(p.name, SHANGHAI_SUPERMARKET_BRANDS, customMarketBrands) !== null
  );
  const brandMarkets2km = fresh2000.filter(
    (p) => matchBrandName(p.name, SHANGHAI_SUPERMARKET_BRANDS, customMarketBrands) !== null
  );
  const matchedMarketBrandNames = Array.from(
    new Set(
      brandMarkets1km
        .map((p) => matchBrandName(p.name, SHANGHAI_SUPERMARKET_BRANDS, customMarketBrands))
        .filter((x): x is string => Boolean(x))
    )
  );

  let brandMarketScore = 0;
  if (brandMarkets1km.length > 0) {
    brandMarketScore = clamp(
      decayScore(nearestDistance(brandMarkets1km), 300, 1000) * 0.65 +
        countScore(brandMarkets1km.length, 2) * 0.35,
      0,
      100
    );
  } else if (brandMarkets2km.length > 0) {
    brandMarketScore = clamp(
      decayScore(nearestDistance(brandMarkets2km), 1000, 2000) * 0.45 +
        countScore(brandMarkets2km.length, 2) * 0.2,
      0,
      65
    );
  } else if (fresh1000.length > 0) {
    // 无大型品牌商超时，普通超市/菜场提供基础兜底
    brandMarketScore = clamp(countScore(fresh1000.length, 3) * 0.35, 0, 35);
  }

  const produceScore =
    fresh500.length > 0
      ? countScore(fresh500.length, 3)
      : countScore(fresh1000.length, 3) * 0.55;
  const supermarketTotal = brandMarketScore * 0.7 + produceScore * 0.3;

  // 3. 500m 咖啡奶茶品牌 (15%)
  const cafesAll = [...(raw.pois.cafe ?? [])].sort((a, b) => a.distance - b.distance);
  const cafes500 = cafesAll.filter((p) => p.distance <= 500);
  const cafes1000 = cafesAll.filter((p) => p.distance <= 1000);
  const customCoffeeBrands = brandPrefs?.customCoffeeBrands ?? [];
  const brandCafes500 = cafes500.filter(
    (p) => matchBrandName(p.name, SHANGHAI_COFFEE_TEA_BRANDS, customCoffeeBrands) !== null
  );
  const matchedCoffeeNames = Array.from(
    new Set(
      brandCafes500
        .map((p) => matchBrandName(p.name, SHANGHAI_COFFEE_TEA_BRANDS, customCoffeeBrands))
        .filter((x): x is string => Boolean(x))
    )
  );

  let coffeeScore = 0;
  if (brandCafes500.length > 0) {
    coffeeScore = clamp(
      countScore(matchedCoffeeNames.length, 3) * 0.55 +
        countScore(brandCafes500.length, 4) * 0.25 +
        decayScore(nearestDistance(brandCafes500), 150, 500) * 0.2,
      0,
      100
    );
  } else if (cafes500.length > 0) {
    coffeeScore = clamp(countScore(cafes500.length, 3) * 0.65, 0, 65);
  } else if (cafes1000.length > 0) {
    coffeeScore = clamp(countScore(cafes1000.length, 4) * 0.35, 0, 35);
  }

  // 4. 500m 便利店 & 日常餐饮 (20%)
  const conv500 = (raw.pois.convenience ?? []).filter((p) => p.distance <= 500);
  const rest500 = (raw.pois.restaurant ?? []).filter((p) => p.distance <= 500);
  const convScore = countScore(conv500.length, 4);
  const restScore = countScore(rest500.length, 20);
  const dailyScore = convScore * 0.45 + restScore * 0.55;

  // 5. 1.5km 健身运动 & 电影院 (10%)
  const gyms1500 = (raw.pois.gym ?? []).filter((p) => p.distance <= 1500);
  const cinemas1500 = (raw.pois.cinema ?? []).filter((p) => p.distance <= 1500);
  const gymScore = countScore(gyms1500.length, 4);
  const cinemaScore = countScore(cinemas1500.length, 2);
  const recreationScore = gymScore * 0.6 + cinemaScore * 0.4;

  const total =
    mallScore * 0.3 +
    supermarketTotal * 0.25 +
    coffeeScore * 0.15 +
    dailyScore * 0.2 +
    recreationScore * 0.1;

  const bestMallDist = bestMallItem ? Math.round(bestMallItem.distance) : null;
  const mallModeHint =
    bestMallDist == null
      ? '3.5km 内暂无商场'
      : bestMallDist <= 1000
        ? `步行约${Math.max(1, Math.round(bestMallDist / 75))}分直达`
        : bestMallDist <= 2000
          ? `步行≤25分 (${bestMallDist}m)`
          : bestMallDist <= 3500
            ? `开车≤10分 (${formatDistanceKm(bestMallDist)})`
            : `较远 (${formatDistanceKm(bestMallDist)})`;

  const subMetrics: SubMetricScore[] = [
    {
      label: '周边商场 (30%)',
      score: roundScore(mallScore),
      detail: bestMallItem
        ? `${bestMallItem.name} ${mallModeHint}（3.5km内大型${majorMalls3500.length}个/共${malls3500.length}个）`
        : '3.5km 内暂无商场',
    },
    {
      label: '1km 品牌商超 & 生鲜 (25%)',
      score: roundScore(supermarketTotal),
      detail: matchedMarketBrandNames.length
        ? `1km 含 ${matchedMarketBrandNames.slice(0, 3).join('/')} · 500m菜场水果 ${fresh500.length} 家`
        : brandMarkets2km.length
          ? `1~2km 有品牌商超 ${brandMarkets2km.length} 家 · 500m生鲜 ${fresh500.length} 家`
          : `1km 暂无盒马/奥乐齐等品牌商超 · 500m生鲜 ${fresh500.length} 家`,
    },
    {
      label: '500m 咖啡奶茶品牌 (15%)',
      score: roundScore(coffeeScore),
      detail: matchedCoffeeNames.length
        ? `500m 内 ${matchedCoffeeNames.slice(0, 3).join('/')} 等 ${brandCafes500.length} 家`
        : cafes500.length
          ? `500m 内独立咖啡 ${cafes500.length} 家（无常见连锁）`
          : `500m 内暂无咖啡奶茶（1km 内 ${cafes1000.length} 家）`,
    },
    {
      label: '500m 便利店 & 餐饮 (20%)',
      score: roundScore(dailyScore),
      detail: `便利店 ${conv500.length} 家 · 餐饮 ${rest500.length} 家`,
    },
    {
      label: '1.5km 健身 & 影院 (10%)',
      score: roundScore(recreationScore),
      detail: `健身 ${gyms1500.length} 家 · 影院 ${cinemas1500.length} 家`,
    },
  ];

  const matchedPois = [
    ...malls3500.slice(0, 3),
    ...fresh1000.slice(0, 3),
    ...cafes500.slice(0, 3),
    ...conv500.slice(0, 2),
    ...gyms1500.slice(0, 2),
  ];

  return {
    key: 'living',
    label: DIMENSION_META.living.label,
    score: roundScore(total),
    summary: `商场(${nearestMall ? `${nearestMall.name}/${mallModeHint}` : '无'})；1km品牌商超${brandMarkets1km.length}家；500m咖啡奶茶${brandCafes500.length}家、便利店${conv500.length}家`,
    subMetrics,
    matchedPois,
  };
}

export function scoreAmenities(raw: LocationRawData): DimensionScore {
  // 1. Medical (50%): 3km tier-3 (60%) + 1.5km community/tier-2 (40%) — 药店外卖覆盖已移出打分
  const comm1500 = raw.pois.community_hospital.filter((p) => p.distance <= 1500);
  const tier3_3000 = raw.pois.tier3_hospital.filter((p) => p.distance <= 3000);

  const nearestComm = nearestDistance(comm1500);
  const commScore =
    comm1500.length === 0
      ? 0
      : decayScore(nearestComm, 400, 1500) * 0.65 + countScore(comm1500.length, 2) * 0.35;

  const nearestTier3 = nearestDistance(tier3_3000);
  const tier3Score =
    tier3_3000.length === 0
      ? 0
      : decayScore(nearestTier3, 1000, 3200) * 0.7 + countScore(tier3_3000.length, 2) * 0.3;

  const medicalTotal = tier3Score * 0.6 + commScore * 0.4;

  // 2. Green & Parks (50%): 1km pocket/community parks (55%) + 2km major parks/riverside (45%)
  const parks1km = raw.pois.park.filter((p) => p.distance <= 1000);
  const major2km = raw.pois.major_park.filter((p) => p.distance <= 2000);

  const p1Score =
    parks1km.length === 0
      ? 0
      : decayScore(nearestDistance(parks1km), 300, 1000) * 0.65 + countScore(parks1km.length, 3) * 0.35;

  const majorCandidates = major2km.length > 0 ? major2km : raw.pois.park.filter((p) => p.distance <= 2000);
  const m2Score =
    majorCandidates.length === 0
      ? 0
      : (major2km.length > 0 ? 1 : 0.65) *
        (decayScore(nearestDistance(majorCandidates), 600, 2000) * 0.7 +
          countScore(majorCandidates.length, 2) * 0.3);

  const greenTotal = p1Score * 0.55 + m2Score * 0.45;

  const total = medicalTotal * 0.5 + greenTotal * 0.5;

  const subMetrics: SubMetricScore[] = [
    {
      label: '3km 三甲医院 (医疗 60%)',
      score: roundScore(tier3Score),
      detail: tier3_3000.length
        ? `${tier3_3000.length} 家（最近 ${Math.round(nearestTier3 ?? 0)}m）`
        : '3km 内暂无三甲医院',
    },
    {
      label: '1.5km 社区 / 二级医院 (医疗 40%)',
      score: roundScore(commScore),
      detail: comm1500.length
        ? `${comm1500.length} 家（最近 ${Math.round(nearestComm ?? 0)}m）`
        : '1.5km 内暂无社区/二级医院',
    },
    {
      label: '1km 社区/口袋公园',
      score: roundScore(p1Score),
      detail: parks1km.length
        ? `${parks1km.length} 处（最近 ${Math.round(nearestDistance(parks1km) ?? 0)}m）`
        : '1km 内暂无公园',
    },
    {
      label: '2km 大型公园 / 滨江绿道',
      score: roundScore(m2Score),
      detail: major2km.length
        ? `${major2km.length} 处（最近 ${Math.round(nearestDistance(major2km) ?? 0)}m）`
        : '2km 内暂无大型公园/绿道',
    },
  ];

  return {
    key: 'amenities',
    label: DIMENSION_META.amenities.label,
    score: roundScore(total),
    summary: `医疗 ${roundScore(medicalTotal)}分（三甲${tier3_3000.length}·社区/二级${comm1500.length}）；绿地 ${roundScore(greenTotal)}分（1km公园${parks1km.length}·大型绿地${major2km.length}）`,
    subMetrics,
    matchedPois: [
      ...tier3_3000.slice(0, 2),
      ...comm1500.slice(0, 2),
      ...major2km.slice(0, 2),
      ...parks1km.slice(0, 3),
    ],
  };
}

export function scoreFloorplan(
  rating?: FloorplanRating,
  options?: {
    floorTier?: FloorTier;
    buildingType?: BuildingType;
    underFlightCorridor?: boolean;
  }
): DimensionScore {
  if (
    rating?.manualScore != null &&
    Number.isFinite(rating.manualScore) &&
    rating.manualScore >= 0
  ) {
    const score = roundScore(rating.manualScore);
    return {
      key: 'floorplan',
      label: DIMENSION_META.floorplan.label,
      score,
      summary: `已手动直接评定户型分 ${score} 分`,
      subMetrics: [
        {
          label: '手动户型评分',
          score,
          detail: '手动覆盖',
        },
      ],
      matchedPois: [],
    };
  }

  const buildingType: BuildingType = options?.buildingType ?? 'elevator_high_rise';
  const applyNormalFloor = Boolean(options?.floorTier && !options?.underFlightCorridor);
  const floorMeta = applyNormalFloor
    ? getFloorTierMeta(options!.floorTier!, buildingType)
    : null;
  const floorDelta = floorMeta ? floorMeta.normalScoreDelta : 0;
  const bldTag = buildingType === 'low_rise_walkup' ? BUILDING_TYPE_META.low_rise_walkup.shortLabel : '非航道常规';
  const floorSubMetric: SubMetricScore | null = floorMeta
    ? {
        label: `楼层属性 (${bldTag})`,
        score: floorMeta.normalBarScore,
        detail: `${floorMeta.shortLabel}（${floorDelta > 0 ? `+${floorDelta}` : floorDelta}分：${floorMeta.normalDescription}）`,
      }
    : null;

  const hasAnyCriterion = Boolean(
    rating?.orientation ||
      rating?.layoutQuality ||
      rating?.elevatorFloor ||
      rating?.decoration ||
      rating?.spaceComfort
  );

  if (!hasAnyCriterion) {
    const baseline = roundScore(clamp(70 + floorDelta, 0, 100));
    const subMetrics: SubMetricScore[] = [
      ...(floorSubMetric ? [floorSubMetric] : []),
      { label: '采光朝向', score: 70, detail: '待评定（默认基准）' },
      { label: '户型格局', score: 70, detail: '待评定（默认基准）' },
      { label: '电梯楼层', score: 70, detail: '待评定（默认基准）' },
      { label: '装修家电', score: 70, detail: '待评定（默认基准）' },
      { label: '空间阳台', score: 70, detail: '待评定（默认基准）' },
    ];
    return {
      key: 'floorplan',
      label: DIMENSION_META.floorplan.label,
      score: baseline,
      summary: floorMeta
        ? `常规楼层「${floorMeta.shortLabel}」(${floorDelta > 0 ? `+${floorDelta}` : floorDelta}分：${floorMeta.normalDescription})；其余户型项按默认基准 70 分估算`
        : '待看房评定（默认基准 70 分；点击「收藏/评定户型」可按采光/格局/电梯/装修精准打分）',
      subMetrics,
      matchedPois: [],
    };
  }

  const resolveCriterion = <K extends keyof typeof FLOORPLAN_CRITERIA>(
    key: K,
    selectedVal?: string
  ): { pts: number; sub: SubMetricScore; tag?: string } => {
    const spec = FLOORPLAN_CRITERIA[key];
    const match = selectedVal
      ? spec.options.find((o) => o.value === selectedVal)
      : undefined;
    const pts = match ? match.score : spec.defaultScore;
    return {
      pts,
      tag: match?.shortLabel,
      sub: {
        label: spec.label,
        score: roundScore((pts / spec.maxScore) * 100),
        detail: match ? `${match.shortLabel} (${pts}/${spec.maxScore})` : `未填·基准(${pts}/${spec.maxScore})`,
      },
    };
  };

  const parts = [
    resolveCriterion('orientation', rating?.orientation),
    resolveCriterion('layoutQuality', rating?.layoutQuality),
    resolveCriterion('elevatorFloor', rating?.elevatorFloor),
    resolveCriterion('decoration', rating?.decoration),
    resolveCriterion('spaceComfort', rating?.spaceComfort),
  ];

  const criteriaTotal = parts.reduce((acc, p) => acc + p.pts, 0);
  const total = roundScore(clamp(criteriaTotal + floorDelta, 0, 100));
  const tags = parts.map((p) => p.tag).filter((t): t is string => Boolean(t));
  if (floorMeta) {
    tags.push(`${floorMeta.shortLabel}(${floorDelta > 0 ? `+${floorDelta}` : floorDelta}分)`);
  }

  return {
    key: 'floorplan',
    label: DIMENSION_META.floorplan.label,
    score: total,
    summary: `户型评定 ${total} 分：${tags.join(' · ')}`,
    subMetrics: [...parts.map((p) => p.sub), ...(floorSubMetric ? [floorSubMetric] : [])],
    matchedPois: [],
  };
}

export function scoreParking(
  raw: LocationRawData,
  parkingEase?: ParkingEase
): DimensionScore {
  const allParking = [...(raw.pois.parking ?? [])].sort((a, b) => a.distance - b.distance);
  const near300 = allParking.filter((p) => p.distance <= 300);
  const near500 = allParking.filter((p) => p.distance <= 500);
  const refList = near300.length > 0 ? near300 : near500;
  const hasUnderground = refList.some((p) => /地下|车库|泊车|充电/.test(p.name));

  const poiBaseline =
    refList.length === 0
      ? 35
      : clamp(
          countScore(near300.length, 4) * 0.65 +
            decayScore(nearestDistance(refList), 80, 350) * 0.35 +
            (hasUnderground ? 10 : 0),
          0,
          100
        );

  const allEv = [...(raw.pois.ev_charging ?? [])].sort((a, b) => a.distance - b.distance);
  const ev1000 = allEv.filter((p) => p.distance <= 1000);
  const fastEv1000 = ev1000.filter((p) =>
    /快充|超充|超级充电|特来电|星星充电|蔚来|特斯拉|极氪|开迈斯|国家电网/.test(p.name)
  );
  const evScore =
    ev1000.length === 0
      ? 0
      : clamp(
          decayScore(nearestDistance(ev1000), 250, 1000) * 0.55 +
            countScore(ev1000.length, 4) * 0.35 +
            (fastEv1000.length > 0 ? 10 : 0),
          0,
          100
        );

  const subMetrics: SubMetricScore[] = [
    {
      label: '周边 300m 停车/车库',
      score: roundScore(poiBaseline),
      detail: near300.length
        ? `${near300.length} 处（最近 ${Math.round(nearestDistance(near300) ?? 0)}m${hasUnderground ? '·含地下车库' : ''}）`
        : near500.length
          ? `300m内暂无，500m内 ${near500.length} 处`
          : '300m 内未查到公共停车场',
    },
    {
      label: '1km 新能源充电站 / 快充',
      score: roundScore(evScore),
      detail: ev1000.length
        ? `${ev1000.length} 处（最近 ${Math.round(nearestDistance(ev1000) ?? 0)}m${fastEv1000.length ? `·含快充${fastEv1000.length}` : ''}）`
        : '1km 内未查到公共充电站',
    },
  ];

  let totalScore: number;
  let summary: string;

  if (parkingEase) {
    const manualMeta = PARKING_EASE_META[parkingEase];
    totalScore = manualMeta.score * 0.75 + poiBaseline * 0.13 + evScore * 0.12;
    subMetrics.unshift({
      label: '小区实际车位情况(手动)',
      score: manualMeta.score,
      detail: manualMeta.shortLabel,
    });
    summary = `小区停车「${manualMeta.shortLabel}」，周边 300m 停车场 ${near300.length} 处 · 1km 充电站 ${ev1000.length} 处`;
  } else {
    totalScore = poiBaseline * 0.78 + evScore * 0.22;
    summary = `周边 300m 停车场 ${near300.length} 处 · 1km 充电站 ${ev1000.length} 处（看房后可手动标注小区车位）`;
  }

  return {
    key: 'parking',
    label: DIMENSION_META.parking.label,
    score: roundScore(totalScore),
    summary,
    subMetrics,
    matchedPois: [...allParking.slice(0, 4), ...ev1000.slice(0, 3)],
  };
}

function buildRiskAdvice(type: RiskType, distance: number): string {
  switch (type) {
    case 'maglev':
      return `距磁悬浮线约 ${distance}m，高速通过时存在尖锐风噪，建议实测关窗分贝并优先选择不临轨道的楼栋。`;
    case 'elevated_metro':
      return `距高架/地面地铁沿线约 ${distance}m，早晚班车（约 5:30–23:30）可能产生持续轮轨噪音与低频震动，看房务必测试双层隔音窗效果。`;
    case 'metro_depot':
      return `距地铁车辆段约 ${distance}m，深夜列车调车与鸣笛可能带来低频背景音，建议确认朝向是否背对场区。`;
    case 'metro_exit_near':
      return `紧邻地下地铁站（${distance}m），通行极便，但需现场核实楼栋是否正对地铁出入口人流、冷却塔或排风亭噪音。`;
    case 'elevated_road':
      return `距城市高架/快速路约 ${distance}m，夜间大型车胎噪与尾气影响明显，建议重点考察楼层高度、隔音窗及小区绿化遮挡。`;
    case 'railway':
      return `距铁路/城际线约 ${distance}m，列车经过时存在间歇性强噪音与震动，看房时建议停留 15 分钟以上实测。`;
    case 'substation':
      return `距变电站约 ${distance}m，可能存在轻微工频嗡鸣及视觉心理介意，介意者建议实地查看距离与遮挡。`;
    case 'waste_facility':
      return `距垃圾中转/污水处理设施约 ${distance}m，夏季早晚可能存在异味或清运车噪音风险。`;
    case 'logistics':
      return `距大型物流/货运场站约 ${distance}m，夜间货车进出频繁，建议留意周边道路安全与噪音。`;
    case 'flight_path':
      return '位于上海机场低空起降航道影响区，建议关窗实测飞机掠过噪音。';
  }
}

function getRiskCategory(type: RiskType): 'noise' | 'env' {
  if (type === 'substation' || type === 'waste_facility') {
    return 'env';
  }
  return 'noise';
}

const FALSE_POSITIVE_RISK_NAME_RE =
  /(执法|派出所|街道办|居委会|物业|酒店|宾馆|饭店|餐馆|小吃|咖啡|奶茶|便利店|超市|商店|公司|银行|代售点|售票处|旅行社|培训|医院|诊所|药房|美容|理发|洗车|维修|快递|驿站)/;

const FALSE_POSITIVE_RISK_TYPE_RE =
  /(政府机构|餐饮服务|购物服务|住宿服务|公司企业|金融保险|科教文化|医疗保健|体育休闲|商务住宅)/;

export function isFalsePositiveRiskPoi(name: string, typeText?: string): boolean {
  if (!name) return true;
  if (FALSE_POSITIVE_RISK_NAME_RE.test(name)) return true;
  if (
    typeText &&
    FALSE_POSITIVE_RISK_TYPE_RE.test(typeText) &&
    !/(火车站|高铁站|动车站|地铁站|轻轨|磁浮|变电站|垃圾中转|垃圾处理|污水处理)/.test(typeText)
  ) {
    return true;
  }
  return false;
}

function normalizeCorridorRiskKey(type: RiskType, name: string): string {
  if (type === 'elevated_road' || type === 'railway') {
    const clean = name
      .replace(/\(.*?\)|（.*?）/g, '')
      .replace(/(出入口|入口|出口|匝道|引桥|上匝道|下匝道|收费站|广场|通道).*$/g, '')
      .trim();
    return `${type}:${clean || name}`;
  }
  return `${type}:${name}`;
}

function computeRiskDeduction(
  type: RiskType,
  distance: number
): { severity: RiskSeverity; deduction: number } | null {
  if (type === 'metro_exit_near') {
    if (distance <= 120) {
      return { severity: 'low', deduction: distance <= 60 ? 12 : 6 };
    }
    return null;
  }

  if (distance > 300) return null;

  // Noise impact points (0-100 scale inside the Noise dimension)
  if (type === 'elevated_metro' || type === 'maglev') {
    if (distance <= 80) return { severity: 'high', deduction: 48 };
    if (distance <= 150) return { severity: 'high', deduction: 36 };
    if (distance <= 220) return { severity: 'medium', deduction: 22 };
    return { severity: 'medium', deduction: 14 };
  }

  if (type === 'elevated_road' || type === 'railway') {
    if (distance <= 80) return { severity: 'high', deduction: 45 };
    if (distance <= 150) return { severity: 'high', deduction: 35 };
    if (distance <= 220) return { severity: 'medium', deduction: 22 };
    return { severity: 'medium', deduction: 14 };
  }

  if (type === 'metro_depot' || type === 'logistics') {
    if (distance <= 150) return { severity: 'medium', deduction: 25 };
    return { severity: 'low', deduction: 12 };
  }

  // Non-noise environmental risks (substation, waste_facility): direct total score deduction
  if (distance <= 100) return { severity: 'medium', deduction: 4 };
  if (distance <= 200) return { severity: 'medium', deduction: 3 };
  return { severity: 'low', deduction: 2 };
}

export function scoreRisks(
  raw: LocationRawData,
  floorTier?: FloorTier,
  buildingType: BuildingType = 'elevator_high_rise'
): {
  risks: RiskFactor[];
  totalRiskDeduction: number;
} {
  const factorMap = new Map<string, RiskFactor>();

  const register = (
    id: string,
    name: string,
    type: RiskType,
    distance: number,
    coord?: { lat: number; lng: number },
    dedupKeyOverride?: string
  ) => {
    const res = computeRiskDeduction(type, Math.round(distance));
    if (!res) return;
    const dedupKey = dedupKeyOverride || normalizeCorridorRiskKey(type, name);
    const existing = factorMap.get(dedupKey);
    if (
      !existing ||
      res.deduction > existing.deduction ||
      (res.deduction === existing.deduction && Math.round(distance) < existing.distance)
    ) {
      factorMap.set(dedupKey, {
        id,
        name,
        type,
        category: getRiskCategory(type),
        severity: res.severity,
        distance: Math.round(distance),
        deduction: res.deduction,
        advice: buildRiskAdvice(type, Math.round(distance)),
        coord,
      });
    }
  };

  // 1. Inspect explicit risk candidates within 300m (filter non-infrastructure false positives)
  for (const cand of raw.rawRiskCandidates) {
    if (isFalsePositiveRiskPoi(cand.name)) continue;
    register(cand.id, cand.name, cand.type, cand.distance, cand.coord);
  }

  // 2. Inspect metro stations within 300m for elevated/maglev/exit proximity noise (deduplicated per station)
  for (const metro of raw.pois.metro) {
    if (metro.distance > 300) continue;
    const baseStation = normalizeMetroStationName(metro.name) || metro.name;
    const stationLabel = baseStation.endsWith('站') ? baseStation : `${baseStation}站`;
    const noiseClass = classifyMetroStationNoise(metro.name, metro.linesText);
    if (noiseClass === 'maglev') {
      register(
        `metro-risk-${metro.id}`,
        `${stationLabel}（磁悬浮沿线）`,
        'maglev',
        metro.distance,
        metro.coord,
        `maglev:${baseStation}`
      );
    } else if (noiseClass === 'elevated_metro') {
      register(
        `metro-risk-${metro.id}`,
        `${stationLabel}（高架/地面轨交段）`,
        'elevated_metro',
        metro.distance,
        metro.coord,
        `elevated_metro:${baseStation}`
      );
    } else if (metro.distance <= 120) {
      register(
        `metro-risk-${metro.id}`,
        `${stationLabel}（紧邻地下站出入口/风亭）`,
        'metro_exit_near',
        metro.distance,
        metro.coord,
        `metro_exit_near:${baseStation}`
      );
    }
  }

  // 3. Evaluate Shanghai Hongqiao / Pudong airport flight corridor noise
  const flightHit = evaluateFlightNoise(raw.coord, floorTier, buildingType);
  if (flightHit) {
    const flightDist = Math.round(
      Math.hypot(flightHit.endDistanceMeters, flightHit.lateralMeters)
    );
    factorMap.set(`flight_path:${flightHit.airportId}`, {
      id: `flight-${flightHit.airportId}`,
      name: flightHit.label,
      type: 'flight_path',
      category: 'noise',
      severity: flightHit.severity,
      distance: flightDist,
      deduction: flightHit.deduction,
      advice: flightHit.advice,
      coord: raw.coord,
    });
  }

  const risks = Array.from(factorMap.values()).sort(
    (a, b) => b.deduction - a.deduction || a.distance - b.distance
  );

  // Only non-noise environmental risks deduct directly from finalScore (noise is weighted via scoreNoise)
  const rawEnvDeduction = risks
    .filter((r) => r.category === 'env')
    .reduce((sum, r) => sum + r.deduction, 0);
  const totalRiskDeduction = Math.min(10, rawEnvDeduction);

  return { risks, totalRiskDeduction };
}

export function scoreNoise(
  raw: LocationRawData,
  floorTier?: FloorTier,
  buildingType: BuildingType = 'elevator_high_rise'
): DimensionScore {
  const { risks } = scoreRisks(raw, floorTier, buildingType);
  const floorMeta = floorTier ? getFloorTierMeta(floorTier, buildingType) : null;
  const noiseRisks = risks.filter((r) => r.category === 'noise');
  const groundRisks = noiseRisks.filter((r) => r.type !== 'flight_path');
  const flightRisks = noiseRisks.filter((r) => r.type === 'flight_path');

  const groundPenalty = groundRisks.reduce((sum, r) => sum + r.deduction, 0);
  const flightPenalty = flightRisks.reduce((sum, r) => sum + r.deduction, 0);

  const rest500Count = raw.pois.restaurant.filter((p) => p.distance <= 500).length;
  const buzzPenalty = rest500Count >= 35 ? 6 : rest500Count >= 20 ? 3 : 0;

  const groundScore = roundScore(Math.max(0, 100 - groundPenalty));
  const flightScore = roundScore(Math.max(0, 100 - flightPenalty));
  const buzzScore = roundScore(Math.max(0, 100 - buzzPenalty * 5));
  const total = roundScore(Math.max(0, 100 - groundPenalty - flightPenalty - buzzPenalty));

  const subMetrics: SubMetricScore[] = [
    {
      label: '300m 轨交/高架/铁路噪音',
      score: groundScore,
      detail:
        groundRisks.length > 0
          ? `${groundRisks.length} 处（最近 ${groundRisks[0].name} ${groundRisks[0].distance}m）`
          : '300m 内无高架/高架轨交/铁路噪音源',
    },
    {
      label: '机场起降飞机航道噪音',
      score: flightScore,
      detail:
        flightRisks.length > 0
          ? `${flightRisks[0].name}${
              floorMeta && !flightRisks[0].name.includes(floorMeta.shortLabel)
                ? `（${floorMeta.shortLabel}）`
                : ''
            }`
          : '不在虹桥/浦东低空起降航道内',
    },
    {
      label: '周边商圈/餐饮喧嚣度',
      score: buzzScore,
      detail: `500m 内餐饮 ${rest500Count} 家（${rest500Count >= 35 ? '偏热闹' : rest500Count >= 20 ? '适中' : '较安静'}）`,
    },
  ];

  const summaryParts: string[] = [];
  if (flightRisks.length > 0) {
    summaryParts.push(flightRisks[0].name);
  }
  if (groundRisks.length > 0) {
    summaryParts.push(`300m内${groundRisks[0].name}(${groundRisks[0].distance}m)`);
  }
  const summary =
    summaryParts.length > 0
      ? `命中噪音源：${summaryParts.join('、')}，建议看房实测隔音`
      : '300m 内无高架/高架轨交，且不在虹桥/浦东飞机航道内，较安静';

  return {
    key: 'noise',
    label: DIMENSION_META.noise.label,
    score: total,
    summary,
    subMetrics,
    matchedPois: [],
  };
}

export function getScoreGrade(score: number): ScoreGrade {
  if (score >= 85) return 'S';
  if (score >= 75) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  return 'D';
}

export function computeEffectiveMonthlyCost(
  monthlyRent?: number,
  monthlyParkingFee?: number
): number | null {
  const rent =
    monthlyRent != null && Number.isFinite(monthlyRent) && monthlyRent > 0
      ? monthlyRent
      : 0;
  const parking =
    monthlyParkingFee != null &&
    Number.isFinite(monthlyParkingFee) &&
    monthlyParkingFee > 0
      ? monthlyParkingFee
      : 0;
  const total = rent + parking;
  return total > 0 ? Math.round(total) : null;
}

export function computePriceScore(
  effectiveCost: number,
  targetBudget = DEFAULT_TARGET_MONTHLY_BUDGET
): number {
  if (!Number.isFinite(effectiveCost) || effectiveCost <= 0) return 0;
  const safeBudget =
    Number.isFinite(targetBudget) && targetBudget > 0
      ? targetBudget
      : DEFAULT_TARGET_MONTHLY_BUDGET;
  const r = effectiveCost / safeBudget;
  if (r <= 0.65) return 100;
  if (r <= 1.0) return clamp(75 + ((1.0 - r) / 0.35) * 25, 0, 100);
  if (r <= 1.3) return clamp(75 - ((r - 1.0) / 0.3) * 45, 0, 100);
  if (r <= 1.6) return clamp(30 - ((r - 1.3) / 0.3) * 30, 0, 100);
  return 0;
}

export function getValueTier(score: number): { grade: ScoreGrade; label: string } {
  if (score >= 85) return { grade: 'S', label: '超值' };
  if (score >= 78) return { grade: 'A', label: '划算' };
  if (score >= 68) return { grade: 'B', label: '合理' };
  if (score >= 55) return { grade: 'C', label: '一般/偏贵' };
  return { grade: 'D', label: '不划算' };
}

export function computeValueBreakdown(
  finalScore: number,
  monthlyRent?: number,
  monthlyParkingFee?: number,
  targetMonthlyBudget = DEFAULT_TARGET_MONTHLY_BUDGET,
  areaSqm?: number
): ValueBreakdown | null {
  const effectiveCost = computeEffectiveMonthlyCost(monthlyRent, monthlyParkingFee);
  if (effectiveCost == null || effectiveCost <= 0) {
    return null;
  }
  const safeBudget =
    Number.isFinite(targetMonthlyBudget) && targetMonthlyBudget > 0
      ? Math.round(targetMonthlyBudget)
      : DEFAULT_TARGET_MONTHLY_BUDGET;
  const rawPriceScore = computePriceScore(effectiveCost, safeBudget);
  const priceScore = roundScore(rawPriceScore);
  const rawComposite = finalScore * 0.55 + rawPriceScore * 0.45;
  const qualityCap = finalScore + 15;
  const cappedByQuality = rawComposite > qualityCap;
  const score = roundScore(clamp(Math.min(rawComposite, qualityCap), 0, 100));
  const tier = getValueTier(score);
  const unitPricePerSqm =
    areaSqm != null && Number.isFinite(areaSqm) && areaSqm > 0
      ? Math.round(effectiveCost / areaSqm)
      : null;

  return {
    score,
    grade: tier.grade,
    label: tier.label,
    targetBudget: safeBudget,
    effectiveCost,
    budgetDiff: effectiveCost - safeBudget,
    priceScore,
    cappedByQuality,
    unitPricePerSqm,
  };
}

export function computeValueIndex(
  finalScore: number,
  monthlyRent?: number,
  monthlyParkingFee?: number,
  targetMonthlyBudget = DEFAULT_TARGET_MONTHLY_BUDGET
): number | null {
  return (
    computeValueBreakdown(
      finalScore,
      monthlyRent,
      monthlyParkingFee,
      targetMonthlyBudget
    )?.score ?? null
  );
}

export function computeScoreReport(
  raw: LocationRawData,
  weights: WeightConfig,
  houseMeta?: HouseMeta | number,
  includeRiskDeduction = true,
  workplaceModeMap?: Record<string, CommuteMode>,
  brandPrefs?: BrandPreferences,
  targetMonthlyBudget = DEFAULT_TARGET_MONTHLY_BUDGET
): ScoreReport {
  const meta: HouseMeta =
    typeof houseMeta === 'number' ? { monthlyRent: houseMeta } : houseMeta ?? {};
  const normWeights = normalizeWeights(weights);
  const underFlightCorridor = evaluateFlightNoise(raw.coord) !== null;
  const buildingType: BuildingType = meta.buildingType ?? 'elevator_high_rise';
  const dimensions: Record<DimensionKey, DimensionScore> = {
    commute: scoreCommute(raw, workplaceModeMap, normWeights.commute),
    living: scoreLiving(raw, brandPrefs),
    amenities: scoreAmenities(raw),
    parking: scoreParking(raw, meta.parkingEase),
    noise: scoreNoise(raw, meta.floorTier, buildingType),
    floorplan: scoreFloorplan(meta.floorplanRating, {
      floorTier: meta.floorTier,
      buildingType,
      underFlightCorridor,
    }),
  };

  const baseScoreExact =
    dimensions.commute.score * (normWeights.commute / 100) +
    dimensions.living.score * (normWeights.living / 100) +
    dimensions.amenities.score * (normWeights.amenities / 100) +
    dimensions.parking.score * (normWeights.parking / 100) +
    dimensions.noise.score * (normWeights.noise / 100) +
    dimensions.floorplan.score * (normWeights.floorplan / 100);

  const baseScore = roundScore(baseScoreExact);
  const { risks, totalRiskDeduction } = scoreRisks(raw, meta.floorTier, buildingType);
  const appliedDeduction = includeRiskDeduction ? totalRiskDeduction : 0;
  const finalScore = roundScore(Math.max(0, baseScoreExact - appliedDeduction));
  const grade = getScoreGrade(finalScore);
  const monthlyRent =
    meta.monthlyRent != null && Number.isFinite(meta.monthlyRent) && meta.monthlyRent > 0
      ? Math.round(meta.monthlyRent)
      : null;
  const monthlyParkingFee =
    meta.monthlyParkingFee != null &&
    Number.isFinite(meta.monthlyParkingFee) &&
    meta.monthlyParkingFee > 0
      ? Math.round(meta.monthlyParkingFee)
      : null;
  const effectiveMonthlyCost = computeEffectiveMonthlyCost(
    monthlyRent ?? undefined,
    monthlyParkingFee ?? undefined
  );
  const valueBreakdown = computeValueBreakdown(
    finalScore,
    monthlyRent ?? undefined,
    monthlyParkingFee ?? undefined,
    targetMonthlyBudget,
    meta.areaSqm
  );
  const valueIndex = valueBreakdown?.score ?? null;

  const sortedMetros = [...raw.pois.metro].sort((a, b) => a.distance - b.distance);
  const nearestMetro = sortedMetros[0] ?? null;
  const nearestMetroWalkMeters =
    raw.nearestMetroWalkMeters ??
    (nearestMetro ? Math.round(nearestMetro.distance * 1.25) : null);
  const nearestMetroWalkMinutes =
    raw.nearestMetroWalkMinutes ??
    (nearestMetroWalkMeters != null ? Math.max(1, Math.round(nearestMetroWalkMeters / 75)) : null);

  const resolvedLegs = raw.commuteLegs.map((leg) =>
    resolveCommuteLeg(leg, workplaceModeMap)
  );

  return {
    locationId: raw.id,
    name: raw.name,
    address: raw.address,
    district: raw.district,
    coord: raw.coord,
    sourceMode: raw.sourceMode,
    baseScore,
    totalRiskDeduction: appliedDeduction,
    finalScore,
    grade,
    monthlyRent,
    monthlyParkingFee,
    effectiveMonthlyCost,
    parkingEase: meta.parkingEase ?? null,
    floorTier: meta.floorTier ?? null,
    buildingType: meta.buildingType ?? null,
    valueIndex,
    valueBreakdown,
    weights: normWeights,
    dimensions,
    risks,
    nearestMetro,
    nearestMetroWalkMeters,
    nearestMetroWalkMinutes,
    commuteLegs: resolvedLegs,
  };
}
