import { useState } from 'react';
import { Briefcase, Car, Clock, Plus, SlidersHorizontal, Train, X } from 'lucide-react';
import {
  DIMENSION_META,
  POPULAR_SHANGHAI_WORKPLACES,
  WEIGHT_PRESETS,
} from '../engine/presets';
import { MORNING_DEPARTURE_OPTIONS } from '../engine/shanghaiTraffic';
import { normalizeWeights } from '../engine/scoring';
import type {
  AppSettings,
  CommuteMode,
  DimensionKey,
  MorningDepartureTime,
  SearchPlaceSuggestion,
  WeightConfig,
  Workplace,
} from '../types/rental';
import { searchPlaces } from '../services/geoProvider';

interface WeightAndWorkplaceBarProps {
  workplaces: Workplace[];
  onChangeWorkplaces: (next: Workplace[]) => void;
  departureTime: MorningDepartureTime;
  onChangeDepartureTime: (next: MorningDepartureTime) => void;
  targetBudget: number;
  onChangeTargetBudget: (next: number) => void;
  weights: WeightConfig;
  onChangeWeights: (next: WeightConfig) => void;
  settings: AppSettings;
  onApiError: (err: unknown) => void;
}

const DIM_KEYS: DimensionKey[] = [
  'commute',
  'living',
  'amenities',
  'parking',
  'noise',
  'floorplan',
];

export function WeightAndWorkplaceBar({
  workplaces,
  onChangeWorkplaces,
  departureTime,
  onChangeDepartureTime,
  targetBudget,
  onChangeTargetBudget,
  weights,
  onChangeWeights,
  settings,
  onApiError,
}: WeightAndWorkplaceBarProps) {
  const [wpOpen, setWpOpen] = useState(false);
  const [weightOpen, setWeightOpen] = useState(false);
  const [wpQuery, setWpQuery] = useState('');
  const [wpLabel, setWpLabel] = useState(workplaces.length === 0 ? '我的公司' : '伴侣公司');
  const [wpMode, setWpMode] = useState<CommuteMode>('transit');
  const [wpDeparture, setWpDeparture] = useState<MorningDepartureTime>(departureTime);
  const [suggestions, setSuggestions] = useState<SearchPlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);

  const normalized = normalizeWeights(weights);
  const rawSum = DIM_KEYS.reduce(
    (sum, k) => sum + Math.max(0, Math.round(Number(weights[k]) || 0)),
    0
  );

  const handleWeightValueChange = (key: DimensionKey, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(100, Math.round(parsed)));
    onChangeWeights({
      ...weights,
      [key]: clamped,
    });
  };

  const handleNormalizeTo100 = () => {
    if (rawSum <= 0) return;
    const exact = DIM_KEYS.map((k) => ({
      key: k,
      val: ((Math.max(0, Number(weights[k]) || 0)) / rawSum) * 100,
    }));
    const floored = exact.map((item) => ({
      key: item.key,
      floor: Math.floor(item.val),
      rem: item.val - Math.floor(item.val),
    }));
    let remainder = 100 - floored.reduce((acc, item) => acc + item.floor, 0);
    const byRem = [...floored].sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < byRem.length && remainder > 0; i++) {
      byRem[i].floor += 1;
      remainder -= 1;
    }
    const next = { ...weights };
    for (const item of floored) {
      next[item.key] = item.floor;
    }
    onChangeWeights(next);
  };

  const handleSearchWorkplace = async () => {
    const q = wpQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const list = await searchPlaces(q, settings);
      setSuggestions(list);
    } catch (err) {
      onApiError(err);
    } finally {
      setSearching(false);
    }
  };

  const addWorkplace = (
    name: string,
    coord: { lat: number; lng: number },
    address?: string
  ) => {
    if (workplaces.length >= 2) return;
    const label =
      wpLabel.trim() || (workplaces.length === 0 ? '我的公司' : '伴侣公司');
    const next: Workplace[] = [
      ...workplaces,
      {
        id: `wp-${Date.now()}`,
        label,
        name,
        address,
        coord,
        commuteMode: wpMode,
        departureTime: wpDeparture,
      },
    ];
    onChangeWorkplaces(next);
    setWpQuery('');
    setSuggestions([]);
    setWpLabel(next.length === 1 ? '伴侣公司' : '我的公司');
    setWpOpen(false);
  };

  const toggleWorkplaceMode = (id: string) => {
    onChangeWorkplaces(
      workplaces.map((w) =>
        w.id === id
          ? { ...w, commuteMode: w.commuteMode === 'driving' ? 'transit' : 'driving' }
          : w
      )
    );
  };

  const updateWorkplaceDepartureTime = (id: string, nextTime: MorningDepartureTime) => {
    onChangeWorkplaces(
      workplaces.map((w) => (w.id === id ? { ...w, departureTime: nextTime } : w))
    );
  };

  const removeWorkplace = (id: string) => {
    onChangeWorkplaces(workplaces.filter((w) => w.id !== id));
  };

  const activePresetId = WEIGHT_PRESETS.find((p) => {
    const pn = normalizeWeights(p.weights);
    return DIM_KEYS.every((k) => Math.abs(pn[k] - normalized[k]) < 0.5);
  })?.id;

  return (
    <div className="border-b border-slate-200/80 bg-slate-50/75 px-4 py-2 backdrop-blur-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Workplaces */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
            <Briefcase className="h-3.5 w-3.5 text-blue-600" />
            通勤目标
          </span>
          {workplaces.length === 0 ? (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-slate-400 ring-1 ring-slate-200/80">
              未设置（按地铁距离与线路数打分）
            </span>
          ) : (
            workplaces.map((wp) => (
              <span
                key={wp.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200/90 bg-white px-2.5 py-0.5 text-xs font-medium text-blue-900 shadow-2xs"
              >
                <span className="text-blue-500">{wp.label}:</span>
                <span className="max-w-32 truncate">{wp.name}</span>
                <button
                  type="button"
                  onClick={() => toggleWorkplaceMode(wp.id)}
                  title="点击切换通勤方式（公共交通 / 自驾）"
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold transition ${
                    wp.commuteMode === 'driving'
                      ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                      : 'bg-white text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  {wp.commuteMode === 'driving' ? (
                    <>
                      <Car className="h-2.5 w-2.5" />
                      自驾
                    </>
                  ) : (
                    <>
                      <Train className="h-2.5 w-2.5" />
                      公交
                    </>
                  )}
                </button>
                <label
                  className="inline-flex items-center gap-0.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700"
                  title="设置该通勤成员的早高峰出发时刻"
                >
                  <Clock className="h-2.5 w-2.5 text-slate-400" />
                  <select
                    aria-label={`${wp.label}早高峰出发时刻`}
                    value={wp.departureTime ?? departureTime}
                    onChange={(e) =>
                      updateWorkplaceDepartureTime(wp.id, e.target.value as MorningDepartureTime)
                    }
                    className="bg-transparent text-[10px] font-semibold text-slate-800 focus:outline-none"
                  >
                    {MORNING_DEPARTURE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => removeWorkplace(wp.id)}
                  className="rounded-full p-0.5 text-blue-500 hover:bg-blue-100 hover:text-blue-900"
                  title="移除公司地址"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))
          )}
          {workplaces.length < 2 && (
            <button
              type="button"
              onClick={() => {
                setWpOpen((v) => !v);
                setWeightOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:border-blue-400 hover:text-blue-600"
            >
              <Plus className="h-3 w-3" />
              {workplaces.length === 0 ? '设置公司地址' : '添加第2个(双人通勤)'}
            </button>
          )}
          {workplaces.length === 0 && (
            <label
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              title="工作日早高峰默认出发时刻（添加公司后可分别独立设置）"
            >
              <Clock className="h-3 w-3 text-slate-500" />
              <span>默认出发</span>
              <select
                aria-label="早高峰默认出发时刻"
                value={departureTime}
                onChange={(e) => onChangeDepartureTime(e.target.value as MorningDepartureTime)}
                className="bg-transparent font-semibold text-slate-800 focus:outline-none"
              >
                {MORNING_DEPARTURE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label
            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
            title="个人目标月预算（月租+车位费），用于计算 0–100 标准化性价比分"
          >
            <span>目标预算 ¥</span>
            <input
              type="number"
              aria-label="目标月预算"
              min={1500}
              max={100000}
              step={500}
              value={targetBudget}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1500 && v <= 100000) {
                  onChangeTargetBudget(Math.round(v));
                }
              }}
              className="w-14 bg-transparent text-right font-bold text-emerald-900 focus:outline-none"
            />
          </label>
        </div>

        {/* Weight presets & toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-xs font-semibold text-slate-600">人群权重</span>
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-slate-200/80 bg-white p-0.5 shadow-2xs">
            {WEIGHT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeWeights({ ...preset.weights })}
                title={preset.description}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  activePresetId === preset.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setWeightOpen((v) => !v);
              setWpOpen(false);
            }}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold shadow-2xs transition ${
              weightOpen
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            精确比重
          </button>
        </div>
      </div>

      {/* Add Workplace Drawer */}
      {wpOpen && (
        <div className="mt-2.5 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={wpLabel}
              onChange={(e) => setWpLabel(e.target.value)}
              placeholder="标签（如：我 / 伴侣）"
              className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setWpMode('transit')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                  wpMode === 'transit' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Train className="h-3 w-3" />
                公共交通
              </button>
              <button
                type="button"
                onClick={() => setWpMode('driving')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                  wpMode === 'driving' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Car className="h-3 w-3" />
                自驾
              </button>
            </div>
            <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <span>出发</span>
              <select
                aria-label="新增公司早高峰出发时刻"
                value={wpDeparture}
                onChange={(e) => setWpDeparture(e.target.value as MorningDepartureTime)}
                className="bg-transparent font-semibold text-slate-900 focus:outline-none"
              >
                {MORNING_DEPARTURE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
            <input
              type="text"
              value={wpQuery}
              onChange={(e) => setWpQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearchWorkplace()}
              placeholder="搜索上海公司地点或商圈（如：张江高科、静安寺）"
              className="min-w-60 flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSearchWorkplace}
              disabled={searching}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {searching ? '搜索中...' : '搜索地址'}
            </button>
            <button
              type="button"
              onClick={() => setWpOpen(false)}
              className="rounded-md px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-200"
            >
              收起
            </button>
          </div>

          {suggestions.length > 0 && (
            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {suggestions.slice(0, 6).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addWorkplace(s.name, s.coord, s.address)}
                  className="flex flex-col items-start rounded-md border border-slate-200 bg-white p-2 text-left hover:border-blue-400 hover:bg-blue-50/40"
                >
                  <span className="text-xs font-semibold text-slate-800">{s.name}</span>
                  <span className="line-clamp-1 text-[11px] text-slate-500">{s.address}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-2.5">
            <div className="mb-1 text-[11px] font-medium text-slate-500">上海热门办公商圈快捷选择：</div>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_SHANGHAI_WORKPLACES.map((hub) => (
                <button
                  key={hub.name}
                  type="button"
                  onClick={() => addWorkplace(hub.name, hub.coord, hub.address)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  + {hub.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Custom Sliders Drawer */}
      {weightOpen && (
        <div className="mt-2.5 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-sm">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span>支持直接输入精确比重或拖动滑块（即时重算总分与排名）：</span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  rawSum === 100
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                当前合计：{rawSum}%
                {rawSum !== 100 && '（将自动按比例归一化）'}
              </span>
              {rawSum !== 100 && rawSum > 0 && (
                <button
                  type="button"
                  onClick={handleNormalizeTo100}
                  className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-50"
                >
                  一键归整为 100%
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setWeightOpen(false)}
              className="rounded-md px-2 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              完成
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {DIM_KEYS.map((key) => (
              <div key={key} className="rounded-md border border-slate-200 bg-white p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-1 text-xs">
                  <span className="font-medium text-slate-800">{DIMENSION_META[key].label}</span>
                  <div className="flex items-center gap-0.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={`${DIMENSION_META[key].label}权重`}
                      value={weights[key]}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => handleWeightValueChange(key, e.target.value)}
                      className="w-12 rounded border border-slate-300 bg-slate-50 px-1 py-0.5 text-right text-xs font-semibold text-blue-700 focus:border-blue-500 focus:bg-white focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">%</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={weights[key]}
                  onChange={(e) => handleWeightValueChange(key, e.target.value)}
                  className="w-full accent-blue-600"
                />
                {rawSum !== 100 && (
                  <div className="mt-1 text-right text-[10px] text-slate-400">
                    实际占比 {normalized[key].toFixed(1)}%
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
