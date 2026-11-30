import type Database from 'better-sqlite3';
import { openDatabase, resolveDatabasePath } from './db/connection.js';
import { LATEST_SCHEMA_VERSION, runMigrations } from './db/migrations.js';
import { BackupService } from './services/backup-service.js';
import { ItemService } from './services/item-service.js';
import { TagService, TAG_PATH_SEPARATOR } from './services/tag-service.js';

export interface QuickFindCoreOptions {
  dbPath?: string;
  now?: () => string;
}

export interface QuickFindCore {
  readonly db: Database.Database;
  readonly items: ItemService;
  readonly tags: TagService;
  readonly backup: BackupService;
  close(): void;
}

export function createQuickFindCore(options: QuickFindCoreOptions = {}): QuickFindCore {
  const now = options.now ?? (() => new Date().toISOString());
  const db = openDatabase({ dbPath: options.dbPath, now });
  const tags = new TagService(db, now);
  const items = new ItemService(db, tags, now);
  const backup = new BackupService(db, now);

  return {
    db,
    items,
    tags,
    backup,
    close(): void {
      if (db.open) {
        db.close();
      }
    },
  };
}

export {
  BackupService,
  ItemService,
  LATEST_SCHEMA_VERSION,
  openDatabase,
  resolveDatabasePath,
  runMigrations,
  TAG_PATH_SEPARATOR,
  TagService,
};

export {
  isQuickFindError,
  isSqliteUniqueConstraintError,
  QuickFindError,
  type QuickFindErrorCode,
} from './domain/errors.js';

export {
  normalizeFilePath,
  normalizeTarget,
  normalizeUrl,
  type NormalizedTarget,
} from './domain/normalize.js';

export type {
  AddItemInput,
  AddItemResult,
  AddItemsBatchResult,
  BackupItemEntry,
  BackupTagEntry,
  CreateTagInput,
  DailySnapshotOptions,
  DailySnapshotResult,
  DeleteTagChildStrategy,
  DeleteTagInput,
  DeleteTagResult,
  ImportJsonOptions,
  ImportJsonResult,
  ImportMode,
  ItemRecord,
  ItemTagRef,
  ItemType,
  MoveTagInput,
  QuickFindBackup,
  RenameTagInput,
  SearchItemsInput,
  SortBy,
  TagListResult,
  TagMutationResult,
  TagNode,
  TagTreeNode,
  UpdateItemInput,
} from './domain/types.js';
