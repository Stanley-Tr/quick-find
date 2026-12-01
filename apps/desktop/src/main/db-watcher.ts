import fs from 'node:fs';
import path from 'node:path';

export interface DbWatcherOptions {
  dbPath: string;
  debounceMs?: number;
  internalWriteSuppressionMs?: number;
  onExternalChange: (syncedAt: string) => void;
}

/**
 * Watches the SQLite database directory for external changes to `data.db` or `data.db-wal`
 * (e.g., writes made by an external AI client via the local MCP server) and emits
 * debounced refresh events while ignoring this process's own recent writes (M1).
 */
export class DbExternalWatcher {
  private readonly dirPath: string;
  private readonly watchedNames: Set<string>;
  private readonly debounceMs: number;
  private readonly suppressionMs: number;
  private readonly onExternalChange: (syncedAt: string) => void;

  private watcher: fs.FSWatcher | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastInternalWriteMs = 0;
  private lastExternalSyncAt: string | null = null;

  constructor(options: DbWatcherOptions) {
    this.dirPath = path.dirname(options.dbPath);
    const baseName = path.basename(options.dbPath);
    this.watchedNames = new Set([baseName, `${baseName}-wal`]);
    this.debounceMs = options.debounceMs ?? 150;
    this.suppressionMs = options.internalWriteSuppressionMs ?? 450;
    this.onExternalChange = options.onExternalChange;
  }

  public start(): void {
    if (this.watcher || !fs.existsSync(this.dirPath)) {
      return;
    }

    this.watcher = fs.watch(this.dirPath, (_eventType, fileName) => {
      if (fileName && !this.watchedNames.has(fileName.toString())) {
        return;
      }

      if (Date.now() - this.lastInternalWriteMs < this.suppressionMs) {
        return;
      }

      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer);
      }

      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        if (Date.now() - this.lastInternalWriteMs < this.suppressionMs) {
          return;
        }
        const syncedAt = new Date().toISOString();
        this.lastExternalSyncAt = syncedAt;
        this.onExternalChange(syncedAt);
      }, this.debounceMs);
    });
  }

  public markInternalWrite(): void {
    this.lastInternalWriteMs = Date.now();
  }

  public getLastExternalSyncAt(): string | null {
    return this.lastExternalSyncAt;
  }

  public stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
}
