import { ArrowUpDown, Car, GitCompareArrows, Trash2 } from 'lucide-react';
import { PARKING_EASE_META, getFloorTierMeta } from '../engine/presets';
import type { CandidateHouse, ScoreReport } from '../types/rental';

export type SortMode = 'score' | 'value' | 'cost';

interface CandidateSidebarProps {
  scoredList: Array<{ house: CandidateHouse; report: ScoreReport }>;
  sortMode: SortMode;
  onChangeSortMode: (mode: SortMode) => void;
  selectedCompareIds: string[];
  onToggleCompareId: (id: string) => void;
  activeHouseId: string | null;
  onSelectHouse: (house: CandidateHouse) => void;
  onRemoveHouse: (id: string) => void;
  onOpenCompare: () => void;
}

const GRADE_BADGE: Record<string, string> = {
  S: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-2xs',
  A: 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-2xs',
  B: 'bg-gradient-to-br from-amber-400 to-amber-500 text-white shadow-2xs',
  C: 'bg-gradient-to-br from-orange-400 to-orange-500 text-white shadow-2xs',
  D: 'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-2xs',
};

export function CandidateSidebar({
  scoredList,
  sortMode,
  onChangeSortMode,
  selectedCompareIds,
  onToggleCompareId,
  activeHouseId,
  onSelectHouse,
  onRemoveHouse,
  onOpenCompare,
}: CandidateSidebarProps) {
  return (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-slate-50/60">
      <div className="border-b border-slate-200/80 bg-white p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xs font-extrabold text-slate-900">候选房源榜</h2>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-600">
              {scoredList.length}
            </span>
          </div>
          <button
            type="button"
            disabled={selectedCompareIds.length < 2}
            onClick={onOpenCompare}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            PK对比 ({selectedCompareIds.length}/4)
          </button>
        </div>

        <div className="mt-2.5 flex items-center gap-1.5 text-[11px]">
          <ArrowUpDown className="h-3 w-3 shrink-0 text-slate-400" />
          <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => onChangeSortMode('score')}
              className={`rounded-md py-1 font-medium transition ${
                sortMode === 'score'
                  ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              综合分
            </button>
            <button
              type="button"
              onClick={() => onChangeSortMode('value')}
              className={`rounded-md py-1 font-medium transition ${
                sortMode === 'value'
                  ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              性价比
            </button>
            <button
              type="button"
              onClick={() => onChangeSortMode('cost')}
              className={`rounded-md py-1 font-medium transition ${
                sortMode === 'cost'
                  ? 'bg-white font-semibold text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              总支出↑
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {scoredList.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-300/80 bg-white/80 p-5 text-center text-xs leading-relaxed text-slate-400">
            <GitCompareArrows className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            暂无收藏房源。在地图评测点位后点击「收藏到候选房源」，即可在此排序与勾选 PK。
          </div>
        ) : (
          scoredList.map(({ house, report }, idx) => {
            const isChecked = selectedCompareIds.includes(house.id);
            const isActive = activeHouseId === house.id;
            return (
              <div
                key={house.id}
                onClick={() => onSelectHouse(house)}
                className={`group cursor-pointer rounded-xl border p-2.5 transition ${
                  isActive
                    ? 'border-blue-500 bg-white ring-2 ring-blue-500/15 shadow-sm'
                    : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={!isChecked && selectedCompareIds.length >= 4}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleCompareId(house.id)}
                      title="勾选参与 2~4 套房源 PK 对比"
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[9px] font-bold tabular-nums ${
                            idx === 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="truncate text-xs font-bold text-slate-900">
                          {house.customName}
                        </div>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-slate-500">
                        {report.nearestMetro
                          ? `${report.nearestMetro.name} ${report.nearestMetroWalkMeters}m`
                          : '无地铁'}
                        {house.meta.layout ? ` · ${house.meta.layout}` : ''}
                        {house.meta.floorTier
                          ? ` · ${
                              house.meta.buildingType === 'low_rise_walkup' ? '多层·' : ''
                            }${getFloorTierMeta(house.meta.floorTier, house.meta.buildingType).shortLabel}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-sm font-extrabold tabular-nums text-slate-900">
                      {report.finalScore}
                    </span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-black ${GRADE_BADGE[report.grade]}`}
                    >
                      {report.grade}
                    </span>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1">
                    {report.effectiveMonthlyCost != null ? (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                        合计 ¥{report.effectiveMonthlyCost}/月
                        {report.monthlyParkingFee ? ` (含车位¥${report.monthlyParkingFee})` : ''}
                        {report.valueBreakdown?.unitPricePerSqm != null
                          ? ` · ¥${report.valueBreakdown.unitPricePerSqm}/㎡`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-slate-400">未填月租</span>
                    )}
                    {report.valueBreakdown != null && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                        性价比 {report.valueBreakdown.score}分·{report.valueBreakdown.label}
                      </span>
                    )}
                    {house.meta.parkingEase && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-cyan-50 px-1.5 py-0.5 text-cyan-700">
                        <Car className="h-2.5 w-2.5" />
                        {PARKING_EASE_META[house.meta.parkingEase].shortLabel}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveHouse(house.id);
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="移除该候选房源"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
