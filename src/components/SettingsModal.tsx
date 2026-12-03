import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Wrench, X } from 'lucide-react';
import { MORNING_DEPARTURE_OPTIONS } from '../engine/shanghaiTraffic';
import { DEFAULT_TARGET_BUDGET, sanitizeTargetBudget } from '../utils/storage';
import type { AppSettings, DataSourceMode, MorningDepartureTime } from '../types/rental';
import { testProviderConnection } from '../services/geoProvider';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
}

function parseBrandKeywords(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [coffeeBrandInput, setCoffeeBrandInput] = useState('');
  const [marketBrandInput, setMarketBrandInput] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setCoffeeBrandInput((settings.customCoffeeBrands ?? []).join('、'));
      setMarketBrandInput((settings.customSupermarketBrands ?? []).join('、'));
      setBudgetInput(String(settings.targetMonthlyBudget ?? DEFAULT_TARGET_BUDGET));
      setTestResult(null);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testProviderConnection(draft);
    setTestResult(res);
    setTesting(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      customCoffeeBrands: parseBrandKeywords(coffeeBrandInput),
      customSupermarketBrands: parseBrandKeywords(marketBrandInput),
      targetMonthlyBudget: sanitizeTargetBudget(budgetInput),
    });
    onClose();
  };

  const modes: Array<{ id: DataSourceMode; title: string; desc: string }> = [
    {
      id: 'rest',
      title: '高德地图 Web服务 (REST API)',
      desc: '通过本地代理调用高德实时上海 POI、地铁步行与公交通勤（无需 securityJsCode）。',
    },
    {
      id: 'jsapi',
      title: '高德地图 Web端 (JS API 2.0)',
      desc: '适用于「Web端(JS API)」类型 Key，需同时提供 securityJsCode 安全密钥。',
    },
    {
      id: 'demo',
      title: '内置上海演示模式（零配额离线可用）',
      desc: '使用内置 16 个上海典型租房板块及任意点位估算，随时免 Key 演示与测试。',
    },
  ];

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-extrabold text-slate-900">数据源与打分设置</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 overflow-y-auto p-5">
          <div>
            <label className="mb-2 block text-xs font-bold text-slate-700">
              地理与通勤数据源模式
            </label>
            <div className="space-y-2">
              {modes.map((m) => (
                <label
                  key={m.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                    draft.mode === m.id
                      ? 'border-blue-500 bg-blue-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="data-mode"
                    checked={draft.mode === m.id}
                    onChange={() => {
                      setDraft({ ...draft, mode: m.id });
                      setTestResult(null);
                    }}
                    className="mt-0.5 accent-blue-600"
                  />
                  <div>
                    <div className="text-xs font-bold text-slate-900">{m.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">{m.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {draft.mode !== 'demo' && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  高德 API Key
                </label>
                <input
                  type="password"
                  value={draft.amapKey}
                  onChange={(e) => setDraft({ ...draft, amapKey: e.target.value })}
                  placeholder="粘贴高德 Key（仅保存在本地浏览器与 .env.local）"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
              {draft.mode === 'jsapi' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    安全密钥 (securityJsCode)
                  </label>
                  <input
                    type="password"
                    value={draft.amapSecurityCode}
                    onChange={(e) => setDraft({ ...draft, amapSecurityCode: e.target.value })}
                    placeholder="高德控制台 Web端应用对应的安全密钥"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-semibold text-slate-800">目标月租预算（元/月 · 含停车费）</div>
              <div className="text-[11px] text-slate-500">
                性价比 = 55% 居住品质分 + 45% 预算价格力（0–100分，低分房封顶不超过品质分+15防虚高）
              </div>
            </div>
            <input
              type="number"
              min={1500}
              max={100000}
              step={500}
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="w-24 shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-semibold text-slate-800">早高峰默认出发时刻（工作日）</div>
              <div className="text-[11px] text-slate-500">
                公交直接按此时刻查班次；自驾优先尝试 v4 未来预测，无企业权限自动降级 v3 路况去噪分段估算
              </div>
            </div>
            <select
              value={draft.morningDepartureTime ?? '08:30'}
              onChange={(e) =>
                setDraft({ ...draft, morningDepartureTime: e.target.value as MorningDepartureTime })
              }
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              {MORNING_DEPARTURE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs">
            <div>
              <div className="font-semibold text-slate-800">启用非噪音嫌恶设施额外扣分（变电站/垃圾站）</div>
              <div className="text-[11px] text-slate-500">
                噪音环境已作为独立维度按权重计分；此开关仅控制变电站/垃圾站等非噪音项的额外扣分
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.includeRiskDeduction}
              onChange={(e) => setDraft({ ...draft, includeRiskDeduction: e.target.checked })}
              className="h-4 w-4 accent-blue-600"
            />
          </label>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
            <div className="font-semibold text-slate-800">生活周边 · 自定义常去品牌加分关键词</div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                自定义咖啡/奶茶品牌（500m 内优先匹配，已内置瑞幸/蜜雪/Manner/霸王茶姬/星巴克等）
              </label>
              <input
                type="text"
                value={coffeeBrandInput}
                onChange={(e) => setCoffeeBrandInput(e.target.value)}
                placeholder="例如：皮爷、Grid Coffee、阿嬷手作（用顿号或逗号分隔）"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                自定义商超品牌（1km 内优先匹配，已内置盒马/奥乐齐/七鲜/山姆/大润发/永辉等）
              </label>
              <input
                type="text"
                value={marketBrandInput}
                onChange={(e) => setMarketBrandInput(e.target.value)}
                placeholder="例如：绿地G-Super、元初食品、超盒算（用顿号或逗号分隔）"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {testResult && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {testing ? '连通性检测中...' : '测试当前数据源'}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                保存设置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
