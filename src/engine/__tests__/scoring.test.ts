import { describe, expect, it } from 'vitest';
import { evaluateFlightNoise } from '../flightCorridors';
import { evaluateDemoLocation } from '../../data/shanghaiDemoData';
import { DEFAULT_WEIGHTS, WEIGHT_PRESETS } from '../presets';
import {
  calculateShanghaiMetroFare,
  classifyShanghaiCommuteDirection,
  estimateMorningPeakDriving,
  estimateMorningPeakFromSteps,
  getNextWorkdayDeparture,
  isCurrentlyShanghaiMorningPeak,
} from '../shanghaiTraffic';
import {
  computeEffectiveMonthlyCost,
  computeScoreReport,
  computeValueBreakdown,
  computeValueIndex,
  metroWalkDecay,
  normalizeMetroStationName,
  normalizeWeights,
  scoreAmenities,
  scoreCommute,
  scoreDrivingLeg,
  scoreFloorplan,
  scoreLiving,
  scoreNoise,
  scoreParking,
  scoreRisks,
  scoreTransitLeg,
} from '../scoring';
import type { LocationRawData, PoiCategory, PoiItem } from '../../types/rental';

function makePoi(
  name: string,
  category: PoiCategory,
  distance: number,
  linesText?: string
): PoiItem {
  return {
    id: `${category}-${name}-${distance}`,
    name,
    category,
    distance,
    linesText,
    coord: { lat: 31.22, lng: 121.45 },
  };
}

function makeBaseRaw(overrides: Partial<LocationRawData> = {}): LocationRawData {
  return {
    id: 'test-loc',
    name: '测试小区',
    address: '上海市测试路100号',
    district: '静安区',
    coord: { lat: 31.22, lng: 121.45 },
    sourceMode: 'demo',
    fetchedAt: '2026-12-03T00:00:00Z',
    nearestMetroWalkMeters: 350,
    nearestMetroWalkMinutes: 5,
    commuteLegs: [],
    pois: {
      metro: [makePoi('静安寺站', 'metro', 280, '2号线;7号线;14号线')],
      convenience: [makePoi('全家', 'convenience', 120), makePoi('罗森', 'convenience', 240)],
      restaurant: Array.from({ length: 12 }, (_, i) => makePoi(`餐馆${i}`, 'restaurant', 150 + i * 20)),
      fresh_market: [makePoi('盒马鲜生', 'fresh_market', 360), makePoi('菜市场', 'fresh_market', 420)],
      mall: [makePoi('嘉里中心', 'mall', 450)],
      cafe: [makePoi('Manner', 'cafe', 200), makePoi('星巴克', 'cafe', 300)],
      gym: [makePoi('乐刻', 'gym', 350)],
      cinema: [makePoi('百丽宫', 'cinema', 500)],
      pharmacy: [makePoi('益丰药房', 'pharmacy', 180)],
      community_hospital: [makePoi('社区医院', 'community_hospital', 650)],
      tier3_hospital: [makePoi('华山医院', 'tier3_hospital', 1100)],
      park: [makePoi('口袋公园', 'park', 260)],
      major_park: [makePoi('静安公园', 'major_park', 420)],
      parking: [makePoi('小区地下车库', 'parking', 80), makePoi('商业停车场', 'parking', 220)],
      ev_charging: [makePoi('特来电超级充电站', 'ev_charging', 320)],
    },
    rawRiskCandidates: [],
    ...overrides,
  };
}

describe('metroWalkDecay', () => {
  it('follows piecewise Shanghai walk distance decay boundaries', () => {
    expect(metroWalkDecay(0)).toBe(100);
    expect(metroWalkDecay(400)).toBe(100);
    expect(metroWalkDecay(800)).toBe(72);
    expect(metroWalkDecay(1500)).toBe(20);
    expect(metroWalkDecay(2500)).toBe(0);
    expect(metroWalkDecay(3000)).toBe(0);
    expect(metroWalkDecay(null)).toBe(0);
  });
});

describe('scoreCommute dual mode', () => {
  it('scores metro proximity and line coverage when no workplace is provided', () => {
    const raw = makeBaseRaw({ commuteLegs: [] });
    const dim = scoreCommute(raw);
    expect(dim.score).toBe(100);
    expect(dim.subMetrics.length).toBe(2);
  });

  it('splits dual-partner commute equally (50% + 50%) so each person contributes half of commute weight', () => {
    const dual = makeBaseRaw({
      commuteLegs: [
        {
          workplaceId: '1',
          workplaceLabel: '我',
          workplaceName: 'A',
          mode: 'transit',
          distanceMeters: 8500,
          durationMinutes: 25,
          walkingMeters: 400,
          transfers: 0,
          transit: { distanceMeters: 8500, durationMinutes: 25, walkingMeters: 400, transfers: 0, fareYuan: 5 },
          summary: '',
        },
        {
          workplaceId: '2',
          workplaceLabel: '伴侣',
          workplaceName: 'B',
          mode: 'transit',
          distanceMeters: 28000,
          durationMinutes: 80,
          walkingMeters: 1600,
          transfers: 2,
          transit: { distanceMeters: 28000, durationMinutes: 80, walkingMeters: 1600, transfers: 2, fareYuan: 8 },
          summary: '',
        },
      ],
    });
    const leg1Score = scoreTransitLeg({ durationMinutes: 25, walkingMeters: 400, transfers: 0, fareYuan: 5 });
    const leg2Score = scoreTransitLeg({ durationMinutes: 80, walkingMeters: 1600, transfers: 2, fareYuan: 8 });
    const expected = Math.round((leg1Score + leg2Score) / 2);

    const res = scoreCommute(dual, undefined, 25);
    expect(res.score).toBe(expected);
    expect(res.subMetrics).toHaveLength(2);
    expect(res.subMetrics[0]?.label).toContain('占总分 12.5%');
    expect(res.subMetrics[1]?.label).toContain('占总分 12.5%');
  });

  it('scores transit across duration, walk/bike access, transfers, and Dec 2026 Shanghai metro fare', () => {
    expect(calculateShanghaiMetroFare(3000)).toBe(3);
    expect(calculateShanghaiMetroFare(6000)).toBe(4);
    expect(calculateShanghaiMetroFare(10000)).toBe(5);
    expect(calculateShanghaiMetroFare(15000)).toBe(6);
    expect(calculateShanghaiMetroFare(20000)).toBe(7);
    expect(calculateShanghaiMetroFare(28000)).toBe(8);
    expect(calculateShanghaiMetroFare(35000)).toBe(9);
    expect(calculateShanghaiMetroFare(45000)).toBe(10);
    expect(calculateShanghaiMetroFare(60000)).toBe(11);

    const cheapDirect = scoreTransitLeg({ durationMinutes: 25, walkingMeters: 400, transfers: 0, fareYuan: 3 });
    const priceyTransfer = scoreTransitLeg({ durationMinutes: 45, walkingMeters: 1400, transfers: 2, fareYuan: 8 });
    expect(cheapDirect).toBeGreaterThan(priceyTransfer);
  });

  it('scores morning-peak driving using bottleneck congestion & directionality and switches cleanly', () => {
    const offPeakNow = new Date('2026-12-03T14:00:00+08:00');
    const qibao = { lat: 31.155, lng: 121.35 };
    const lujiazui = { lat: 31.2397, lng: 121.4998 };

    const smoothEst = estimateMorningPeakDriving(12000, 22, [], {
      from: qibao,
      to: lujiazui,
      departureTime: '08:30',
      now: offPeakNow,
    });
    const congestedEst = estimateMorningPeakDriving(
      12000,
      22,
      ['南北高架路', '延安东路隧道'],
      {
        from: qibao,
        to: lujiazui,
        departureTime: '08:30',
        now: offPeakNow,
      }
    );
    expect(smoothEst.directionType).toBe('inbound_cbd');
    expect(congestedEst.peakMultiplier).toBeGreaterThan(smoothEst.peakMultiplier);
    expect(congestedEst.morningPeakMinutes).toBeGreaterThan(smoothEst.morningPeakMinutes);

    const smoothScore = scoreDrivingLeg({ morningPeakMinutes: smoothEst.morningPeakMinutes, congestedCount: 0 });
    const congestedScore = scoreDrivingLeg({ morningPeakMinutes: congestedEst.morningPeakMinutes, congestedCount: 2 });
    expect(smoothScore).toBeGreaterThan(congestedScore);

    const farFromMetro = makeBaseRaw({
      nearestMetroWalkMeters: 2200,
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('郊区地铁站', 'metro', 1800, '16号线')],
      },
      commuteLegs: [
        {
          workplaceId: 'wp1',
          workplaceLabel: '我',
          workplaceName: '张江',
          mode: 'transit',
          distanceMeters: 16000,
          durationMinutes: 65,
          walkingMeters: 2300,
          transfers: 2,
          transit: { distanceMeters: 16000, durationMinutes: 65, walkingMeters: 2300, transfers: 2, fareYuan: 6 },
          driving: { distanceMeters: 6500, durationMinutes: 14, congestedRoads: [] },
          summary: '',
        },
      ],
    });

    const asTransit = scoreCommute(farFromMetro, { wp1: 'transit' });
    const asDriving = scoreCommute(farFromMetro, { wp1: 'driving' });

    expect(asDriving.score).toBeGreaterThan(asTransit.score);
    expect(asDriving.summary).toContain('[自驾早高峰]');
    expect(asDriving.summary).toContain('6.5km/');
  });

  it('computes Shanghai workday departure windows and morning-peak checks in UTC+8 cleanly', () => {
    const satMorning = new Date('2026-12-05T10:00:00+08:00');
    const fromSat = getNextWorkdayDeparture('08:30', satMorning);
    expect(fromSat.dateStr).toBe('2026-12-07'); // Monday
    expect(fromSat.timeStr).toBe('08:30');

    const thuEarly = new Date('2026-12-03T08:00:00+08:00');
    expect(getNextWorkdayDeparture('08:30', thuEarly).dateStr).toBe('2026-12-03');

    const thuAfter = new Date('2026-12-03T09:00:00+08:00');
    expect(getNextWorkdayDeparture('08:30', thuAfter).dateStr).toBe('2026-12-04');

    expect(isCurrentlyShanghaiMorningPeak('08:30', new Date('2026-12-03T08:20:00+08:00'))).toBe(true);
    expect(isCurrentlyShanghaiMorningPeak('08:30', new Date('2026-12-05T08:20:00+08:00'))).toBe(false);
    expect(isCurrentlyShanghaiMorningPeak('08:30', new Date('2026-12-03T18:30:00+08:00'))).toBe(false);
  });

  it('de-biases evening live TMCs, weights bottleneck segment share, and distinguishes direction & departure time', () => {
    const jingan = { lat: 31.2248, lng: 121.4423 };
    const jiadingOut = { lat: 31.34, lng: 121.25 };
    const qibao = { lat: 31.155, lng: 121.35 };
    const lujiazui = { lat: 31.2397, lng: 121.4998 };
    const jiadingSuburbA = { lat: 31.38, lng: 121.26 };
    const jiadingSuburbB = { lat: 31.36, lng: 121.24 };

    expect(classifyShanghaiCommuteDirection(qibao, lujiazui).type).toBe('inbound_cbd');
    expect(classifyShanghaiCommuteDirection(jingan, jiadingOut).type).toBe('reverse_outbound');
    expect(classifyShanghaiCommuteDirection(jiadingSuburbA, jiadingSuburbB).type).toBe('suburban_local');

    // 1. Evening peak live query (18:30) with heavy live TMC jam must de-bias back to free-flow instead of multiplying 50min * 1.65!
    const eveningOutEst = estimateMorningPeakFromSteps({
      from: jingan,
      to: jiadingOut,
      totalDistanceMeters: 22000,
      apiDurationMinutes: 50,
      departureTime: '08:30',
      now: new Date('2026-12-03T18:30:00+08:00'),
      steps: [
        {
          road: '延安高架路',
          distanceMeters: 8000,
          durationSeconds: 1500,
          tmcs: [{ distance: 8000, status: '拥堵' }],
        },
        {
          road: '嘉闵高架路',
          distanceMeters: 14000,
          durationSeconds: 1500,
          tmcs: [{ distance: 14000, status: '缓行' }],
        },
      ],
    });
    expect(eveningOutEst.peakSource).toBe('amap_v3_segment');
    expect(eveningOutEst.freeFlowMinutes).toBeLessThan(35);
    expect(eveningOutEst.morningPeakMinutes).toBeLessThan(50);

    // 2. Live morning peak query passes through AMap live duration directly
    const liveMorningEst = estimateMorningPeakFromSteps({
      from: qibao,
      to: lujiazui,
      totalDistanceMeters: 18000,
      apiDurationMinutes: 54,
      departureTime: '08:30',
      now: new Date('2026-12-03T08:20:00+08:00'),
      steps: [
        { road: '延安高架路', distanceMeters: 10000, durationSeconds: 2100 },
        { road: '延安东路隧道', distanceMeters: 3000, durationSeconds: 700 },
        { road: '世纪大道', distanceMeters: 5000, durationSeconds: 440 },
      ],
    });
    expect(liveMorningEst.peakSource).toBe('amap_live_peak');
    expect(liveMorningEst.morningPeakMinutes).toBe(54);

    // 3. Segment-length weighting + departure-time curve
    const offPeakNow = new Date('2026-12-03T14:00:00+08:00');
    const shortBottleneck = estimateMorningPeakFromSteps({
      from: qibao,
      to: lujiazui,
      totalDistanceMeters: 20000,
      apiDurationMinutes: 30,
      departureTime: '08:30',
      now: offPeakNow,
      steps: [
        { road: '延安高架路', distanceMeters: 2000, durationSeconds: 180 },
        { road: '普通快速路', distanceMeters: 18000, durationSeconds: 1620 },
      ],
    });
    const longBottleneck0830 = estimateMorningPeakFromSteps({
      from: qibao,
      to: lujiazui,
      totalDistanceMeters: 20000,
      apiDurationMinutes: 30,
      departureTime: '08:30',
      now: offPeakNow,
      steps: [
        { road: '延安高架路', distanceMeters: 14000, durationSeconds: 1260 },
        { road: '普通道路', distanceMeters: 6000, durationSeconds: 540 },
      ],
    });
    const longBottleneck0930 = estimateMorningPeakFromSteps({
      from: qibao,
      to: lujiazui,
      totalDistanceMeters: 20000,
      apiDurationMinutes: 30,
      departureTime: '09:30',
      now: offPeakNow,
      steps: [
        { road: '延安高架路', distanceMeters: 14000, durationSeconds: 1260 },
        { road: '普通道路', distanceMeters: 6000, durationSeconds: 540 },
      ],
    });

    expect(longBottleneck0830.congestedSharePct).toBe(70);
    expect(shortBottleneck.congestedSharePct).toBe(10);
    expect(longBottleneck0830.morningPeakMinutes).toBeGreaterThan(shortBottleneck.morningPeakMinutes);
    expect(longBottleneck0830.morningPeakMinutes).toBeGreaterThan(longBottleneck0930.morningPeakMinutes);
  });

  it('supports distinct morning departure times per workplace for dual-partner schedules', () => {
    const qibao = { lat: 31.153, lng: 121.346 };
    const lujiazui = { lat: 31.2397, lng: 121.4998 };

    const raw = evaluateDemoLocation(qibao, [
      {
        id: 'wp-me',
        label: '我的公司',
        name: '陆家嘴',
        coord: lujiazui,
        commuteMode: 'driving',
        departureTime: '08:30',
      },
      {
        id: 'wp-partner',
        label: '伴侣公司',
        name: '陆家嘴',
        coord: lujiazui,
        commuteMode: 'driving',
        departureTime: '09:30',
      },
    ]);

    expect(raw.commuteLegs).toHaveLength(2);
    const [leg1, leg2] = raw.commuteLegs;
    expect(leg1?.driving?.departureTime).toBe('08:30');
    expect(leg2?.driving?.departureTime).toBe('09:30');
    expect(leg1!.driving!.morningPeakMinutes!).toBeGreaterThan(
      leg2!.driving!.morningPeakMinutes!
    );

    const commute = scoreCommute(raw, { 'wp-me': 'driving', 'wp-partner': 'driving' }, 25);
    expect(commute.subMetrics[0]?.detail).toContain('08:30');
    expect(commute.subMetrics[1]?.detail).toContain('09:30');
  });
});

describe('scoreRisks & scoreNoise (7th weighted dimension, no double penalty)', () => {
  it('scores Line 3 elevated station noise impact inside noise dimension without double deduction', () => {
    const closeElevated = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('虹口足球场站', 'metro', 120, '3号线;8号线')],
      },
    });
    const medElevated = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('大柏树站', 'metro', 220, '3号线')],
      },
    });
    const farElevated = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('赤峰路站', 'metro', 400, '3号线')],
      },
    });

    const r1 = scoreRisks(closeElevated);
    const r2 = scoreRisks(medElevated);
    const r3 = scoreRisks(farElevated);

    expect(r1.risks[0]?.type).toBe('elevated_metro');
    expect(r1.risks[0]?.category).toBe('noise');
    expect(r1.risks[0]?.severity).toBe('high');
    expect(r1.totalRiskDeduction).toBe(0); // handled in weighted noise dimension

    expect(r2.risks[0]?.severity).toBe('medium');
    expect(r3.risks.length).toBe(0);

    // Deduplicate multiple exits of the same station (出口 & 入口) and ignore non-infra office false positives
    expect(normalizeMetroStationName('石龙路地铁站西北入口')).toBe('石龙路');
    expect(normalizeMetroStationName('石龙路地铁站西南出口')).toBe('石龙路');
    expect(normalizeMetroStationName('石龙路地铁站东北出口')).toBe('石龙路');
    expect(normalizeMetroStationName('静安寺地铁站1号口')).toBe('静安寺');

    const shilongMultiExit = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [
          makePoi('石龙路地铁站西北入口', 'metro', 249, '3号线'),
          makePoi('石龙路地铁站西南出口', 'metro', 259, '3号线'),
          makePoi('石龙路地铁站东北出口', 'metro', 291, '3号线'),
        ],
      },
      rawRiskCandidates: [
        {
          id: 'fp-1',
          name: '徐汇区城市管理行政执法局执法大队上海铁路南站广场执法队(石龙路)',
          type: 'railway',
          distance: 102,
          coord: { lat: 31.16, lng: 121.44 },
        },
      ],
    });
    const shilongRisks = scoreRisks(shilongMultiExit);
    expect(shilongRisks.risks).toHaveLength(1);
    expect(shilongRisks.risks[0]?.name).toBe('石龙路站（高架/地面轨交段）');
    expect(shilongRisks.risks[0]?.distance).toBe(249);
    expect(shilongRisks.risks[0]?.deduction).toBe(14);
    expect(scoreNoise(shilongMultiExit).score).toBe(86);

    const n1 = scoreNoise(closeElevated);
    const n2 = scoreNoise(medElevated);
    const n3 = scoreNoise(farElevated);
    expect(n3.score).toBeGreaterThan(n2.score);
    expect(n2.score).toBeGreaterThan(n1.score);
    expect(n3.score).toBe(100);
  });

  it('keeps non-noise env deductions (substation/waste) separate from weighted noise', () => {
    const withSubstationAndNoise = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('龙阳路站', 'metro', 60, '2号线;磁浮线')],
      },
      rawRiskCandidates: [
        { id: 'r1', name: '内环高架', type: 'elevated_road', distance: 60, coord: { lat: 31.22, lng: 121.45 } },
        { id: 'r2', name: '变电站', type: 'substation', distance: 80, coord: { lat: 31.22, lng: 121.45 } },
        { id: 'r3', name: '垃圾中转站', type: 'waste_facility', distance: 120, coord: { lat: 31.22, lng: 121.45 } },
      ],
    });
    const res = scoreRisks(withSubstationAndNoise);
    // substation (<=100m => 4) + waste_facility (<=200m => 3) = 7
    expect(res.totalRiskDeduction).toBe(7);
    expect(scoreNoise(withSubstationAndNoise).score).toBeLessThan(20);
  });

  it('deduplicates multiple AMap exits of the same metro station into a single worst noise item', () => {
    const multiExits = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [
          makePoi('静安寺地铁站1号口', 'metro', 60, '2号线;7号线'),
          makePoi('静安寺地铁站出入口', 'metro', 85, '2号线;7号线'),
          makePoi('静安寺地铁站2号口', 'metro', 94, '2号线;7号线'),
          makePoi('静安寺(地铁站)', 'metro', 119, '2号线;7号线'),
        ],
      },
    });
    const res = scoreRisks(multiExits);
    expect(res.risks).toHaveLength(1);
    expect(res.risks[0]?.distance).toBe(60);
    expect(res.risks[0]?.deduction).toBe(12);
    expect(res.totalRiskDeduction).toBe(0);
    expect(scoreNoise(multiExits).score).toBe(88);
  });

  it('applies user noise weight (0% vs 10% vs 25%) cleanly to finalScore', () => {
    const noisyRaw = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        metro: [makePoi('大柏树站', 'metro', 100, '3号线')],
      },
    });

    const w0 = { ...DEFAULT_WEIGHTS, noise: 0 };
    const w10 = { ...DEFAULT_WEIGHTS, noise: 10 };
    const w25 = { ...DEFAULT_WEIGHTS, commute: 20, noise: 25 };

    const rep0 = computeScoreReport(noisyRaw, w0);
    const rep10 = computeScoreReport(noisyRaw, w10);
    const rep25 = computeScoreReport(noisyRaw, w25);

    expect(rep0.finalScore).toBeGreaterThan(rep10.finalScore);
    expect(rep10.finalScore).toBeGreaterThan(rep25.finalScore);
  });

  it('detects Shanghai Hongqiao & Pudong flight path noise zones (江桥/华漕/七宝/祝桥/合庆 vs 静安寺/张江)', () => {
    const jiangqiao = evaluateFlightNoise({ lat: 31.245, lng: 121.334 });
    const huacao = evaluateFlightNoise({ lat: 31.218, lng: 121.326 });
    const qibao = evaluateFlightNoise({ lat: 31.153, lng: 121.346 });
    const zhuqiao = evaluateFlightNoise({ lat: 31.108, lng: 121.805 });
    const heqing = evaluateFlightNoise({ lat: 31.222, lng: 121.768 });
    const jingan = evaluateFlightNoise({ lat: 31.2248, lng: 121.4423 });
    const zhangjiang = evaluateFlightNoise({ lat: 31.2016, lng: 121.5892 });

    expect(jiangqiao?.airportId).toBe('sha');
    expect(jiangqiao?.severity).toBe('high');
    expect(huacao?.airportId).toBe('sha');
    expect(huacao?.severity).toBe('high');
    expect(qibao?.airportId).toBe('sha');
    expect(qibao?.severity).toBe('high');

    expect(zhuqiao?.airportId).toBe('pvg');
    expect(zhuqiao?.severity).toBe('high');
    expect(heqing?.airportId).toBe('pvg');
    expect(heqing?.severity).toBe('medium');

    expect(jingan).toBeNull();
    expect(zhangjiang).toBeNull();

    const qibaoRaw = makeBaseRaw({ coord: { lat: 31.153, lng: 121.346 } });
    const qibaoNoise = scoreNoise(qibaoRaw);
    expect(qibaoNoise.score).toBeLessThanOrEqual(65);
    expect(qibaoNoise.summary).toContain('虹桥');
    expect(scoreRisks(qibaoRaw).totalRiskDeduction).toBe(0);
  });

  it('differentiates low vs mid vs high vs top floors under flight paths without affecting non-flight areas', () => {
    const qibaoRaw = makeBaseRaw({ coord: { lat: 31.153, lng: 121.346 } });
    const lowNoise = scoreNoise(qibaoRaw, 'low');
    const midNoise = scoreNoise(qibaoRaw, 'mid');
    const highNoise = scoreNoise(qibaoRaw, 'high');
    const topNoise = scoreNoise(qibaoRaw, 'top');

    expect(lowNoise.score).toBeGreaterThan(midNoise.score);
    expect(midNoise.score).toBeGreaterThan(highNoise.score);
    expect(highNoise.score).toBeGreaterThan(topNoise.score);

    const lowReport = computeScoreReport(qibaoRaw, DEFAULT_WEIGHTS, { floorTier: 'low' });
    const topReport = computeScoreReport(qibaoRaw, DEFAULT_WEIGHTS, { floorTier: 'top' });
    expect(lowReport.floorTier).toBe('low');
    expect(topReport.floorTier).toBe('top');
    expect(lowReport.finalScore).toBeGreaterThan(topReport.finalScore);

    // Outside flight corridors (静安寺), floorTier should not fabricate flight noise
    expect(evaluateFlightNoise({ lat: 31.2248, lng: 121.4423 }, 'top')).toBeNull();
  });
});

describe('scoreParking & merged parking fee cost', () => {
  it('distinguishes manual parkingEase levels while factoring 300m surrounding parking POIs', () => {
    const raw = makeBaseRaw();
    const easy = scoreParking(raw, 'very_easy');
    const moderate = scoreParking(raw, 'moderate');
    const hard = scoreParking(raw, 'hard');
    const veryHard = scoreParking(raw, 'very_hard');

    expect(easy.score).toBeGreaterThan(moderate.score);
    expect(moderate.score).toBeGreaterThan(hard.score);
    expect(hard.score).toBeGreaterThan(veryHard.score);

    const noEv = makeBaseRaw({ pois: { ...makeBaseRaw().pois, ev_charging: [] } });
    expect(scoreParking(raw).score).toBeGreaterThan(scoreParking(noEv).score);
    expect(scoreParking(raw, 'moderate').score).toBeGreaterThan(
      scoreParking(noEv, 'moderate').score
    );
  });

  it('merges monthlyParkingFee into effectiveMonthlyCost and computes 0-100 budget-anchored value score', () => {
    expect(computeEffectiveMonthlyCost(6000, 1200)).toBe(7200);
    expect(computeEffectiveMonthlyCost(6000, undefined)).toBe(6000);
    expect(computeEffectiveMonthlyCost(undefined, 800)).toBe(800);
    expect(computeEffectiveMonthlyCost(undefined, undefined)).toBeNull();

    // House A: 80 pts, 6000 rent + 1200 parking = 7200 total vs House B: 80 pts, 6500 rent + 200 parking = 6700 total (budget 6500)
    const valA = computeValueIndex(80, 6000, 1200, 6500);
    const valB = computeValueIndex(80, 6500, 200, 6500);
    expect(valB!).toBeGreaterThan(valA!);

    // Comprehensive budget-anchored calibration scenarios at budget = ¥6,500
    const superGood = computeValueBreakdown(88, 5500, 0, 6500);
    expect(superGood).toMatchObject({
      score: 87,
      grade: 'S',
      label: '超值',
      budgetDiff: -1000,
      cappedByQuality: false,
    });

    const onBudgetGood = computeValueBreakdown(80, 6500, 0, 6500);
    expect(onBudgetGood).toMatchObject({ score: 78, grade: 'A', label: '划算', budgetDiff: 0 });

    const onBudgetFair = computeValueBreakdown(75, 6500, 0, 6500);
    expect(onBudgetFair).toMatchObject({ score: 75, grade: 'B', label: '合理' });

    const slightOverGood = computeValueBreakdown(88, 7500, 0, 6500);
    expect(slightOverGood).toMatchObject({
      score: 72,
      grade: 'B',
      label: '合理',
      budgetDiff: 1000,
    });

    // Low-quality cheap room (50 pts / ¥3,500) must be capped at 50 + 15 = 65 so it never outranks good 80+ rooms
    const cheapJunk = computeValueBreakdown(50, 3500, 0, 6500);
    expect(cheapJunk).toMatchObject({
      score: 65,
      grade: 'C',
      label: '一般/偏贵',
      cappedByQuality: true,
    });
    expect(onBudgetGood!.score).toBeGreaterThan(cheapJunk!.score);
    expect(superGood!.score).toBeGreaterThan(cheapJunk!.score);

    const priceyWeak = computeValueBreakdown(68, 8500, 0, 6500);
    expect(priceyWeak).toMatchObject({ score: 51, grade: 'D', label: '不划算' });

    // Area unit price is informational only and does not alter value score
    const withArea = computeValueBreakdown(80, 7000, 0, 6500, 70);
    const noArea = computeValueBreakdown(80, 7000, 0, 6500);
    expect(withArea!.unitPricePerSqm).toBe(100);
    expect(noArea!.unitPricePerSqm).toBeNull();
    expect(withArea!.score).toBe(noArea!.score);
  });
});

describe('scoreAmenities (merged medical + green) & scoreFloorplan', () => {
  it('combines medical (50%) and parks/greenways (50%) into amenities score', () => {
    const rich = makeBaseRaw();
    const medicalOnly = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        park: [],
        major_park: [],
      },
    });
    const sparse = makeBaseRaw({
      pois: {
        ...makeBaseRaw().pois,
        pharmacy: [],
        community_hospital: [],
        tier3_hospital: [],
        park: [],
        major_park: [],
      },
    });
    expect(scoreAmenities(rich).score).toBeGreaterThanOrEqual(80);
    expect(scoreAmenities(rich).score).toBeGreaterThan(scoreAmenities(medicalOnly).score);
    expect(scoreAmenities(medicalOnly).score).toBeGreaterThan(0);
    expect(scoreAmenities(sparse).score).toBe(0);

    // Removing or adding pharmacies should not alter medical/amenities score (covered by delivery)
    const noPharm = makeBaseRaw({ pois: { ...makeBaseRaw().pois, pharmacy: [] } });
    expect(scoreAmenities(rich).score).toBe(scoreAmenities(noPharm).score);
  });

  it('scores living by 3.5km mall tiers, 1km supermarket brands, and 500m coffee/tea chains', () => {
    const base = makeBaseRaw();
    const walkMall = makeBaseRaw({
      pois: { ...base.pois, mall: [makePoi('万象城', 'mall', 1800)] },
    });
    const driveMall = makeBaseRaw({
      pois: { ...base.pois, mall: [makePoi('万象城', 'mall', 3000)] },
    });
    const farMall = makeBaseRaw({
      pois: { ...base.pois, mall: [makePoi('万象城', 'mall', 4500)] },
    });
    const smallPlaza = makeBaseRaw({
      pois: { ...base.pois, mall: [makePoi('社区小商业广场', 'mall', 1800)] },
    });
    const multiMajorMall = makeBaseRaw({
      pois: {
        ...base.pois,
        mall: [makePoi('万象城', 'mall', 2000), makePoi('凯德龙之梦', 'mall', 2600)],
      },
    });
    const singleMajorMall = makeBaseRaw({
      pois: { ...base.pois, mall: [makePoi('万象城', 'mall', 2000)] },
    });

    expect(scoreLiving(walkMall).score).toBeGreaterThan(scoreLiving(driveMall).score);
    expect(scoreLiving(driveMall).score).toBeGreaterThan(scoreLiving(farMall).score);
    expect(scoreLiving(walkMall).score).toBeGreaterThan(scoreLiving(smallPlaza).score);
    expect(scoreLiving(multiMajorMall).subMetrics[0]!.score).toBe(
      scoreLiving(singleMajorMall).subMetrics[0]!.score + 5
    );

    // 500m coffee/tea brand vs non-brand & custom coffee brand preference
    const chainCoffee = makeBaseRaw({
      pois: {
        ...base.pois,
        cafe: [
          makePoi('瑞幸咖啡', 'cafe', 220),
          makePoi('蜜雪冰城', 'cafe', 310),
          makePoi('霸王茶姬', 'cafe', 420),
        ],
      },
    });
    const customCafeOnly = makeBaseRaw({
      pois: {
        ...base.pois,
        cafe: [makePoi('Grid Coffee(虹桥路店)', 'cafe', 260)],
      },
    });
    expect(scoreLiving(chainCoffee).subMetrics[2]!.score).toBeGreaterThan(75);
    expect(
      scoreLiving(customCafeOnly, { customCoffeeBrands: ['Grid Coffee'] }).subMetrics[2]!.score
    ).toBeGreaterThan(scoreLiving(customCafeOnly).subMetrics[2]!.score);

    // 1km brand supermarket vs 1.5km fallback & custom supermarket brand preference
    const nearHeMa = makeBaseRaw({
      pois: { ...base.pois, fresh_market: [makePoi('盒马鲜生', 'fresh_market', 400)] },
    });
    const farHeMa = makeBaseRaw({
      pois: { ...base.pois, fresh_market: [makePoi('盒马鲜生', 'fresh_market', 1600)] },
    });
    const customMarketOnly = makeBaseRaw({
      pois: { ...base.pois, fresh_market: [makePoi('元初食品', 'fresh_market', 350)] },
    });
    expect(scoreLiving(nearHeMa).subMetrics[1]!.score).toBeGreaterThan(
      scoreLiving(farHeMa).subMetrics[1]!.score
    );
    expect(
      scoreLiving(customMarketOnly, { customSupermarketBrands: ['元初食品'] }).subMetrics[1]!.score
    ).toBeGreaterThan(scoreLiving(customMarketOnly).subMetrics[1]!.score);
  });

  it('scores floorplan via baseline (70), structured 5-criteria rating, and manual override', () => {
    expect(scoreFloorplan(undefined).score).toBe(70);

    const great = scoreFloorplan({
      orientation: 'south_bright',
      layoutQuality: 'square_good',
      elevatorFloor: 'elevator_good',
      decoration: 'modern_clean',
      spaceComfort: 'spacious',
    });
    const poor = scoreFloorplan({
      orientation: 'north_dark',
      layoutQuality: 'odd_compact',
      elevatorFloor: 'stairs_high',
      decoration: 'old_worn',
      spaceComfort: 'cramped',
    });

    expect(great.score).toBe(100);
    expect(poor.score).toBe(24);
    expect(scoreFloorplan({ manualScore: 88 }).score).toBe(88);
  });

  it('penalizes low (daylight) and top (leak risk) floors outside flight corridors without touching noise score', () => {
    const jinganRaw = makeBaseRaw({ coord: { lat: 31.2248, lng: 121.4423 } });
    const lowReport = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, { floorTier: 'low' });
    const midReport = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, { floorTier: 'mid' });
    const highReport = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, { floorTier: 'high' });
    const topReport = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, { floorTier: 'top' });
    const defaultReport = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, {});

    // Non-flight area: noise score is identical regardless of floor tier
    expect(lowReport.dimensions.noise.score).toBe(midReport.dimensions.noise.score);
    expect(highReport.dimensions.noise.score).toBe(topReport.dimensions.noise.score);

    // Normal residential preference: mid/high > default > low (采光) > top (漏水)
    expect(midReport.dimensions.floorplan.score).toBeGreaterThan(defaultReport.dimensions.floorplan.score);
    expect(highReport.dimensions.floorplan.score).toBe(midReport.dimensions.floorplan.score);
    expect(defaultReport.dimensions.floorplan.score).toBeGreaterThan(lowReport.dimensions.floorplan.score);
    expect(lowReport.dimensions.floorplan.score).toBeGreaterThan(topReport.dimensions.floorplan.score);

    expect(lowReport.dimensions.floorplan.subMetrics[0]?.detail).toContain('采光');
    expect(topReport.dimensions.floorplan.subMetrics[0]?.detail).toContain('漏水');

    // Flight corridor area (七宝): floorplan does NOT apply non-flight adjustment
    const qibaoRaw = makeBaseRaw({ coord: { lat: 31.153, lng: 121.346 } });
    const qibaoTop = computeScoreReport(qibaoRaw, DEFAULT_WEIGHTS, { floorTier: 'top' });
    expect(qibaoTop.dimensions.floorplan.score).toBe(70);

    // 6-floor walk-up ("老破小/多层"): 2-3F best (+5), 4-5F walkup (-4), 1F low (-10), 6F top (-14)
    const walkupLow = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, {
      buildingType: 'low_rise_walkup',
      floorTier: 'low',
    });
    const walkupMid = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, {
      buildingType: 'low_rise_walkup',
      floorTier: 'mid',
    });
    const walkupHigh = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, {
      buildingType: 'low_rise_walkup',
      floorTier: 'high',
    });
    const walkupTop = computeScoreReport(jinganRaw, DEFAULT_WEIGHTS, {
      buildingType: 'low_rise_walkup',
      floorTier: 'top',
    });

    expect(walkupMid.dimensions.floorplan.score).toBeGreaterThan(
      walkupHigh.dimensions.floorplan.score
    );
    expect(walkupHigh.dimensions.floorplan.score).toBeGreaterThan(
      walkupLow.dimensions.floorplan.score
    );
    expect(walkupLow.dimensions.floorplan.score).toBeGreaterThan(
      walkupTop.dimensions.floorplan.score
    );
    expect(walkupTop.dimensions.floorplan.score).toBeLessThan(
      topReport.dimensions.floorplan.score
    );
    expect(walkupTop.dimensions.floorplan.subMetrics[0]?.detail).toContain('6楼(顶层)');

    // Under flight corridor, 6F walk-up 4-5F (0.95x) is quieter than 13F+ elevator tower (1.20x)
    const qibaoWalkupHigh = scoreNoise(qibaoRaw, 'high', 'low_rise_walkup');
    const qibaoTowerHigh = scoreNoise(qibaoRaw, 'high', 'elevator_high_rise');
    expect(qibaoWalkupHigh.score).toBeGreaterThan(qibaoTowerHigh.score);
    expect(scoreNoise(qibaoRaw, 'low', 'low_rise_walkup').score).toBeGreaterThan(
      scoreNoise(qibaoRaw, 'top', 'low_rise_walkup').score
    );
  });
});

describe('weights normalization and full report', () => {
  it('normalizes 6-dimension weights cleanly and preserves 0-100 bounds with default 10% noise', () => {
    expect(DEFAULT_WEIGHTS.noise).toBe(10);
    for (const preset of WEIGHT_PRESETS) {
      const norm = normalizeWeights(preset.weights);
      const sum =
        norm.commute +
        norm.living +
        norm.amenities +
        norm.parking +
        norm.noise +
        norm.floorplan;
      expect(Math.round(sum)).toBe(100);
    }

    const raw = makeBaseRaw();
    const report = computeScoreReport(
      raw,
      DEFAULT_WEIGHTS,
      {
        monthlyRent: 7000,
        monthlyParkingFee: 500,
        parkingEase: 'very_easy',
        areaSqm: 75,
      },
      true,
      undefined,
      undefined,
      6500
    );

    expect(report.effectiveMonthlyCost).toBe(7500);
    expect(report.finalScore).toBeGreaterThanOrEqual(0);
    expect(report.finalScore).toBeLessThanOrEqual(100);
    expect(report.valueIndex).toBe(computeValueIndex(report.finalScore, 7000, 500, 6500));
    expect(report.valueBreakdown?.unitPricePerSqm).toBe(100);
    expect(report.valueBreakdown?.targetBudget).toBe(6500);
  });
});
