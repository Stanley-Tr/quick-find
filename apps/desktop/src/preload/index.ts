import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AddItemInput,
  CreateTagInput,
  DeleteTagInput,
  ImportMode,
  MoveTagInput,
  RenameTagInput,
  SearchItemsInput,
  UpdateItemInput,
} from '@quick-find/core';
import type {
  AppSettings,
  ExternalChangeEvent,
  QuickFindBridgeApi,
} from '../shared/types.js';

const api: QuickFindBridgeApi = {
  searchItems: (input?: SearchItemsInput) => ipcRenderer.invoke('items:search', input),
  getItem: (id: string) => ipcRenderer.invoke('items:get', id),
  addItem: (input: AddItemInput) => ipcRenderer.invoke('items:add', input),
  addItemsBatch: (inputs: AddItemInput[]) => ipcRenderer.invoke('items:add-batch', inputs),
  updateItem: (input: UpdateItemInput) => ipcRenderer.invoke('items:update', input),
  setPinned: (id: string, isPinned: boolean) =>
    ipcRenderer.invoke('items:set-pinned', id, isPinned),
  relocateItem: (id: string, newTarget: string) =>
    ipcRenderer.invoke('items:relocate', id, newTarget),
  removeItem: (id: string) => ipcRenderer.invoke('items:remove', id),
  openItem: (id: string) => ipcRenderer.invoke('items:open', id),
  showInFolder: (target: string) => ipcRenderer.invoke('items:show-in-folder', target),
  copyText: (text: string) => ipcRenderer.invoke('items:copy-text', text),
  checkBrokenFiles: () => ipcRenderer.invoke('items:check-broken'),

  pickFiles: (multi = false) => ipcRenderer.invoke('dialog:pick-files', multi),
  pickRelocateFile: (defaultPath?: string) =>
    ipcRenderer.invoke('dialog:pick-relocate-file', defaultPath),
  inspectDroppedPaths: (paths: string[]) =>
    ipcRenderer.invoke('fs:inspect-dropped-paths', paths),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  listTags: () => ipcRenderer.invoke('tags:list'),
  createTag: (input: CreateTagInput) => ipcRenderer.invoke('tags:create', input),
  renameTag: (input: RenameTagInput) => ipcRenderer.invoke('tags:rename', input),
  moveTag: (input: MoveTagInput) => ipcRenderer.invoke('tags:move', input),
  deleteTag: (input: DeleteTagInput) => ipcRenderer.invoke('tags:delete', input),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', patch),
  openDataDir: () => ipcRenderer.invoke('backup:open-data-dir'),
  exportJsonBackup: () => ipcRenderer.invoke('backup:export-json'),
  importJsonBackup: (mode: ImportMode) => ipcRenderer.invoke('backup:import-json', mode),
  getMcpConfig: () => ipcRenderer.invoke('mcp:get-config'),

  onExternalDbChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ExternalChangeEvent) => {
      listener(payload);
    };
    ipcRenderer.on('db:external-changed', handler);
    return () => ipcRenderer.removeListener('db:external-changed', handler);
  },

  onFocusSearch: (listener) => {
    const handler = () => listener();
    ipcRenderer.on('app:focus-search', handler);
    return () => ipcRenderer.removeListener('app:focus-search', handler);
  },

  onBrokenFilesChecked: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, brokenIds: string[]) => {
      listener(brokenIds);
    };
    ipcRenderer.on('items:broken-checked', handler);
    return () => ipcRenderer.removeListener('items:broken-checked', handler);
  },
};

contextBridge.exposeInMainWorld('quickFind', api);
