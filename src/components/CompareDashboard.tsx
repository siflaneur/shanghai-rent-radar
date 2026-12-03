import { useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Trophy,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DIMENSION_META, PARKING_EASE_META, getFloorTierMeta } from '../engine/presets';
import { formatDistanceKm } from '../engine/scoring';
import type {
  CandidateHouse,
  DimensionKey,
  ScoreReport,
  WeightConfig,
  Workplace,
} from '../types/rental';
import {
  exportComparisonCsv,
  exportComparisonMarkdown,
  exportHousesJson,
  parseImportedHousesJson,
  triggerDownload,
} from '../utils/exporters';

interface CompareDashboardProps {
  allScored: Array<{ house: CandidateHouse; report: ScoreReport }>;
  selectedIds: string[];
  onToggleId: (id: string) => void;
  weights: WeightConfig;
  workplaces: Workplace[];
  onImportHouses: (houses: CandidateHouse[]) => void;
  onBackToMap: () => void;
}

const COMPARE_COLORS = ['#2563eb', '#ea580c', '#059669', '#7c3aed'];
const DIM_KEYS: DimensionKey[] = [
  'commute',
  'living',
  'amenities',
  'parking',
  'noise',
  'floorplan',
];

export function CompareDashboard({
  allScored,
  selectedIds,
  onToggleId,
  weights,
  workplaces,
  onImportHouses,
  onBackToMap,
}: CompareDashboardProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const selectedItems = allScored.filter((item) => selectedIds.includes(item.house.id));
  const activeItems =
    selectedItems.length >= 2 ? selectedItems : allScored.slice(0, Math.min(4, allScored.length));

  const radarData = DIM_KEYS.map((key) => {
    const row: Record<string, string | number> = {
      dimension: DIMENSION_META[key].shortLabel,
    };
    activeItems.forEach((item, idx) => {
      row[`h${idx}`] = item.report.dimensions[key].score;
    });
    return row;
  });

  const barData = activeItems.map(({ house, report }) => ({
    name: house.customName.slice(0, 10),
    综合分: report.finalScore,
    性价比: report.valueIndex ?? 0,
  }));

  const bestScore = activeItems.length
    ? Math.max(...activeItems.map((i) => i.report.finalScore))
    : null;
  const bestValue = activeItems.some((i) => i.report.valueIndex != null)
    ? Math.max(...activeItems.map((i) => i.report.valueIndex ?? 0))
    : null;
  const lowestCost = activeItems.some((i) => i.report.effectiveMonthlyCost != null)
    ? Math.min(
        ...activeItems
          .map((i) => i.report.effectiveMonthlyCost)
          .filter((v): v is number => v != null)
      )
    : null;

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedHousesJson(text);
      onImportHouses(imported);
      setImportStatus(`成功导入 ${imported.length} 套房源数据。`);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : '导入失败');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#f4f6fa] p-4 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        {/* Top Controls & Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              多房源横向 PK 对比工作台
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              已按当前权重即时重算，月停车费已自动并入「合计月支出」计算真实性价比
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={activeItems.length === 0}
              onClick={() => {
                const md = exportComparisonMarkdown(activeItems, weights, workplaces);
                triggerDownload('shanghai-rent-radar-compare.md', md, 'text/markdown;charset=utf-8');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5 text-blue-600" />
              导出 Markdown 报告
            </button>
            <button
              type="button"
              disabled={activeItems.length === 0}
              onClick={() => {
                const csv = exportComparisonCsv(activeItems, weights);
                triggerDownload('shanghai-rent-radar-compare.csv', csv, 'text/csv;charset=utf-8');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              导出 CSV 表格
            </button>
            <button
              type="button"
              disabled={allScored.length === 0}
              onClick={() => {
                const json = exportHousesJson(allScored.map((i) => i.house));
                triggerDownload('shanghai-rent-radar-backup.json', json, 'application/json;charset=utf-8');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              备份 JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5 text-slate-600" />
              导入 JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
        </div>

        {importStatus && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-800">
            {importStatus}
          </div>
        )}

        {/* Candidate Selector Pills */}
        {allScored.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <span className="text-xs font-medium text-slate-500">选择参与对比的房源 (2–4 套)：</span>
            {allScored.map(({ house, report }) => {
              const checked = activeItems.some((a) => a.house.id === house.id);
              return (
                <button
                  key={house.id}
                  type="button"
                  onClick={() => onToggleId(house.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    checked
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {house.customName} ({report.finalScore}分)
                </button>
              );
            })}
          </div>
        )}

        {activeItems.length < 2 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">至少需要收藏 2 套候选房源才能开启横向 PK</p>
            <p className="mt-1 text-xs text-slate-500">
              请在地图页搜索或点选至少 2 个上海小区/位置并保存为候选房源。
            </p>
            <button
              type="button"
              onClick={onBackToMap}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              返回地图选房
            </button>
          </div>
        ) : (
          <>
            {/* Charts Row */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="mb-2 text-sm font-bold text-slate-800">六维雷达叠加图</h3>
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData} outerRadius="72%">
                      <PolarGrid stroke="#e2e8f0" />
                      <PolarAngleAxis
                        dataKey="dimension"
                        tick={{ fill: '#334155', fontSize: 12, fontWeight: 600 }}
                      />
                      <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
                      {activeItems.map((item, idx) => (
                        <Radar
                          key={item.house.id}
                          name={item.house.customName}
                          dataKey={`h${idx}`}
                          stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                          fill={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                          fillOpacity={0.16}
                          strokeWidth={2}
                        />
                      ))}
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Tooltip />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <h3 className="mb-2 text-sm font-bold text-slate-800">
                  综合地理分 vs 性价比分（0–100 预算锚定）
                </h3>
                <div className="h-80 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barData} margin={{ top: 16, right: 20, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="综合分" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="性价比" fill="#059669" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Matrix Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="w-44 p-3 font-bold text-slate-700">对比维度 / 指标</th>
                    {activeItems.map(({ house }, idx) => (
                      <th key={house.id} className="p-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: COMPARE_COLORS[idx % COMPARE_COLORS.length] }}
                          />
                          <span className="font-bold text-slate-900">{house.customName}</span>
                        </div>
                        <div className="mt-0.5 font-normal text-slate-500">
                          {house.raw.district || house.raw.address}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="p-3 font-semibold text-slate-700">综合总分 / 等级</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3">
                        <span
                          className={`inline-flex items-center gap-1 text-sm font-extrabold ${
                            report.finalScore === bestScore ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {report.finalScore === bestScore && (
                            <Trophy className="h-3.5 w-3.5 text-amber-500" />
                          )}
                          {report.finalScore} 分 ({report.grade}级)
                        </span>
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">基础月租 + 停车费</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3 text-slate-700">
                        {report.monthlyRent != null ? `¥${report.monthlyRent}` : '未填'}
                        {report.monthlyParkingFee != null
                          ? ` + ¥${report.monthlyParkingFee}(车位)`
                          : ''}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">合计月支出（房租+车位）</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3">
                        {report.effectiveMonthlyCost != null ? (
                          <span
                            className={`font-bold ${
                              report.effectiveMonthlyCost === lowestCost
                                ? 'text-emerald-700'
                                : 'text-slate-900'
                            }`}
                          >
                            ¥{report.effectiveMonthlyCost}/月
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">综合性价比（0–100 预算锚定）</td>
                    {activeItems.map(({ house, report }) => {
                      const vb = report.valueBreakdown;
                      return (
                        <td key={house.id} className="p-3">
                          {vb ? (
                            <div>
                              <span
                                className={`font-bold ${
                                  report.valueIndex === bestValue ? 'text-emerald-700' : 'text-slate-800'
                                }`}
                              >
                                {vb.score}分 · {vb.grade}{vb.label}
                              </span>
                              <div className="text-[10px] text-slate-500">
                                {vb.budgetDiff <= 0
                                  ? `省¥${Math.abs(vb.budgetDiff)}`
                                  : `超¥${vb.budgetDiff}`}
                                {vb.unitPricePerSqm != null ? ` · ¥${vb.unitPricePerSqm}/㎡` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>

                  {DIM_KEYS.map((key) => {
                    const maxDim = Math.max(
                      ...activeItems.map((i) => i.report.dimensions[key].score)
                    );
                    return (
                      <tr key={key}>
                        <td className="p-3 font-semibold text-slate-700">
                          {DIMENSION_META[key].label} ({Math.round(weights[key])}%)
                        </td>
                        {activeItems.map(({ house, report }) => {
                          const dim = report.dimensions[key];
                          const isTop = dim.score === maxDim;
                          return (
                            <td key={house.id} className="p-3">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-bold tabular-nums ${
                                    isTop ? 'text-blue-700' : 'text-slate-800'
                                  }`}
                                >
                                  {dim.score} 分
                                </span>
                                {isTop && (
                                  <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 ring-1 ring-blue-200/80">
                                    领先
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {dim.summary}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">通勤距离与耗时（公交 / 自驾）</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3 text-slate-700">
                        {report.commuteLegs.length === 0 ? (
                          <span className="text-slate-400">未设置公司地址</span>
                        ) : (
                          <div className="space-y-1.5 text-[11px]">
                            {report.commuteLegs.map((l) => (
                              <div key={l.workplaceId}>
                                <div className="font-semibold text-slate-800">
                                  {l.workplaceLabel}（{l.mode === 'driving' ? '自驾计分' : '公交计分'}）
                                </div>
                                <div>
                                  公交：{l.transit ? `${formatDistanceKm(l.transit.distanceMeters)} / ${l.transit.durationMinutes}分 (${l.transit.transfers}换乘·¥${l.transit.fareYuan ?? 3}·步${l.transit.walkingMeters}m)` : '暂无'}
                                </div>
                                <div>
                                  自驾：{l.driving ? `${formatDistanceKm(l.driving.distanceMeters)} / 早高峰${l.driving.morningPeakMinutes ?? l.driving.durationMinutes}分${l.driving.congestedRoads?.length ? ` (${l.driving.congestedRoads[0]})` : ''}` : '暂无'}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">小区停车便利度</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3 text-slate-700">
                        {house.meta.parkingEase
                          ? PARKING_EASE_META[house.meta.parkingEase].label
                          : `周边自动估算 (${report.dimensions.parking.score}分)`}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">300m 噪音 / 避坑扣分</td>
                    {activeItems.map(({ house, report }) => (
                      <td key={house.id} className="p-3">
                        {report.risks.length === 0 ? (
                          <span className="text-emerald-700">无明显避坑项 (0分)</span>
                        ) : (
                          <div className="space-y-1 text-rose-700">
                            <div className="font-bold">-{report.totalRiskDeduction} 分</div>
                            {report.risks.map((r) => (
                              <div key={r.id} className="text-[11px]">
                                • {r.name} ({r.distance}m)
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="p-3 font-semibold text-slate-700">户型 / 楼层 / 面积 / 备注</td>
                    {activeItems.map(({ house }) => (
                      <td key={house.id} className="p-3 text-slate-600">
                        <div>
                          {[
                            house.meta.layout,
                            house.meta.buildingType === 'low_rise_walkup' ? '多层/老破小' : null,
                            house.meta.floorTier
                              ? getFloorTierMeta(house.meta.floorTier, house.meta.buildingType).shortLabel
                              : null,
                            house.meta.areaSqm ? `${house.meta.areaSqm}㎡` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '-'}
                        </div>
                        {house.meta.notes && (
                          <div className="mt-1 text-[11px] text-slate-500">{house.meta.notes}</div>
                        )}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
