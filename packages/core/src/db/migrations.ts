import type Database from 'better-sqlite3';

interface Migration {
  version: number;
  up(db: Database.Database): void;
}

const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS items (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL CHECK (type IN ('file', 'url')),
          target TEXT NOT NULL,
          normalized_target TEXT NOT NULL,
          file_name TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL DEFAULT '',
          is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
          open_count INTEGER NOT NULL DEFAULT 0,
          last_opened_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(type, normalized_target)
        );

        CREATE TABLE IF NOT EXISTS tags (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          parent_id TEXT REFERENCES tags(id) ON DELETE RESTRICT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_parent_name
          ON tags (COALESCE(parent_id, '__ROOT__'), lower(name));

        CREATE TABLE IF NOT EXISTS item_tags (
          item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (item_id, tag_id)
        );

        CREATE INDEX IF NOT EXISTS idx_items_pinned_active
          ON items (is_pinned DESC, updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_tags_parent ON tags (parent_id);
        CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags (tag_id);
      `);
    },
  },
];

export const LATEST_SCHEMA_VERSION = 1;

export function runMigrations(
  db: Database.Database,
  now: () => string = () => new Date().toISOString(),
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db
    .prepare('SELECT version FROM schema_migrations')
    .all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((row) => row.version));

  const insertMigration = db.prepare(
    'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) {
      continue;
    }

    const applyTransaction = db.transaction(() => {
      migration.up(db);
      insertMigration.run(migration.version, now());
    });
    applyTransaction.immediate();
  }
}
