# HANDOFF · AI 接手交接手册（`shanghai-rent-radar`）

> **给下一位接手的 AI 助手**：当你因为对话额度耗尽、切换模型或新开会话接手本项目时，**动手修改任何文件之前请先通读本文件**，并严格遵守下方的 Commit 署名规范与工程约束。

---

## 一、强制 Commit 署名规范（必读）

本项目要求 **每一次 `git commit` 必须清晰署名为实际执行本次提交的 AI 模型名称**（不得省略，也不得使用泛称如 `"AI"` 或 `"Assistant"`）：

1. **`user.name` / `--author` 作者名**设为当前模型的真实名称，**邮箱必须使用无效保留域 `<noreply@ai-model.invalid>`**（**切勿**使用 `<model>@users.noreply.github.com`，否则会被 GitHub 误关联到同名陌生注册用户）：
   - 示例：`git -c user.name="Gemini 2.5 Pro" -c user.email="noreply@ai-model.invalid"`
   - 示例：`git -c user.name="Claude Opus 4.6" -c user.email="noreply@ai-model.invalid"`
   - 示例：`git -c user.name="GPT-5.4" -c user.email="noreply@ai-model.invalid"`
2. **Commit Title 末尾附带模型标签**：`[by <Model Name>]`
3. **Commit Body 附带 `Signed-off-by` 署名行**：`Signed-off-by: <Model Name> <noreply@ai-model.invalid>`

### 标准提交命令模板

```bash
git -c user.name="Claude Opus 4.6" -c user.email="noreply@ai-model.invalid" commit \
  -m "feat(scoring): refine night transit penalty [by Claude Opus 4.6]" \
  -m "Signed-off-by: Claude Opus 4.6 <noreply@ai-model.invalid>"
```

> **注意**：请先核实你当前会话实际运行的模型名称，再用该真实名称署名；不要伪造其他未参与本次改动的模型名。

---

## 二、项目概况与技术栈

- **项目名称**：`shanghai-rent-radar`（沪居评 · 上海租房多维打分工具）
- **本地路径**：`c:\Users\Chen_\Desktop\ClaudeCode\shanghai-rent-radar`
- **GitHub 目标仓库**：`https://github.com/siflaneur/shanghai-rent-radar`
- **技术栈**：
  - React 19 + TypeScript 5.7 + Vite 6（`@tailwindcss/vite` / Tailwind CSS v4）
  - 地图渲染与图表：Leaflet 1.9 + Recharts 2.15 + Lucide Icons
  - 单元测试：Vitest 3.0

---

## 三、代码架构与核心文件速查表

| 模块/文件 | 职责说明 |
| --- | --- |
| [src/types/rental.ts](src/types/rental.ts) | 所有核心 TS 类型：`DimensionKey`（6 维）、`Workplace`（含独立 `commuteMode` / `departureTime`）、`BuildingType`、`FloorTier`、`DrivingRouteStats`（含 `peakSource` / `directionType` / `congestedSharePct`）、`AppSettings`（含自定义品牌与目标月预算） |
| [src/engine/presets.ts](src/engine/presets.ts) | 权重预设 `DEFAULT_WEIGHTS` / `WEIGHT_PRESETS`、双人默认公司预设 `DEFAULT_WORKPLACES`、6 层老破小与电梯高层对照表 `BUILDING_FLOOR_META` / `getFloorTierMeta`、上海大型商场与咖啡奶茶/商超品牌库、高架地铁站名单 `classifyMetroStationNoise` |
| [src/engine/shanghaiTraffic.ts](src/engine/shanghaiTraffic.ts) | 2026 年 12 月上海地铁分段票价 `calculateShanghaiMetroFare`、UTC+8 工作日早高峰时间窗 `getNextWorkdayDeparture` / `isCurrentlyShanghaiMorningPeak`、进出城方向判断 `classifyShanghaiCommuteDirection`、v3 `tmcs` 逐段去噪+拥堵里程加权建模 `estimateMorningPeakFromSteps` |
| [src/engine/flightCorridors.ts](src/engine/flightCorridors.ts) | 虹桥/浦东机场起降跑道航道几何投影与楼栋/楼层遮挡系数测算 `evaluateFlightNoise`、`getFlightCorridorPolygons` |
| [src/engine/scoring.ts](src/engine/scoring.ts) | 6 维评分核心入口 `computeScoreReport`：`scoreCommute`、`scoreLiving`、`scoreAmenities`、`scoreParking`、`scoreNoise`、`scoreFloorplan`、`scoreRisks`（含同站多出入口去重 `normalizeMetroStationName` 及非基建误判过滤 `isFalsePositiveRiskPoi`） |
| [src/services/amapRestAdapter.ts](src/services/amapRestAdapter.ts) | 高德 Web 服务 REST 适配器（限流队列 `340ms`、POI 检索、公交 `date+time` 查班次、自驾 `v4/etd/driving` 优先 + 个人 Key 静默降级 `v3 extensions=all`） |
| [src/services/amapJsAdapter.ts](src/services/amapJsAdapter.ts) | 高德 JS API 2.0 适配器 |
| [src/services/geoProvider.ts](src/services/geoProvider.ts) | `demo` / `rest` / `jsapi` 统一分发入口，透传 `morningDepartureTime` |
| [src/data/shanghaiDemoData.ts](src/data/shanghaiDemoData.ts) | 18 个上海典型板块演示数据与离线打分回退（已按双人各自时刻计算路线） |
| [src/components/WeightAndWorkplaceBar.tsx](src/components/WeightAndWorkplaceBar.tsx) | 顶部公司胶囊（单人切换公交/自驾、独立早高峰出发时刻）、目标月预算、人群预设与精确数字/滑块权重调节 |
| [src/components/MapWorkspace.tsx](src/components/MapWorkspace.tsx) | Leaflet 地图交互、浮动搜索框、维度滤镜与机场航道多边形图层 |
| [src/components/ScoreDetailPanel.tsx](src/components/ScoreDetailPanel.tsx) | 右侧评分详情、航道/非航道楼栋与楼层联动表单、月租+停车费性价比预览、6 维手风琴明细 |
| [src/components/CandidateSidebar.tsx](src/components/CandidateSidebar.tsx) | 左侧候选房源排名榜（综合分/性价比/总支出排序 + PK 勾选） |
| [src/components/CompareDashboard.tsx](src/components/CompareDashboard.tsx) | 多房源 2–4 套横向 PK 对比工作台（雷达图、对比表与 MD/CSV/JSON 导出导入） |
| [src/components/SettingsModal.tsx](src/components/SettingsModal.tsx) | 数据源模式、高德 Key、嫌恶项开关、默认出发时刻、自定义咖啡奶茶/商超品牌关键词设置 |
| [src/utils/storage.ts](src/utils/storage.ts) | `localStorage` 读写（保留旧键名兼容历史收藏；`WORKPLACES` 为 `null` 时加载 `DEFAULT_WORKPLACES`） |
| [src/utils/exporters.ts](src/utils/exporters.ts) | CSV（防公式注入 + BOM）、Markdown 报告、JSON（`schema: shanghai-rent-radar-v1`）导出与安全导入 |
| [scripts/build-portable.mjs](scripts/build-portable.mjs) | 构建无密钥 `release/shanghai-rent-radar-portable/`（含内置 `serve.mjs` 静态服务+高德代理及 Win/Mac 双击脚本） |

---

## 四、已确立的核心业务规则（改动时勿破坏）

1. **六大维度与权重**：`commute`（通勤）、`living`（生活）、`amenities`（医疗绿地，原教育已删，原药店外卖覆盖已移出计分）、`parking`（停车+1km新能源充电）、`noise`（噪音默认占 10%，与非噪音环境扣分分离不重复扣分）、`floorplan`（户型评分）。支持任意百分比手动输入并自动归一化到 100%。
2. **双人等分通勤与混合早高峰**：
   - 双人通勤各占通勤总权重的 50%；每人可独立切换 `transit` / `driving` 及各自 `departureTime`（`07:30–09:30`）。
   - 默认预置两个通勤地点：`我 · 空港六路（自驾）` 与 `她 · 红阵易审(上海)数据科技有限公司（公交）`。
   - 驾车早高峰口径与高德导航纯车程对齐；非实时早高峰先试 `v4/etd/driving`，无企业权限时静默记入 `etdUnsupportedKeys` 并走 `v3 extensions=all` 逐段 `tmcs` 去噪估算。
3. **生活周边与自定义品牌**：3.5km 商场区分大型商业综合体（`1.0x`）与小广场（`0.78x`），`<=1km` / `1~2km 步行<=25min` / `2~3.5km 开车<=10min` 分级；1km 品牌商超 + 500m 生鲜；500m 咖啡奶茶品牌；设置里支持自定义品牌关键词实时重算。
4. **楼栋类型与楼层条件打分**：
   - 必须区分 `elevator_high_rise`（7层+）与 `low_rise_walkup`（5–6层老破小）。
   - **仅在飞机航道内**按飞机噪音遮挡影响 `scoreNoise`；**非航道房源**不改噪音分，而是在 `scoreFloorplan` 中按常规居住逻辑打分（底楼采光弱扣分、顶层漏水/隔热差/爬楼扣更多分）。
5. **噪音去重与防误判**：同一地铁站的不同方向出口（`西北入口`、`西南出口`、`东北出口`）必须归一化去重后仅保留最近一条；名称或高德分类属于执法大队/政府机构/酒店餐饮商户等非基建 POI 必须被过滤。
6. **数据隐私与兼容**：
   - **禁止**把 `.env.local` 中的 `VITE_AMAP_KEY`、`.env.*.local`、`node_modules` 或 `release/` 提交到 Git，**禁止**把明文 API Key 打印到日志或构建脚本输出里。
   - `localStorage` 键名（`sh_rental_*_v1`）刻意保持不变，避免用户已收藏房源丢失。

---

## 五、环境约束与常用命令（Windows）

- **操作系统差异**：本机为 Windows，PowerShell 禁止直接执行 `npm.ps1` / `npx.ps1`，**必须统一使用 `npm.cmd` 和 `npx.cmd`**。
- **常用命令**：
  ```powershell
  npm.cmd run dev            # 启动开发服务器（端口 5173，vite.config.ts 内置 /amap-rest 代理）
  npm.cmd run test           # 运行 Vitest 全量单元测试
  npx.cmd tsc --noEmit       # TypeScript 类型检查
  npm.cmd run build          # tsc + Vite 生产构建
  npm.cmd run pack:portable  # 生成无密钥约 1.04 MB 便携运行包到 release/shanghai-rent-radar-portable
  ```

---

## 六、当前项目状态与待办（交接快照）

- **代码与构建状态（已实测通过）**：
  - 目录已重命名为 `c:\Users\Chen_\Desktop\ClaudeCode\shanghai-rent-radar`，工程名与导出文件前缀均已统一为 `shanghai-rent-radar`。
  - 最新校验：2 个测试文件共 24 条测试全部通过，`npx.cmd tsc --noEmit` 0 错误，`npm.cmd run build` 成功，便携运行包及 `release/shanghai-rent-radar-免安装版.zip` 已生成且通过无密钥泄漏检查与端口冒烟测试。
- **Git 仓库待办**：
  - `.git` 已初始化且有已暂存变更（`A`/`AM`），**尚未生成第一次 Commit，也尚未配置 `origin` 远程或推送**（`.gitignore` 已忽略 `node_modules`、`dist`、`.env.local`、`release`）。
  - 注意确认仓库根目录存在一个空的占位文件 `gemini.md`，以及 [src/engine/presets.ts](src/engine/presets.ts) 中预置了用户的双人默认办公地址（推送前如需脱敏可按用户意愿确认）。
- **无运行中的后台服务**：原 Vite dev server 守护进程已关闭，无残留后台任务。

---

## 七、交接记录（Handoff Log）

> 每次由新模型或新会话完成阶段性改动准备收尾时，请在下方追加一行记录。

| 日期 (UTC+8) | 执笔模型 | 完成事项 | 验证基线 | 下一步 / 遗留事项 |
| --- | --- | --- | --- | --- |
| 2026-12-03 | Antigravity | 完成 6 维评分（含双人混合早高峰、航道/老破小楼层区分、生活商场/品牌分级、噪音出入口去重）、全站 UI 美化、免安装 1MB 便携打包、更名为 `shanghai-rent-radar` 及 `使用指南.md` / `HANDOFF.md` / `AGENTS.md` | 24/24 测试、`tsc --noEmit`、`vite build`、便携包冒烟与无密钥校验 | 确认默认公司是否需脱敏后，按模型署名规范做首次 `git commit` 并推送至 `https://github.com/siflaneur/shanghai-rent-radar` |
