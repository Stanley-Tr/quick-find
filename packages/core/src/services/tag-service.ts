import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { QuickFindError } from '../domain/errors.js';
import type {
  CreateTagInput,
  DeleteTagInput,
  DeleteTagResult,
  ItemTagRef,
  MoveTagInput,
  RenameTagInput,
  TagListResult,
  TagMutationResult,
  TagNode,
  TagTreeNode,
} from '../domain/types.js';

export const TAG_PATH_SEPARATOR = ' / ';

interface RawTagRow {
  id: string;
  name: string;
  parent_id: string | null;
  created_at: string;
  updated_at: string;
}

interface RawItemTagRow {
  item_id: string;
  tag_id: string;
}

export class TagService {
  private readonly db: Database.Database;
  private readonly now: () => string;

  constructor(db: Database.Database, now: () => string = () => new Date().toISOString()) {
    this.db = db;
    this.now = now;
  }

  /**
   * Returns both the nested tag tree and the flat list with full paths and
   * deduplicated direct/subtree item counts.
   */
  public listTags(): TagListResult {
    const rawTags = this.db
      .prepare('SELECT id, name, parent_id, created_at, updated_at FROM tags')
      .all() as RawTagRow[];

    const rawItemTags = this.db
      .prepare('SELECT item_id, tag_id FROM item_tags')
      .all() as RawItemTagRow[];

    const byId = new Map<string, RawTagRow>();
    const childrenByParent = new Map<string | null, RawTagRow[]>();

    for (const row of rawTags) {
      byId.set(row.id, row);
      const list = childrenByParent.get(row.parent_id) ?? [];
      list.push(row);
      childrenByParent.set(row.parent_id, list);
    }

    for (const siblings of childrenByParent.values()) {
      siblings.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { sensitivity: 'base' }));
    }

    const directItemsByTag = new Map<string, Set<string>>();
    for (const link of rawItemTags) {
      let set = directItemsByTag.get(link.tag_id);
      if (!set) {
        set = new Set<string>();
        directItemsByTag.set(link.tag_id, set);
      }
      set.add(link.item_id);
    }

    const flat: TagNode[] = [];

    const buildNode = (
      row: RawTagRow,
      parentSegments: string[],
      depth: number,
    ): { node: TagTreeNode; subtreeItems: Set<string> } => {
      const pathSegments = [...parentSegments, row.name];
      const fullPath = pathSegments.join(TAG_PATH_SEPARATOR);
      const directItems = directItemsByTag.get(row.id) ?? new Set<string>();
      const subtreeItems = new Set<string>(directItems);

      const childRows = childrenByParent.get(row.id) ?? [];
      const children: TagTreeNode[] = [];

      const flatIndex = flat.length;
      // Reserve slot in pre-order traversal so flat list follows tree order
      flat.push({
        id: row.id,
        name: row.name,
        parentId: row.parent_id,
        fullPath,
        pathSegments,
        depth,
        itemCount: directItems.size,
        subtreeItemCount: 0,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });

      for (const childRow of childRows) {
        const builtChild = buildNode(childRow, pathSegments, depth + 1);
        children.push(builtChild.node);
        for (const itemId of builtChild.subtreeItems) {
          subtreeItems.add(itemId);
        }
      }

      const flatNode: TagNode = {
        id: row.id,
        name: row.name,
        parentId: row.parent_id,
        fullPath,
        pathSegments,
        depth,
        itemCount: directItems.size,
        subtreeItemCount: subtreeItems.size,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
      flat[flatIndex] = flatNode;

      return {
        node: {
          ...flatNode,
          children,
        },
        subtreeItems,
      };
    };

    const roots = childrenByParent.get(null) ?? [];
    const tree: TagTreeNode[] = [];
    for (const root of roots) {
      tree.push(buildNode(root, [], 0).node);
    }

    return { tree, flat };
  }

  /**
   * Explicitly creates a tag node under the specified parent (or root when parentId is null/omitted).
   */
  public createTag(input: CreateTagInput): TagNode {
    const name = this.validateTagName(input.name);
    const parentId = input.parentId ?? null;

    const createTx = this.db.transaction((): string => {
      if (parentId !== null) {
        this.requireTagRow(parentId);
      }

      const conflict = this.findSiblingByName(parentId, name);
      if (conflict) {
        throw new QuickFindError(
          'TAG_DUPLICATE_NAME',
          `Tag "${name}" already exists under the same parent.`,
          { conflictTagId: conflict.id, conflictTagName: conflict.name },
        );
      }

      const id = crypto.randomUUID();
      const timestamp = this.now();
      this.db
        .prepare(
          'INSERT INTO tags (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(id, name, parentId, timestamp, timestamp);

      return id;
    });

    const createdId = createTx.immediate();
    return this.requireTagNode(createdId);
  }

  /**
   * Renames a tag across all referencing records. If a sibling under the same parent
   * already has the target name, throws `TAG_DUPLICATE_NAME` unless `mergeIfExists` is true.
   */
  public renameTag(input: RenameTagInput): TagMutationResult {
    const newName = this.validateTagName(input.newName);
    const mergeIfExists = input.mergeIfExists ?? false;

    const renameTx = this.db.transaction(
      (): { resultingTagId: string; merged: boolean; affectedItemCount: number } => {
        const current = this.requireTagRow(input.tagId);
        const affectedItemCount = this.countDistinctSubtreeItems(current.id);
        const timestamp = this.now();

        const conflict = this.findSiblingByName(current.parent_id, newName, current.id);
        if (conflict) {
          if (!mergeIfExists) {
            throw new QuickFindError(
              'TAG_DUPLICATE_NAME',
              `Tag "${newName}" already exists under the same parent. Set mergeIfExists=true to merge.`,
              { conflictTagId: conflict.id, conflictTagName: conflict.name },
            );
          }

          this.mergeTagSubtreeInto(current.id, conflict.id, timestamp);
          return {
            resultingTagId: conflict.id,
            merged: true,
            affectedItemCount,
          };
        }

        this.db
          .prepare('UPDATE tags SET name = ?, updated_at = ? WHERE id = ?')
          .run(newName, timestamp, current.id);

        return {
          resultingTagId: current.id,
          merged: false,
          affectedItemCount,
        };
      },
    );

    const outcome = renameTx.immediate();
    return {
      tag: this.requireTagNode(outcome.resultingTagId),
      merged: outcome.merged,
      affectedItemCount: outcome.affectedItemCount,
    };
  }

  /**
   * Moves a tag (along with its entire subtree) to a new parent (or null for top-level).
   * Prevents self-parenting and multi-level cycles; supports merge on same-parent name conflict.
   */
  public moveTag(input: MoveTagInput): TagMutationResult {
    const newParentId = input.newParentId ?? null;
    const mergeIfExists = input.mergeIfExists ?? false;

    const moveTx = this.db.transaction(
      (): { resultingTagId: string; merged: boolean; affectedItemCount: number } => {
        const current = this.requireTagRow(input.tagId);
        const affectedItemCount = this.countDistinctSubtreeItems(current.id);

        if (newParentId !== null) {
          this.requireTagRow(newParentId);
          this.assertNoCycle(current.id, newParentId);
        }

        if (current.parent_id === newParentId) {
          return {
            resultingTagId: current.id,
            merged: false,
            affectedItemCount: 0,
          };
        }

        const timestamp = this.now();
        const conflict = this.findSiblingByName(newParentId, current.name, current.id);
        if (conflict) {
          if (!mergeIfExists) {
            throw new QuickFindError(
              'TAG_DUPLICATE_NAME',
              `Tag "${current.name}" already exists under target parent. Set mergeIfExists=true to merge.`,
              { conflictTagId: conflict.id, conflictTagName: conflict.name },
            );
          }

          this.mergeTagSubtreeInto(current.id, conflict.id, timestamp);
          return {
            resultingTagId: conflict.id,
            merged: true,
            affectedItemCount,
          };
        }

        this.db
          .prepare('UPDATE tags SET parent_id = ?, updated_at = ? WHERE id = ?')
          .run(newParentId, timestamp, current.id);

        return {
          resultingTagId: current.id,
          merged: false,
          affectedItemCount,
        };
      },
    );

    const outcome = moveTx.immediate();
    return {
      tag: this.requireTagNode(outcome.resultingTagId),
      merged: outcome.merged,
      affectedItemCount: outcome.affectedItemCount,
    };
  }

  /**
   * Deletes a tag node. Refuses silent deletion if the node has children and no
   * `childStrategy` (`promote` | `cascade`) is provided (E5).
   */
  public deleteTag(input: DeleteTagInput): DeleteTagResult {
    const mergeOnPromoteConflict = input.mergeOnPromoteConflict ?? false;

    const deleteTx = this.db.transaction((): DeleteTagResult => {
      const current = this.requireTagRow(input.tagId);
      const directChildren = this.getDirectChildren(current.id);

      if (directChildren.length === 0) {
        this.db.prepare('DELETE FROM tags WHERE id = ?').run(current.id);
        return {
          deletedTagIds: [current.id],
          promotedTagIds: [],
          mergedTagIds: [],
        };
      }

      if (!input.childStrategy) {
        throw new QuickFindError(
          'TAG_HAS_CHILDREN',
          `Tag "${current.name}" has ${directChildren.length} child tag(s). Specify childStrategy ("promote" or "cascade").`,
          { childCount: directChildren.length },
        );
      }

      const timestamp = this.now();

      if (input.childStrategy === 'promote') {
        const conflicts: Array<{
          childTagId: string;
          childTagName: string;
          conflictTagId: string;
          conflictTagName: string;
        }> = [];

        for (const child of directChildren) {
          const siblingConflict = this.findSiblingByName(
            current.parent_id,
            child.name,
            current.id,
          );
          if (siblingConflict) {
            conflicts.push({
              childTagId: child.id,
              childTagName: child.name,
              conflictTagId: siblingConflict.id,
              conflictTagName: siblingConflict.name,
            });
          }
        }

        if (conflicts.length > 0 && !mergeOnPromoteConflict) {
          throw new QuickFindError(
            'TAG_PROMOTE_CONFLICT',
            'Promoting child tags would collide with existing sibling tag names.',
            { conflicts },
          );
        }

        // Temporarily rename the parent being deleted so promoting a child with the
        // exact same name (e.g., `Work / Work` -> `Work`) does not collide with
        // idx_tags_parent_name before the parent row is removed.
        const tempName = `__qf_deleting_${current.id}_${crypto.randomUUID()}`;
        this.db
          .prepare('UPDATE tags SET name = ?, updated_at = ? WHERE id = ?')
          .run(tempName, timestamp, current.id);

        const promotedTagIds: string[] = [];
        const mergedTagIds: string[] = [];

        for (const child of directChildren) {
          const siblingConflict = this.findSiblingByName(
            current.parent_id,
            child.name,
            current.id,
          );
          if (siblingConflict) {
            this.mergeTagSubtreeInto(child.id, siblingConflict.id, timestamp);
            mergedTagIds.push(child.id);
          } else {
            this.db
              .prepare('UPDATE tags SET parent_id = ?, updated_at = ? WHERE id = ?')
              .run(current.parent_id, timestamp, child.id);
            promotedTagIds.push(child.id);
          }
        }

        this.db.prepare('DELETE FROM tags WHERE id = ?').run(current.id);

        return {
          deletedTagIds: [current.id],
          promotedTagIds,
          mergedTagIds,
        };
      }

      // childStrategy === 'cascade': delete post-order (deepest descendants first)
      // to satisfy `ON DELETE RESTRICT` cleanly.
      const postOrderIds = this.collectSubtreePostOrder(current.id);
      const deleteStmt = this.db.prepare('DELETE FROM tags WHERE id = ?');
      for (const id of postOrderIds) {
        deleteStmt.run(id);
      }

      return {
        deletedTagIds: postOrderIds,
        promotedTagIds: [],
        mergedTagIds: [],
      };
    });

    return deleteTx.immediate();
  }

  /**
   * Validates that every supplied tag ID exists in the `tags` table.
   * Throws `TAG_NOT_FOUND` on any unknown ID to enforce Rule 6 (no implicit tag creation).
   */
  public assertTagsExist(tagIds: readonly string[]): void {
    if (tagIds.length === 0) {
      return;
    }

    const uniqueIds = Array.from(new Set(tagIds));
    const placeholders = uniqueIds.map(() => '?').join(', ');
    const rows = this.db
      .prepare(`SELECT id FROM tags WHERE id IN (${placeholders})`)
      .all(...uniqueIds) as Array<{ id: string }>;

    if (rows.length !== uniqueIds.length) {
      const found = new Set(rows.map((row) => row.id));
      const missingTagIds = uniqueIds.filter((id) => !found.has(id));
      throw new QuickFindError(
        'TAG_NOT_FOUND',
        `Tag(s) not found: ${missingTagIds.join(', ')}. Tags must be explicitly created before assignment.`,
        { missingTagIds },
      );
    }
  }

  /**
   * Returns a lookup map from tagId -> ItemTagRef (including fullPath & pathSegments).
   */
  public getTagRefMap(): Map<string, ItemTagRef> {
    const { flat } = this.listTags();
    const map = new Map<string, ItemTagRef>();
    for (const node of flat) {
      map.set(node.id, {
        id: node.id,
        name: node.name,
        parentId: node.parentId,
        fullPath: node.fullPath,
        pathSegments: node.pathSegments,
      });
    }
    return map;
  }

  /**
   * Expands a tag ID to the set containing itself and all descendant tag IDs.
   * Returns an empty set if the tag ID does not exist.
   */
  public getSubtreeIdSet(tagId: string): Set<string> {
    const allRows = this.db
      .prepare('SELECT id, parent_id FROM tags')
      .all() as Array<{ id: string; parent_id: string | null }>;

    const exists = allRows.some((row) => row.id === tagId);
    if (!exists) {
      return new Set<string>();
    }

    const childrenByParent = new Map<string | null, string[]>();
    for (const row of allRows) {
      const list = childrenByParent.get(row.parent_id) ?? [];
      list.push(row.id);
      childrenByParent.set(row.parent_id, list);
    }

    const result = new Set<string>();
    const stack = [tagId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (result.has(current)) {
        continue;
      }
      result.add(current);
      const children = childrenByParent.get(current);
      if (children) {
        for (const childId of children) {
          stack.push(childId);
        }
      }
    }

    return result;
  }

  private validateTagName(rawName: string): string {
    const trimmed = rawName.trim();
    if (trimmed.length === 0) {
      throw new QuickFindError('INVALID_INPUT', 'Tag name must not be empty.');
    }
    return trimmed;
  }

  private requireTagRow(tagId: string): RawTagRow {
    const row = this.db
      .prepare('SELECT id, name, parent_id, created_at, updated_at FROM tags WHERE id = ?')
      .get(tagId) as RawTagRow | undefined;

    if (!row) {
      throw new QuickFindError('TAG_NOT_FOUND', `Tag "${tagId}" not found.`, { tagId });
    }
    return row;
  }

  private requireTagNode(tagId: string): TagNode {
    const { flat } = this.listTags();
    const found = flat.find((node) => node.id === tagId);
    if (!found) {
      throw new QuickFindError('TAG_NOT_FOUND', `Tag "${tagId}" not found.`, { tagId });
    }
    return found;
  }

  private getDirectChildren(parentId: string | null): RawTagRow[] {
    if (parentId === null) {
      return this.db
        .prepare('SELECT id, name, parent_id, created_at, updated_at FROM tags WHERE parent_id IS NULL')
        .all() as RawTagRow[];
    }
    return this.db
      .prepare('SELECT id, name, parent_id, created_at, updated_at FROM tags WHERE parent_id = ?')
      .all(parentId) as RawTagRow[];
  }

  private findSiblingByName(
    parentId: string | null,
    name: string,
    excludeTagId?: string,
  ): RawTagRow | undefined {
    const siblings = this.getDirectChildren(parentId);
    const targetLower = name.toLowerCase();
    return siblings.find(
      (sibling) =>
        sibling.id !== excludeTagId && sibling.name.toLowerCase() === targetLower,
    );
  }

  private assertNoCycle(tagId: string, candidateParentId: string): void {
    if (tagId === candidateParentId) {
      throw new QuickFindError(
        'TAG_CYCLE_DETECTED',
        'Cannot move a tag under itself.',
        { tagId, newParentId: candidateParentId },
      );
    }

    const parentStmt = this.db.prepare('SELECT parent_id FROM tags WHERE id = ?');
    let cursor: string | null = candidateParentId;
    const visited = new Set<string>();

    while (cursor !== null) {
      if (cursor === tagId) {
        throw new QuickFindError(
          'TAG_CYCLE_DETECTED',
          'Cannot move a tag under one of its descendants.',
          { tagId, newParentId: candidateParentId },
        );
      }
      if (visited.has(cursor)) {
        break;
      }
      visited.add(cursor);

      const row = parentStmt.get(cursor) as { parent_id: string | null } | undefined;
      cursor = row?.parent_id ?? null;
    }
  }

  private mergeTagSubtreeInto(
    sourceId: string,
    targetId: string,
    timestamp: string,
  ): void {
    // 1. Transfer all item associations with deduplication
    this.db
      .prepare(
        `INSERT OR IGNORE INTO item_tags (item_id, tag_id)
         SELECT item_id, ? FROM item_tags WHERE tag_id = ?`,
      )
      .run(targetId, sourceId);
    this.db.prepare('DELETE FROM item_tags WHERE tag_id = ?').run(sourceId);

    // 2. Re-parent or recursively merge each direct child
    const sourceChildren = this.getDirectChildren(sourceId);
    for (const child of sourceChildren) {
      const targetConflict = this.findSiblingByName(targetId, child.name);
      if (targetConflict) {
        this.mergeTagSubtreeInto(child.id, targetConflict.id, timestamp);
      } else {
        this.db
          .prepare('UPDATE tags SET parent_id = ?, updated_at = ? WHERE id = ?')
          .run(targetId, timestamp, child.id);
      }
    }

    // 3. Remove source node and touch target updated_at
    this.db.prepare('DELETE FROM tags WHERE id = ?').run(sourceId);
    this.db
      .prepare('UPDATE tags SET updated_at = ? WHERE id = ?')
      .run(timestamp, targetId);
  }

  private collectSubtreePostOrder(rootId: string): string[] {
    const result: string[] = [];
    const visit = (id: string): void => {
      const children = this.getDirectChildren(id);
      for (const child of children) {
        visit(child.id);
      }
      result.push(id);
    };
    visit(rootId);
    return result;
  }

  private countDistinctSubtreeItems(tagId: string): number {
    const subtreeIds = Array.from(this.getSubtreeIdSet(tagId));
    if (subtreeIds.length === 0) {
      return 0;
    }
    const placeholders = subtreeIds.map(() => '?').join(', ');
    const row = this.db
      .prepare(
        `SELECT COUNT(DISTINCT item_id) AS cnt FROM item_tags WHERE tag_id IN (${placeholders})`,
      )
      .get(...subtreeIds) as { cnt: number };
    return row.cnt;
  }
}
