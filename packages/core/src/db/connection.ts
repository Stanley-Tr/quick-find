import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { runMigrations } from './migrations.js';

export interface OpenDatabaseOptions {
  dbPath?: string;
  now?: () => string;
}

/**
 * Resolves the default SQLite database path:
 * 1. `QUICK_FIND_DB_PATH` env var
 * 2. `LOCAL_MATERIALS_DB_PATH` env var (backward-compatible alias)
 * 3. Windows `%APPDATA%\QuickFind\data.db`, or XDG/home data dir on POSIX
 */
export function resolveDatabasePath(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  const fromQuickFind = env.QUICK_FIND_DB_PATH?.trim();
  if (fromQuickFind) {
    return fromQuickFind;
  }

  const fromLegacy = env.LOCAL_MATERIALS_DB_PATH?.trim();
  if (fromLegacy) {
    return fromLegacy;
  }

  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || path.win32.join(os.homedir(), 'AppData', 'Roaming');
    return path.win32.join(appData, 'QuickFind', 'data.db');
  }

  const xdgConfig = env.XDG_DATA_HOME?.trim() || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgConfig, 'QuickFind', 'data.db');
}

/**
 * Opens the SQLite database with mandatory PRAGMAs (WAL, foreign_keys, busy_timeout)
 * and applies any pending schema migrations.
 */
export function openDatabase(options: OpenDatabaseOptions = {}): Database.Database {
  const dbPath = options.dbPath ?? resolveDatabasePath();

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  runMigrations(db, options.now);

  return db;
}
