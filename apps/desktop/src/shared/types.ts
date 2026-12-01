import type {
  AddItemInput,
  AddItemResult,
  AddItemsBatchResult,
  CreateTagInput,
  DeleteTagInput,
  DeleteTagResult,
  ImportJsonResult,
  ImportMode,
  ItemRecord,
  MoveTagInput,
  QuickFindErrorCode,
  RenameTagInput,
  SearchItemsInput,
  TagListResult,
  TagMutationResult,
  TagNode,
  UpdateItemInput,
} from '@quick-find/core';

export type ThemeId =
  | 'slate-cobalt'
  | 'nordic-pine'
  | 'obsidian-carbon'
  | 'linear-neutral';

export type LocaleId = 'zh-CN' | 'en';

export interface WindowBounds {
  width: number;
  height: number;
}

export interface AppSettings {
  theme: ThemeId;
  locale: LocaleId;
  sidebarExpanded: boolean;
  closeToTray: boolean;
  globalShortcutEnabled: boolean;
  globalShortcut: string;
  checkBrokenOnStartup: boolean;
  windowBounds: WindowBounds;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'slate-cobalt',
  locale: 'zh-CN',
  sidebarExpanded: true,
  closeToTray: true,
  globalShortcutEnabled: true,
  globalShortcut: 'Alt+Space',
  checkBrokenOnStartup: true,
  windowBounds: { width: 1080, height: 740 },
};

export const MIN_WINDOW_WIDTH = 460;
export const MIN_WINDOW_HEIGHT = 560;

export interface SerializedError {
  code: QuickFindErrorCode | 'INTERNAL_ERROR';
  message: string;
  details?: Record<string, unknown>;
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SerializedError };

export interface OpenItemOutcome {
  opened: boolean;
  missingFile: boolean;
  item?: ItemRecord;
  errorMessage?: string;
}

export interface InspectDroppedPathsResult {
  files: string[];
  folders: string[];
}

export interface ExportJsonOutcome {
  canceled: boolean;
  filePath?: string;
  itemCount?: number;
  tagCount?: number;
}

export interface ImportJsonOutcome {
  canceled: boolean;
  filePath?: string;
  result?: ImportJsonResult;
}

export interface McpConfigInfo {
  dbPath: string;
  mcpEntryPath: string;
  executablePath: string;
  nodePath: string;
  configJson: string;
  lastExternalSyncAt: string | null;
}

export interface SettingsUpdateOutcome {
  settings: AppSettings;
  shortcutError?: string;
}

export interface ExternalChangeEvent {
  syncedAt: string;
}

export interface QuickFindBridgeApi {
  // Items
  searchItems(input?: SearchItemsInput): Promise<IpcResult<ItemRecord[]>>;
  getItem(id: string): Promise<IpcResult<ItemRecord>>;
  addItem(input: AddItemInput): Promise<IpcResult<AddItemResult>>;
  addItemsBatch(inputs: AddItemInput[]): Promise<IpcResult<AddItemsBatchResult>>;
  updateItem(input: UpdateItemInput): Promise<IpcResult<ItemRecord>>;
  setPinned(id: string, isPinned: boolean): Promise<IpcResult<ItemRecord>>;
  relocateItem(id: string, newTarget: string): Promise<IpcResult<ItemRecord>>;
  removeItem(id: string): Promise<IpcResult<{ id: string }>>;
  openItem(id: string): Promise<IpcResult<OpenItemOutcome>>;
  showInFolder(target: string): Promise<IpcResult<void>>;
  copyText(text: string): Promise<IpcResult<void>>;
  checkBrokenFiles(): Promise<IpcResult<string[]>>;

  // Files & dialogs
  pickFiles(multi?: boolean): Promise<IpcResult<string[]>>;
  pickRelocateFile(defaultPath?: string): Promise<IpcResult<string | null>>;
  inspectDroppedPaths(paths: string[]): Promise<IpcResult<InspectDroppedPathsResult>>;
  getPathForFile(file: File): string;

  // Tags
  listTags(): Promise<IpcResult<TagListResult>>;
  createTag(input: CreateTagInput): Promise<IpcResult<TagNode>>;
  renameTag(input: RenameTagInput): Promise<IpcResult<TagMutationResult>>;
  moveTag(input: MoveTagInput): Promise<IpcResult<TagMutationResult>>;
  deleteTag(input: DeleteTagInput): Promise<IpcResult<DeleteTagResult>>;

  // Settings, backup & MCP
  getSettings(): Promise<IpcResult<AppSettings>>;
  updateSettings(patch: Partial<AppSettings>): Promise<IpcResult<SettingsUpdateOutcome>>;
  openDataDir(): Promise<IpcResult<void>>;
  exportJsonBackup(): Promise<IpcResult<ExportJsonOutcome>>;
  importJsonBackup(mode: ImportMode): Promise<IpcResult<ImportJsonOutcome>>;
  getMcpConfig(): Promise<IpcResult<McpConfigInfo>>;

  // Push events from main process
  onExternalDbChanged(listener: (event: ExternalChangeEvent) => void): () => void;
  onFocusSearch(listener: () => void): () => void;
  onBrokenFilesChecked(listener: (brokenIds: string[]) => void): () => void;
}
