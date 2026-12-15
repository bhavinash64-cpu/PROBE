import { contextBridge, ipcRenderer } from 'electron';

export interface DesktopBridge {
  isDesktop: true;
  getInfo: () => Promise<{
    version: string;
    platform: string;
    arch: string;
    electronVersion: string;
  }>;
  pickFolder: () => Promise<string | null>;
  runCodeReview: (
    folderPath: string,
    options?: { aiReview?: boolean; aiProvider?: 'auto' | 'openrouter' | 'nvidia' }
  ) => Promise<unknown>;
  runLocalScan: (params: {
    url: string;
    stress?: boolean;
    maxPages?: number;
    maxActions?: number;
  }) => Promise<unknown>;
  setTheme: (theme: 'light' | 'dark') => Promise<void>;
  openExternal: (url: string) => Promise<void>;
}

const api: DesktopBridge = {
  isDesktop: true,
  getInfo: () => ipcRenderer.invoke('probe:get-info'),
  pickFolder: () => ipcRenderer.invoke('probe:pick-folder'),
  runCodeReview: (folderPath, options) =>
    ipcRenderer.invoke('probe:code-review', { folderPath, options }),
  runLocalScan: (params) => ipcRenderer.invoke('probe:local-scan', params),
  setTheme: (theme) => ipcRenderer.invoke('probe:set-theme', theme),
  openExternal: (url) => ipcRenderer.invoke('probe:open-external', url),
};

contextBridge.exposeInMainWorld('probeDesktop', api);
