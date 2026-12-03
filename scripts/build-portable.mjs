import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PORTABLE_DIR = path.join(ROOT, 'release', 'shanghai-rent-radar-portable');
const DIST_OUT_REL = path.join('release', 'shanghai-rent-radar-portable', 'dist');

function getDirSizeBytes(dirPath) {
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirSizeBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

fs.rmSync(PORTABLE_DIR, { recursive: true, force: true });
fs.mkdirSync(PORTABLE_DIR, { recursive: true });

const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
if (!fs.existsSync(viteBin)) {
  console.error('找不到 vite 可执行文件，请先运行 npm install。');
  process.exit(1);
}

console.log('正在构建无密钥精简成品 (dist)...');
const buildRes = spawnSync(
  process.execPath,
  [viteBin, 'build', '--outDir', DIST_OUT_REL, '--emptyOutDir'],
  {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_AMAP_KEY: '',
      VITE_AMAP_SECURITY_CODE: '',
      VITE_AMAP_MODE: 'demo',
    },
  }
);

if (buildRes.status !== 0) {
  console.error('Vite 构建失败，中止打包。');
  process.exit(buildRes.status ?? 1);
}

const serveScript = `import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function openBrowser(url) {
  if (process.env.NO_OPEN === '1') return;
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Ignore auto-open failures; URL is printed in console
  }
}

function proxyAmapRest(req, res, targetPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: '0', info: 'METHOD_NOT_ALLOWED' }));
    return;
  }

  const upstreamUrl = new URL(targetPath, 'https://restapi.amap.com');
  const upstreamReq = https.request(
    upstreamUrl,
    {
      method: req.method,
      timeout: 15000,
      headers: {
        'User-Agent': 'ShanghaiRentRadar-Portable/1.0',
        Accept: 'application/json',
      },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 200, {
        'Content-Type': upstreamRes.headers['content-type'] || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('Upstream timeout'));
  });

  upstreamReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ status: '0', infocode: 'PROXY_ERROR', info: '高德接口代理请求失败' }));
  });

  upstreamReq.end();
}

function createAppServer() {
  return http.createServer((req, res) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(parsedUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (decodedPath === '/amap-rest' || decodedPath.startsWith('/amap-rest/')) {
      const stripped = decodedPath.slice('/amap-rest'.length) || '/';
      proxyAmapRest(req, res, stripped + parsedUrl.search);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const normalizedPosix = path.posix.normalize(decodedPath);
    if (normalizedPosix.includes('..')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const relPath = normalizedPosix.replace(/^\\/+/, '') || 'index.html';
    const candidate = path.resolve(distDir, relPath);
    if (candidate !== distDir && !candidate.startsWith(distDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let targetFile = candidate;
    if (fs.existsSync(targetFile) && fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(targetFile, 'index.html');
    }

    if (!fs.existsSync(targetFile)) {
      if (path.extname(targetFile)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      targetFile = path.join(distDir, 'index.html');
    }

    const ext = path.extname(targetFile).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(targetFile).pipe(res);
  });
}

function listenWithFallback(port, maxAttempts = 15) {
  const server = createAppServer();
  server.once('error', (err) => {
    if (err && err.code === 'EADDRINUSE' && maxAttempts > 1) {
      listenWithFallback(port + 1, maxAttempts - 1);
      return;
    }
    console.error('本地服务启动失败:', err);
    process.exit(1);
  });

  server.listen(port, '127.0.0.1', () => {
    const url = \`http://127.0.0.1:\${port}/\`;
    console.log('');
    console.log('======================================================');
    console.log('  沪居评 · 上海租房多维打分工具（免安装版）已启动');
    console.log(\`  访问地址: \${url}\`);
    console.log('  关闭此黑框/终端即可停止服务 (Ctrl + C)');
    console.log('======================================================');
    console.log('');
    openBrowser(url);
  });
}

const initialPort = Number(process.env.PORT) || 5173;
listenWithFallback(initialPort);
`;

const winBat = `@echo off
chcp 65001 >nul
where node >nul 2>nul
if errorlevel 1 (
  echo [提示] 电脑上未检测到 Node.js，请先到 https://nodejs.org/ 安装长期支持版（LTS）后再双击运行。
  pause
  exit /b 1
)
node "%~dp0serve.mjs"
if errorlevel 1 pause
`;

const macCommand = [
  '#!/bin/bash',
  'cd "$(dirname "$0")" || exit 1',
  'if ! command -v node >/dev/null 2>&1; then',
  '  echo "[提示] 未检测到 Node.js，请先到 https://nodejs.org/ 安装 LTS 版本后再打开。"',
  '  read -r -p "按回车键退出..."',
  '  exit 1',
  'fi',
  'node ./serve.mjs',
  '',
].join('\n');

const portableGuide = `# 🏠 沪居评 · 免安装精简版 使用说明

这是一个免去 \`npm install\` 和所有开发依赖的超轻便携版（仅约 1 MB），拿到手即可直接打开看房打分。

---

## 一、如何打开（双击启动，零安装命令）

1. **前置确认**：电脑上只需有 **Node.js**（如还没有，到 https://nodejs.org/ 下载安装绿色 LTS 版，装一次以后都能直接用）。
2. **双击启动**：
   - **Windows 电脑**：直接双击文件夹里的 **\`一键启动(Windows).bat\`**。
   - **Mac 电脑**：双击 **\`一键启动(Mac).command\`**（首次若提示权限/未识别开发者，可在终端对该文件执行 \`chmod +x 一键启动(Mac).command\` 或右键「打开」）。
3. 启动后会自动弹出浏览器打开网页（默认 \`http://127.0.0.1:5173/\`，如端口被占用会自动顺延）。看房期间请保持黑框/终端开着，用完直接关掉窗口即可。

---

## 二、离线演示 vs 高德实时模式

- **开箱即用（默认内置上海演示模式）**：不需要任何 Key，直接体验 18 个上海典型板块与全套打分、航道图层、PK 功能。
- **开启高德实时数据（查上海任意小区/真实通勤）**：
  1. 点击网页右上角 **「设置」**。
  2. 模式选择 **「高德地图 Web服务 (REST API)」**。
  3. 填入我单独私发给你的高德 Key，点 **「测试当前数据源」** 确认连通后点 **「保存设置」**。

---

## 三、双人看房 5 步小攻略

1. **设公司与通勤（已预设好）**：顶部「通勤目标」已提前帮你填好我们俩的通勤配置——**「我：空港六路 · 自驾」** 和 **「她：红阵易审(上海)数据科技有限公司 · 公交/地铁」**，打开即可直接点地图打分！后续如需微调，可随时在各自胶囊上切换 **「公交 / 自驾」** 或 **「早高峰出发时刻 (07:30–09:30)」**，并在右侧填写 **「目标预算 ¥」**。
2. **调权重**：可选「打工人通勤优先 / 情侣·品质生活」等预设，也可点 **「精确比重」** 手填每个维度百分比（包含通勤、生活、医疗绿地、停车含新能源充电、噪音含航道/高架、户型评分）。
3. **地图找房**：左上角搜索小区或直接点地图任意位置打分；左下角可打开 **「飞机航道」** 图层避坑虹桥/浦东航道。
4. **填房源细节**：点右侧 **「收藏到候选房源」**，填入月租、月停车费（自动并入合计月支出）、选择 **楼栋类型（电梯高层 vs 5–6层老破小）** 与楼层档位、以及采光/格局等户型评分。
5. **多房源 PK 与同步数据**：
   - 勾选 2–4 套候选房源点 **「PK对比」**，可看六维雷达图与各维度「领先」对比。
   - **两个人互传记录**：在「多房源 PK」页点右上角 **「备份 JSON」** 把文件发给我，我点 **「导入 JSON」** 就能同步看到你收藏对比的所有小区！
`;

fs.writeFileSync(path.join(PORTABLE_DIR, 'serve.mjs'), serveScript, 'utf8');
fs.writeFileSync(path.join(PORTABLE_DIR, '一键启动(Windows).bat'), winBat.replace(/\n/g, '\r\n'), 'utf8');
fs.writeFileSync(path.join(PORTABLE_DIR, '一键启动(Mac).command'), macCommand, 'utf8');
try {
  fs.chmodSync(path.join(PORTABLE_DIR, '一键启动(Mac).command'), 0o755);
} catch {
  // Windows ignores POSIX mode bits cleanly
}
fs.writeFileSync(path.join(PORTABLE_DIR, '使用说明.md'), portableGuide, 'utf8');

const totalBytes = getDirSizeBytes(PORTABLE_DIR);
const mb = (totalBytes / (1024 * 1024)).toFixed(2);
console.log(`免安装精简包生成完成: ${PORTABLE_DIR}`);
console.log(`总大小: ${mb} MB (${totalBytes} bytes)`);
