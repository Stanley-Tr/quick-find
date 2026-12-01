import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  clipboard,
  dialog,
  ipcMain,
  shell,
  type BrowserWindow,
} from 'electron';
import {
  isQuickFindError,
  type AddItemInput,
  type CreateTagInput,
  type DeleteTagInput,
  type ImportMode,
  type MoveTagInput,
  type QuickFindCore,
  type RenameTagInput,
  type SearchItemsInput,
  type UpdateItemInput,
} from '@quick-find/core';
import type {
  AppSettings,
  ExportJsonOutcome,
  ImportJsonOutcome,
  InspectDroppedPathsResult,
  IpcResult,
  OpenItemOutcome,
  SettingsUpdateOutcome,
} from '../shared/types.js';
import { checkBrokenFileIds } from './broken-checker.js';
import type { DbExternalWatcher } from './db-watcher.js';
import { buildMcpConfigInfo } from './mcp-config.js';
import type { SettingsStore } from './settings-store.js';

export interface IpcDependencies {
  core: QuickFindCore;
  dbPath: string;
  backupsDir: string;
  settingsStore: SettingsStore;
  dbWatcher: DbExternalWatcher;
  getWindow: () => BrowserWindow | null;
  applyRuntimeSettings: (settings: AppSettings) => { shortcutError?: string };
}

function serializeError(error: unknown): {
  code: 'INTERNAL_ERROR' | ReturnType<typeof getQuickFindCode>;
  message: string;
  details?: Record<string, unknown>;
} {
  if (isQuickFindError(error)) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: error instanceof Error ? error.message : String(error),
  };
}

function getQuickFindCode(error: { code: Parameters<typeof Object>[0] }) {
  return error.code;
}

async function handleIpc<T>(fn: () => T | Promise<T>): Promise<IpcResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: serializeError(error) };
  }
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const { core, dbPath, backupsDir, settingsStore, dbWatcher, getWindow, applyRuntimeSettings } =
    deps;

  const markWrite = (): void => {
    dbWatcher.markInternalWrite();
  };

  // --- Items ---
  ipcMain.handle('items:search', (_event, input?: SearchItemsInput) =>
    handleIpc(() => core.items.searchItems(input)),
  );

  ipcMain.handle('items:get', (_event, id: string) =>
    handleIpc(() => core.items.getItem(id)),
  );

  ipcMain.handle('items:add', (_event, input: AddItemInput) =>
    handleIpc(() => {
      markWrite();
      return core.items.addItem(input);
    }),
  );

  ipcMain.handle('items:add-batch', (_event, inputs: AddItemInput[]) =>
    handleIpc(() => {
      markWrite();
      return core.items.addItemsBatch(inputs);
    }),
  );

  ipcMain.handle('items:update', (_event, input: UpdateItemInput) =>
    handleIpc(() => {
      markWrite();
      return core.items.updateItem(input);
    }),
  );

  ipcMain.handle('items:set-pinned', (_event, id: string, isPinned: boolean) =>
    handleIpc(() => {
      markWrite();
      return core.items.setPinned(id, isPinned);
    }),
  );

  ipcMain.handle('items:relocate', (_event, id: string, newTarget: string) =>
    handleIpc(() => {
      markWrite();
      return core.items.relocateItem(id, newTarget);
    }),
  );

  ipcMain.handle('items:remove', (_event, id: string) =>
    handleIpc(() => {
      markWrite();
      return core.items.removeItem(id);
    }),
  );

  ipcMain.handle('items:open', (_event, id: string) =>
    handleIpc<OpenItemOutcome>(async () => {
      const item = core.items.getItem(id);

      if (item.type === 'file') {
        try {
          await fs.promises.access(item.target, fs.constants.F_OK);
        } catch {
          // L1: do not increment open_count when file is missing
          return {
            opened: false,
            missingFile: true,
            item,
          };
        }

        const errMsg = await shell.openPath(item.target);
        if (errMsg) {
          return {
            opened: false,
            missingFile: false,
            item,
            errorMessage: errMsg,
          };
        }

        markWrite();
        const updated = core.items.recordOpen(id);
        return { opened: true, missingFile: false, item: updated };
      }

      await shell.openExternal(item.target);
      markWrite();
      const updated = core.items.recordOpen(id);
      return { opened: true, missingFile: false, item: updated };
    }),
  );

  ipcMain.handle('items:show-in-folder', (_event, target: string) =>
    handleIpc(() => {
      shell.showItemInFolder(target);
    }),
  );

  ipcMain.handle('items:copy-text', (_event, text: string) =>
    handleIpc(() => {
      clipboard.writeText(text);
    }),
  );

  ipcMain.handle('items:check-broken', () =>
    handleIpc(async () => {
      const items = core.items.searchItems({ type: 'file' });
      return checkBrokenFileIds(items);
    }),
  );

  // --- Files & Dialogs ---
  ipcMain.handle('dialog:pick-files', (_event, multi = false) =>
    handleIpc(async () => {
      const win = getWindow();
      const properties: Array<'openFile' | 'multiSelections'> = multi
        ? ['openFile', 'multiSelections']
        : ['openFile'];
      const res = win
        ? await dialog.showOpenDialog(win, { properties })
        : await dialog.showOpenDialog({ properties });
      return res.canceled ? [] : res.filePaths;
    }),
  );

  ipcMain.handle('dialog:pick-relocate-file', (_event, defaultPath?: string) =>
    handleIpc(async () => {
      const win = getWindow();
      const options = {
        properties: ['openFile' as const],
        ...(defaultPath ? { defaultPath } : {}),
      };
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (res.canceled || res.filePaths.length === 0) {
        return null;
      }
      return res.filePaths[0] ?? null;
    }),
  );

  ipcMain.handle('fs:inspect-dropped-paths', (_event, paths: string[]) =>
    handleIpc<InspectDroppedPathsResult>(async () => {
      const files: string[] = [];
      const folders: string[] = [];

      for (const rawPath of paths) {
        const trimmed = rawPath.trim();
        if (!trimmed) {
          continue;
        }
        try {
          const stat = await fs.promises.stat(trimmed);
          if (stat.isDirectory()) {
            folders.push(trimmed);
          } else {
            files.push(trimmed);
          }
        } catch {
          // If stat fails, treat as file path so core validation handles it
          files.push(trimmed);
        }
      }

      return { files, folders };
    }),
  );

  // --- Tags ---
  ipcMain.handle('tags:list', () => handleIpc(() => core.tags.listTags()));

  ipcMain.handle('tags:create', (_event, input: CreateTagInput) =>
    handleIpc(() => {
      markWrite();
      return core.tags.createTag(input);
    }),
  );

  ipcMain.handle('tags:rename', (_event, input: RenameTagInput) =>
    handleIpc(() => {
      markWrite();
      return core.tags.renameTag(input);
    }),
  );

  ipcMain.handle('tags:move', (_event, input: MoveTagInput) =>
    handleIpc(() => {
      markWrite();
      return core.tags.moveTag(input);
    }),
  );

  ipcMain.handle('tags:delete', (_event, input: DeleteTagInput) =>
    handleIpc(() => {
      markWrite();
      return core.tags.deleteTag(input);
    }),
  );

  // --- Settings, Backup & MCP ---
  ipcMain.handle('settings:get', () => handleIpc(() => settingsStore.get()));

  ipcMain.handle('settings:update', (_event, patch: Partial<AppSettings>) =>
    handleIpc<SettingsUpdateOutcome>(() => {
      const updated = settingsStore.update(patch);
      const { shortcutError } = applyRuntimeSettings(updated);
      return { settings: updated, shortcutError };
    }),
  );

  ipcMain.handle('backup:open-data-dir', () =>
    handleIpc(async () => {
      await shell.openPath(path.dirname(dbPath));
    }),
  );

  ipcMain.handle('backup:export-json', () =>
    handleIpc<ExportJsonOutcome>(async () => {
      const win = getWindow();
      const dateStr = new Date().toISOString().slice(0, 10);
      const options = {
        defaultPath: `quick-find-backup-${dateStr}.json`,
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      };
      const res = win
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);

      if (res.canceled || !res.filePath) {
        return { canceled: true };
      }

      const backup = core.backup.exportJson();
      await fs.promises.writeFile(
        res.filePath,
        JSON.stringify(backup, null, 2),
        'utf-8',
      );
      return {
        canceled: false,
        filePath: res.filePath,
        itemCount: backup.items.length,
        tagCount: backup.tags.length,
      };
    }),
  );

  ipcMain.handle('backup:import-json', (_event, mode: ImportMode) =>
    handleIpc<ImportJsonOutcome>(async () => {
      const win = getWindow();
      const options = {
        properties: ['openFile' as const],
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      };
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);

      if (res.canceled || res.filePaths.length === 0) {
        return { canceled: true };
      }

      const filePath = res.filePaths[0]!;
      const raw = await fs.promises.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as unknown;

      markWrite();
      const result = await core.backup.importJson(parsed, {
        mode,
        snapshotDir: backupsDir,
      });

      return {
        canceled: false,
        filePath,
        result,
      };
    }),
  );

  ipcMain.handle('mcp:get-config', () =>
    handleIpc(() => {
      const devRepoRoot = path.resolve(__dirname, '..', '..', '..', '..');
      return buildMcpConfigInfo({
        isPackaged: app.isPackaged,
        executablePath: process.execPath,
        resourcesPath: process.resourcesPath,
        devRepoRoot,
        dbPath,
        lastExternalSyncAt: dbWatcher.getLastExternalSyncAt(),
      });
    }),
  );
}
