import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, shell, Tray } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewSourceDirectory } from '@probe/reviewer';
import { runProbeScan } from '@probe/runner';
import { normalizeAndScore } from '@probe/scoring';
import { validateTargetUrl } from '@probe/schemas';

const _dirname =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'dist');
const ASSETS_DIR = path.resolve(_dirname, '..', 'assets');
const DEFAULT_APP_URL = process.env.PROBE_DESKTOP_URL?.trim() || 'https://useprobe.vercel.app/app';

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

function isSameOriginUrl(candidateUrl: string, origin: string): boolean {
  try {
    return new URL(candidateUrl).origin === origin;
  } catch {
    return false;
  }
}

function isOfflineStudioUrl(candidateUrl: string): boolean {
  try {
    if (!candidateUrl.startsWith('file://')) return false;
    const expected = path.resolve(ASSETS_DIR, 'offline-studio.html');
    const actual = path.resolve(fileURLToPath(candidateUrl));
    return actual.toLowerCase() === expected.toLowerCase();
  } catch {
    return false;
  }
}

function assertTrustedIpcSender(event: Electron.IpcMainInvokeEvent): void {
  const senderUrl = event.senderFrame?.url ?? event.sender.getURL();
  if (!senderUrl) {
    throw new Error('IPC_DENIED: Missing sender frame URL.');
  }
  const configuredOrigin = new URL(getConfiguredAppUrl()).origin;
  if (isSameOriginUrl(senderUrl, configuredOrigin)) return;
  if (isOfflineStudioUrl(senderUrl)) return;
  throw new Error('IPC_DENIED: Untrusted frame attempted to access privileged Probe desktop API.');
}

function saveConfiguredAppUrl(nextUrl: string): string {
  const check = validateTargetUrl(nextUrl, 'local_dev');
  if (!check.ok) {
    throw new Error(`${check.code}: ${check.message}`);
  }
  const normalized = new URL(check.url);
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
  html, body {
    margin: 0; height: 100%; background: transparent;
    font-family: "Geist", "Segoe UI", system-ui, -apple-system, sans-serif;
    overflow: hidden; user-select: none; -webkit-app-region: drag;
  }
  .card {
    position: absolute; inset: 12px; border-radius: 16px;
    background: #FFFFFF; border: 1px solid #E4E7EC;
    box-shadow: 0 20px 48px rgba(16, 24, 40, 0.12);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
    color: #171B25;
    animation: fadeIn 260ms ease-out both;
  }
  .brand {
    display: flex; align-items: center; gap: 10px;
  }
  h1 {
    margin: 0; font-size: 22px; font-weight: 600; letter-spacing: -0.03em; line-height: 1;
    color: #171B25;
  }
  p {
    margin: 0; font-size: 12px; font-weight: 400; letter-spacing: -0.01em; color: #667085;
  }
  .track {
    width: 96px; height: 2px; border-radius: 999px; background: #F1F3F6; overflow: hidden; margin-top: 4px;
  }
  .bar {
    height: 100%; width: 42%; border-radius: 999px; background: #171B25;
    animation: slide 1.15s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  }
  @keyframes fadeIn { from { opacity: 0; transform: scale(0.985); } to { opacity: 1; transform: scale(1); } }
  @keyframes slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(260%); } }
</style>
<div class="card">
  <div class="brand">
    <svg width="24" height="24" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M5 11V6.5C5 5.67 5.67 5 6.5 5H11" stroke="#171B25" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M21 5H25.5C26.33 5 27 5.67 27 6.5V11" stroke="#171B25" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M5 21V25.5C5 26.33 5.67 27 6.5 27H11" stroke="#171B25" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M21 27H25.5C26.33 27 27 26.33 27 25.5V21" stroke="#171B25" stroke-width="2.4" stroke-linecap="square"/>
      <path d="M16 10.25C12.82 10.25 10.25 12.82 10.25 16C10.25 19.18 12.82 21.75 16 21.75C19.18 21.75 21.75 19.18 21.75 16" stroke="#171B25" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="16" cy="16" r="2.6" fill="#4E5BFF"/>
    </svg>
    <h1>probe</h1>
  </div>
  <p>Find what breaks before your users do.</p>
  <div class="track"><div class="bar"></div></div>
</div>`;

function getAppIconImage() {
  const ico = path.join(ASSETS_DIR, 'icon.ico');
  const png = path.join(ASSETS_DIR, 'icon.png');
  const target = process.platform === 'win32' && fs.existsSync(ico) ? ico : fs.existsSync(png) ? png : undefined;
  if (!target) return undefined;
  const img = nativeImage.createFromPath(target);
  return img.isEmpty() ? target : img;
}

function createWindow(): void {
  const icon = getAppIconImage();
  const splash = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    ...(icon ? { icon } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPLASH_HTML)}`);

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 820,
    minHeight: 580,
    show: false,
    backgroundColor: '#FAF8F4',
    ...(icon ? { icon } : {}),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#FAF8F4',
      symbolColor: '#17161B',
      height: 40,
    },
    webPreferences: {
      preload: fs.existsSync(path.join(_dirname, 'preload.cjs'))
        ? path.join(_dirname, 'preload.cjs')
        : path.join(_dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      experimentalFeatures: false,
    },
  });
  mainWindow = win;

  const startedAt = Date.now();
  let shown = false;
  const reveal = () => {
    if (shown) return;
    shown = true;
    const waitMs = Math.max(0, 220 - (Date.now() - startedAt));
    setTimeout(() => {
      if (!win.isDestroyed()) win.show();
      if (!splash.isDestroyed()) splash.close();
    }, waitMs);
  };

  win.once('ready-to-show', reveal);
  setTimeout(reveal, 6_000);

  win.webContents.on('did-fail-load', async (_e, _code, _desc, validatedURL) => {
    if (!validatedURL.startsWith('http')) return;
    const studioPath = path.join(ASSETS_DIR, 'offline-studio.html');
    if (fs.existsSync(studioPath)) {
      await win.loadFile(studioPath);
    }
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

  ipcMain.handle('probe:set-server-url', (event, nextUrl: string) => {
    assertTrustedIpcSender(event);
    const saved = saveConfiguredAppUrl(nextUrl);
    return saved;
  });

  ipcMain.handle('probe:pick-folder', async (event) => {
    assertTrustedIpcSender(event);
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
      event,
      payload: {
        folderPath: string;
        options?: { aiReview?: boolean; aiProvider?: 'auto' | 'openrouter' | 'nvidia' | 'groq'; deepMode?: boolean };
      }
    ) => {
      assertTrustedIpcSender(event);
      if (!payload?.folderPath || typeof payload.folderPath !== 'string') {
        throw new Error('Folder path is required.');
      }
      const resolved = path.resolve(payload.folderPath);
      const parsedRoot = path.parse(resolved).root;
      if (resolved === parsedRoot || /^\/(?:etc|proc|sys|dev|boot|root)(?:\/|$)/i.test(resolved)) {
        throw new Error('FORBIDDEN_DIRECTORY: System root directories cannot be scanned.');
      }
      return reviewSourceDirectory(resolved, {
        aiReview: payload.options?.aiReview ?? true,
        aiProvider: payload.options?.aiProvider ?? 'auto',
        deepMode: payload.options?.deepMode ?? false,
      });
    }
  );

  ipcMain.handle(
    'probe:local-scan',
    async (
      event,
      payload: { url: string; stress?: boolean; deepSoak?: boolean; maxPages?: number; maxActions?: number }
    ) => {
      assertTrustedIpcSender(event);
      const check = validateTargetUrl(payload.url, 'local_dev');
      if (!check.ok) throw new Error(`${check.code}: ${check.message}`);
      const safeMaxPages = Math.max(1, Math.min(60, Math.round(Number(payload.maxPages ?? 3))));
      const safeMaxActions = Math.max(1, Math.min(500, Math.round(Number(payload.maxActions ?? 18))));
      const ev = await runProbeScan({
        targetUrl: check.url,
        executionMode: 'local_dev',
        captureScreenshots: true,
        stressMode: Boolean(payload.stress),
        deepSoak: Boolean(payload.deepSoak || safeMaxPages >= 10 || safeMaxActions >= 60),
        maxPages: safeMaxPages,
        maxActions: safeMaxActions,
      });
      const runId = `desktop_${crypto.randomBytes(6).toString('hex')}`;
      return normalizeAndScore(runId, ev);
    }
  );

  ipcMain.handle('probe:set-theme', (event, theme: 'light' | 'dark') => {
    assertTrustedIpcSender(event);
    if (!mainWindow || mainWindow.isDestroyed() || process.platform !== 'win32') return;
    mainWindow.setTitleBarOverlay({
      color: theme === 'dark' ? '#0A0A0A' : '#FFFFFF',
      symbolColor: theme === 'dark' ? '#EDEDED' : '#171B25',
      height: 40,
    });
  });

  ipcMain.handle('probe:open-external', (event, rawUrl: string) => {
    assertTrustedIpcSender(event);
    try {
      const parsed = new URL(rawUrl);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) {
        return shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid external URL
    }
    return undefined;
  });

  ipcMain.handle('probe:write-clipboard', (event, text: string) => {
    assertTrustedIpcSender(event);
    if (typeof text === 'string') {
      clipboard.writeText(text);
    }
  });
}

function openRouteInWindow(routePath: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const origin = new URL(getConfiguredAppUrl()).origin;
  void mainWindow.loadURL(`${origin}${routePath}`);
  mainWindow.show();
  mainWindow.focus();
}

function setupTray(): void {
  const icon = getAppIconImage();
  if (!icon) return;
  const baseImg = typeof icon === 'string' ? nativeImage.createFromPath(icon) : icon;
  if (baseImg.isEmpty()) return;
  const img = baseImg.resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Probe QA Desktop (Ctrl+Shift+P)');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Target Bay (Live Scan)', click: () => openRouteInWindow('/app') },
      { label: 'Fixes Inbox', click: () => openRouteInWindow('/app/fixes') },
      { label: 'Compare Runs', click: () => openRouteInWindow('/app/history?tab=compare') },
      { label: 'Analytics', click: () => openRouteInWindow('/app/analyse') },
      { label: 'Code Review Studio', click: () => openRouteInWindow('/app?mode=code') },
      { type: 'separator' },
      { label: 'Settings', click: () => openRouteInWindow('/app/settings') },
      { type: 'separator' },
      {
        label: 'Open Same Workspace in Browser',
        click: () => void shell.openExternal(getConfiguredAppUrl()),
      },
      {
        label: 'Standalone Offline Studio',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            const studioPath = path.join(ASSETS_DIR, 'offline-studio.html');
            if (fs.existsSync(studioPath)) void mainWindow.loadFile(studioPath);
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
  contents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  contents.on('context-menu', (_e, params) => {
    const items: Electron.MenuItemConstructorOptions[] = [];
    if (params.isEditable) {
      items.push(
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { role: 'selectAll' }
      );
    } else if (params.selectionText) {
      items.push({ role: 'copy' });
    }
    if (items.length > 0) {
      Menu.buildFromTemplate(items).popup();
    }
  });

  contents.on('will-navigate', (event, targetUrl) => {
    const configuredOrigin = new URL(getConfiguredAppUrl()).origin;
    if (isSameOriginUrl(targetUrl, configuredOrigin) || isOfflineStudioUrl(targetUrl) || targetUrl.startsWith('data:text/html')) {
      return;
    }
    event.preventDefault();
    try {
      const parsed = new URL(targetUrl);
      if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) {
        void shell.openExternal(parsed.toString());
      }
    } catch {
      // ignore invalid URL
    }
  });

  contents.setWindowOpenHandler(({ url }) => {
    const configuredOrigin = new URL(getConfiguredAppUrl()).origin;
    if (/^https?:\/\//i.test(url) && !isSameOriginUrl(url, configuredOrigin)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return isSameOriginUrl(url, configuredOrigin) ? { action: 'allow' } : { action: 'deny' };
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

  app.setAppUserModelId('com.probeqa.desktop');
  app.whenReady().then(() => {
    if (process.platform !== 'darwin') {
      Menu.setApplicationMenu(null);
    }
    registerIpcHandlers();
    setupTray();
    createWindow();
    globalShortcut.register('CommandOrControl+Shift+P', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  tray?.destroy();
  app.quit();
});
