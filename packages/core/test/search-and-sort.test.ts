import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createQuickFindCore, type QuickFindCore } from '../src/index.js';

function createClock(startIso = '2026-11-30T09:00:00.000Z'): () => string {
  let ms = Date.parse(startIso);
  return () => {
    ms += 10_000;
    return new Date(ms).toISOString();
  };
}

describe('Search, Hierarchical Filtering, Stats & Sorting (S1–S5)', () => {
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

  it('S1: matches multi-keyword AND across title, fileName, description, target, and tag path', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const parentTag = core.tags.createTag({ name: '家长' });
    const examTag = core.tags.createTag({ name: '冲刺', parentId: parentTag.id });

    const longPrefix = '这是一段很长的背景介绍内容，用于验证末尾关键词不会因截断丢失。'.repeat(20);

    const item1 = core.items.addItem({
      type: 'file',
      target: 'D:\\Slides\\ParentMeeting_2026.pptx',
      title: '秋季沟通会',
      description: `${longPrefix} 关键议题：备考规划`,
      tagIds: [examTag.id],
    }).item;

    const item2 = core.items.addItem({
      type: 'file',
      target: 'D:\\Slides\\StudentReview.pptx',
      title: '学生复盘',
      description: `${longPrefix} 备考错题整理`,
    }).item;

    // Single keyword at end of long description matches both
    const both = core.items.searchItems({ query: '备考' });
    expect(both.map((i) => i.id).sort()).toEqual([item1.id, item2.id].sort());

    // Keyword + tag filter narrows down to item1
    const filtered = core.items.searchItems({ query: '备考', tagIds: [parentTag.id] });
    expect(filtered.map((i) => i.id)).toEqual([item1.id]);

    // Multi-keyword AND across different fields (case-insensitive on filename + tag path + description)
    const multi = core.items.searchItems({ query: 'parentmeeting 家长 规划' });
    expect(multi.map((i) => i.id)).toEqual([item1.id]);

    // Non-matching second keyword yields empty
    expect(core.items.searchItems({ query: '备考 不存在的词' })).toHaveLength(0);
  });

  it('S3: never reads or searches local file contents', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-s3-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'slides.txt');
    fs.writeFileSync(filePath, 'TOP_SECRET_BODY_ONLY_TOKEN_987654321');

    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    core.items.addItem({
      type: 'file',
      target: filePath,
      title: '普通课件',
      description: '仅记录摘要元数据',
    });

    expect(core.items.searchItems({ query: 'TOP_SECRET_BODY_ONLY_TOKEN_987654321' })).toEqual([]);
    expect(core.items.searchItems({ query: '普通课件' })).toHaveLength(1);
  });

  it('S5: supports N-level parent tag inheritance, multi-tag AND, and automatic untagged inbox', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const l1 = core.tags.createTag({ name: '备考' });
    const l2 = core.tags.createTag({ name: '高三', parentId: l1.id });
    const l3 = core.tags.createTag({ name: '家长会', parentId: l2.id });
    const subject = core.tags.createTag({ name: '数学' });

    const itemA = core.items.addItem({
      type: 'file',
      target: 'D:\\A.pptx',
      tagIds: [l3.id],
    }).item;

    const itemB = core.items.addItem({
      type: 'file',
      target: 'D:\\B.pptx',
    }).item;

    const itemC = core.items.addItem({
      type: 'file',
      target: 'D:\\C.pptx',
      tagIds: [l3.id, subject.id],
    }).item;

    // Parent tag inherits 3-level descendants
    expect(core.items.searchItems({ tagIds: [l1.id] }).map((i) => i.id).sort()).toEqual(
      [itemA.id, itemC.id].sort(),
    );
    expect(core.items.searchItems({ tagIds: [l3.id] }).map((i) => i.id).sort()).toEqual(
      [itemA.id, itemC.id].sort(),
    );

    // Multi-tag AND across parent + second tag
    expect(core.items.searchItems({ tagIds: [l1.id, subject.id] }).map((i) => i.id)).toEqual([
      itemC.id,
    ]);

    // Built-in untagged view automatically removes itemB once tagged
    expect(core.items.searchItems({ untaggedOnly: true }).map((i) => i.id)).toEqual([
      itemB.id,
    ]);
    core.items.updateItem({ id: itemB.id, tagIds: [subject.id] });
    expect(core.items.searchItems({ untaggedOnly: true })).toEqual([]);

    // Unknown tag filter returns empty array safely
    expect(core.items.searchItems({ tagIds: ['unknown-id'] })).toEqual([]);
  });

  it('S4: tracks open_count via recordOpen only and accurately sorts by recent_active, most_used, newest with pins first', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const itemOldMostUsed = core.items.addItem({
      type: 'file',
      target: 'D:\\1-OldMostUsed.pptx',
    }).item;

    const itemPinned = core.items.addItem({
      type: 'file',
      target: 'D:\\2-Pinned.pptx',
      isPinned: true,
    }).item;

    const itemNewest = core.items.addItem({
      type: 'url',
      target: 'https://example.com/newest',
    }).item;

    // Search/get must NOT increment open_count
    core.items.searchItems({ query: 'OldMostUsed' });
    core.items.getItem(itemOldMostUsed.id);
    expect(core.items.getItem(itemOldMostUsed.id).openCount).toBe(0);

    // Open itemOldMostUsed 3 times -> becomes most recently active AND most used among unpinned
    core.items.recordOpen(itemOldMostUsed.id);
    core.items.recordOpen(itemOldMostUsed.id);
    core.items.recordOpen(itemOldMostUsed.id);
    expect(core.items.getItem(itemOldMostUsed.id).openCount).toBe(3);

    // Default (recent_active): pinned first, then itemOldMostUsed (latest lastOpenedAt), then itemNewest
    expect(core.items.searchItems({ sortBy: 'recent_active' }).map((i) => i.id)).toEqual([
      itemPinned.id,
      itemOldMostUsed.id,
      itemNewest.id,
    ]);

    // most_used: pinned first, then itemOldMostUsed (3), then itemNewest (0)
    expect(core.items.searchItems({ sortBy: 'most_used' }).map((i) => i.id)).toEqual([
      itemPinned.id,
      itemOldMostUsed.id,
      itemNewest.id,
    ]);

    // newest: pinned first, then itemNewest (latest createdAt), then itemOldMostUsed
    expect(core.items.searchItems({ sortBy: 'newest' }).map((i) => i.id)).toEqual([
      itemPinned.id,
      itemNewest.id,
      itemOldMostUsed.id,
    ]);

    // Built-in type & pinnedOnly filters
    expect(core.items.searchItems({ type: 'url' }).map((i) => i.id)).toEqual([
      itemNewest.id,
    ]);
    expect(core.items.searchItems({ pinnedOnly: true }).map((i) => i.id)).toEqual([
      itemPinned.id,
    ]);
  });
});
