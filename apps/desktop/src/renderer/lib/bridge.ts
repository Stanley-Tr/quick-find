import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type QuickFindBridgeApi,
} from '../../shared/types.js';

function createUnavailableBridge(): QuickFindBridgeApi {
  let settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
  const ok = async <T,>(data: T) => ({ ok: true as const, data });

  return {
    searchItems: async () => ok([]),
    getItem: async () => ({
      ok: false,
      error: { code: 'ITEM_NOT_FOUND', message: 'Electron bridge unavailable in browser preview.' },
    }),
    addItem: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    addItemsBatch: async () => ok({ added: [], skipped: [] }),
    updateItem: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    setPinned: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    relocateItem: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    removeItem: async (id) => ok({ id }),
    openItem: async () => ok({ opened: false, missingFile: false }),
    showInFolder: async () => ok(undefined),
    copyText: async (text) => {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      return ok(undefined);
    },
    checkBrokenFiles: async () => ok([]),
    pickFiles: async () => ok([]),
    pickRelocateFile: async () => ok(null),
    inspectDroppedPaths: async () => ok({ files: [], folders: [] }),
    getPathForFile: (file) => file.name,
    listTags: async () => ok({ tree: [], flat: [] }),
    createTag: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    renameTag: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    moveTag: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    deleteTag: async () => ({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Electron bridge unavailable in browser preview.' },
    }),
    getSettings: async () => ok(settings),
    updateSettings: async (patch) => {
      settings = { ...settings, ...patch };
      return ok({ settings });
    },
    openDataDir: async () => ok(undefined),
    exportJsonBackup: async () => ok({ canceled: true }),
    importJsonBackup: async () => ok({ canceled: true }),
    getMcpConfig: async () =>
      ok({
        dbPath: '%APPDATA%\\QuickFind\\data.db',
        mcpEntryPath: 'resources\\mcp-server\\index.cjs',
        executablePath: 'QuickFind.exe',
        nodePath: 'resources\\app.asar.unpacked\\node_modules',
        configJson: '{}',
        lastExternalSyncAt: null,
      }),
    onExternalDbChanged: () => () => {},
    onFocusSearch: () => () => {},
    onBrokenFilesChecked: () => () => {},
  };
}

let cachedFallback: QuickFindBridgeApi | null = null;

export function getBridge(): QuickFindBridgeApi {
  if (typeof window !== 'undefined' && window.quickFind) {
    return window.quickFind;
  }
  if (!cachedFallback) {
    cachedFallback = createUnavailableBridge();
  }
  return cachedFallback;
}
