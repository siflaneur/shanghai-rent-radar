# Shanghai Rent Radar · 沪居评

> 面向上海租房与双人通勤场景的多维量化打分、地图避坑与多房源横向 PK 工具。

**Shanghai Rent Radar（沪居评）** 基于地图实测点位、真实早高峰通勤路径、上海机场低空航道与高架轨交噪音分布，将看房决策拆解为 **六大可调维度** 与 **月度真实持有成本（月租 + 月停车费）**，支持内置上海 18 板块离线演示，也可无缝接入高德地图 Web 服务 / JS API 实时查询全上海任意小区。

---

## 核心特性

### 1. 六维量化评分体系（权重支持精确输入 & 人群预设）

| 维度 | 评估规则亮点 |
| --- | --- |
| **通勤交通** | 支持 **双人通勤（各占 50%）**，每人独立选择 **公交/地铁** 或 **自驾**、独立设置 **早高峰出发时刻（07:30–09:30）**。公交结合 2026 年 12 月上海地铁分段票价、换乘与步行/骑行接驳；自驾优先尝试高德 `v4/etd/driving`，无企业权限自动降级 `v3 extensions=all` 逐段 `tmcs` 去噪 + 上海高架/跨江隧道瓶颈与进出城方向建模。 |
| **生活周边** | **3.5km 商场分级**（区分上海大型商业综合体与小广场，覆盖步行 ≤25 分钟 / 开车 ≤10 分钟梯度）、**1km 品牌商超 + 500m 生鲜菜场**（盒马/奥乐齐/七鲜/山姆等）、**500m 咖啡奶茶连锁**（瑞幸/蜜雪/Manner/霸王茶姬/星巴克等）、便利店与餐饮、健身影院；设置弹窗支持自定义常去咖啡/商超品牌关键词（药店因外卖覆盖不占分）。 |
| **医疗绿地** | **50% 医疗**（3km 三甲医院 60% + 1.5km 社区/二级医院 40%）+ **50% 绿地**（1km 社区/口袋公园 + 2km 大型公园/滨江绿道）。 |
| **停车便利** | 结合小区实际停车充裕度标注、周边 300m 停车场/车库资源，以及 **1km 新能源充电站 / 快充桩**；月停车费自动并入「合计月支出」参与预算锚定性价比测算。 |
| **噪音环境** | 独立加权维度（默认 **10%**）：扫描 300m 内高架路、高架/地面地铁（如 3/5 号线高架段等）、磁浮、铁路与商圈喧嚣，并叠加 **虹桥 / 浦东机场起降航道图**；自动对同一地铁站多个出入口去重，并过滤非基建政府/商业误判 POI。 |
| **户型评分** | 支持 **电梯高层（7层+）** 与 **老破小 / 多层（5–6层）** 区分：在飞机航道下按楼层遮挡区分噪音影响，在非航道区按常规居住逻辑评估（老破小 2–3 层/高层中段加分，底楼采光偏弱、顶层易漏水/隔热差/爬楼降分），同时支持采光/格局/电梯/装修/阳台 5 项打分或手输覆盖。 |

### 2. 地图避坑、多房源 PK 与双人数据同步
- **交互式 Leaflet 地图**：支持搜索定位或点击地图任意点即时评分，可视化展示 500m / 1km / 1.5km 辐射圈、维度配套热点、风险点位及虹桥/浦东机场飞机航道多边形。
- **多房源横向 PK（2–4 套）**：六维雷达叠加图、预算性价比柱状图、各维度「领先」高亮与对比表格。
- **零后端本地存储 & 互传同步**：收藏与设置保存在浏览器 `localStorage`，支持导出/导入 JSON（`shanghai-rent-radar-backup.json`）在双人之间同步房源，或导出 Markdown / CSV 看房报告。
- **~1 MB 免安装便携包**：运行一条命令即可生成自带零依赖 Node 本地服务与 Win/Mac 双击脚本的无密钥分发包，对方电脑装好 Node.js 即可双击即用。

---

## 技术栈

- **前端框架**：React 19 + TypeScript 5.7 + Vite 6
- **样式与图标**：Tailwind CSS v4 + Lucide Icons
- **地图与可视化**：Leaflet 1.9 + Recharts 2.15
- **单元测试**：Vitest 3.0

---

## 快速开始

### 1. 安装与启动开发服务器

前置要求：安装 **Node.js**（推荐 v18 / v20+ LTS）。

```bash
# 安装依赖
npm install

# 启动开发服务器（默认 http://localhost:5173/）
npm run dev
```

> **Windows PowerShell 提示**：若系统策略禁止运行 `.ps1` 脚本，请使用 `npm.cmd` 与 `npx.cmd`（例如 `npm.cmd install`、`npm.cmd run dev`、`npm.cmd run test`）。

### 2. 配置高德实时数据源（可选）

开箱默认即可使用 **内置上海演示模式**（含 18 个上海典型板块点位与双人默认通勤配置）。如需在线查询上海任意真实小区，有两种配置方式：

- **方式 A（界面配置，推荐）**：点击右上角 **「设置」→「高德地图 Web服务 (REST API)」**，填入高德 Web 服务 API Key 保存即可（存储在本地浏览器）。
- **方式 B（环境变量配置）**：复制 `.env.example` 为 `.env.local` 并填入 Key：

```env
VITE_AMAP_MODE=rest
VITE_AMAP_KEY=your_amap_web_service_key_here
```

> ⚠️ `.env.local` 与 `.env.*.local` 已被 `.gitignore` 忽略，请勿将个人 API Key 提交到公共仓库。

---

## 常用脚本

```bash
npm run dev            # 启动 Vite 开发服务器（含 /amap-rest 本地代理）
npm run test           # 运行 Vitest 单元测试
npm run build          # TypeScript 类型检查（tsc --noEmit）+ Vite 生产构建
npm run pack:portable  # 构建无密钥 ~1 MB 便携运行包到 release/shanghai-rent-radar-portable
```

---

## 目录结构

```text
shanghai-rent-radar/
├── src/
│   ├── components/       # UI 组件：地图画布、候选榜、详情与表单、PK 对比台、设置弹窗等
│   ├── engine/           # 核心算法：presets、scoring、shanghaiTraffic、flightCorridors
│   ├── services/         # 数据源适配：amapRestAdapter、amapJsAdapter、geoProvider、错误处理
│   ├── data/             # 内置上海 18 板块离线演示数据
│   ├── utils/            # localStorage 持久化与 Markdown / CSV / JSON 导出导入
│   └── types/            # TypeScript 领域模型定义
├── scripts/
│   └── build-portable.mjs # 零依赖免安装便携包构建器
├── 使用指南.md            # 面向普通使用者的双人看房操作说明书
├── HANDOFF.md            # AI 模型接手交接文档与提交署名规范
└── AGENTS.md             # 仓库级 AI 开发与 Commit 规范
```

---

## 相关文档

- 查看面向日常使用的详细图解攻略：[使用指南.md](./使用指南.md)
- AI 接手开发或继续迭代前请先阅读：[HANDOFF.md](./HANDOFF.md) 与 [AGENTS.md](./AGENTS.md)
