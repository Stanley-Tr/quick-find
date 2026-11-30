import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createQuickFindCore,
  QuickFindError,
  type QuickFindCore,
} from '../src/index.js';

function createClock(startIso = '2026-11-30T08:00:00.000Z'): () => string {
  let ms = Date.parse(startIso);
  return () => {
    ms += 1000;
    return new Date(ms).toISOString();
  };
}

describe('ItemService (A1–A4, E1, E6, P1, R1, L1–L3, Rules 1–3 & 6)', () => {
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

  it('A1: adds file and url items with empty description/tags and surfaces them in untagged view', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const fileRes = core.items.addItem({
      type: 'file',
      target: 'D:\\Materials\\Biology.pptx',
    });
    const urlRes = core.items.addItem({
      type: 'url',
      target: 'https://docs.example.com/guide?tab=1',
    });

    expect(fileRes.alreadyExisted).toBe(false);
    expect(fileRes.item.fileName).toBe('Biology.pptx');
    expect(fileRes.item.description).toBe('');
    expect(fileRes.item.tags).toEqual([]);

    expect(urlRes.alreadyExisted).toBe(false);
    expect(urlRes.item.fileName).toBe('');
    expect(urlRes.item.tags).toEqual([]);

    const untagged = core.items.searchItems({ untaggedOnly: true });
    expect(untagged).toHaveLength(2);
  });

  it('A2 & A3: deduplicates normalized Windows file paths and URLs while preserving original target', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    const firstFile = core.items.addItem({
      type: 'file',
      target: 'C:\\Docs\\A.pptx',
      title: 'Original Slide',
    });
    const dupFile = core.items.addItem({
      type: 'file',
      target: 'c:/docs/a.pptx',
      title: 'Should Not Overwrite',
    });

    expect(dupFile.alreadyExisted).toBe(true);
    expect(dupFile.item.id).toBe(firstFile.item.id);
    expect(dupFile.item.target).toBe('C:\\Docs\\A.pptx');
    expect(dupFile.item.title).toBe('Original Slide');

    const firstUrl = core.items.addItem({
      type: 'url',
      target: 'HTTPS://Example.com/page?id=1',
    });
    const dupUrl = core.items.addItem({
      type: 'url',
      target: 'https://example.com/page?id=1',
    });
    const otherPage = core.items.addItem({
      type: 'url',
      target: 'https://example.com/page?id=2',
    });

    expect(dupUrl.alreadyExisted).toBe(true);
    expect(dupUrl.item.id).toBe(firstUrl.item.id);
    expect(otherPage.alreadyExisted).toBe(false);
    expect(otherPage.item.id).not.toBe(firstUrl.item.id);
    expect(core.items.searchItems()).toHaveLength(3);
  });

  it('Rule 1: handles concurrent/dual-connection writes idempotently under WAL mode', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-concurrency-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'data.db');

    const desktopCore = trackCore(createQuickFindCore({ dbPath, now: createClock() }));
    const mcpCore = trackCore(createQuickFindCore({ dbPath, now: createClock() }));

    const res1 = desktopCore.items.addItem({
      type: 'file',
      target: 'D:\\Shared\\Lecture.pptx',
      description: 'From desktop',
    });
    const res2 = mcpCore.items.addItem({
      type: 'file',
      target: 'd:/shared/lecture.pptx',
      description: 'From MCP retry',
    });

    expect(res1.alreadyExisted).toBe(false);
    expect(res2.alreadyExisted).toBe(true);
    expect(res2.item.id).toBe(res1.item.id);
    expect(desktopCore.items.searchItems()).toHaveLength(1);
    expect(mcpCore.items.searchItems()).toHaveLength(1);
  });

  it('A4: batch adds multiple files, skips duplicates, and puts new items into untagged view', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));

    core.items.addItem({ type: 'file', target: 'C:\\Batch\\One.pdf' });

    const batch = core.items.addItemsBatch([
      { type: 'file', target: 'c:/batch/one.pdf' },
      { type: 'file', target: 'C:\\Batch\\Two.pdf' },
      { type: 'file', target: 'C:\\Batch\\Three.pptx' },
      { type: 'file', target: 'c:\\batch\\two.pdf' },
    ]);

    expect(batch.added).toHaveLength(2);
    expect(batch.skipped).toHaveLength(2);
    expect(core.items.searchItems({ untaggedOnly: true })).toHaveLength(3);
  });

  it('E1, E6 & Rules 3/6: edits metadata transactionally and forbids implicit tag creation', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const tag = core.tags.createTag({ name: '备考' });

    // Refuses addItem with nonexistent tag
    expect(() =>
      core.items.addItem({
        type: 'file',
        target: 'D:\\Exam\\Notes.docx',
        tagIds: ['non-existent-tag-id'],
      }),
    ).toThrowError(QuickFindError);
    expect(core.items.searchItems()).toHaveLength(0);

    const created = core.items.addItem({
      type: 'file',
      target: 'D:\\Exam\\Notes.docx',
      title: 'Old Title',
      description: 'Old Desc',
      tagIds: [tag.id],
    }).item;
    core.items.recordOpen(created.id);

    // Refuses updateItem with nonexistent tag and rolls back title/description changes
    try {
      core.items.updateItem({
        id: created.id,
        title: 'Mutated Title Should Roll Back',
        description: 'Mutated Desc Should Roll Back',
        tagIds: [tag.id, 'ghost-tag'],
      });
      expect.unreachable('Should have thrown TAG_NOT_FOUND');
    } catch (error) {
      expect(error).toBeInstanceOf(QuickFindError);
      expect((error as QuickFindError).code).toBe('TAG_NOT_FOUND');
    }

    const afterRollback = core.items.getItem(created.id);
    expect(afterRollback.title).toBe('Old Title');
    expect(afterRollback.description).toBe('Old Desc');
    expect(afterRollback.tags.map((t) => t.id)).toEqual([tag.id]);

    // Valid edit preserves target, fileName, and usage stats
    const updated = core.items.updateItem({
      id: created.id,
      title: 'Updated Title',
      description: 'Updated Full Description',
      tagIds: [tag.id],
    });
    expect(updated.title).toBe('Updated Title');
    expect(updated.description).toBe('Updated Full Description');
    expect(updated.target).toBe('D:\\Exam\\Notes.docx');
    expect(updated.openCount).toBe(1);
    expect(updated.lastOpenedAt).not.toBeNull();
  });

  it('P1 & R1: toggles pin state and removes record without deleting real local file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-remove-'));
    tempDirs.push(dir);
    const localFile = path.join(dir, 'keep-me.txt');
    fs.writeFileSync(localFile, 'important content');

    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const item = core.items.addItem({ type: 'file', target: localFile }).item;

    const pinned = core.items.setPinned(item.id, true);
    expect(pinned.isPinned).toBe(true);

    const unpinned = core.items.setPinned(item.id, false);
    expect(unpinned.isPinned).toBe(false);

    core.items.removeItem(item.id);
    expect(core.items.searchItems()).toHaveLength(0);
    expect(fs.existsSync(localFile)).toBe(true);
  });

  it('L1–L3 & Rule 2: relocates file preserving all metadata and rejects path conflicts safely', () => {
    const core = trackCore(createQuickFindCore({ dbPath: ':memory:', now: createClock() }));
    const tag = core.tags.createTag({ name: '课件' });

    const itemA = core.items.addItem({
      type: 'file',
      target: 'D:\\Old\\Physics.pptx',
      title: '力学总复习',
      description: '高三一轮核心讲义',
      tagIds: [tag.id],
      isPinned: true,
    }).item;
    core.items.recordOpen(itemA.id);
    core.items.recordOpen(itemA.id);

    const itemB = core.items.addItem({
      type: 'file',
      target: 'D:\\Archive\\Chemistry.pptx',
      title: '化学讲义',
    }).item;

    // L3: relocating onto path occupied by itemB must fail with PATH_CONFLICT and preserve both
    try {
      core.items.relocateItem(itemA.id, 'd:/archive/chemistry.pptx');
      expect.unreachable('Should throw PATH_CONFLICT');
    } catch (error) {
      expect(error).toBeInstanceOf(QuickFindError);
      expect((error as QuickFindError).code).toBe('PATH_CONFLICT');
      expect((error as QuickFindError).details?.conflictingItemId).toBe(itemB.id);
    }

    expect(core.items.getItem(itemA.id).target).toBe('D:\\Old\\Physics.pptx');
    expect(core.items.getItem(itemB.id).target).toBe('D:\\Archive\\Chemistry.pptx');

    // L1: valid relocation updates target & fileName while preserving title, description, tags, pin, stats
    const relocated = core.items.relocateItem(itemA.id, 'E:\\NewFolder\\Physics-v2.pptx');
    expect(relocated.target).toBe('E:\\NewFolder\\Physics-v2.pptx');
    expect(relocated.fileName).toBe('Physics-v2.pptx');
    expect(relocated.title).toBe('力学总复习');
    expect(relocated.description).toBe('高三一轮核心讲义');
    expect(relocated.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(relocated.isPinned).toBe(true);
    expect(relocated.openCount).toBe(2);
    expect(relocated.lastOpenedAt).not.toBeNull();

    // Cannot relocate a URL item
    const urlItem = core.items.addItem({
      type: 'url',
      target: 'https://example.com/resource',
    }).item;
    expect(() => core.items.relocateItem(urlItem.id, 'D:\\x.pdf')).toThrowError(
      QuickFindError,
    );
  });
});
