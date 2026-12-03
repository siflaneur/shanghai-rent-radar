import AMapLoader from '@amap/amap-jsapi-loader';
import { formatDistanceKm, isFalsePositiveRiskPoi } from '../engine/scoring';
import {
  PEAK_SOURCE_LABELS,
  calculateShanghaiMetroFare,
  estimateMorningPeakFromSteps,
  type DrivingStepInput,
} from '../engine/shanghaiTraffic';
import type {
  CommuteLeg,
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
import { GeoProviderError } from './geoError';

declare global {
  interface Window {
    _AMapSecurityConfig?: {
      securityJsCode?: string;
    };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let amapInstancePromise: Promise<any> | null = null;
let loadedKey = '';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadAmapJsSdk(key: string, securityCode: string): Promise<any> {
  if (!key.trim()) {
    throw new GeoProviderError(
      'MISSING_KEY',
      '未配置高德 Web端 API Key。',
      'jsapi',
      '请在「设置」中填入高德 Key 与安全密钥，或切换为「Web服务 (REST)」/「演示模式」。'
    );
  }
  if (!securityCode.trim()) {
    throw new GeoProviderError(
      'MISSING_SCODE',
      '高德 JS API 2.0 需要配置安全密钥（securityJsCode）。',
      'jsapi',
      '请在高德控制台查看该 Key 对应的安全密钥并在「设置」中填入，或者如果该 Key 是 Web服务类型，请切换为「Web服务 (REST)」模式。'
    );
  }

  if (amapInstancePromise && loadedKey === `${key}::${securityCode}`) {
    return amapInstancePromise;
  }

  window._AMapSecurityConfig = { securityJsCode: securityCode.trim() };
  loadedKey = `${key}::${securityCode}`;

  amapInstancePromise = AMapLoader.load({
    key: key.trim(),
    version: '2.0',
    plugins: [
      'AMap.PlaceSearch',
      'AMap.Geocoder',
      'AMap.Walking',
      'AMap.Transfer',
      'AMap.Driving',
    ],
  }).catch((err: unknown) => {
    amapInstancePromise = null;
    const msg = err instanceof Error ? err.message : String(err);
    throw new GeoProviderError(
      'JSAPI_LOAD_FAILED',
      `高德 JS API 加载失败：${msg}`,
      'jsapi',
      '请核对 Web端 Key 与 securityJsCode 是否匹配，或切换为内置演示模式。'
    );
  });

  return amapInstancePromise;
}

export async function searchAmapJsPlaces(
  keyword: string,
  key: string,
  securityCode: string
): Promise<SearchPlaceSuggestion[]> {
  const AMap = await loadAmapJsSdk(key, securityCode);
  return new Promise((resolve, reject) => {
    const placeSearch = new AMap.PlaceSearch({
      city: '310000',
      citylimit: true,
      pageSize: 10,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    placeSearch.search(keyword.trim(), (status: string, result: any) => {
      if (status === 'complete' && result?.poiList?.pois) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list: SearchPlaceSuggestion[] = result.poiList.pois.map((p: any) => ({
          id: p.id || `js-${p.name}`,
          name: p.name,
          address: p.address || p.adname || '',
          district: p.adname,
          coord: {
            lat: Number(p.location?.lat ?? 31.2304),
            lng: Number(p.location?.lng ?? 121.4737),
          },
          sourceMode: 'jsapi',
        }));
        resolve(list);
      } else if (status === 'no_data') {
        resolve([]);
      } else {
        reject(
          new GeoProviderError(
            'JSAPI_SEARCH_ERROR',
            `高德 JS 搜索失败 (${String(result?.info || result || status)})`,
            'jsapi',
            '请检查 Key 与安全密钥是否同属一个 Web端应用，并确认高德控制台已开通 JS API 服务。'
          )
        );
      }
    });
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function jsNearBy(AMap: any, coord: LatLng, typeOrKeyword: string, radius: number, isKeyword = false): Promise<any[]> {
  return new Promise((resolve) => {
    const ps = new AMap.PlaceSearch({
      type: isKeyword ? undefined : typeOrKeyword,
      pageSize: 20,
      pageIndex: 1,
    });
    const center = new AMap.LngLat(coord.lng, coord.lat);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ps.searchNearBy(isKeyword ? typeOrKeyword : '', center, radius, (status: string, result: any) => {
      if (status === 'complete' && result?.poiList?.pois) {
        resolve(result.poiList.pois);
      } else {
        resolve([]);
      }
    });
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toJsPoiItem(raw: any, category: PoiCategory, fallback: LatLng): PoiItem | null {
  if (!raw?.name) return null;
  const addr = typeof raw.address === 'string' ? raw.address : undefined;
  return {
    id: raw.id || `js-${category}-${raw.name}`,
    name: raw.name,
    category,
    distance: Math.round(Number(raw.distance ?? 0)),
    coord: {
      lat: Number(raw.location?.lat ?? fallback.lat),
      lng: Number(raw.location?.lng ?? fallback.lng),
    },
    address: addr,
    linesText: category === 'metro' ? addr : undefined,
    typeText: raw.type,
  };
}

export async function evaluateAmapJsLocation(
  coord: LatLng,
  workplaces: Workplace[],
  key: string,
  securityCode: string,
  explicitName?: string,
  explicitAddress?: string,
  departureTime: MorningDepartureTime = '08:30'
): Promise<LocationRawData> {
  const AMap = await loadAmapJsSdk(key, securityCode);

  const geoInfo =
    explicitName && explicitAddress
      ? { name: explicitName, address: explicitAddress, district: undefined }
      : await new Promise<{ name: string; address: string; district?: string }>((resolve) => {
          const geocoder = new AMap.Geocoder({ city: '021' });
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          geocoder.getAddress(new AMap.LngLat(coord.lng, coord.lat), (status: string, res: any) => {
            if (status === 'complete' && res?.regeocode) {
              const comp = res.regeocode.addressComponent;
              resolve({
                name: comp?.neighborhood || comp?.township || '上海自选点位',
                address: res.regeocode.formattedAddress || '上海自选点位',
                district: comp?.district,
              });
            } else {
              resolve({ name: '上海自选点位', address: `${coord.lat.toFixed(4)}, ${coord.lng.toFixed(4)}` });
            }
          });
        });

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
    jsNearBy(AMap, coord, '150500', 1500),
    jsNearBy(AMap, coord, '060200', 500),
    jsNearBy(AMap, coord, '050000', 500),
    jsNearBy(AMap, coord, '盒马|奥乐齐|七鲜|山姆|大润发|永辉|菜市场|生鲜|水果', 2000, true),
    jsNearBy(AMap, coord, '060100', 3500),
    jsNearBy(AMap, coord, '咖啡|奶茶|瑞幸|蜜雪|Manner|星巴克|霸王茶姬|喜茶|库迪', 1000, true),
    jsNearBy(AMap, coord, '健身|运动|影城|电影院', 1500, true),
    jsNearBy(AMap, coord, '090100|090200', 3000),
    jsNearBy(AMap, coord, '公园|绿地|滨江', 2000, true),
    jsNearBy(AMap, coord, '150900', 300),
    jsNearBy(AMap, coord, '011100', 1000),
    jsNearBy(AMap, coord, '高架|铁路|磁浮|车辆段|变电站|垃圾', 300, true),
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
    const item = toJsPoiItem(r, 'metro', coord);
    if (item) pois.metro.push(item);
  }
  for (const r of convRaw) {
    const item = toJsPoiItem(r, 'convenience', coord);
    if (item) pois.convenience.push(item);
  }
  for (const r of restRaw) {
    const item = toJsPoiItem(r, 'restaurant', coord);
    if (item) pois.restaurant.push(item);
  }
  for (const r of freshRaw) {
    const item = toJsPoiItem(r, 'fresh_market', coord);
    if (item) pois.fresh_market.push(item);
  }
  for (const r of mallRaw) {
    const item = toJsPoiItem(r, 'mall', coord);
    if (item) pois.mall.push(item);
  }
  for (const r of cafeRaw) {
    const item = toJsPoiItem(r, 'cafe', coord);
    if (item) pois.cafe.push(item);
  }
  for (const r of gymCinemaRaw) {
    const t = `${r.name ?? ''} ${r.type ?? ''}`;
    const cat: PoiCategory = t.includes('影') ? 'cinema' : 'gym';
    const item = toJsPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of medRaw) {
    const t = `${r.name ?? ''} ${r.type ?? ''}`;
    const cat: PoiCategory =
      t.includes('三甲') || t.includes('附属') || t.includes('华山') || t.includes('中山') || t.includes('瑞金')
        ? 'tier3_hospital'
        : 'community_hospital';
    const item = toJsPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of parkRaw) {
    const t = `${r.name ?? ''} ${r.type ?? ''}`;
    const cat: PoiCategory =
      t.includes('滨江') || t.includes('世纪公园') || t.includes('中山公园') || t.includes('共青') || t.includes('大宁')
        ? 'major_park'
        : 'park';
    const item = toJsPoiItem(r, cat, coord);
    if (item) pois[cat].push(item);
  }
  for (const r of parkingRaw) {
    const item = toJsPoiItem(r, 'parking', coord);
    if (item) pois.parking.push(item);
  }
  for (const r of evRaw) {
    const item = toJsPoiItem(r, 'ev_charging', coord);
    if (item) pois.ev_charging.push(item);
  }

  const rawRiskCandidates: RiskCandidate[] = [];
  for (const r of riskRaw) {
    if (!r.name || isFalsePositiveRiskPoi(r.name, r.type)) continue;
    const t = `${r.name ?? ''} ${r.type ?? ''}`;
    const rType: RiskType | null = t.includes('磁浮')
      ? 'maglev'
      : t.includes('车辆段')
        ? 'metro_depot'
        : t.includes('高架') || t.includes('立交')
          ? 'elevated_road'
          : t.includes('铁路') || t.includes('高铁')
            ? 'railway'
            : t.includes('变电站')
              ? 'substation'
              : t.includes('垃圾') || t.includes('污水')
                ? 'waste_facility'
                : null;
    if (rType && Number(r.distance ?? 300) <= 300) {
      rawRiskCandidates.push({
        id: r.id || `js-risk-${r.name}`,
        name: r.name,
        type: rType,
        distance: Math.round(Number(r.distance ?? 0)),
        coord: {
          lat: Number(r.location?.lat ?? coord.lat),
          lng: Number(r.location?.lng ?? coord.lng),
        },
      });
    }
  }

  pois.metro.sort((a, b) => a.distance - b.distance);
  let nearestMetroWalkMeters: number | null = null;
  let nearestMetroWalkMinutes: number | null = null;
  if (pois.metro[0]) {
    const walkRes = await new Promise<{ dist: number; mins: number } | null>((resolve) => {
      const walking = new AMap.Walking();
      walking.search(
        new AMap.LngLat(coord.lng, coord.lat),
        new AMap.LngLat(pois.metro[0].coord.lng, pois.metro[0].coord.lat),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (status: string, result: any) => {
          const route = result?.routes?.[0];
          if (status === 'complete' && route) {
            resolve({
              dist: Math.round(Number(route.distance ?? pois.metro[0].distance * 1.25)),
              mins: Math.max(1, Math.round(Number(route.time ?? 0) / 60)),
            });
          } else {
            resolve(null);
          }
        }
      );
    });
    if (walkRes) {
      nearestMetroWalkMeters = walkRes.dist;
      nearestMetroWalkMinutes = walkRes.mins;
    } else {
      nearestMetroWalkMeters = Math.round(pois.metro[0].distance * 1.25);
      nearestMetroWalkMinutes = Math.max(1, Math.round(nearestMetroWalkMeters / 75));
    }
  }

  const commuteLegs: CommuteLeg[] = [];
  for (const wp of workplaces.slice(0, 2)) {
    const wpDeparture = wp.departureTime ?? departureTime;
    const [transit, driving] = await Promise.all([
      new Promise<TransitRouteStats | undefined>((resolve) => {
        const transfer = new AMap.Transfer({ city: '021' });
        transfer.search(
          new AMap.LngLat(coord.lng, coord.lat),
          new AMap.LngLat(wp.coord.lng, wp.coord.lat),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (status: string, result: any) => {
            const plan = result?.plans?.[0];
            if (status === 'complete' && plan) {
              const distM = Math.round(Number(plan.distance ?? 0));
              const mins = Math.max(1, Math.round(Number(plan.time ?? 0) / 60));
              const walkM = Math.round(Number(plan.walking_distance ?? 0));
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const transitSegs = (plan.segments ?? []).filter((s: any) => s.transit_mode !== 'WALK');
              const transfers = Math.max(0, transitSegs.length - 1);
              const rawCost = Number(plan.cost ?? 0);
              const fareYuan =
                Number.isFinite(rawCost) && rawCost > 0
                  ? Math.round(rawCost)
                  : calculateShanghaiMetroFare(distM);
              const bikeMinutes =
                walkM >= 600 ? Math.max(2, Math.round(walkM / 220)) : undefined;
              resolve({
                distanceMeters: Number.isFinite(distM) ? distM : 0,
                durationMinutes: mins,
                walkingMeters: walkM,
                transfers,
                fareYuan,
                bikeMinutes,
                departureTime: wpDeparture,
              });
            } else {
              resolve(undefined);
            }
          }
        );
      }),
      new Promise<DrivingRouteStats | undefined>((resolve) => {
        const drv = new AMap.Driving({ extensions: 'all' });
        drv.search(
          new AMap.LngLat(coord.lng, coord.lat),
          new AMap.LngLat(wp.coord.lng, wp.coord.lat),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (status: string, result: any) => {
            const route = result?.routes?.[0];
            if (status === 'complete' && route) {
              const distM = Math.round(Number(route.distance ?? 0));
              const mins = Math.max(1, Math.round(Number(route.time ?? 0) / 60));
              const tolls = Number(route.tolls ?? 0);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const steps: DrivingStepInput[] = (route.steps ?? []).map((s: any) => ({
                road: s.road,
                instruction: s.instruction,
                distanceMeters: Math.round(Number(s.distance ?? 0)),
                durationSeconds: Math.round(Number(s.time ?? s.duration ?? 0)),
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                tmcs: (s.tmcs ?? []).map((t: any) => ({
                  distance: Math.round(Number(t.distance ?? 0)),
                  status: t.status || '',
                })),
              }));
              const peakEst = estimateMorningPeakFromSteps({
                from: coord,
                to: wp.coord,
                totalDistanceMeters: distM,
                apiDurationMinutes: mins,
                steps,
                departureTime: wpDeparture,
              });
              resolve({
                distanceMeters: Number.isFinite(distM) ? distM : 0,
                durationMinutes: mins,
                freeFlowMinutes: peakEst.freeFlowMinutes,
                morningPeakMinutes: peakEst.morningPeakMinutes,
                peakMultiplier: peakEst.peakMultiplier,
                congestedRoads: peakEst.congestedRoads,
                congestedSharePct: peakEst.congestedSharePct,
                directionType: peakEst.directionType,
                peakSource: peakEst.peakSource,
                departureTime: wpDeparture,
                tollsYuan: Number.isFinite(tolls) && tolls > 0 ? Math.round(tolls) : undefined,
              });
            } else {
              resolve(undefined);
            }
          }
        );
      }),
    ]);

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

  return {
    id: `jsapi-${coord.lat.toFixed(5)}-${coord.lng.toFixed(5)}`,
    name: explicitName || geoInfo.name,
    address: explicitAddress || geoInfo.address,
    district: geoInfo.district,
    coord,
    sourceMode: 'jsapi',
    fetchedAt: new Date().toISOString(),
    nearestMetroWalkMeters,
    nearestMetroWalkMinutes,
    commuteLegs,
    pois,
    rawRiskCandidates,
  };
}
