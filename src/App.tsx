import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  GitCompareArrows,
  Map as MapIcon,
  Settings,
} from 'lucide-react';
import { CandidateSidebar, type SortMode } from './components/CandidateSidebar';
import { CompareDashboard } from './components/CompareDashboard';
import { MapWorkspace } from './components/MapWorkspace';
import { ScoreDetailPanel } from './components/ScoreDetailPanel';
import { SettingsModal } from './components/SettingsModal';
import { WeightAndWorkplaceBar } from './components/WeightAndWorkplaceBar';
import { getDemoSeedCompounds } from './data/shanghaiDemoData';
import { DEFAULT_TARGET_MONTHLY_BUDGET, computeScoreReport } from './engine/scoring';
import { GeoProviderError } from './services/geoError';
import { evaluateLocation } from './services/geoProvider';
import type {
  AppSettings,
  CandidateHouse,
  CommuteMode,
  HouseMeta,
  LatLng,
  LocationRawData,
  MorningDepartureTime,
  PoiItem,
  WeightConfig,
  Workplace,
} from './types/rental';
import {
  loadCandidates,
  loadSettings,
  loadWeights,
  loadWorkplaces,
  saveCandidates,
  saveSettings,
  saveWeights,
  saveWorkplaces,
} from './utils/storage';

type AppTab = 'map' | 'compare';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [weights, setWeights] = useState<WeightConfig>(() => loadWeights());
  const [workplaces, setWorkplaces] = useState<Workplace[]>(() => loadWorkplaces());
  const [candidates, setCandidates] = useState<CandidateHouse[]>(() => loadCandidates());

  const [activeTab, setActiveTab] = useState<AppTab>('map');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [activeRaw, setActiveRaw] = useState<LocationRawData | null>(null);
  const [activeCandidateId, setActiveCandidateId] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<HouseMeta | undefined>(undefined);
  const [focusedPoi, setFocusedPoi] = useState<PoiItem | null>(null);

  const [loadingEval, setLoadingEval] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    suggestedAction: string;
  } | null>(null);

  const [sortMode, setSortMode] = useState<SortMode>('score');
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Persist changes
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveWeights(weights), [weights]);
  useEffect(() => saveWorkplaces(workplaces), [workplaces]);
  useEffect(() => saveCandidates(candidates), [candidates]);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GeoProviderError) {
      setErrorBanner({
        message: err.message,
        suggestedAction: err.suggestedAction,
      });
    } else {
      setErrorBanner({
        message: err instanceof Error ? err.message : '地理接口请求失败',
        suggestedAction: '请检查网络或打开「设置」切换数据源模式。',
      });
    }
  }, []);

  const evaluateAt = useCallback(
    async (
      coord: LatLng,
      name?: string,
      address?: string,
      existingCandidate?: CandidateHouse
    ) => {
      setLoadingEval(true);
      setErrorBanner(null);
      setFocusedPoi(null);
      try {
        const raw = await evaluateLocation(coord, workplaces, settings, name, address);
        setActiveRaw(raw);
        if (existingCandidate) {
          setActiveCandidateId(existingCandidate.id);
          setPreviewMeta(existingCandidate.meta);
        } else {
          setActiveCandidateId(null);
          setPreviewMeta(undefined);
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setLoadingEval(false);
      }
    },
    [workplaces, settings, handleApiError]
  );

  // Initial evaluation in demo mode so first screen is immediately informative
  useEffect(() => {
    if (activeRaw) return;
    if (candidates.length > 0) {
      setActiveRaw(candidates[0].raw);
      setActiveCandidateId(candidates[0].id);
      setPreviewMeta(candidates[0].meta);
      return;
    }
    if (settings.mode === 'demo') {
      const seed = getDemoSeedCompounds()[0];
      if (seed) {
        void evaluateAt(seed.coord, seed.name);
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reEvaluateAllForSettings = useCallback(
    async (targetWorkplaces: Workplace[], targetSettings: AppSettings) => {
      if (activeRaw) {
        try {
          setLoadingEval(true);
          const refreshed = await evaluateLocation(
            activeRaw.coord,
            targetWorkplaces,
            targetSettings,
            activeRaw.name,
            activeRaw.address
          );
          setActiveRaw(refreshed);
        } catch (err) {
          handleApiError(err);
        } finally {
          setLoadingEval(false);
        }
      }
      if (candidates.length > 0) {
        try {
          const updated = await Promise.all(
            candidates.map(async (c) => {
              const raw = await evaluateLocation(
                c.raw.coord,
                targetWorkplaces,
                targetSettings,
                c.raw.name,
                c.raw.address
              );
              return { ...c, raw };
            })
          );
          setCandidates(updated);
        } catch (err) {
          handleApiError(err);
        }
      }
    },
    [activeRaw, candidates, handleApiError]
  );

  // Re-evaluate active point and saved candidates' commute legs when workplaces change
  const handleWorkplacesChange = useCallback(
    async (nextWorkplaces: Workplace[]) => {
      const defaultDep = settings.morningDepartureTime ?? '08:30';
      const sameStructure =
        nextWorkplaces.length === workplaces.length &&
        nextWorkplaces.every((nw, idx) => {
          const ow = workplaces[idx];
          return (
            ow &&
            ow.id === nw.id &&
            Math.abs(ow.coord.lat - nw.coord.lat) < 1e-6 &&
            Math.abs(ow.coord.lng - nw.coord.lng) < 1e-6 &&
            (ow.departureTime ?? defaultDep) === (nw.departureTime ?? defaultDep)
          );
        });

      setWorkplaces(nextWorkplaces);

      // If only commuteMode toggled, workplaceModeMap re-scores cached transit & driving legs instantly
      if (sameStructure) {
        return;
      }

      await reEvaluateAllForSettings(nextWorkplaces, settings);
    },
    [workplaces, settings, reEvaluateAllForSettings]
  );

  const handleDepartureTimeChange = useCallback(
    async (nextDeparture: MorningDepartureTime) => {
      const nextSettings: AppSettings = {
        ...settings,
        morningDepartureTime: nextDeparture,
      };
      setSettings(nextSettings);
      if (workplaces.length > 0) {
        await reEvaluateAllForSettings(workplaces, nextSettings);
      }
    },
    [settings, workplaces, reEvaluateAllForSettings]
  );

  const workplaceModeMap = useMemo(() => {
    const map: Record<string, CommuteMode> = {};
    for (const wp of workplaces) {
      map[wp.id] = wp.commuteMode ?? 'transit';
    }
    return map;
  }, [workplaces]);

  const activeCandidate = useMemo(
    () => candidates.find((c) => c.id === activeCandidateId) ?? null,
    [candidates, activeCandidateId]
  );

  const brandPrefs = useMemo(
    () => ({
      customCoffeeBrands: settings.customCoffeeBrands,
      customSupermarketBrands: settings.customSupermarketBrands,
    }),
    [settings.customCoffeeBrands, settings.customSupermarketBrands]
  );

  const targetBudget = settings.targetMonthlyBudget ?? DEFAULT_TARGET_MONTHLY_BUDGET;

  const activeReport = useMemo(() => {
    if (!activeRaw) return null;
    const meta = previewMeta ?? activeCandidate?.meta;
    return computeScoreReport(
      activeRaw,
      weights,
      meta,
      settings.includeRiskDeduction,
      workplaceModeMap,
      brandPrefs,
      targetBudget
    );
  }, [
    activeRaw,
    weights,
    previewMeta,
    activeCandidate,
    settings.includeRiskDeduction,
    workplaceModeMap,
    brandPrefs,
    targetBudget,
  ]);

  // Live recomputed candidate scores whenever weights/rent/parking/commuteMode/brandPrefs/budget change
  const scoredCandidates = useMemo(() => {
    const list = candidates.map((house) => ({
      house,
      report: computeScoreReport(
        house.raw,
        weights,
        house.meta,
        settings.includeRiskDeduction,
        workplaceModeMap,
        brandPrefs,
        targetBudget
      ),
    }));
    list.sort((a, b) => {
      if (sortMode === 'value') {
        const va = a.report.valueIndex ?? -1;
        const vb = b.report.valueIndex ?? -1;
        return vb - va || b.report.finalScore - a.report.finalScore;
      }
      if (sortMode === 'cost') {
        const ca = a.report.effectiveMonthlyCost ?? Number.POSITIVE_INFINITY;
        const cb = b.report.effectiveMonthlyCost ?? Number.POSITIVE_INFINITY;
        return ca - cb || b.report.finalScore - a.report.finalScore;
      }
      return b.report.finalScore - a.report.finalScore;
    });
    return list;
  }, [
    candidates,
    weights,
    sortMode,
    settings.includeRiskDeduction,
    workplaceModeMap,
    brandPrefs,
    targetBudget,
  ]);

  const handleSaveCandidate = (customName: string, meta: HouseMeta) => {
    if (!activeRaw) return;
    if (activeCandidate) {
      setCandidates((prev) =>
        prev.map((c) =>
          c.id === activeCandidate.id
            ? { ...c, customName, meta, raw: activeRaw }
            : c
        )
      );
      setPreviewMeta(meta);
    } else {
      const newHouse: CandidateHouse = {
        id: `house-${Date.now()}`,
        customName,
        savedAt: new Date().toISOString(),
        meta,
        raw: activeRaw,
      };
      setCandidates((prev) => [newHouse, ...prev]);
      setActiveCandidateId(newHouse.id);
      setPreviewMeta(meta);
      setCompareIds((prev) => (prev.length < 4 ? [...prev, newHouse.id] : prev));
    }
  };

  const handleSelectCandidate = (house: CandidateHouse) => {
    setActiveRaw(house.raw);
    setActiveCandidateId(house.id);
    setPreviewMeta(house.meta);
    setFocusedPoi(null);
    setActiveTab('map');
  };

  const handleRemoveCandidate = (id: string) => {
    setCandidates((prev) => prev.filter((c) => c.id !== id));
    setCompareIds((prev) => prev.filter((cid) => cid !== id));
    if (activeCandidateId === id) {
      setActiveCandidateId(null);
    }
  };

  const handleToggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const handleImportHouses = (imported: CandidateHouse[]) => {
    setCandidates((prev) => {
      const map = new Map(prev.map((h) => [h.id, h]));
      for (const h of imported) {
        map.set(h.id, h);
      }
      return Array.from(map.values());
    });
  };

  const modeBadge =
    settings.mode === 'rest'
      ? '高德实时数据 (REST)'
      : settings.mode === 'jsapi'
        ? '高德实时数据 (JS API)'
        : '内置上海演示数据';

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#f4f6fa]">
      {/* Top Navbar */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-blue-900 to-indigo-800 text-white shadow-sm ring-1 ring-slate-900/10">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-[15px]">
                沪居评 · 上海租房多维打分工具
              </h1>
              <span
                className={`hidden items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ring-1 sm:inline-flex ${
                  settings.mode === 'demo'
                    ? 'bg-amber-50 text-amber-800 ring-amber-200/80'
                    : 'bg-emerald-50 text-emerald-800 ring-emerald-200/80'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    settings.mode === 'demo' ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                {modeBadge}
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 sm:block">
              通勤(公交/自驾) · 生活 · 医疗绿地 · 停车(含车位费并入月租) · 噪音(高架/地铁/飞机航道) · 户型评分
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-200/80 bg-slate-100/90 p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'map'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/5'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              地图评测
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('compare')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'compare'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-900/5'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              多房源 PK ({candidates.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden sm:inline">设置</span>
          </button>
        </div>
      </header>

      {/* Workplaces & Weights Bar */}
      <WeightAndWorkplaceBar
        workplaces={workplaces}
        onChangeWorkplaces={handleWorkplacesChange}
        departureTime={settings.morningDepartureTime ?? '08:30'}
        onChangeDepartureTime={(next) => {
          void handleDepartureTimeChange(next);
        }}
        targetBudget={targetBudget}
        onChangeTargetBudget={(nextBudget) => {
          setSettings((prev) => ({ ...prev, targetMonthlyBudget: nextBudget }));
        }}
        weights={weights}
        onChangeWeights={setWeights}
        settings={settings}
        onApiError={handleApiError}
      />

      {/* Explicit Non-Silent API Error Banner */}
      {errorBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-900">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <span className="font-bold">{errorBanner.message}</span>{' '}
              <span className="text-rose-700">{errorBanner.suggestedAction}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-md bg-white px-2.5 py-1 font-semibold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-100"
            >
              打开设置
            </button>
            <button
              type="button"
              onClick={() => {
                setSettings((prev) => ({ ...prev, mode: 'demo' }));
                setErrorBanner(null);
                const seed = getDemoSeedCompounds()[0];
                if (seed) {
                  evaluateLocation(seed.coord, workplaces, { ...settings, mode: 'demo' }, seed.name)
                    .then((raw) => setActiveRaw(raw))
                    .catch(() => undefined);
                }
              }}
              className="rounded-md bg-rose-700 px-2.5 py-1 font-semibold text-white hover:bg-rose-800"
            >
              切到演示模式体验
            </button>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="px-1.5 py-1 text-rose-500 hover:text-rose-800"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="min-h-0 flex-1">
        {activeTab === 'map' ? (
          <div className="grid h-full grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_390px] xl:grid-cols-[288px_minmax(0,1fr)_420px]">
            <div className="hidden h-full min-h-0 lg:block">
              <CandidateSidebar
                scoredList={scoredCandidates}
                sortMode={sortMode}
                onChangeSortMode={setSortMode}
                selectedCompareIds={compareIds}
                onToggleCompareId={handleToggleCompareId}
                activeHouseId={activeCandidateId}
                onSelectHouse={handleSelectCandidate}
                onRemoveHouse={handleRemoveCandidate}
                onOpenCompare={() => setActiveTab('compare')}
              />
            </div>

            <div className="h-[46vh] min-h-0 lg:h-full">
              <MapWorkspace
                settings={settings}
                currentReport={activeReport}
                focusedPoi={focusedPoi}
                workplaces={workplaces}
                candidates={candidates}
                loading={loadingEval}
                onSelectCoord={(coord, name, address) => evaluateAt(coord, name, address)}
                onSelectCandidate={handleSelectCandidate}
                onApiError={handleApiError}
              />
            </div>

            <div className="h-[42vh] min-h-0 border-t border-slate-200/90 lg:h-full lg:border-l lg:border-t-0">
              <ScoreDetailPanel
                report={activeReport}
                isSaved={Boolean(activeCandidate)}
                initialMeta={activeCandidate?.meta}
                targetBudget={targetBudget}
                onSaveCandidate={handleSaveCandidate}
                onPreviewMetaChange={setPreviewMeta}
                onFocusPoi={(poi) => setFocusedPoi(poi)}
              />
            </div>
          </div>
        ) : (
          <CompareDashboard
            allScored={scoredCandidates}
            selectedIds={compareIds}
            onToggleId={handleToggleCompareId}
            weights={weights}
            workplaces={workplaces}
            onImportHouses={handleImportHouses}
            onBackToMap={() => setActiveTab('map')}
          />
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(next) => {
          const depChanged =
            (next.morningDepartureTime ?? '08:30') !==
            (settings.morningDepartureTime ?? '08:30');
          setSettings(next);
          setErrorBanner(null);
          if (depChanged && workplaces.length > 0) {
            void reEvaluateAllForSettings(workplaces, next);
          }
        }}
      />
    </div>
  );
}
