import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Car,
  ChevronDown,
  ChevronUp,
  MapPin,
  Train,
} from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import {
  BUILDING_TYPE_META,
  DIMENSION_META,
  FLOORPLAN_CRITERIA,
  FLOOR_TIER_META,
  PARKING_EASE_META,
  getFloorTierMeta,
} from '../engine/presets';
import {
  DEFAULT_TARGET_MONTHLY_BUDGET,
  computeEffectiveMonthlyCost,
  computeValueBreakdown,
  formatDistanceKm,
} from '../engine/scoring';
import type {
  BuildingType,
  DimensionKey,
  FloorTier,
  FloorplanRating,
  HouseMeta,
  ParkingEase,
  PoiItem,
  ScoreReport,
} from '../types/rental';

interface ScoreDetailPanelProps {
  report: ScoreReport | null;
  isSaved: boolean;
  initialMeta?: HouseMeta;
  targetBudget?: number;
  onSaveCandidate: (customName: string, meta: HouseMeta) => void;
  onPreviewMetaChange?: (meta: HouseMeta) => void;
  onFocusPoi: (poi: PoiItem) => void;
}

const DIM_KEYS: DimensionKey[] = [
  'commute',
  'living',
  'amenities',
  'parking',
  'noise',
  'floorplan',
];

const GRADE_STYLE: Record<string, string> = {
  S: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm ring-1 ring-emerald-700/20',
  A: 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm ring-1 ring-blue-700/20',
  B: 'bg-gradient-to-br from-amber-400 to-amber-500 text-white shadow-sm ring-1 ring-amber-600/20',
  C: 'bg-gradient-to-br from-orange-400 to-orange-500 text-white shadow-sm ring-1 ring-orange-600/20',
  D: 'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-sm ring-1 ring-rose-700/20',
};

const GRADE_HEADER_TINT: Record<string, string> = {
  S: 'bg-gradient-to-br from-emerald-50/75 via-white to-white',
  A: 'bg-gradient-to-br from-blue-50/75 via-white to-white',
  B: 'bg-gradient-to-br from-amber-50/70 via-white to-white',
  C: 'bg-gradient-to-br from-orange-50/70 via-white to-white',
  D: 'bg-gradient-to-br from-rose-50/75 via-white to-white',
};

export function ScoreDetailPanel({
  report,
  isSaved,
  initialMeta,
  targetBudget = DEFAULT_TARGET_MONTHLY_BUDGET,
  onSaveCandidate,
  onPreviewMetaChange,
  onFocusPoi,
}: ScoreDetailPanelProps) {
  const [expandedDim, setExpandedDim] = useState<DimensionKey | null>('commute');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [monthlyRent, setMonthlyRent] = useState('');
  const [monthlyParkingFee, setMonthlyParkingFee] = useState('');
  const [parkingEase, setParkingEase] = useState<ParkingEase | ''>('');
  const [buildingType, setBuildingType] = useState<BuildingType>('elevator_high_rise');
  const [floorTier, setFloorTier] = useState<FloorTier | ''>('');
  const [floorplanRating, setFloorplanRating] = useState<FloorplanRating>({});
  const [layout, setLayout] = useState('');
  const [areaSqm, setAreaSqm] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!report) return;
    setCustomName(report.name);
    setMonthlyRent(initialMeta?.monthlyRent ? String(initialMeta.monthlyRent) : '');
    setMonthlyParkingFee(initialMeta?.monthlyParkingFee ? String(initialMeta.monthlyParkingFee) : '');
    setParkingEase(initialMeta?.parkingEase ?? '');
    setBuildingType(initialMeta?.buildingType ?? 'elevator_high_rise');
    setFloorTier(initialMeta?.floorTier ?? '');
    setFloorplanRating(initialMeta?.floorplanRating ?? {});
    setLayout(initialMeta?.layout ?? '');
    setAreaSqm(initialMeta?.areaSqm ? String(initialMeta.areaSqm) : '');
    setNotes(initialMeta?.notes ?? '');
    setShowSaveForm(false);
  }, [report?.locationId, report?.name, initialMeta]);

  if (!report) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-400">
        <MapPin className="mb-2 h-8 w-8 text-slate-300" />
        <p className="text-sm font-medium text-slate-600">请在左侧地图搜索小区或点击任意位置</p>
        <p className="mt-1 text-xs">系统将自动从通勤、生活、医疗绿地、停车、噪音及户型评分生成透明打分报告</p>
      </div>
    );
  }

  const radarData = DIM_KEYS.map((k) => ({
    dimension: DIMENSION_META[k].shortLabel,
    score: report.dimensions[k].score,
    fullMark: 100,
  }));

  const parsedRent = monthlyRent ? Number(monthlyRent) : undefined;
  const parsedParkingFee = monthlyParkingFee ? Number(monthlyParkingFee) : undefined;
  const parsedArea = areaSqm ? Number(areaSqm) : undefined;
  const previewEffectiveCost = computeEffectiveMonthlyCost(parsedRent, parsedParkingFee);
  const previewVb = computeValueBreakdown(
    report.finalScore,
    parsedRent,
    parsedParkingFee,
    targetBudget,
    parsedArea
  );

  const hasFloorplanInput = (fp: FloorplanRating): boolean =>
    Boolean(
      fp.orientation ||
        fp.layoutQuality ||
        fp.elevatorFloor ||
        fp.decoration ||
        fp.spaceComfort ||
        (fp.manualScore != null && Number.isFinite(fp.manualScore))
    );

  const buildMeta = (fpOverride?: FloorplanRating): HouseMeta => {
    const fp = fpOverride ?? floorplanRating;
    return {
      monthlyRent:
        parsedRent && Number.isFinite(parsedRent) && parsedRent > 0 ? parsedRent : undefined,
      monthlyParkingFee:
        parsedParkingFee && Number.isFinite(parsedParkingFee) && parsedParkingFee > 0
          ? parsedParkingFee
          : undefined,
      parkingEase: parkingEase || undefined,
      buildingType,
      floorTier: floorTier || undefined,
      floorplanRating: hasFloorplanInput(fp) ? fp : undefined,
      layout: layout.trim() || undefined,
      areaSqm: areaSqm && Number(areaSqm) > 0 ? Number(areaSqm) : undefined,
      notes: notes.trim() || undefined,
    };
  };

  const updateFloorplan = (patch: Partial<FloorplanRating>) => {
    const next: FloorplanRating = { ...floorplanRating, ...patch };
    setFloorplanRating(next);
    onPreviewMetaChange?.(buildMeta(next));
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCandidate(customName.trim() || report.name, buildMeta());
    setShowSaveForm(false);
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-white">
      {/* Header Summary Card */}
      <div className={`border-b border-slate-200/80 p-4 ${GRADE_HEADER_TINT[report.grade] ?? 'bg-white'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200/80">
                {report.sourceMode === 'demo' ? '演示样本' : '高德实时'}
              </span>
              {report.district && (
                <span className="text-xs font-medium text-slate-500">{report.district}</span>
              )}
            </div>
            <h2 className="mt-1.5 truncate text-base font-extrabold tracking-tight text-slate-900" title={report.name}>
              {report.name}
            </h2>
            <p className="mt-0.5 line-clamp-1 text-xs text-slate-500" title={report.address}>
              {report.address}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <div className="text-right">
              <div className="text-3xl font-black leading-none tracking-tight tabular-nums text-slate-900">
                {report.finalScore}
                <span className="text-xs font-medium text-slate-400"> /100</span>
              </div>
              {report.totalRiskDeduction > 0 && (
                <div className="mt-1 text-[11px] font-semibold tabular-nums text-rose-600">
                  基分 {report.baseScore} · 避坑 -{report.totalRiskDeduction}
                </div>
              )}
            </div>
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl text-base font-black ${GRADE_STYLE[report.grade]}`}
            >
              {report.grade}
            </div>
          </div>
        </div>

        {/* Nearest Metro & Commute Quick Pills */}
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-blue-800">
            <Train className="h-3.5 w-3.5" />
            {report.nearestMetro
              ? `${report.nearestMetro.name} · 步行约 ${report.nearestMetroWalkMeters}m (${report.nearestMetroWalkMinutes}分)`
              : '1.5km 内暂无地铁站'}
          </span>
          {report.effectiveMonthlyCost != null && (
            <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700">
              合计月支出 ¥{report.effectiveMonthlyCost}
              {report.monthlyParkingFee ? ` (含停车¥${report.monthlyParkingFee})` : ''}
              {report.valueBreakdown?.unitPricePerSqm != null
                ? ` · ¥${report.valueBreakdown.unitPricePerSqm}/㎡`
                : ''}
            </span>
          )}
          {report.valueBreakdown && (
            <span
              className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-1 font-medium text-emerald-700"
              title={`目标预算 ¥${report.valueBreakdown.targetBudget}，${
                report.valueBreakdown.budgetDiff <= 0
                  ? `省 ¥${Math.abs(report.valueBreakdown.budgetDiff)}`
                  : `超 ¥${report.valueBreakdown.budgetDiff}`
              }；价格力 ${report.valueBreakdown.priceScore} 分${
                report.valueBreakdown.cappedByQuality ? '（触发品质防虚高封顶）' : ''
              }`}
            >
              性价比 {report.valueBreakdown.score}分 · {report.valueBreakdown.grade}
              {report.valueBreakdown.label}（
              {report.valueBreakdown.budgetDiff <= 0
                ? `省¥${Math.abs(report.valueBreakdown.budgetDiff)}`
                : `超¥${report.valueBreakdown.budgetDiff}`}
              ）
            </span>
          )}
          {report.parkingEase && (
            <span className="inline-flex items-center rounded-md bg-cyan-50 px-2 py-1 font-medium text-cyan-700">
              {PARKING_EASE_META[report.parkingEase].shortLabel}
            </span>
          )}
          {report.floorTier && (
            <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-1 font-medium text-rose-700">
              {(report.buildingType === 'low_rise_walkup' ? '多层 · ' : '') +
                getFloorTierMeta(report.floorTier, report.buildingType ?? 'elevator_high_rise')
                  .shortLabel}
            </span>
          )}
        </div>

        {/* Transit vs Driving Commute Breakdown */}
        {report.commuteLegs.length > 0 && (
          <div className="mt-2.5 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
            <div className="flex items-center justify-between font-bold text-slate-700">
              <span>通勤距离与耗时统计（公共交通 / 自驾早高峰）</span>
              {report.commuteLegs.length === 2 && (
                <span className="font-medium text-blue-700">
                  双人等分 · 各占总分 {(report.weights.commute / 2).toFixed(1)}%
                </span>
              )}
            </div>
            {report.commuteLegs.map((leg) => (
              <div
                key={leg.workplaceId}
                className="rounded-md border border-slate-200/80 bg-white px-2.5 py-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    {leg.workplaceLabel} · {leg.workplaceName}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      leg.mode === 'driving'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {leg.mode === 'driving' ? '自驾计分' : '公交计分'}
                    {report.commuteLegs.length === 2
                      ? ` · ${(report.weights.commute / 2).toFixed(1)}%`
                      : ''}
                  </span>
                </div>
                <div className="mt-1 space-y-1 text-slate-600">
                  <div className="flex items-start gap-1">
                    <Train className="mt-0.5 h-3 w-3 shrink-0 text-blue-600" />
                    <span>
                      公交：
                      {leg.transit
                        ? `${formatDistanceKm(leg.transit.distanceMeters)} · ${leg.transit.durationMinutes}分 (${leg.transit.transfers}换乘 · 票价¥${leg.transit.fareYuan ?? 3} · 步行${leg.transit.walkingMeters}m${leg.transit.bikeMinutes ? `/骑行${leg.transit.bikeMinutes}分` : ''})`
                        : '暂无'}
                    </span>
                  </div>
                  <div className="flex items-start gap-1">
                    <Car className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                    <span>
                      自驾：
                      {leg.driving
                        ? `${formatDistanceKm(leg.driving.distanceMeters)} · 早高峰约${leg.driving.morningPeakMinutes ?? leg.driving.durationMinutes}分 (畅通${leg.driving.freeFlowMinutes ?? leg.driving.durationMinutes}分·×${(leg.driving.peakMultiplier ?? 1.45).toFixed(2)})${leg.driving.congestedRoads?.length ? ` · 拥堵：${leg.driving.congestedRoads.slice(0, 2).join('、')}` : ' · 无核心拥堵高架/隧道'}`
                        : '暂无'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Action: Save / Update Candidate */}
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowSaveForm((v) => !v)}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
              isSaved
                ? 'border border-emerald-200 bg-emerald-50/90 text-emerald-700 hover:bg-emerald-100/80'
                : 'bg-gradient-to-r from-slate-900 to-slate-800 text-white shadow-xs hover:from-slate-800 hover:to-slate-700'
            }`}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="h-4 w-4" />
                已收藏（点击更新月租 / 备注）
              </>
            ) : (
              <>
                <BookmarkPlus className="h-4 w-4" />
                收藏到候选房源（可填月租算性价比 & PK）
              </>
            )}
          </button>

          {showSaveForm && (
            <form
              onSubmit={handleSaveSubmit}
              className="mt-2.5 space-y-2.5 rounded-xl border border-slate-200/90 bg-slate-50/90 p-3 shadow-xs"
            >
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  房源别名
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    基础月租(元)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="如 6500"
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    月停车费(元，合并入月租)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="如 500"
                    value={monthlyParkingFee}
                    onChange={(e) => setMonthlyParkingFee(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  楼栋类型（区分 6 层老破小与电梯高层）
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(BUILDING_TYPE_META) as BuildingType[]).map((bt) => {
                    const active = buildingType === bt;
                    return (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => {
                          setBuildingType(bt);
                          onPreviewMetaChange?.({
                            ...buildMeta(),
                            buildingType: bt,
                          });
                        }}
                        title={BUILDING_TYPE_META[bt].description}
                        className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-semibold transition ${
                          active
                            ? 'border-blue-500 bg-blue-50 text-blue-800'
                            : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400'
                        }`}
                      >
                        {BUILDING_TYPE_META[bt].label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col justify-between">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    小区停车便利度
                  </label>
                  <select
                    value={parkingEase}
                    onChange={(e) => {
                      const nextEase = (e.target.value as ParkingEase | '') || '';
                      setParkingEase(nextEase);
                      onPreviewMetaChange?.({
                        ...buildMeta(),
                        parkingEase: nextEase || undefined,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">自动按周边估算</option>
                    {(Object.keys(PARKING_EASE_META) as ParkingEase[]).map((k) => (
                      <option key={k} value={k}>
                        {PARKING_EASE_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col justify-between">
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    {report.risks.some((r) => r.type === 'flight_path')
                      ? '楼层档位（航道噪音）'
                      : buildingType === 'low_rise_walkup'
                        ? '楼层档位（6层老破小）'
                        : '楼层档位（采光/防漏）'}
                  </label>
                  <select
                    value={floorTier}
                    onChange={(e) => {
                      const nextFloor = (e.target.value as FloorTier | '') || '';
                      setFloorTier(nextFloor);
                      onPreviewMetaChange?.({
                        ...buildMeta(),
                        floorTier: nextFloor || undefined,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">
                      {report.risks.some((r) => r.type === 'flight_path')
                        ? '未指定（按中楼层基准）'
                        : buildingType === 'low_rise_walkup'
                          ? '未指定（按常规2-3层基准）'
                          : '未指定（常规中层基准）'}
                    </option>
                    {(Object.keys(FLOOR_TIER_META) as FloorTier[]).map((k) => {
                      const spec = getFloorTierMeta(k, buildingType);
                      return (
                        <option key={k} value={k}>
                          {report.risks.some((r) => r.type === 'flight_path')
                            ? spec.label
                            : spec.normalLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    户型
                  </label>
                  <input
                    type="text"
                    placeholder="如 1室1厅"
                    value={layout}
                    onChange={(e) => setLayout(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    面积(㎡)
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="如 48"
                    value={areaSqm}
                    onChange={(e) => setAreaSqm(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Floorplan Rating Subsection */}
              <div className="space-y-1.5 rounded-md border border-violet-200 bg-violet-50/50 p-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-violet-900">
                  <span>户型评分（实时计入总分：{report.dimensions.floorplan.score}分）</span>
                  <div className="flex items-center gap-1 font-normal">
                    <span className="text-[10px] text-slate-500">或直输:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="0-100"
                      value={floorplanRating.manualScore ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        updateFloorplan({
                          manualScore:
                            raw === '' ? undefined : Math.max(0, Math.min(100, Math.round(Number(raw)))),
                        });
                      }}
                      className="w-16 rounded border border-violet-300 bg-white px-1.5 py-0.5 text-center text-[11px] font-semibold text-violet-700 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={floorplanRating.orientation ?? ''}
                    onChange={(e) =>
                      updateFloorplan({
                        orientation:
                          (e.target.value as FloorplanRating['orientation']) || undefined,
                        manualScore: undefined,
                      })
                    }
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                  >
                    <option value="">采光朝向（默认基准）</option>
                    {FLOORPLAN_CRITERIA.orientation.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={floorplanRating.layoutQuality ?? ''}
                    onChange={(e) =>
                      updateFloorplan({
                        layoutQuality:
                          (e.target.value as FloorplanRating['layoutQuality']) || undefined,
                        manualScore: undefined,
                      })
                    }
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                  >
                    <option value="">户型格局（默认基准）</option>
                    {FLOORPLAN_CRITERIA.layoutQuality.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={floorplanRating.elevatorFloor ?? ''}
                    onChange={(e) =>
                      updateFloorplan({
                        elevatorFloor:
                          (e.target.value as FloorplanRating['elevatorFloor']) || undefined,
                        manualScore: undefined,
                      })
                    }
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                  >
                    <option value="">电梯楼层（默认基准）</option>
                    {FLOORPLAN_CRITERIA.elevatorFloor.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={floorplanRating.decoration ?? ''}
                    onChange={(e) =>
                      updateFloorplan({
                        decoration:
                          (e.target.value as FloorplanRating['decoration']) || undefined,
                        manualScore: undefined,
                      })
                    }
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                  >
                    <option value="">装修家电（默认基准）</option>
                    {FLOORPLAN_CRITERIA.decoration.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <select
                  value={floorplanRating.spaceComfort ?? ''}
                  onChange={(e) =>
                    updateFloorplan({
                      spaceComfort:
                        (e.target.value as FloorplanRating['spaceComfort']) || undefined,
                      manualScore: undefined,
                    })
                  }
                  className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                >
                  <option value="">空间与阳台（默认基准）</option>
                  {FLOORPLAN_CRITERIA.spaceComfort.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  看房备注（楼层 / 电梯 / 朝向 / 隔音实测）
                </label>
                <input
                  type="text"
                  placeholder="如：中高层朝南、有电梯、双层玻璃"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-600">
                  {previewEffectiveCost != null
                    ? `合计月支出 ¥${previewEffectiveCost}${
                        previewVb
                          ? ` · 性价比 ${previewVb.score}分(${previewVb.grade}${previewVb.label})${
                              previewVb.unitPricePerSqm != null
                                ? ` · ¥${previewVb.unitPricePerSqm}/㎡`
                                : ''
                            }`
                          : ''
                      }`
                    : '填月租/停车费可合并计算总成本与性价比'}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowSaveForm(false)}
                    className="rounded-md px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    确认保存
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Mini Radar */}
      <div className="mx-4 my-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2">
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarData} outerRadius="72%">
              <PolarGrid stroke="#e2e8f0" />
              <PolarAngleAxis
                dataKey="dimension"
                tick={{ fill: '#475569', fontSize: 11, fontWeight: 600 }}
              />
              <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
              <Radar
                dataKey="score"
                stroke="#2563eb"
                fill="#3b82f6"
                fillOpacity={0.26}
                strokeWidth={2}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 300m Noise / Risk Section */}
      <div className="border-b border-slate-200 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            噪音源与避坑检测（含地铁沿线 / 飞机航道）
          </h3>
          <span className="text-xs font-semibold text-rose-600">
            噪音分 {report.dimensions.noise.score}/100
            {report.totalRiskDeduction > 0 ? ` · 嫌恶扣 ${report.totalRiskDeduction}分` : ''}
          </span>
        </div>

        {report.risks.some((r) => r.type === 'flight_path') && (
          <div className="mb-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="font-semibold text-slate-700">
                航道下高低楼层体感差异大，点选楼栋与楼层实时重算：
              </span>
              <div className="flex items-center gap-1">
                {(Object.keys(BUILDING_TYPE_META) as BuildingType[]).map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => {
                      setBuildingType(bt);
                      onPreviewMetaChange?.({ ...buildMeta(), buildingType: bt });
                    }}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                      buildingType === bt
                        ? 'bg-slate-800 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {BUILDING_TYPE_META[bt].shortLabel}
                  </button>
                ))}
                {floorTier && (
                  <button
                    type="button"
                    onClick={() => {
                      setFloorTier('');
                      onPreviewMetaChange?.({ ...buildMeta(), floorTier: undefined });
                    }}
                    className="ml-1 text-slate-400 hover:text-slate-700"
                  >
                    重置
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(Object.keys(FLOOR_TIER_META) as FloorTier[]).map((k) => {
                const active = floorTier === k;
                const spec = getFloorTierMeta(k, buildingType);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      const next: FloorTier | '' = active ? '' : k;
                      setFloorTier(next);
                      onPreviewMetaChange?.({
                        ...buildMeta(),
                        floorTier: next || undefined,
                      });
                    }}
                    title={spec.description}
                    className={`rounded-md border px-1.5 py-1 text-[10px] font-semibold transition ${
                      active
                        ? 'border-rose-500 bg-rose-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300'
                    }`}
                  >
                    {spec.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {report.risks.length === 0 ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800">
            未检测到 300m 内高架/高架轨交/铁路/变电站等设施，且不在虹桥/浦东主要飞机起降航道内。
          </div>
        ) : (
          <div className="space-y-2">
            {report.risks.map((risk) => {
              const boxClass =
                risk.severity === 'high'
                  ? 'border-rose-200 bg-rose-50 text-rose-900'
                  : risk.severity === 'medium'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-sky-200 bg-sky-50 text-sky-900';
              return (
                <div key={risk.id} className={`rounded-lg border p-2.5 text-xs ${boxClass}`}>
                  <div className="flex items-center justify-between font-semibold">
                    <span>{risk.name}</span>
                    <span>
                      {risk.distance}m · {risk.category === 'noise' ? `噪音维 -${risk.deduction}分` : `总分 -${risk.deduction}分`}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed opacity-90">{risk.advice}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6 Dimensions Accordion */}
      <div className="space-y-2 px-4 py-3">
        {DIM_KEYS.map((key) => {
          const dim = report.dimensions[key];
          const isOpen = expandedDim === key;
          const weightPct = Math.round(report.weights[key]);
          return (
            <div
              key={key}
              className={`rounded-xl border transition ${
                isOpen
                  ? 'border-slate-300/90 bg-slate-50/70 shadow-2xs'
                  : 'border-slate-200/80 bg-white hover:border-slate-300/80'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedDim(isOpen ? null : key)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left"
              >
                <div className="min-w-0 flex-1 pr-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: DIMENSION_META[key].color }}
                    />
                    <span className="text-xs font-bold text-slate-900">{dim.label}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-500">
                      {weightPct}%
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">{dim.summary}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-right">
                    <span className="text-sm font-extrabold tabular-nums text-slate-900">
                      {dim.score}
                    </span>
                    <div className="mt-0.5 h-1 w-10 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${dim.score}%`,
                          backgroundColor: DIMENSION_META[key].color,
                        }}
                      />
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-400" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-slate-200/70 px-3 pb-3 pt-2.5 space-y-2.5">
                  <p className="text-[11px] leading-relaxed text-slate-600">{dim.summary}</p>
                  <div className="space-y-1.5 rounded-lg bg-white p-2.5 ring-1 ring-slate-200/70">
                    {dim.subMetrics.map((sub) => (
                      <div key={sub.label} className="text-[11px]">
                        <div className="flex items-center justify-between font-medium text-slate-700">
                          <span>{sub.label}</span>
                          <span className="font-semibold tabular-nums">{sub.score} 分</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${sub.score}%`,
                                backgroundColor: DIMENSION_META[key].color,
                              }}
                            />
                          </div>
                          <span className="max-w-48 truncate text-[10px] text-slate-500">
                            {sub.detail}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {dim.matchedPois.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        周边代表点位（点击在地图高亮）
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {dim.matchedPois.map((poi) => (
                          <button
                            key={poi.id}
                            type="button"
                            onClick={() => onFocusPoi(poi)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:border-blue-400 hover:bg-blue-50/40 hover:text-blue-700"
                          >
                            {poi.name} · {poi.distance}m
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
