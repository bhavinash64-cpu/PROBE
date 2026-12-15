import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { reviewSourceDirectory } from '@probe/reviewer';
import { runProbeScan } from '@probe/runner';
import { normalizeAndScore } from '@probe/scoring';
import { validateTargetUrl } from '@probe/schemas';

const _dirname =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'dist');
const ASSETS_DIR = path.resolve(_dirname, '..', 'assets');
const DEFAULT_APP_URL = process.env.PROBE_DESKTOP_URL?.trim() || 'http://localhost:3000/app';

function getDesktopConfigPath(): string {
  return path.join(app.getPath('userData'), 'probe-desktop.json');
}

function getConfiguredAppUrl(): string {
  if (process.env.PROBE_DESKTOP_URL?.trim()) return process.env.PROBE_DESKTOP_URL.trim();
  try {
    const raw = fs.readFileSync(getDesktopConfigPath(), 'utf8');
    const parsed = JSON.parse(raw) as { serverUrl?: string };
    if (parsed.serverUrl && /^https?:\/\//i.test(parsed.serverUrl)) {
      return parsed.serverUrl;
    }
  } catch {
    // Use default localhost workspace URL
  }
  return DEFAULT_APP_URL;
}

function saveConfiguredAppUrl(nextUrl: string): string {
  const normalized = new URL(nextUrl);
  if (normalized.protocol !== 'http:' && normalized.protocol !== 'https:') {
    throw new Error('Only http:// or https:// URLs are supported.');
  }
  const clean = normalized.toString().replace(/\/$/, '');
  const target = clean.endsWith('/app') ? clean : `${clean}/app`;
  fs.mkdirSync(path.dirname(getDesktopConfigPath()), { recursive: true });
  fs.writeFileSync(getDesktopConfigPath(), JSON.stringify({ serverUrl: target }, null, 2), 'utf8');
  return target;
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

const SPLASH_HTML = `<!doctype html>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; height: 100%; background: transparent; font-family: "Geist", "Segoe UI", system-ui, sans-serif; overflow: hidden; user-select: none; -webkit-app-region: drag; }
  .card {
    position: absolute; inset: 10px; border-radius: 16px;
    background: #FFFFFF; border: 1px solid #E4E7EC;
    box-shadow: 0 18px 42px rgba(16, 24, 40, 0.16);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: #171B25;
  }
  .badge { width: 52px; height: 52px; border-radius: 12px; background: #4E5BFF; display: flex; align-items: center; justify-content: center; }
  h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
  p { margin: 0; font-size: 12px; color: #667085; display: flex; align-items: center; gap: 8px; }
  .dot { width: 8px; height: 8px; border-radius: 999px; background: #C9F26F; box-shadow: 0 0 0 3px rgba(78, 91, 255, 0.25); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.25); } }
</style>
<div class="card">
  <div class="badge">
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M5 11V6.5C5 5.67 5.67 5 6.5 5H11" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M21 5H25.5C26.33 5 27 5.67 27 6.5V11" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M5 21V25.5C5 26.33 5.67 27 6.5 27H11" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M21 27H25.5C26.33 27 27 26.33 27 25.5V21" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M16 10.25C12.82 10.25 10.25 12.82 10.25 16C10.25 19.18 12.82 21.75 16 21.75C19.18 21.75 21.75 19.18 21.75 16" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="16" cy="16" r="2.6" fill="#C9F26F"/>
    </svg>
  </div>
  <h1>PROBE</h1>
  <p><span class="dot"></span>Starting browser &amp; code intelligence engine…</p>
</div>`;

function getIconPath(): string | undefined {
  const ico = path.join(ASSETS_DIR, 'icon.ico');
  const png = path.join(ASSETS_DIR, 'icon.png');
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico;
  if (fs.existsSync(png)) return png;
  return undefined;
}

function createWindow(): void {
  const icon = getIconPath();
  const splash = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    ...(icon ? { icon } : {}),
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPLASH_HTML)}`);

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 820,
    minHeight: 580,
    show: false,
    backgroundColor: '#F7F8FA',
    ...(icon ? { icon } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#FFFFFF',
      symbolColor: '#171B25',
      height: 44,
    },
    webPreferences: {
      preload: fs.existsSync(path.join(_dirname, 'preload.cjs'))
        ? path.join(_dirname, 'preload.cjs')
        : path.join(_dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;

  const startedAt = Date.now();
  let shown = false;
  const reveal = () => {
    if (shown) return;
    shown = true;
    const waitMs = Math.max(0, 900 - (Date.now() - startedAt));
    setTimeout(() => {
      if (!win.isDestroyed()) win.show();
      if (!splash.isDestroyed()) splash.close();
    }, waitMs);
  };

  win.once('ready-to-show', reveal);
  setTimeout(reveal, 10_000);

  win.webContents.on('did-fail-load', async (_e, _code, _desc, validatedURL) => {
    if (!validatedURL.startsWith('http')) return;
    const currentUrl = getConfiguredAppUrl();
    const safeEscaped = currentUrl.replace(/["'<>]/g, '');
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`
        <body style="font-family:system-ui,-apple-system,sans-serif;background:#F7F8FA;color:#171B25;display:grid;place-items:center;height:100vh;margin:0;">
          <div style="background:#fff;border:1px solid #E4E7EC;border-radius:14px;padding:30px;width:440px;max-width:90vw;box-shadow:0 8px 24px rgba(16,24,40,0.06);">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;">
              <div style="width:32px;height:32px;border-radius:8px;background:#4E5BFF;color:#fff;display:grid;place-items:center;font-weight:700;">P</div>
              <div>
                <h2 style="margin:0;font-size:16px;">Probe Workspace Offline</h2>
                <p style="margin:0;font-size:11px;color:#667085;">Desktop v${app.getVersion()} · Electron ${process.versions.electron}</p>
              </div>
            </div>
            <p style="font-size:13px;color:#667085;line-height:1.5;margin:0 0 14px;">
              Could not reach <strong>${safeEscaped}</strong>. Start your local Probe server or connect to a hosted Probe Cloud workspace URL.
            </p>
            <input id="srv" value="${safeEscaped}" style="width:100%;box-sizing:border-box;height:38px;border:1px solid #D0D5DD;border-radius:8px;padding:0 10px;font-family:monospace;font-size:12px;margin-bottom:12px;" />
            <div style="display:flex;gap:8px;">
              <button onclick="(async()=>{const u=document.getElementById('srv').value.trim();const saved=await window.probeDesktop.setServerUrl(u);location.href=saved;})()" style="flex:1;height:38px;background:#4E5BFF;color:#fff;border:0;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;">Connect Workspace</button>
              <button onclick="location.href='${safeEscaped}'" style="height:38px;background:#F1F3F6;color:#171B25;border:1px solid #E4E7EC;border-radius:8px;padding:0 14px;font-size:12px;font-weight:600;cursor:pointer;">Retry</button>
            </div>
          </div>
        </body>
      `)}`
    );
    reveal();
  });

  void win.loadURL(getConfiguredAppUrl());
}

function registerIpcHandlers(): void {
  ipcMain.handle('probe:get-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
  }));

  ipcMain.handle('probe:get-server-url', () => getConfiguredAppUrl());

  ipcMain.handle('probe:set-server-url', (_event, nextUrl: string) => {
    const saved = saveConfiguredAppUrl(nextUrl);
    return saved;
  });

  ipcMain.handle('probe:pick-folder', async () => {
    const res = await dialog.showOpenDialog({
      title: 'Select Project Repository for Probe Code Review',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0] ?? null;
  });

  ipcMain.handle(
    'probe:code-review',
    async (
      _event,
      payload: { folderPath: string; options?: { aiReview?: boolean; aiProvider?: 'auto' | 'openrouter' | 'nvidia' } }
    ) => {
      if (!payload?.folderPath) {
        throw new Error('Folder path is required.');
      }
      return reviewSourceDirectory(payload.folderPath, {
        aiReview: payload.options?.aiReview ?? false,
        aiProvider: payload.options?.aiProvider ?? 'auto',
      });
    }
  );

  ipcMain.handle(
    'probe:local-scan',
    async (
      _event,
      payload: { url: string; stress?: boolean; maxPages?: number; maxActions?: number }
    ) => {
      const check = validateTargetUrl(payload.url, 'local_dev');
      if (!check.ok) throw new Error(`${check.code}: ${check.message}`);
      const ev = await runProbeScan({
        targetUrl: check.url,
        executionMode: 'local_dev',
        captureScreenshots: true,
        stressMode: Boolean(payload.stress),
        maxPages: payload.maxPages ?? 3,
        maxActions: payload.maxActions ?? 18,
      });
      const runId = `desktop_${crypto.randomBytes(6).toString('hex')}`;
      return normalizeAndScore(runId, ev);
    }
  );

  ipcMain.handle('probe:set-theme', (_event, theme: 'light' | 'dark') => {
    if (!mainWindow || mainWindow.isDestroyed() || process.platform !== 'win32') return;
    mainWindow.setTitleBarOverlay({
      color: theme === 'dark' ? '#111827' : '#FFFFFF',
      symbolColor: theme === 'dark' ? '#F3F5F9' : '#171B25',
      height: 44,
    });
  });

  ipcMain.handle('probe:open-external', (_event, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return undefined;
  });
}

function setupTray(): void {
  const iconPath = getIconPath();
  if (!iconPath) return;
  const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Probe QA Desktop');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Probe Workspace',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Code Review',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            void mainWindow.loadURL(`${new URL(getConfiguredAppUrl()).origin}/app/code-review`);
            mainWindow.show();
          }
        },
      },
      { type: 'separator' },
      { label: 'Quit Probe', click: () => app.quit() },
    ])
  );
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.setAsDefaultProtocolClient('probe');

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    const configuredOrigin = new URL(getConfiguredAppUrl()).origin;
    if (/^https?:\/\//i.test(url) && !url.startsWith(configuredOrigin)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
});

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform !== 'darwin') {
      Menu.setApplicationMenu(null);
    }
    registerIpcHandlers();
    setupTray();
    createWindow();
  });
}

app.on('window-all-closed', () => {
  tray?.destroy();
  app.quit();
});
