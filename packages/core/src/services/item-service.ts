import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { isSqliteUniqueConstraintError, QuickFindError } from '../domain/errors.js';
import { normalizeFilePath, normalizeTarget } from '../domain/normalize.js';
import type {
  AddItemInput,
  AddItemResult,
  AddItemsBatchResult,
  ItemRecord,
  ItemTagRef,
  ItemType,
  SearchItemsInput,
  SortBy,
  UpdateItemInput,
} from '../domain/types.js';
import type { TagService } from './tag-service.js';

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

export class ItemService {
  private readonly db: Database.Database;
  private readonly tagService: TagService;
  private readonly now: () => string;

  constructor(
    db: Database.Database,
    tagService: TagService,
    now: () => string = () => new Date().toISOString(),
  ) {
    this.db = db;
    this.tagService = tagService;
    this.now = now;
  }

  /**
   * Adds a local file or URL item. Deduplicates strictly by `(type, normalized_target)`
   * using DB unique constraint + immediate transaction for concurrency safety (A1–A3, Rule 1).
   * Refuses implicit tag creation (E6, Rule 6).
   */
  public addItem(input: AddItemInput): AddItemResult {
    const normalized = normalizeTarget(input.type, input.target);
    const title = (input.title ?? '').trim();
    const description = (input.description ?? '').trim();
    const uniqueTagIds = Array.from(new Set(input.tagIds ?? []));
    const isPinned = input.isPinned ? 1 : 0;

    const addTx = this.db.transaction((): { id: string; alreadyExisted: boolean } => {
      // Rule 6: always verify tagIds exist before writing
      this.tagService.assertTagsExist(uniqueTagIds);

      const id = crypto.randomUUID();
      const timestamp = this.now();

      try {
        this.db
          .prepare(
            `INSERT INTO items (
              id, type, target, normalized_target, file_name,
              title, description, is_pinned, open_count,
              last_opened_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
          )
          .run(
            id,
            input.type,
            normalized.target,
            normalized.normalizedTarget,
            normalized.fileName,
            title,
            description,
            isPinned,
            timestamp,
            timestamp,
          );
      } catch (error) {
        if (isSqliteUniqueConstraintError(error)) {
          const existing = this.db
            .prepare(
              'SELECT id FROM items WHERE type = ? AND normalized_target = ?',
            )
            .get(input.type, normalized.normalizedTarget) as { id: string } | undefined;

          if (existing) {
            return { id: existing.id, alreadyExisted: true };
          }
        }
        throw error;
      }

      if (uniqueTagIds.length > 0) {
        const insertTagLink = this.db.prepare(
          'INSERT INTO item_tags (item_id, tag_id) VALUES (?, ?)',
        );
        for (const tagId of uniqueTagIds) {
          insertTagLink.run(id, tagId);
        }
      }

      return { id, alreadyExisted: false };
    });

    const outcome = addTx.immediate();
    return {
      item: this.getItem(outcome.id),
      alreadyExisted: outcome.alreadyExisted,
    };
  }

  /**
   * Batch adds multiple items (e.g., multi-file drag-and-drop into untagged inbox),
   * skipping duplicates and returning added vs. skipped summaries (A4).
   */
  public addItemsBatch(inputs: readonly AddItemInput[]): AddItemsBatchResult {
    const added: ItemRecord[] = [];
    const skipped: ItemRecord[] = [];

    for (const input of inputs) {
      const result = this.addItem(input);
      if (result.alreadyExisted) {
        skipped.push(result.item);
      } else {
        added.push(result.item);
      }
    }

    return { added, skipped };
  }

  /**
   * Fetches a single item by ID with its hydrated tag references.
   * Never modifies `open_count` or `last_opened_at`.
   */
  public getItem(id: string): ItemRecord {
    const row = this.db
      .prepare('SELECT * FROM items WHERE id = ?')
      .get(id) as RawItemRow | undefined;

    if (!row) {
      throw new QuickFindError('ITEM_NOT_FOUND', `Item "${id}" not found.`, { id });
    }

    const tagRefMap = this.tagService.getTagRefMap();
    const tagLinks = this.db
      .prepare('SELECT tag_id FROM item_tags WHERE item_id = ?')
      .all(id) as Array<{ tag_id: string }>;

    const tags = this.hydrateItemTags(
      tagLinks.map((link) => link.tag_id),
      tagRefMap,
    );

    return this.toItemRecord(row, tags);
  }

  /**
   * Searches and filters items purely on stored metadata (never reads local file content, S3).
   * - Multi-keyword space-separated AND search across title, fileName, description, target, tag names & fullPaths
   * - Multi-tag AND filter with N-level subtree inheritance (S1, S5)
   * - Built-in views: untaggedOnly, pinnedOnly, type
   * - Pin-first sorting with 3 modes: recent_active (default), most_used, newest (S4)
   */
  public searchItems(input: SearchItemsInput = {}): ItemRecord[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (input.type) {
      conditions.push('type = ?');
      params.push(input.type);
    }
    if (input.pinnedOnly) {
      conditions.push('is_pinned = 1');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rawItems = this.db
      .prepare(`SELECT * FROM items ${whereClause}`)
      .all(...params) as RawItemRow[];

    if (rawItems.length === 0) {
      return [];
    }

    const tagRefMap = this.tagService.getTagRefMap();
    const rawItemTags = this.db
      .prepare('SELECT item_id, tag_id FROM item_tags')
      .all() as RawItemTagRow[];

    const tagIdsByItem = new Map<string, string[]>();
    for (const link of rawItemTags) {
      const list = tagIdsByItem.get(link.item_id) ?? [];
      list.push(link.tag_id);
      tagIdsByItem.set(link.item_id, list);
    }

    const requiredTagSubtrees: Array<Set<string>> = (input.tagIds ?? []).map((tagId) =>
      this.tagService.getSubtreeIdSet(tagId),
    );

    const keywords = (input.query ?? '')
      .trim()
      .split(/\s+/)
      .filter((token) => token.length > 0)
      .map((token) => token.toLowerCase());

    const records: ItemRecord[] = [];

    for (const row of rawItems) {
      const itemTagIds = tagIdsByItem.get(row.id) ?? [];

      if (input.untaggedOnly && itemTagIds.length > 0) {
        continue;
      }

      if (requiredTagSubtrees.length > 0) {
        const matchesAllTags = requiredTagSubtrees.every((subtree) => {
          if (subtree.size === 0) {
            return false;
          }
          return itemTagIds.some((assignedId) => subtree.has(assignedId));
        });
        if (!matchesAllTags) {
          continue;
        }
      }

      const tags = this.hydrateItemTags(itemTagIds, tagRefMap);
      const record = this.toItemRecord(row, tags);

      if (keywords.length > 0 && !this.matchesAllKeywords(record, keywords)) {
        continue;
      }

      records.push(record);
    }

    const sortBy: SortBy = input.sortBy ?? 'recent_active';
    records.sort((a, b) => this.compareItems(a, b, sortBy));

    return records;
  }

  /**
   * Updates editable metadata (`title`, `description`, `tagIds`) inside a transaction.
   * Refuses implicit tag creation (E1, E6, Rule 3 & 6).
   */
  public updateItem(input: UpdateItemInput): ItemRecord {
    const updateTx = this.db.transaction((): void => {
      const existing = this.db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(input.id) as RawItemRow | undefined;

      if (!existing) {
        throw new QuickFindError('ITEM_NOT_FOUND', `Item "${input.id}" not found.`, {
          id: input.id,
        });
      }

      if (input.tagIds !== undefined) {
        const uniqueTagIds = Array.from(new Set(input.tagIds));
        this.tagService.assertTagsExist(uniqueTagIds);

        this.db.prepare('DELETE FROM item_tags WHERE item_id = ?').run(input.id);
        const insertLink = this.db.prepare(
          'INSERT INTO item_tags (item_id, tag_id) VALUES (?, ?)',
        );
        for (const tagId of uniqueTagIds) {
          insertLink.run(input.id, tagId);
        }
      }

      const nextTitle =
        input.title !== undefined ? input.title.trim() : existing.title;
      const nextDescription =
        input.description !== undefined
          ? input.description.trim()
          : existing.description;

      this.db
        .prepare(
          'UPDATE items SET title = ?, description = ?, updated_at = ? WHERE id = ?',
        )
        .run(nextTitle, nextDescription, this.now(), input.id);
    });

    updateTx.immediate();
    return this.getItem(input.id);
  }

  /**
   * Pins or unpins an item while preserving all other fields (P1).
   */
  public setPinned(id: string, isPinned: boolean): ItemRecord {
    const pinTx = this.db.transaction((): void => {
      const result = this.db
        .prepare('UPDATE items SET is_pinned = ?, updated_at = ? WHERE id = ?')
        .run(isPinned ? 1 : 0, this.now(), id);

      if (result.changes === 0) {
        throw new QuickFindError('ITEM_NOT_FOUND', `Item "${id}" not found.`, { id });
      }
    });

    pinTx.immediate();
    return this.getItem(id);
  }

  /**
   * Increments `open_count` and sets `last_opened_at` when the desktop user
   * successfully opens a file or URL. Never invoked by MCP queries (S4).
   */
  public recordOpen(id: string): ItemRecord {
    const openTx = this.db.transaction((): void => {
      const result = this.db
        .prepare(
          'UPDATE items SET open_count = open_count + 1, last_opened_at = ? WHERE id = ?',
        )
        .run(this.now(), id);

      if (result.changes === 0) {
        throw new QuickFindError('ITEM_NOT_FOUND', `Item "${id}" not found.`, { id });
      }
    });

    openTx.immediate();
    return this.getItem(id);
  }

  /**
   * Relocates a moved/renamed local file while preserving title, description, tags,
   * pin state, and usage statistics. Rejects if another record already occupies the
   * new path, preserving both original records untouched (L1–L3, Rule 2).
   */
  public relocateItem(id: string, newTarget: string): ItemRecord {
    const normalized = normalizeFilePath(newTarget);

    const relocateTx = this.db.transaction((): void => {
      const existing = this.db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(id) as RawItemRow | undefined;

      if (!existing) {
        throw new QuickFindError('ITEM_NOT_FOUND', `Item "${id}" not found.`, { id });
      }

      if (existing.type !== 'file') {
        throw new QuickFindError(
          'INVALID_INPUT',
          'Only local file items can be relocated.',
          { id, type: existing.type },
        );
      }

      const conflicting = this.db
        .prepare(
          'SELECT id FROM items WHERE type = ? AND normalized_target = ? AND id != ?',
        )
        .get('file', normalized.normalizedTarget, id) as { id: string } | undefined;

      if (conflicting) {
        throw new QuickFindError(
          'PATH_CONFLICT',
          `Target path "${normalized.target}" is already occupied by another item.`,
          { conflictingItemId: conflicting.id, target: normalized.target },
        );
      }

      try {
        this.db
          .prepare(
            `UPDATE items
             SET target = ?, normalized_target = ?, file_name = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            normalized.target,
            normalized.normalizedTarget,
            normalized.fileName,
            this.now(),
            id,
          );
      } catch (error) {
        if (isSqliteUniqueConstraintError(error)) {
          throw new QuickFindError(
            'PATH_CONFLICT',
            `Target path "${normalized.target}" is already occupied by another item.`,
            { target: normalized.target },
          );
        }
        throw error;
      }
    });

    relocateTx.immediate();
    return this.getItem(id);
  }

  /**
   * Removes an item from the index database without touching any local file (R1).
   */
  public removeItem(id: string): { id: string } {
    const removeTx = this.db.transaction((): void => {
      const result = this.db.prepare('DELETE FROM items WHERE id = ?').run(id);
      if (result.changes === 0) {
        throw new QuickFindError('ITEM_NOT_FOUND', `Item "${id}" not found.`, { id });
      }
    });

    removeTx.immediate();
    return { id };
  }

  private hydrateItemTags(
    tagIds: readonly string[],
    tagRefMap: Map<string, ItemTagRef>,
  ): ItemTagRef[] {
    const refs: ItemTagRef[] = [];
    for (const tagId of tagIds) {
      const ref = tagRefMap.get(tagId);
      if (ref) {
        refs.push(ref);
      }
    }
    refs.sort((a, b) => a.fullPath.localeCompare(b.fullPath, 'zh-CN', { sensitivity: 'base' }));
    return refs;
  }

  private toItemRecord(row: RawItemRow, tags: ItemTagRef[]): ItemRecord {
    return {
      id: row.id,
      type: row.type,
      target: row.target,
      normalizedTarget: row.normalized_target,
      fileName: row.file_name,
      title: row.title,
      description: row.description,
      tags,
      isPinned: row.is_pinned === 1,
      openCount: row.open_count,
      lastOpenedAt: row.last_opened_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private matchesAllKeywords(record: ItemRecord, keywords: readonly string[]): boolean {
    const searchableFields = [
      record.title.toLowerCase(),
      record.fileName.toLowerCase(),
      record.description.toLowerCase(),
      record.target.toLowerCase(),
      ...record.tags.flatMap((tag) => [
        tag.name.toLowerCase(),
        tag.fullPath.toLowerCase(),
      ]),
    ];

    return keywords.every((keyword) =>
      searchableFields.some((field) => field.includes(keyword)),
    );
  }

  private getRecentActiveTimestamp(item: ItemRecord): string {
    let latest = item.createdAt;
    if (item.updatedAt > latest) {
      latest = item.updatedAt;
    }
    if (item.lastOpenedAt !== null && item.lastOpenedAt > latest) {
      latest = item.lastOpenedAt;
    }
    return latest;
  }

  private compareItems(a: ItemRecord, b: ItemRecord, sortBy: SortBy): number {
    // Pinned items always precede regular items
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }

    if (sortBy === 'most_used') {
      if (a.openCount !== b.openCount) {
        return b.openCount - a.openCount;
      }
    }

    if (sortBy === 'newest') {
      if (a.createdAt !== b.createdAt) {
        return a.createdAt > b.createdAt ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    }

    const activeA = this.getRecentActiveTimestamp(a);
    const activeB = this.getRecentActiveTimestamp(b);
    if (activeA !== activeB) {
      return activeA > activeB ? -1 : 1;
    }

    if (a.createdAt !== b.createdAt) {
      return a.createdAt > b.createdAt ? -1 : 1;
    }

    return a.id.localeCompare(b.id);
  }
}
