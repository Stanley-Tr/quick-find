import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createQuickFindCore,
  LATEST_SCHEMA_VERSION,
  QuickFindError,
  resolveDatabasePath,
  type QuickFindCore,
} from '../src/index.js';

function createClock(startIso = '2026-11-30T12:00:00.000Z'): () => string {
  let ms = Date.parse(startIso);
  return () => {
    ms += 1000;
    return new Date(ms).toISOString();
  };
}

describe('SQLite Setup, JSON Backup/Restore & 7-Day Rolling Snapshots (B1)', () => {
  const tempDirs: string[] = [];
  const openCores: QuickFindCore[] = [];

  const trackCore = (core: QuickFindCore): QuickFindCore => {
    openCores.push(core);
    return core;
  };

  afterEach(() => {
    while (openCores.length > 0) {
      openCores.pop()?.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('configures WAL mode, foreign_keys, busy_timeout, schema_migrations, and DB path resolution', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-db-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'nested', 'data.db');

    const core = trackCore(createQuickFindCore({ dbPath }));

    expect(core.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(core.db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(core.db.pragma('busy_timeout', { simple: true })).toBe(5000);

    const migration = core.db
      .prepare('SELECT version FROM schema_migrations WHERE version = ?')
      .get(LATEST_SCHEMA_VERSION) as { version: number } | undefined;
    expect(migration?.version).toBe(LATEST_SCHEMA_VERSION);

    expect(
      resolveDatabasePath({ QUICK_FIND_DB_PATH: 'C:\\Custom\\qf.db' }, 'win32'),
    ).toBe('C:\\Custom\\qf.db');
    expect(
      resolveDatabasePath({ LOCAL_MATERIALS_DB_PATH: 'C:\\Legacy\\m.db' }, 'win32'),
    ).toBe('C:\\Legacy\\m.db');
    expect(
      resolveDatabasePath({ APPDATA: 'C:\\Users\\Me\\AppData\\Roaming' }, 'win32'),
    ).toBe('C:\\Users\\Me\\AppData\\Roaming\\QuickFind\\data.db');
  });

  it('B1: exports full JSON backup and imports via merge mode (deduping items while keeping existing untouched)', async () => {
    const source = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const root = source.tags.createTag({ name: '备考' });
    const child = source.tags.createTag({ name: '数学', parentId: root.id });

    const sharedFile = source.items.addItem({
      type: 'file',
      target: 'D:\\Shared\\Math.pptx',
      title: 'Backup Title',
      description: 'From backup',
      tagIds: [child.id],
    }).item;
    source.items.recordOpen(sharedFile.id);

    source.items.addItem({
      type: 'url',
      target: 'https://example.com/formula',
      title: 'Formula Sheet',
      tagIds: [child.id],
      isPinned: true,
    });

    const exported = source.backup.exportJson();
    expect(exported.schemaVersion).toBe(1);
    expect(exported.tags).toHaveLength(2);
    expect(exported.items).toHaveLength(2);

    // Target DB already has `备考` and the same file with user's newer title
    const target = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const existingRoot = target.tags.createTag({ name: '备考' });
    target.items.addItem({
      type: 'file',
      target: 'd:/shared/math.pptx',
      title: 'User Local Newer Title',
      tagIds: [existingRoot.id],
    });

    const mergeRes = await target.backup.importJson(exported, { mode: 'merge' });
    expect(mergeRes.reusedTags).toBe(1);
    expect(mergeRes.addedTags).toBe(1);
    expect(mergeRes.skippedItems).toBe(1);
    expect(mergeRes.addedItems).toBe(1);

    const allItems = target.items.searchItems();
    expect(allItems).toHaveLength(2);
    const localFileItem = allItems.find((i) => i.type === 'file')!;
    expect(localFileItem.title).toBe('User Local Newer Title');

    const importedUrlItem = allItems.find((i) => i.type === 'url')!;
    expect(importedUrlItem.isPinned).toBe(true);
    expect(importedUrlItem.tags[0]?.fullPath).toBe('备考 / 数学');
  });

  it('B1 & Rule 3: imports via overwrite mode with pre-overwrite snapshot and rejects malformed payloads without corrupting DB', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-overwrite-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'data.db');
    const snapshotDir = path.join(dir, 'backups');

    const core = trackCore(createQuickFindCore({ dbPath, now: createClock() }));
    const oldTag = core.tags.createTag({ name: '旧标签' });
    core.items.addItem({
      type: 'file',
      target: 'D:\\Old.pdf',
      tagIds: [oldTag.id],
    });

    // Reject invalid backup payload (cyclic tags) without mutating DB
    await expect(
      core.backup.importJson(
        {
          schemaVersion: 1,
          exportedAt: '2026-11-30T00:00:00.000Z',
          tags: [
            { id: 't1', name: 'A', parentId: 't2', createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z' },
            { id: 't2', name: 'B', parentId: 't1', createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z' },
          ],
          items: [],
        },
        { mode: 'overwrite', snapshotDir },
      ),
    ).rejects.toMatchObject({ code: 'BACKUP_INVALID' });

    // DB remains intact after failed import
    expect(core.items.searchItems()).toHaveLength(1);
    expect(core.tags.listTags().flat.map((t) => t.name)).toEqual(['旧标签']);

    // Valid overwrite replaces everything and creates pre-overwrite SQLite snapshot
    const source = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const newParent = source.tags.createTag({ name: '新体系' });
    const newChild = source.tags.createTag({ name: '物理', parentId: newParent.id });
    const srcItem = source.items.addItem({
      type: 'file',
      target: 'D:\\New\\Physics.pptx',
      description: '全新资料',
      tagIds: [newChild.id],
    }).item;
    source.items.recordOpen(srcItem.id);

    const overwriteRes = await core.backup.importJson(source.backup.exportJson(), {
      mode: 'overwrite',
      snapshotDir,
    });

    expect(overwriteRes.addedTags).toBe(2);
    expect(overwriteRes.addedItems).toBe(1);
    expect(overwriteRes.preOverwriteSnapshotPath).toBeTruthy();
    expect(fs.existsSync(overwriteRes.preOverwriteSnapshotPath!)).toBe(true);

    // Restored DB has new data
    const itemsAfter = core.items.searchItems();
    expect(itemsAfter).toHaveLength(1);
    expect(itemsAfter[0]?.target).toBe('D:\\New\\Physics.pptx');
    expect(itemsAfter[0]?.openCount).toBe(1);
    expect(itemsAfter[0]?.tags[0]?.fullPath).toBe('新体系 / 物理');

    // Pre-overwrite snapshot is a valid SQLite DB containing the old record
    const snapCore = trackCore(
      createQuickFindCore({ dbPath: overwriteRes.preOverwriteSnapshotPath! }),
    );
    expect(snapCore.items.searchItems()[0]?.target).toBe('D:\\Old.pdf');
  });

  it('B1: creates daily SQLite online snapshots and retains only the latest 7 daily snapshots', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-snapshots-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'data.db');
    const backupDir = path.join(dir, 'backups');

    const core = trackCore(createQuickFindCore({ dbPath, now: createClock() }));
    core.items.addItem({ type: 'file', target: 'D:\\Important\\Slides.pptx' });

    // Simulate 9 distinct days of startup snapshots
    for (let day = 1; day <= 9; day += 1) {
      const date = new Date(2026, 10, day, 9, 0, 0); // Nov 1..9, 2026
      const res = await core.backup.createDailySnapshot(backupDir, {
        retentionDays: 7,
        now: date,
      });
      expect(res.created).toBe(true);
    }

    // Calling again on day 9 should skip creating duplicate
    const repeat = await core.backup.createDailySnapshot(backupDir, {
      retentionDays: 7,
      now: new Date(2026, 10, 9, 18, 0, 0),
    });
    expect(repeat.created).toBe(false);

    const remaining = fs.readdirSync(backupDir).sort();
    expect(remaining).toEqual([
      'data-2026-11-03.db',
      'data-2026-11-04.db',
      'data-2026-11-05.db',
      'data-2026-11-06.db',
      'data-2026-11-07.db',
      'data-2026-11-08.db',
      'data-2026-11-09.db',
    ]);

    // Verify latest snapshot is a healthy standalone SQLite DB
    const restored = trackCore(
      createQuickFindCore({ dbPath: path.join(backupDir, 'data-2026-11-09.db') }),
    );
    expect(restored.items.searchItems()).toHaveLength(1);
    expect(restored.items.searchItems()[0]?.target).toBe('D:\\Important\\Slides.pptx');

    // Invalid retentionDays rejected
    await expect(
      core.backup.createDailySnapshot(backupDir, { retentionDays: 0 }),
    ).rejects.toBeInstanceOf(QuickFindError);
  });
});
