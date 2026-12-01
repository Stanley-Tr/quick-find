import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  Menu,
  nativeImage,
  Tray,
} from 'electron';
import { createQuickFindCore, resolveDatabasePath, type QuickFindCore } from '@quick-find/core';
import {
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  type AppSettings,
} from '../shared/types.js';
import { checkBrokenFileIds } from './broken-checker.js';
import { DbExternalWatcher } from './db-watcher.js';
import { registerIpcHandlers } from './ipc.js';
import { SettingsStore } from './settings-store.js';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let core: QuickFindCore | null = null;
let dbWatcher: DbExternalWatcher | null = null;
let settingsStore: SettingsStore | null = null;
let isQuitting = false;
let activeShortcut: string | null = null;
let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null;

function resolveIconPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets', 'quick-find-icon.png');
  }
  return path.resolve(__dirname, '..', '..', '..', '..', 'assets', 'quick-find-icon.png');
}

function showAndFocusWindow(focusSearch = false): void {
  if (!mainWindow) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }
  mainWindow.focus();
  if (focusSearch) {
    mainWindow.webContents.send('app:focus-search');
  }
}

function applyGlobalShortcut(settings: AppSettings): { shortcutError?: string } {
  if (activeShortcut) {
    globalShortcut.unregister(activeShortcut);
    activeShortcut = null;
  }

  if (!settings.globalShortcutEnabled || !settings.globalShortcut.trim()) {
    return {};
  }

  const accelerator = settings.globalShortcut.trim();
  try {
    const ok = globalShortcut.register(accelerator, () => {
      showAndFocusWindow(true);
    });
    if (!ok) {
      return {
        shortcutError: `Unable to register global shortcut "${accelerator}". It may already be used by another application.`,
      };
    }
    activeShortcut = accelerator;
    return {};
  } catch (error) {
    return {
      shortcutError:
        error instanceof Error ? error.message : `Invalid shortcut "${accelerator}".`,
    };
  }
}

function setupTray(): void {
  if (tray) {
    return;
  }
  const iconPath = resolveIconPath();
  const image = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(image);
  tray.setToolTip('Quick Find · 速寻');

  const buildMenu = () =>
    Menu.buildFromTemplate([
      {
        label: '打开 Quick Find · 速寻',
        click: () => showAndFocusWindow(true),
      },
      { type: 'separator' },
      {
        label: '退出 / Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (mainWindow?.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showAndFocusWindow(true);
    }
  });
}

function createMainWindow(settings: AppSettings): BrowserWindow {
  const iconPath = resolveIconPath();

  const win = new BrowserWindow({
    width: settings.windowBounds.width,
    height: settings.windowBounds.height,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    show: false,
    autoHideMenuBar: true,
    title: 'Quick Find · 速寻',
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  win.on('resize', () => {
    if (!settingsStore || win.isMaximized() || win.isMinimized()) {
      return;
    }
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer);
    }
    boundsSaveTimer = setTimeout(() => {
      const [width, height] = win.getSize();
      if (width && height) {
        settingsStore?.update({ windowBounds: { width, height } });
      }
    }, 300);
  });

  win.on('close', (event) => {
    const closeToTray = settingsStore?.get().closeToTray ?? true;
    if (!isQuitting && closeToTray) {
      event.preventDefault();
      win.hide();
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }

  return win;
}

// Single-instance lock (B3)
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showAndFocusWindow(true);
  });

  app.whenReady().then(() => {
    const dbPath = resolveDatabasePath();
    const dataDir = path.dirname(dbPath);
    const backupsDir = path.join(dataDir, 'backups');
    const settingsPath = path.join(dataDir, 'settings.json');

    settingsStore = new SettingsStore(settingsPath);
    core = createQuickFindCore({ dbPath });

    // Non-blocking startup 7-day rolling SQLite snapshot (B1)
    void core.backup.createDailySnapshot(backupsDir).catch((err) => {
      process.stderr.write(`[quick-find] Startup snapshot failed: ${String(err)}\n`);
    });

    dbWatcher = new DbExternalWatcher({
      dbPath,
      onExternalChange: (syncedAt) => {
        mainWindow?.webContents.send('db:external-changed', { syncedAt });
      },
    });
    dbWatcher.start();

    registerIpcHandlers({
      core,
      dbPath,
      backupsDir,
      settingsStore,
      dbWatcher,
      getWindow: () => mainWindow,
      applyRuntimeSettings: (updatedSettings) => applyGlobalShortcut(updatedSettings),
    });

    const initialSettings = settingsStore.get();
    mainWindow = createMainWindow(initialSettings);
    setupTray();
    applyGlobalShortcut(initialSettings);

    // Lightweight async startup broken-file check after 2s (L4)
    if (initialSettings.checkBrokenOnStartup) {
      setTimeout(() => {
        if (!core || !mainWindow || mainWindow.isDestroyed()) {
          return;
        }
        const fileItems = core.items.searchItems({ type: 'file' });
        void checkBrokenFileIds(fileItems)
          .then((brokenIds) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('items:broken-checked', brokenIds);
            }
          })
          .catch(() => {
            // Silent background check
          });
      }, 2000);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    dbWatcher?.stop();
    core?.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !(settingsStore?.get().closeToTray ?? true)) {
      app.quit();
    }
  });
}
