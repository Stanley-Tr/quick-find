import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { QuickFindError } from '../domain/errors.js';
import { normalizeTarget } from '../domain/normalize.js';
import type {
  BackupItemEntry,
  BackupTagEntry,
  DailySnapshotOptions,
  DailySnapshotResult,
  ImportJsonOptions,
  ImportJsonResult,
  ItemType,
  QuickFindBackup,
} from '../domain/types.js';

const DAILY_SNAPSHOT_PATTERN = /^data-(\d{4}-\d{2}-\d{2})\.db$/;
const DEFAULT_RETENTION_DAYS = 7;

interface RawTagRow {
  id: string;
  name: string;
  parent_id: string | null;
  created_at: string;
  updated_at: string;
}

interface RawItemRow {
  id: string;
  type: ItemType;
  target: string;
  normalized_target: string;
  file_name: string;
  title: string;
  description: string;
  is_pinned: number;
  open_count: number;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawItemTagRow {
  item_id: string;
  tag_id: string;
}

interface ValidatedBackup {
  orderedTags: BackupTagEntry[];
  items: Array<
    BackupItemEntry & {
      normalizedTarget: string;
      resolvedFileName: string;
      resolvedTarget: string;
    }
  >;
}

export class BackupService {
  private readonly db: Database.Database;
  private readonly now: () => string;

  constructor(db: Database.Database, now: () => string = () => new Date().toISOString()) {
    this.db = db;
    this.now = now;
  }

  /**
   * Exports all tags and items (including hierarchy, descriptions, pin states, and usage stats)
   * into a versioned JSON backup object (B1).
   */
  public exportJson(): QuickFindBackup {
    const readTx = this.db.transaction((): QuickFindBackup => {
      const rawTags = this.db
        .prepare(
          'SELECT id, name, parent_id, created_at, updated_at FROM tags ORDER BY created_at ASC, id ASC',
        )
        .all() as RawTagRow[];

      const rawItems = this.db
        .prepare('SELECT * FROM items ORDER BY created_at ASC, id ASC')
        .all() as RawItemRow[];

      const rawLinks = this.db
        .prepare('SELECT item_id, tag_id FROM item_tags ORDER BY item_id ASC, tag_id ASC')
        .all() as RawItemTagRow[];

      const tagIdsByItem = new Map<string, string[]>();
      for (const link of rawLinks) {
        const list = tagIdsByItem.get(link.item_id) ?? [];
        list.push(link.tag_id);
        tagIdsByItem.set(link.item_id, list);
      }

      const tags: BackupTagEntry[] = rawTags.map((row) => ({
        id: row.id,
        name: row.name,
        parentId: row.parent_id,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      const items: BackupItemEntry[] = rawItems.map((row) => ({
        id: row.id,
        type: row.type,
        target: row.target,
        fileName: row.file_name,
        title: row.title,
        description: row.description,
        tagIds: tagIdsByItem.get(row.id) ?? [],
        isPinned: row.is_pinned === 1,
        openCount: row.open_count,
        lastOpenedAt: row.last_opened_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      return {
        schemaVersion: 1,
        exportedAt: this.now(),
        tags,
        items,
      };
    });

    return readTx();
  }

  /**
   * Restores data from a JSON backup in either `merge` or `overwrite` mode (B1).
   * - `merge`: reuses matching `(parentId, lower(name))` tags, adds missing tags,
   *   skips duplicate items preserving existing user edits, and inserts new items.
   * - `overwrite`: optionally creates a pre-overwrite SQLite snapshot (when `snapshotDir`
   *   is provided for file-backed DBs), then atomically replaces all tags & items.
   */
  public async importJson(
    payload: unknown,
    options: ImportJsonOptions,
  ): Promise<ImportJsonResult> {
    if (options.mode !== 'merge' && options.mode !== 'overwrite') {
      throw new QuickFindError(
        'INVALID_INPUT',
        `Unsupported import mode: "${String(options.mode)}"`,
      );
    }

    const validated = this.validateBackupPayload(payload);

    let preOverwriteSnapshotPath: string | undefined;
    if (
      options.mode === 'overwrite' &&
      options.snapshotDir &&
      this.db.name &&
      this.db.name !== ':memory:'
    ) {
      fs.mkdirSync(options.snapshotDir, { recursive: true });
      const safeStamp = this.now().replace(/[:.]/g, '-');
      const snapshotPath = path.join(
        options.snapshotDir,
        `data-pre-overwrite-${safeStamp}.db`,
      );
      await this.db.backup(snapshotPath);
      preOverwriteSnapshotPath = snapshotPath;
    }

    if (options.mode === 'overwrite') {
      return this.executeOverwriteImport(validated, preOverwriteSnapshotPath);
    }

    return this.executeMergeImport(validated);
  }

  /**
   * Creates today's SQLite online snapshot (`data-YYYY-MM-DD.db`) if not yet created,
   * then retains the most recent `retentionDays` (default 7) daily snapshots (B1).
   */
  public async createDailySnapshot(
    backupDir: string,
    options: DailySnapshotOptions = {},
  ): Promise<DailySnapshotResult> {
    const retentionDays = options.retentionDays ?? DEFAULT_RETENTION_DAYS;
    if (!Number.isInteger(retentionDays) || retentionDays < 1) {
      throw new QuickFindError(
        'INVALID_INPUT',
        'retentionDays must be a positive integer.',
      );
    }

    fs.mkdirSync(backupDir, { recursive: true });

    const nowDate = options.now ?? new Date();
    const dateStamp = formatLocalDate(nowDate);
    const snapshotPath = path.join(backupDir, `data-${dateStamp}.db`);

    let created = false;
    if (!fs.existsSync(snapshotPath)) {
      await this.db.backup(snapshotPath);
      created = true;
    }

    const entries = fs.readdirSync(backupDir);
    const dailyFiles = entries
      .map((fileName) => {
        const match = DAILY_SNAPSHOT_PATTERN.exec(fileName);
        if (!match || !match[1]) {
          return null;
        }
        return { fileName, dateKey: match[1] };
      })
      .filter((entry): entry is { fileName: string; dateKey: string } => entry !== null)
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));

    const prunedPaths: string[] = [];
    for (let i = retentionDays; i < dailyFiles.length; i += 1) {
      const toDelete = dailyFiles[i];
      if (!toDelete) {
        continue;
      }
      const fullPath = path.join(backupDir, toDelete.fileName);
      fs.unlinkSync(fullPath);
      prunedPaths.push(fullPath);
    }

    return {
      snapshotPath,
      created,
      prunedPaths,
    };
  }

  private executeOverwriteImport(
    validated: ValidatedBackup,
    preOverwriteSnapshotPath?: string,
  ): ImportJsonResult {
    const tx = this.db.transaction((): ImportJsonResult => {
      // Clear item_tags and items first
      this.db.prepare('DELETE FROM item_tags').run();
      this.db.prepare('DELETE FROM items').run();

      // Clear existing tags in leaf-first order to satisfy `ON DELETE RESTRICT`
      const existingTags = this.db
        .prepare('SELECT id, parent_id FROM tags')
        .all() as Array<{ id: string; parent_id: string | null }>;
      const childrenByParent = new Map<string | null, string[]>();
      for (const row of existingTags) {
        const list = childrenByParent.get(row.parent_id) ?? [];
        list.push(row.id);
        childrenByParent.set(row.parent_id, list);
      }

      const postOrderDelete: string[] = [];
      const visited = new Set<string>();
      const visit = (id: string): void => {
        if (visited.has(id)) {
          return;
        }
        visited.add(id);
        for (const childId of childrenByParent.get(id) ?? []) {
          visit(childId);
        }
        postOrderDelete.push(id);
      };
      for (const rootId of childrenByParent.get(null) ?? []) {
        visit(rootId);
      }
      for (const row of existingTags) {
        visit(row.id);
      }

      const deleteTagStmt = this.db.prepare('DELETE FROM tags WHERE id = ?');
      for (const id of postOrderDelete) {
        deleteTagStmt.run(id);
      }

      const insertTag = this.db.prepare(
        'INSERT INTO tags (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      );
      for (const tag of validated.orderedTags) {
        insertTag.run(tag.id, tag.name, tag.parentId, tag.createdAt, tag.updatedAt);
      }

      const insertItem = this.db.prepare(
        `INSERT INTO items (
          id, type, target, normalized_target, file_name,
          title, description, is_pinned, open_count,
          last_opened_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insertLink = this.db.prepare(
        'INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)',
      );

      for (const item of validated.items) {
        insertItem.run(
          item.id,
          item.type,
          item.resolvedTarget,
          item.normalizedTarget,
          item.resolvedFileName,
          item.title,
          item.description,
          item.isPinned ? 1 : 0,
          item.openCount,
          item.lastOpenedAt,
          item.createdAt,
          item.updatedAt,
        );
        for (const tagId of item.tagIds) {
          insertLink.run(item.id, tagId);
        }
      }

      return {
        mode: 'overwrite',
        addedTags: validated.orderedTags.length,
        reusedTags: 0,
        addedItems: validated.items.length,
        skippedItems: 0,
        preOverwriteSnapshotPath,
      };
    });

    return tx.immediate();
  }

  private executeMergeImport(validated: ValidatedBackup): ImportJsonResult {
    const tx = this.db.transaction((): ImportJsonResult => {
      const existingTagIds = new Set(
        (this.db.prepare('SELECT id FROM tags').all() as Array<{ id: string }>).map(
          (row) => row.id,
        ),
      );
      const existingItemIds = new Set(
        (this.db.prepare('SELECT id FROM items').all() as Array<{ id: string }>).map(
          (row) => row.id,
        ),
      );

      const tagIdMap = new Map<string, string>();
      let addedTags = 0;
      let reusedTags = 0;

      const findExistingTagUnderParent = (
        parentId: string | null,
        name: string,
      ): string | undefined => {
        const rows =
          parentId === null
            ? (this.db
                .prepare('SELECT id, name FROM tags WHERE parent_id IS NULL')
                .all() as Array<{ id: string; name: string }>)
            : (this.db
                .prepare('SELECT id, name FROM tags WHERE parent_id = ?')
                .all(parentId) as Array<{ id: string; name: string }>);
        const lower = name.toLowerCase();
        return rows.find((row) => row.name.toLowerCase() === lower)?.id;
      };

      const insertTag = this.db.prepare(
        'INSERT INTO tags (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      );

      for (const tag of validated.orderedTags) {
        const resolvedParentId =
          tag.parentId !== null ? (tagIdMap.get(tag.parentId) ?? null) : null;
        const existingId = findExistingTagUnderParent(resolvedParentId, tag.name);

        if (existingId) {
          tagIdMap.set(tag.id, existingId);
          reusedTags += 1;
        } else {
          const newId = existingTagIds.has(tag.id) ? crypto.randomUUID() : tag.id;
          existingTagIds.add(newId);
          insertTag.run(newId, tag.name, resolvedParentId, tag.createdAt, tag.updatedAt);
          tagIdMap.set(tag.id, newId);
          addedTags += 1;
        }
      }

      let addedItems = 0;
      let skippedItems = 0;

      const findExistingItem = this.db.prepare(
        'SELECT id FROM items WHERE type = ? AND normalized_target = ?',
      );
      const insertItem = this.db.prepare(
        `INSERT INTO items (
          id, type, target, normalized_target, file_name,
          title, description, is_pinned, open_count,
          last_opened_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const insertLink = this.db.prepare(
        'INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?, ?)',
      );

      for (const item of validated.items) {
        const existing = findExistingItem.get(item.type, item.normalizedTarget) as
          | { id: string }
          | undefined;
        if (existing) {
          skippedItems += 1;
          continue;
        }

        const newItemId = existingItemIds.has(item.id) ? crypto.randomUUID() : item.id;
        existingItemIds.add(newItemId);

        insertItem.run(
          newItemId,
          item.type,
          item.resolvedTarget,
          item.normalizedTarget,
          item.resolvedFileName,
          item.title,
          item.description,
          item.isPinned ? 1 : 0,
          item.openCount,
          item.lastOpenedAt,
          item.createdAt,
          item.updatedAt,
        );

        for (const oldTagId of item.tagIds) {
          const mappedTagId = tagIdMap.get(oldTagId);
          if (mappedTagId) {
            insertLink.run(newItemId, mappedTagId);
          }
        }

        addedItems += 1;
      }

      return {
        mode: 'merge',
        addedTags,
        reusedTags,
        addedItems,
        skippedItems,
      };
    });

    return tx.immediate();
  }

  private validateBackupPayload(payload: unknown): ValidatedBackup {
    if (typeof payload !== 'object' || payload === null) {
      throw new QuickFindError('BACKUP_INVALID', 'Backup payload must be a JSON object.');
    }

    const record = payload as Record<string, unknown>;
    if (record.schemaVersion !== 1) {
      throw new QuickFindError(
        'BACKUP_INVALID',
        `Unsupported backup schemaVersion: ${String(record.schemaVersion)}`,
      );
    }

    if (!Array.isArray(record.tags) || !Array.isArray(record.items)) {
      throw new QuickFindError(
        'BACKUP_INVALID',
        'Backup payload must include "tags" and "items" arrays.',
      );
    }

    const fallbackTime = this.now();
    const tagById = new Map<string, BackupTagEntry>();
    const siblingKeys = new Set<string>();

    for (const raw of record.tags) {
      if (typeof raw !== 'object' || raw === null) {
        throw new QuickFindError('BACKUP_INVALID', 'Each backup tag must be an object.');
      }
      const entry = raw as Record<string, unknown>;
      if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
        throw new QuickFindError('BACKUP_INVALID', 'Backup tag missing valid "id".');
      }
      if (typeof entry.name !== 'string' || entry.name.trim().length === 0) {
        throw new QuickFindError('BACKUP_INVALID', 'Backup tag missing valid "name".');
      }
      if (entry.parentId !== null && entry.parentId !== undefined && typeof entry.parentId !== 'string') {
        throw new QuickFindError('BACKUP_INVALID', 'Backup tag "parentId" must be string or null.');
      }

      if (tagById.has(entry.id)) {
        throw new QuickFindError('BACKUP_INVALID', `Duplicate tag id in backup: "${entry.id}"`);
      }

      const parentId = typeof entry.parentId === 'string' ? entry.parentId : null;
      const name = entry.name.trim();
      const siblingKey = `${parentId ?? '__ROOT__'}::${name.toLowerCase()}`;
      if (siblingKeys.has(siblingKey)) {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Duplicate sibling tag "${name}" under the same parent in backup.`,
        );
      }
      siblingKeys.add(siblingKey);

      tagById.set(entry.id, {
        id: entry.id,
        name,
        parentId,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : fallbackTime,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackTime,
      });
    }

    // Validate parent references and topological order (reject cycles)
    for (const tag of tagById.values()) {
      if (tag.parentId !== null && !tagById.has(tag.parentId)) {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Backup tag "${tag.id}" references missing parent "${tag.parentId}".`,
        );
      }
    }

    const orderedTags: BackupTagEntry[] = [];
    const state = new Map<string, 'visiting' | 'visited'>();

    const visitTag = (tag: BackupTagEntry): void => {
      const current = state.get(tag.id);
      if (current === 'visited') {
        return;
      }
      if (current === 'visiting') {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Cycle detected in backup tag hierarchy at tag "${tag.id}".`,
        );
      }

      state.set(tag.id, 'visiting');
      if (tag.parentId !== null) {
        visitTag(tagById.get(tag.parentId)!);
      }
      state.set(tag.id, 'visited');
      orderedTags.push(tag);
    };

    for (const tag of tagById.values()) {
      visitTag(tag);
    }

    // Validate items
    const itemIds = new Set<string>();
    const targetKeys = new Set<string>();
    const validatedItems: ValidatedBackup['items'] = [];

    for (const raw of record.items) {
      if (typeof raw !== 'object' || raw === null) {
        throw new QuickFindError('BACKUP_INVALID', 'Each backup item must be an object.');
      }
      const entry = raw as Record<string, unknown>;
      if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
        throw new QuickFindError('BACKUP_INVALID', 'Backup item missing valid "id".');
      }
      if (itemIds.has(entry.id)) {
        throw new QuickFindError('BACKUP_INVALID', `Duplicate item id in backup: "${entry.id}"`);
      }
      itemIds.add(entry.id);

      if (entry.type !== 'file' && entry.type !== 'url') {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Backup item "${entry.id}" has invalid type: "${String(entry.type)}"`,
        );
      }
      if (typeof entry.target !== 'string') {
        throw new QuickFindError('BACKUP_INVALID', `Backup item "${entry.id}" missing valid "target".`);
      }

      let normalized;
      try {
        normalized = normalizeTarget(entry.type, entry.target);
      } catch (error) {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Backup item "${entry.id}" has invalid target: ${(error as Error).message}`,
        );
      }

      const dedupeKey = `${entry.type}::${normalized.normalizedTarget}`;
      if (targetKeys.has(dedupeKey)) {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Duplicate normalized target in backup: "${entry.target}"`,
        );
      }
      targetKeys.add(dedupeKey);

      const rawTagIds = entry.tagIds ?? [];
      if (!Array.isArray(rawTagIds)) {
        throw new QuickFindError(
          'BACKUP_INVALID',
          `Backup item "${entry.id}" field "tagIds" must be an array.`,
        );
      }
      const uniqueTagIds: string[] = [];
      const seenItemTags = new Set<string>();
      for (const tid of rawTagIds) {
        if (typeof tid !== 'string' || !tagById.has(tid)) {
          throw new QuickFindError(
            'BACKUP_INVALID',
            `Backup item "${entry.id}" references unknown tag "${String(tid)}".`,
          );
        }
        if (!seenItemTags.has(tid)) {
          seenItemTags.add(tid);
          uniqueTagIds.push(tid);
        }
      }

      const openCount =
        typeof entry.openCount === 'number' &&
        Number.isInteger(entry.openCount) &&
        entry.openCount >= 0
          ? entry.openCount
          : 0;

      validatedItems.push({
        id: entry.id,
        type: entry.type,
        target: entry.target,
        fileName: normalized.fileName,
        title: typeof entry.title === 'string' ? entry.title : '',
        description: typeof entry.description === 'string' ? entry.description : '',
        tagIds: uniqueTagIds,
        isPinned: Boolean(entry.isPinned),
        openCount,
        lastOpenedAt: typeof entry.lastOpenedAt === 'string' ? entry.lastOpenedAt : null,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : fallbackTime,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackTime,
        resolvedTarget: normalized.target,
        normalizedTarget: normalized.normalizedTarget,
        resolvedFileName: normalized.fileName,
      });
    }

    return {
      orderedTags,
      items: validatedItems,
    };
  }
}

function formatLocalDate(date: Date): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
