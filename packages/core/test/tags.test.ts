import { afterEach, describe, expect, it } from 'vitest';
import {
  createQuickFindCore,
  QuickFindError,
  type QuickFindCore,
} from '../src/index.js';

function createClock(startIso = '2026-11-30T10:00:00.000Z'): () => string {
  let ms = Date.parse(startIso);
  return () => {
    ms += 1000;
    return new Date(ms).toISOString();
  };
}

describe('TagService N-Level Governance (E2–E5, S5, Rule 6)', () => {
  const openCores: QuickFindCore[] = [];

  const trackCore = (core: QuickFindCore): QuickFindCore => {
    openCores.push(core);
    return core;
  };

  afterEach(() => {
    while (openCores.length > 0) {
      openCores.pop()?.close();
    }
  });

  it('supports N-level hierarchy, allows same name under different parents, blocks same-parent duplicate, and deduplicates subtree counts', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const l1 = core.tags.createTag({ name: '备考' });
    const l2a = core.tags.createTag({ name: '高三', parentId: l1.id });
    const l2b = core.tags.createTag({ name: '高二', parentId: l1.id });
    const l3a = core.tags.createTag({ name: '模考', parentId: l2a.id });
    const l3b = core.tags.createTag({ name: '模考', parentId: l2b.id });
    const l4 = core.tags.createTag({ name: '一模', parentId: l3a.id });

    expect(l4.fullPath).toBe('备考 / 高三 / 模考 / 一模');
    expect(l4.depth).toBe(3);
    expect(l3b.fullPath).toBe('备考 / 高二 / 模考');

    // Same parent duplicate (case-insensitive) must be rejected
    core.tags.createTag({ name: 'PPT', parentId: l1.id });
    expect(() => core.tags.createTag({ name: 'ppt', parentId: l1.id })).toThrowError(
      QuickFindError,
    );

    // Item carrying both parent and descendant counts only ONCE in parent's subtreeItemCount
    core.items.addItem({
      type: 'file',
      target: 'D:\\Exam\\Mock1.pdf',
      tagIds: [l1.id, l4.id],
    });

    const listed = core.tags.listTags();
    const rootNode = listed.flat.find((t) => t.id === l1.id)!;
    const leafNode = listed.flat.find((t) => t.id === l4.id)!;
    expect(rootNode.itemCount).toBe(1);
    expect(rootNode.subtreeItemCount).toBe(1);
    expect(leafNode.itemCount).toBe(1);
    expect(leafNode.subtreeItemCount).toBe(1);
  });

  it('E2: renames a tag uniformly across all referencing items and preserves other tags', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const lecture = core.tags.createTag({ name: '讲座' });
    const extra = core.tags.createTag({ name: '重点' });

    const item1 = core.items.addItem({
      type: 'file',
      target: 'D:\\1.pptx',
      tagIds: [lecture.id, extra.id],
    }).item;
    const item2 = core.items.addItem({
      type: 'file',
      target: 'D:\\2.pptx',
      tagIds: [lecture.id],
    }).item;

    const renamed = core.tags.renameTag({ tagId: lecture.id, newName: '家长讲座' });
    expect(renamed.merged).toBe(false);
    expect(renamed.affectedItemCount).toBe(2);
    expect(renamed.tag.name).toBe('家长讲座');

    const refreshed1 = core.items.getItem(item1.id);
    expect(refreshed1.tags.map((t) => t.name).sort()).toEqual(['家长讲座', '重点'].sort());
    expect(core.items.searchItems({ tagIds: [lecture.id] }).map((i) => i.id).sort()).toEqual(
      [item1.id, item2.id].sort(),
    );
  });

  it('E3: blocks same-parent rename conflict without confirmation and recursively merges with deduplication when confirmed', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const src = core.tags.createTag({ name: '讲座' });
    const srcChild = core.tags.createTag({ name: '录音', parentId: src.id });
    const dst = core.tags.createTag({ name: '家长讲座' });
    const dstChild = core.tags.createTag({ name: '录音', parentId: dst.id });

    const itemA = core.items.addItem({
      type: 'file',
      target: 'D:\\A.pptx',
      tagIds: [src.id, dst.id],
    }).item;
    const itemB = core.items.addItem({
      type: 'file',
      target: 'D:\\B.pptx',
      tagIds: [src.id, srcChild.id],
    }).item;

    // Without mergeIfExists, throws TAG_DUPLICATE_NAME with conflict info
    try {
      core.tags.renameTag({ tagId: src.id, newName: '家长讲座' });
      expect.unreachable('Expected TAG_DUPLICATE_NAME');
    } catch (error) {
      expect(error).toBeInstanceOf(QuickFindError);
      expect((error as QuickFindError).code).toBe('TAG_DUPLICATE_NAME');
      expect((error as QuickFindError).details?.conflictTagId).toBe(dst.id);
    }

    // With mergeIfExists: merges src -> dst and recursively merges srcChild -> dstChild
    const merged = core.tags.renameTag({
      tagId: src.id,
      newName: '家长讲座',
      mergeIfExists: true,
    });
    expect(merged.merged).toBe(true);
    expect(merged.tag.id).toBe(dst.id);
    expect(merged.affectedItemCount).toBe(2);

    // Item A must have dst only once (no duplicate)
    expect(core.items.getItem(itemA.id).tags.map((t) => t.id)).toEqual([dst.id]);
    // Item B has dst and recursively merged dstChild
    expect(core.items.getItem(itemB.id).tags.map((t) => t.id).sort()).toEqual(
      [dst.id, dstChild.id].sort(),
    );
    expect(core.tags.listTags().flat.map((t) => t.id).sort()).toEqual(
      [dst.id, dstChild.id].sort(),
    );
  });

  it('E4: moves subtrees cleanly, promotes to root, supports conflict merge, and blocks self/descendant cycles', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const a = core.tags.createTag({ name: 'A' });
    const b = core.tags.createTag({ name: 'B', parentId: a.id });
    const c = core.tags.createTag({ name: 'C', parentId: b.id });
    const other = core.tags.createTag({ name: 'Other' });

    const item = core.items.addItem({
      type: 'file',
      target: 'D:\\Subtree.pdf',
      tagIds: [c.id],
    }).item;

    // Self cycle rejected
    expect(() => core.tags.moveTag({ tagId: a.id, newParentId: a.id })).toThrowError(
      QuickFindError,
    );
    // Multi-level descendant cycle rejected
    try {
      core.tags.moveTag({ tagId: a.id, newParentId: c.id });
      expect.unreachable('Expected TAG_CYCLE_DETECTED');
    } catch (error) {
      expect((error as QuickFindError).code).toBe('TAG_CYCLE_DETECTED');
    }

    // Move B (with child C) under Other
    const moved = core.tags.moveTag({ tagId: b.id, newParentId: other.id });
    expect(moved.tag.fullPath).toBe('Other / B');
    expect(core.items.getItem(item.id).tags[0]?.fullPath).toBe('Other / B / C');

    // Promote B to root
    const promoted = core.tags.moveTag({ tagId: b.id, newParentId: null });
    expect(promoted.tag.fullPath).toBe('B');
    expect(core.items.getItem(item.id).tags[0]?.fullPath).toBe('B / C');
  });

  it('E5: blocks silent deletion of parent tags and handles promote (including same-name child & sibling conflict) and cascade', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    // 1. Refuse silent delete when children exist
    const root = core.tags.createTag({ name: '备考' });
    const sameNameChild = core.tags.createTag({ name: '备考', parentId: root.id });
    const siblingConflictRoot = core.tags.createTag({ name: '模考' });
    const conflictingChild = core.tags.createTag({ name: '模考', parentId: root.id });

    try {
      core.tags.deleteTag({ tagId: root.id });
      expect.unreachable('Expected TAG_HAS_CHILDREN');
    } catch (error) {
      expect((error as QuickFindError).code).toBe('TAG_HAS_CHILDREN');
      expect((error as QuickFindError).details?.childCount).toBe(2);
    }

    // 2. Promote detects collision with existing sibling `siblingConflictRoot`
    try {
      core.tags.deleteTag({ tagId: root.id, childStrategy: 'promote' });
      expect.unreachable('Expected TAG_PROMOTE_CONFLICT');
    } catch (error) {
      expect((error as QuickFindError).code).toBe('TAG_PROMOTE_CONFLICT');
    }

    // 3. Remove conflicting sibling, then promote succeeds even though `sameNameChild` shares `root`'s name
    core.tags.deleteTag({ tagId: siblingConflictRoot.id });
    const promotedRes = core.tags.deleteTag({ tagId: root.id, childStrategy: 'promote' });
    expect(promotedRes.deletedTagIds).toEqual([root.id]);
    expect(promotedRes.promotedTagIds.sort()).toEqual(
      [sameNameChild.id, conflictingChild.id].sort(),
    );
    const flatAfterPromote = core.tags.listTags().flat;
    expect(flatAfterPromote.every((t) => t.parentId === null)).toBe(true);

    // 4. Cascade deletes entire subtree and detaches item_tags while keeping items intact
    const branch = core.tags.createTag({ name: '学科' });
    const sub = core.tags.createTag({ name: '物理', parentId: branch.id });
    const leaf = core.tags.createTag({ name: '力学', parentId: sub.id });

    const item = core.items.addItem({
      type: 'file',
      target: 'D:\\Physics.pdf',
      tagIds: [leaf.id],
    }).item;

    const cascadeRes = core.tags.deleteTag({ tagId: branch.id, childStrategy: 'cascade' });
    expect(cascadeRes.deletedTagIds.sort()).toEqual([branch.id, sub.id, leaf.id].sort());
    expect(core.items.getItem(item.id).tags).toEqual([]);
    expect(core.items.searchItems({ untaggedOnly: true }).map((i) => i.id)).toEqual([
      item.id,
    ]);
  });

  it('handles casing-only renameTag, moveTag same-parent conflict merge, and promote conflict merge', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    // 1. Casing-only rename of the same tag must succeed without self-conflict
    const ppt = core.tags.createTag({ name: 'ppt' });
    const cased = core.tags.renameTag({ tagId: ppt.id, newName: 'PPT' });
    expect(cased.merged).toBe(false);
    expect(cased.tag.name).toBe('PPT');

    // 2. moveTag hitting same-parent conflict rejects by default and merges when confirmed
    const folderA = core.tags.createTag({ name: 'A组' });
    const folderB = core.tags.createTag({ name: 'B组' });
    const dupInA = core.tags.createTag({ name: '真题', parentId: folderA.id });
    const dupInB = core.tags.createTag({ name: '真题', parentId: folderB.id });

    const item = core.items.addItem({
      type: 'file',
      target: 'D:\\MoveMerge.pdf',
      tagIds: [dupInA.id, dupInB.id],
    }).item;

    expect(() =>
      core.tags.moveTag({ tagId: dupInA.id, newParentId: folderB.id }),
    ).toThrowError(QuickFindError);

    const movedMerged = core.tags.moveTag({
      tagId: dupInA.id,
      newParentId: folderB.id,
      mergeIfExists: true,
    });
    expect(movedMerged.merged).toBe(true);
    expect(movedMerged.tag.id).toBe(dupInB.id);
    expect(core.items.getItem(item.id).tags.map((t) => t.id)).toEqual([dupInB.id]);

    // 3. deleteTag(promote) with mergeOnPromoteConflict merges colliding child into existing sibling
    const rootExisting = core.tags.createTag({ name: '真题' });
    const item2 = core.items.addItem({
      type: 'file',
      target: 'D:\\PromoteMerge.pdf',
      tagIds: [dupInB.id],
    }).item;

    const promoteMergeRes = core.tags.deleteTag({
      tagId: folderB.id,
      childStrategy: 'promote',
      mergeOnPromoteConflict: true,
    });
    expect(promoteMergeRes.deletedTagIds).toEqual([folderB.id]);
    expect(promoteMergeRes.mergedTagIds).toEqual([dupInB.id]);
    expect(core.items.getItem(item2.id).tags.map((t) => t.id)).toEqual([rootExisting.id]);
  });
});
