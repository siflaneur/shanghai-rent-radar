import { formatDistanceKm, isFalsePositiveRiskPoi } from '../engine/scoring';
import {
  PEAK_SOURCE_LABELS,
  calculateShanghaiMetroFare,
  estimateMorningPeakFromSteps,
  getNextWorkdayDeparture,
  isCurrentlyShanghaiMorningPeak,
  type DrivingStepInput,
} from '../engine/shanghaiTraffic';
import type {
  CommuteLeg,
  DrivingPeakSource,
  DrivingRouteStats,
  LatLng,
  LocationRawData,
  MorningDepartureTime,
  PoiCategory,
  PoiItem,
  RiskCandidate,
  RiskType,
  SearchPlaceSuggestion,
  TransitRouteStats,
  Workplace,
} from '../types/rental';
import { formatAmapError, GeoProviderError } from './geoError';

interface AmapPoiRaw {
  id?: string;
  name?: string;
  type?: string;
  address?: string | string[];
  location?: string;
  distance?: string | number;
  pname?: string;
  cityname?: string;
  adname?: string;
}

interface AmapBaseResponse {
  status?: string;
  info?: string;
  infocode?: string;
  pois?: AmapPoiRaw[];
  regeocode?: {
    formatted_address?: string;
    addressComponent?: {
      district?: string;
      township?: string;
      neighborhood?: { name?: string | string[] };
    };
  };
  route?: {
    distance?: string;
    paths?: Array<{
      distance?: string;
      duration?: string;
      tolls?: string;
      traffic_lights?: string;
      steps?: Array<{
        road?: string;
        instruction?: string;
        distance?: string;
        duration?: string;
        tmcs?: Array<{ distance?: string; status?: string }>;
      }>;
    }>;
    transits?: Array<{
      distance?: string;
      duration?: string;
      cost?: string;
      walking_distance?: string;
      segments?: Array<{
        bus?: { buslines?: Array<{ name?: string; type?: string }> };
        railway?: { name?: string };
      }>;
    }>;
  };
}

class RateLimiter {
  private lastStart = 0;
  private chain: Promise<void> = Promise.resolve();
  private readonly minSpacingMs: number;

  constructor(minSpacingMs = 340) {
    this.minSpacingMs = minSpacingMs;
  }

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      const now = Date.now();
      const wait = Math.max(0, this.lastStart + this.minSpacingMs - now);
      if (wait > 0) {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
      this.lastStart = Date.now();
      return fn();
    });
    this.chain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}

const amapQueue = new RateLimiter(340);
const evalCache = new Map<string, LocationRawData>();
const etdUnsupportedKeys = new Set<string>();

interface AmapEtdResponse {
  errcode?: number;
  errmsg?: string;
  errdetail?: string;
  data?: {
    paths?: Array<{ distance?: string | number; duration?: string | number }>;
    time_infos?: Array<{
      starttime?: string | number;
      elements?: Array<{
        pathindex?: string | number;
        duration?: string | number;
        tolls?: string | number;
      }>;
    }>;
  };
}

async function fetchAmapEtdDriving(
  origin: string,
  destination: string,
  firsttimeSec: number,
  key: string
): Promise<{ morningPeakMinutes: number } | null> {
  const trimmedKey = key.trim();
  if (!trimmedKey || etdUnsupportedKeys.has(trimmedKey)) return null;

  return amapQueue.schedule(async () => {
    const searchParams = new URLSearchParams({
      origin,
      destination,
      strategy: '0',
      firsttime: String(firsttimeSec),
      interval: '900',
      count: '1',
      key: trimmedKey,
    });
    const url = `/amap-rest/v4/etd/driving?${searchParams.toString()}`;
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          etdUnsupportedKeys.add(trimmedKey);
        }
        return null;
      }
      const json = (await resp.json()) as AmapEtdResponse;
      if (json.errcode !== 0) {
        const msg = `${json.errcode ?? ''} ${json.errmsg ?? ''} ${json.errdetail ?? ''}`;
        if (
          json.errcode === 10009 ||
          json.errcode === 20011 ||
          json.errcode === 20003 ||
          json.errcode === 30001 ||
          /PRIVILEGE|PERMISSION|AUTH|INVALID_USER_KEY/i.test(msg)
        ) {
          etdUnsupportedKeys.add(trimmedKey);
        }
        return null;
      }

      const rawDurVal =
        json.data?.time_infos?.[0]?.elements?.[0]?.duration ??
        json.data?.paths?.[0]?.duration;
      const rawNum = Number(rawDurVal);
      if (!Number.isFinite(rawNum) || rawNum <= 0) return null;
      // Defensive unit check: v4 ETD time_infos elements use minutes (usually <=240), while paths.duration may be seconds
      const morningPeakMinutes = rawNum > 240 ? Math.round(rawNum / 60) : Math.round(rawNum);
      return morningPeakMinutes >= 2 ? { morningPeakMinutes } : null;
    } catch {
      return null;
    }
  });
}

function parseCoord(loc: string | undefined, fallback: LatLng): LatLng {
  if (!loc || typeof loc !== 'string') return fallback;
  const parts = loc.split(',');
  if (parts.length !== 2) return fallback;
  const lng = Number(parts[0]);
  const lat = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return fallback;
  return { lat, lng };
}

function parseAddress(addr: string | string[] | undefined): string | undefined {
  if (!addr) return undefined;
  if (Array.isArray(addr)) return addr.join(' ');
  return typeof addr === 'string' ? addr : undefined;
}

function toPoiItem(
  raw: AmapPoiRaw,
  category: PoiCategory,
  fallbackCoord: LatLng
): PoiItem | null {
  if (!raw.name) return null;
  const distance = Number(raw.distance ?? 0);
  const coord = parseCoord(raw.location, fallbackCoord);
  const addr = parseAddress(raw.address);
  return {
    id: raw.id || `${category}-${raw.name}-${Math.round(distance)}`,
    name: raw.name,
    category,
    distance: Number.isFinite(distance) ? Math.round(distance) : 0,
    coord,
    address: addr,
    linesText: category === 'metro' ? addr : undefined,
    typeText: raw.type,
  };
}

async function fetchAmapRest(
  endpoint: string,
  params: Record<string, string>,
  key: string
): Promise<AmapBaseResponse> {
  if (!key.trim()) {
    throw new GeoProviderError(
      'MISSING_KEY',
      '未配置高德 API Key。',
      'rest',
      '请在「设置」中填入高德 Web服务 Key，或切换为内置上海演示模式。'
    );
  }

  return amapQueue.schedule(async () => {
    const searchParams = new URLSearchParams({ ...params, key: key.trim() });
    const url = `/amap-rest${endpoint}?${searchParams.toString()}`;
    let resp: Response;
    try {
      resp = await fetch(url);
    } catch {
      throw new GeoProviderError(
        'NETWORK_ERROR',
        '无法连接到高德地图本地代理接口。',
        'rest',
        '请确认开发服务器正在运行且网络畅通，或切换至内置上海演示模式。'
      );
    }

    if (!resp.ok) {
      throw new GeoProviderError(
        `HTTP_${resp.status}`,
        `高德服务 HTTP 响应异常 (${resp.status})`,
        'rest',
        '请稍后重试或检查高德代理配置。'
      );
    }

    const data = (await resp.json()) as AmapBaseResponse;
    if (data.status !== '1') {
      throw formatAmapError(data.infocode, data.info, 'rest');
    }
    return data;
  });
}

async function aroundSearch(
  coord: LatLng,
  key: string,
  options: {
    keywords?: string;
    types?: string;
    radius: number;
    offset?: number;
  }
): Promise<AmapPoiRaw[]> {
  const params: Record<string, string> = {
    location: `${coord.lng.toFixed(6)},${coord.lat.toFixed(6)}`,
    radius: String(options.radius),
    sortrule: 'distance',
    offset: String(options.offset ?? 20),
    page: '1',
    extensions: 'base',
  };
  if (options.keywords) params.keywords = options.keywords;
  if (options.types) params.types = options.types;

  const data = await fetchAmapRest('/v3/place/around', params, key);
  return Array.isArray(data.pois) ? data.pois : [];
}

function classifyHospital(raw: AmapPoiRaw): PoiCategory {
  const text = `${raw.name ?? ''} ${raw.type ?? ''}`;
  if (text.includes('三甲') || text.includes('三级甲等')) {
    return 'tier3_hospital';
  }
  if (
    text.includes('社区') ||
    text.includes('卫生服务中心') ||
    text.includes('卫生站') ||
    text.includes('二级') ||
    text.includes('地段医院')
  ) {
    return 'community_hospital';
  }
  // Major general/affiliated hospitals in Shanghai without explicit 三甲 tag
  if (
    text.includes('医院') &&
    (text.includes('附属') ||
      text.includes('第一') ||
      text.includes('第六') ||
      text.includes('第九') ||
      text.includes('第十') ||
      text.includes('华山') ||
      text.includes('中山') ||
      text.includes('瑞金') ||
      text.includes('仁济') ||
      text.includes('新华') ||
      text.includes('长海') ||
      text.includes('东方') ||
      text.includes('龙华') ||
      text.includes('曙光') ||
      text.includes('市一') ||
      text.includes('胸科') ||
      text.includes('肿瘤') ||
      text.includes('儿科') ||
      text.includes('妇婴'))
  ) {
    return 'tier3_hospital';
  }
  return 'community_hospital';
}

function classifyPark(raw: AmapPoiRaw): PoiCategory {
  const text = `${raw.name ?? ''} ${raw.type ?? ''}`;
  if (
    text.includes('滨江') ||
    text.includes('绿道') ||
    text.includes('生态') ||
    text.includes('森林') ||
    text.includes('世纪公园') ||
    text.includes('中山公园') ||
    text.includes('共青') ||
    text.includes('大宁') ||
    text.includes('鲁迅公园') ||
    text.includes('植物园') ||
    text.includes('体育公园') ||
    text.includes('中央公园')
  ) {
    return 'major_park';
  }
  return 'park';
}

function classifyRisk(raw: AmapPoiRaw): RiskType | null {
  if (!raw.name || isFalsePositiveRiskPoi(raw.name, raw.type)) return null;
  const text = `${raw.name ?? ''} ${raw.type ?? ''}`;
  if (text.includes('磁浮') || text.includes('磁悬浮')) return 'maglev';
  if (text.includes('车辆段') || text.includes('地铁基地') || text.includes('停车场')) {
    if (text.includes('地铁') || text.includes('轨交')) return 'metro_depot';
  }
  if (text.includes('高架') || text.includes('快速路') || text.includes('立交')) {
    return 'elevated_road';
  }
  if (text.includes('铁路') || text.includes('火车') || text.includes('高铁') || text.includes('动车')) {
    return 'railway';
  }
  if (text.includes('变电站') || text.includes('高压线')) return 'substation';
  if (text.includes('垃圾') || text.includes('污水') || text.includes('固废')) {
    return 'waste_facility';
  }
  if (text.includes('物流园') || text.includes('货运站')) return 'logistics';
  return null;
}

export async function searchAmapRestPlaces(
  keyword: string,
  key: string
): Promise<SearchPlaceSuggestion[]> {
  const q = keyword.trim();
  if (!q) return [];
  const data = await fetchAmapRest(
    '/v3/place/text',
    {
      keywords: q,
      city: '310000',
      citylimit: 'true',
      offset: '10',
      page: '1',
    },
    key
  );
  const pois = Array.isArray(data.pois) ? data.pois : [];
  const results: SearchPlaceSuggestion[] = [];
  for (const p of pois) {
    if (!p.name || !p.location) continue;
    const coord = parseCoord(p.location, { lat: 31.2304, lng: 121.4737 });
    const addr = parseAddress(p.address) || [p.adname, p.name].filter(Boolean).join(' ');
    results.push({
      id: p.id || `amap-${p.name}-${p.location}`,
      name: p.name,
      address: addr,
      district: p.adname,
      coord,
      sourceMode: 'rest',
    });
  }
  return results;
}

export async function reverseGeocodeAmapRest(
  coord: LatLng,
  key: string
): Promise<{ name: string; address: string; district?: string }> {
  const data = await fetchAmapRest(
    '/v3/geocode/regeo',
    {
      location: `${coord.lng.toFixed(6)},${coord.lat.toFixed(6)}`,
      extensions: 'base',
    },
    key
  );
  const comp = data.regeocode?.addressComponent;
  const neighborhood = comp?.neighborhood?.name;
  const nbName = Array.isArray(neighborhood) ? neighborhood[0] : neighborhood;
  const formatted = data.regeocode?.formatted_address || '上海自选点位';
  return {
    name: nbName || comp?.township || formatted.replace(/^上海市/, '') || '上海自选点位',
    address: formatted,
    district: comp?.district,
  };
}

export async function evaluateAmapRestLocation(
  coord: LatLng,
  workplaces: Workplace[],
  key: string,
  explicitName?: string,
  explicitAddress?: string,
  departureTime: MorningDepartureTime = '08:30'
): Promise<LocationRawData> {
  const wpKey = workplaces
    .slice(0, 2)
    .map((w) => `${w.coord.lat.toFixed(4)},${w.coord.lng.toFixed(4)}@${w.departureTime ?? departureTime}`)
    .join('|');
  const anyLive = workplaces
    .slice(0, 2)
    .some((w) => isCurrentlyShanghaiMorningPeak(w.departureTime ?? departureTime));
  const liveTag = anyLive ? `live-${Math.floor(Date.now() / 900_000)}` : 'offpeak';
  const cacheKey = `${coord.lat.toFixed(4)},${coord.lng.toFixed(4)}::${wpKey}::${liveTag}`;
  const cached = evalCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      name: explicitName || cached.name,
      address: explicitAddress || cached.address,
    };
  }

  // 1. Reverse geocode if needed
  const geoInfo =
    explicitName && explicitAddress
      ? { name: explicitName, address: explicitAddress, district: undefined }
      : await reverseGeocodeAmapRest(coord, key);

  // 2. Query POI categories (queued with rate limiter to protect QPS)
  const [
    metroRaw,
    convRaw,
    restRaw,
    freshRaw,
    mallRaw,
    cafeRaw,
    gymCinemaRaw,
    medRaw,
    parkRaw,
    parkingRaw,
    evRaw,
    riskRaw,
  ] = await Promise.all([
    aroundSearch(coord, key, { types: '150500', radius: 1500, offset: 15 }), // 地铁站
    aroundSearch(coord, key, { types: '060200', radius: 500, offset: 20 }), // 便利店
    aroundSearch(coord, key, { types: '050000', radius: 500, offset: 25 }), // 餐饮
    aroundSearch(coord, key, {
      keywords: '盒马|奥乐齐|七鲜|山姆|大润发|永辉|菜市场|生鲜|水果',
      types: '060400|060700',
      radius: 2000,
      offset: 25,
    }),
    aroundSearch(coord, key, { types: '060100', radius: 3500, offset: 20 }), // 3.5km 购物中心/商场
    aroundSearch(coord, key, {
      keywords: '咖啡|奶茶|瑞幸|蜜雪|Manner|星巴克|霸王茶姬|喜茶|库迪|茶百道',
      types: '050500|050700',
      radius: 1000,
      offset: 25,
    }),
    aroundSearch(coord, key, {
      keywords: '健身|运动|影城|电影院',
      types: '080111|080601',
      radius: 1500,
      offset: 20,
    }),
    aroundSearch(coord, key, { types: '090100|090200', radius: 3000, offset: 25 }), // 三甲/综合/社区医院
    aroundSearch(coord, key, { keywords: '公园|绿地|滨江|绿道', types: '110100', radius: 2000, offset: 20 }),
    aroundSearch(coord, key, { types: '150900', radius: 300, offset: 15 }), // 停车场/地下车库
    aroundSearch(coord, key, { types: '011100', radius: 1000, offset: 15 }), // 1km 新能源充电站
    aroundSearch(coord, key, { keywords: '高架|快速路|铁路|磁浮|车辆段|变电站|垃圾|污水', radius: 300, offset: 20 }),
  ]);

  const pois: Record<PoiCategory, PoiItem[]> = {
    metro: [],
    convenience: [],
    restaurant: [],
    fresh_market: [],
    mall: [],
    cafe: [],
    gym: [],
    cinema: [],
    pharmacy: [],
    community_hospital: [],
    tier3_hospital: [],
    park: [],
    major_park: [],
    parking: [],
    ev_charging: [],
  };

  for (const r of metroRaw) {
    const item = toPoiItem(r, 'metro', coord);
    if (item) pois.metro.push(item);
  }
  for (const r of convRaw) {
    const item = toPoiItem(r, 'convenience', coord);
    if (item) pois.convenience.push(item);
  }
  for (const r of restRaw) {
    const item = toPoiItem(r, 'restaurant', coord);
    if (item) pois.restaurant.push(item);
  }
  for (const r of freshRaw) {
    const item = toPoiItem(r, 'fresh_market', coord);
    if (item) pois.fresh_market.push(item);
  }
  for (const r of mallRaw) {
    const item = toPoiItem(r, 'mall', coord);
    if (item) pois.mall.push(item);
  }
  for (const r of cafeRaw) {
    const item = toPoiItem(r, 'cafe', coord);
    if (item) pois.cafe.push(item);
  }
  for (const r of gymCinemaRaw) {
    const text = `${r.name ?? ''} ${r.type ?? ''}`;
    const cat: PoiCategory =
      text.includes('影') || text.includes('影城') || text.includes('电影') ? 'cinema' : 'gym';
    const item = toPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of medRaw) {
    const cat = classifyHospital(r);
    const item = toPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of parkRaw) {
    const cat = classifyPark(r);
    const item = toPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of parkingRaw) {
    const item = toPoiItem(r, 'parking', coord);
    if (item) pois.parking.push(item);
  }
  for (const r of evRaw) {
    const item = toPoiItem(r, 'ev_charging', coord);
    if (item) pois.ev_charging.push(item);
  }

  const rawRiskCandidates: RiskCandidate[] = [];
  for (const r of riskRaw) {
    const rType = classifyRisk(r);
    if (!rType || !r.name) continue;
    const dist = Number(r.distance ?? 300);
    if (dist <= 300) {
      rawRiskCandidates.push({
        id: r.id || `risk-${r.name}`,
        name: r.name,
        type: rType,
        distance: Math.round(dist),
        coord: parseCoord(r.location, coord),
      });
    }
  }

  // 3. Real walking distance to nearest metro station
  pois.metro.sort((a, b) => a.distance - b.distance);
  let nearestMetroWalkMeters: number | null = null;
  let nearestMetroWalkMinutes: number | null = null;
  if (pois.metro[0]) {
    try {
      const walkRes = await fetchAmapRest(
        '/v3/direction/walking',
        {
          origin: `${coord.lng.toFixed(6)},${coord.lat.toFixed(6)}`,
          destination: `${pois.metro[0].coord.lng.toFixed(6)},${pois.metro[0].coord.lat.toFixed(6)}`,
        },
        key
      );
      const path = walkRes.route?.paths?.[0];
      if (path) {
        const d = Number(path.distance);
        const s = Number(path.duration);
        if (Number.isFinite(d)) nearestMetroWalkMeters = Math.round(d);
        if (Number.isFinite(s)) nearestMetroWalkMinutes = Math.max(1, Math.round(s / 60));
      }
    } catch {
      // Fallback to estimated walk ratio if walking path not returned
      nearestMetroWalkMeters = Math.round(pois.metro[0].distance * 1.25);
      nearestMetroWalkMinutes = Math.max(1, Math.round(nearestMetroWalkMeters / 75));
    }
  }

  // 4. Door-to-door transit + driving distance & duration to 1-2 workplaces
  const commuteLegs: CommuteLeg[] = [];
  for (const wp of workplaces.slice(0, 2)) {
    const wpDeparture = wp.departureTime ?? departureTime;
    const nextWorkday = getNextWorkdayDeparture(wpDeparture);
    const origin = `${coord.lng.toFixed(6)},${coord.lat.toFixed(6)}`;
    const destination = `${wp.coord.lng.toFixed(6)},${wp.coord.lat.toFixed(6)}`;

    let transit: TransitRouteStats | undefined;
    let driving: DrivingRouteStats | undefined;

    const [transitResult, drivingResult] = await Promise.allSettled([
      fetchAmapRest(
        '/v3/direction/transit/integrated',
        {
          origin,
          destination,
          city: '021',
          cityd: '021',
          strategy: '0',
          date: nextWorkday.dateStr,
          time: nextWorkday.timeStr,
        },
        key
      ),
      fetchAmapRest(
        '/v3/direction/driving',
        { origin, destination, strategy: '10', extensions: 'all' },
        key
      ),
    ]);

    if (transitResult.status === 'rejected') {
      const err = transitResult.reason;
      if (err instanceof GeoProviderError && ['10001', '10009', '10021', 'MISSING_KEY'].includes(err.code)) {
        throw err;
      }
    } else {
      const best = transitResult.value.route?.transits?.[0];
      if (best) {
        const distM = Math.round(
          Number(best.distance ?? transitResult.value.route?.distance ?? 0)
        );
        const durMin = Math.max(1, Math.round(Number(best.duration ?? 0) / 60));
        const walkM = Math.round(Number(best.walking_distance ?? 0));
        const transitSegments = (best.segments ?? []).filter(
          (seg) => (seg.bus?.buslines?.length ?? 0) > 0 || Boolean(seg.railway?.name)
        );
        const transfers = Math.max(0, transitSegments.length - 1);
        const rawCost = Number(best.cost ?? 0);
        const fareYuan =
          Number.isFinite(rawCost) && rawCost > 0
            ? Math.round(rawCost)
            : calculateShanghaiMetroFare(distM);
        const bikeMinutes =
          walkM >= 600 ? Math.max(2, Math.round(walkM / 220)) : undefined;
        transit = {
          distanceMeters: Number.isFinite(distM) ? distM : 0,
          durationMinutes: durMin,
          walkingMeters: walkM,
          transfers,
          fareYuan,
          bikeMinutes,
          departureTime: wpDeparture,
        };
      }
    }

    if (drivingResult.status === 'rejected') {
      const err = drivingResult.reason;
      if (err instanceof GeoProviderError && ['10001', '10009', '10021', 'MISSING_KEY'].includes(err.code)) {
        throw err;
      }
    } else {
      const path = drivingResult.value.route?.paths?.[0];
      if (path) {
        const distM = Math.round(Number(path.distance ?? 0));
        const durMin = Math.max(1, Math.round(Number(path.duration ?? 0) / 60));
        const tolls = Number(path.tolls ?? 0);
        const lights = Number(path.traffic_lights ?? 0);
        const steps: DrivingStepInput[] = (path.steps ?? []).map((s) => ({
          road: s.road,
          instruction: s.instruction,
          distanceMeters: Math.round(Number(s.distance ?? 0)),
          durationSeconds: Math.round(Number(s.duration ?? 0)),
          tmcs: (s.tmcs ?? []).map((t) => ({
            distance: Math.round(Number(t.distance ?? 0)),
            status: t.status || '',
          })),
        }));

        const segEst = estimateMorningPeakFromSteps({
          from: coord,
          to: wp.coord,
          totalDistanceMeters: distM,
          apiDurationMinutes: durMin,
          steps,
          departureTime: wpDeparture,
        });

        let finalPeakMinutes = segEst.morningPeakMinutes;
        let finalPeakSource: DrivingPeakSource = segEst.peakSource;
        let finalMultiplier = segEst.peakMultiplier;

        if (segEst.peakSource !== 'amap_live_peak') {
          const etdRes = await fetchAmapEtdDriving(
            origin,
            destination,
            nextWorkday.unixSeconds,
            key
          );
          if (etdRes && etdRes.morningPeakMinutes > 0) {
            finalPeakMinutes = etdRes.morningPeakMinutes;
            finalPeakSource = 'amap_etd_v4';
            finalMultiplier = Number(
              (finalPeakMinutes / Math.max(1, segEst.freeFlowMinutes)).toFixed(2)
            );
          }
        }

        driving = {
          distanceMeters: Number.isFinite(distM) ? distM : 0,
          durationMinutes: durMin,
          freeFlowMinutes: segEst.freeFlowMinutes,
          morningPeakMinutes: finalPeakMinutes,
          peakMultiplier: finalMultiplier,
          congestedRoads: segEst.congestedRoads,
          congestedSharePct: segEst.congestedSharePct,
          directionType: segEst.directionType,
          peakSource: finalPeakSource,
          departureTime: wpDeparture,
          tollsYuan: Number.isFinite(tolls) && tolls > 0 ? Math.round(tolls) : undefined,
          trafficLights: Number.isFinite(lights) && lights > 0 ? Math.round(lights) : undefined,
        };
      }
    }

    if (transit || driving) {
      const mode = wp.commuteMode ?? 'transit';
      const activeIsDriving = mode === 'driving' && Boolean(driving);
      const distMeters = activeIsDriving
        ? driving!.distanceMeters
        : (transit?.distanceMeters ?? driving?.distanceMeters ?? 0);
      const durMinutes = activeIsDriving
        ? (driving!.morningPeakMinutes ?? driving!.durationMinutes)
        : (transit?.durationMinutes ?? driving?.durationMinutes ?? 0);
      const sourceLabel = driving?.peakSource
        ? PEAK_SOURCE_LABELS[driving.peakSource]
        : PEAK_SOURCE_LABELS.amap_v3_segment;

      const summary = activeIsDriving
        ? `自驾 ${formatDistanceKm(driving!.distanceMeters)} · ${wpDeparture}早高峰约 ${durMinutes} 分钟(畅通${driving!.freeFlowMinutes}分·${sourceLabel})${transit ? `（公交 ${formatDistanceKm(transit.distanceMeters)}/${transit.durationMinutes}分）` : ''}`
        : `公交 ${transit && transit.distanceMeters > 0 ? `${formatDistanceKm(transit.distanceMeters)} · ` : ''}约 ${durMinutes} 分钟(${wpDeparture}班次) · 换乘 ${transit?.transfers ?? 0} 次 · 票价 ¥${transit?.fareYuan ?? 3}${driving ? `（自驾 ${formatDistanceKm(driving.distanceMeters)}/早高峰${driving.morningPeakMinutes}分）` : ''}`;

      commuteLegs.push({
        workplaceId: wp.id,
        workplaceLabel: wp.label,
        workplaceName: wp.name,
        mode,
        distanceMeters: distMeters,
        durationMinutes: durMinutes,
        walkingMeters: activeIsDriving ? 0 : (transit?.walkingMeters ?? 0),
        transfers: activeIsDriving ? 0 : (transit?.transfers ?? 0),
        transit,
        driving,
        summary,
      });
    }
  }

  const raw: LocationRawData = {
    id: `rest-${coord.lat.toFixed(5)}-${coord.lng.toFixed(5)}`,
    name: explicitName || geoInfo.name,
    address: explicitAddress || geoInfo.address,
    district: geoInfo.district,
    coord,
    sourceMode: 'rest',
    fetchedAt: new Date().toISOString(),
    nearestMetroWalkMeters,
    nearestMetroWalkMinutes,
    commuteLegs,
    pois,
    rawRiskCandidates,
  };

  evalCache.set(cacheKey, raw);
  return raw;
}
