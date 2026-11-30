import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createQuickFindCore, type QuickFindCore } from '@quick-find/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { StructuredToolErrorPayload } from '../src/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLED_SERVER_ENTRY = path.resolve(__dirname, '..', 'dist', 'index.cjs');

interface TestHarness {
  dbPath: string;
  desktop: QuickFindCore;
  client: Client;
  close(): Promise<void>;
}

function parseToolJson<T>(result: Awaited<ReturnType<Client['callTool']>>): T {
  const content = result.content as Array<{ type: string; text?: string }>;
  const firstText = content.find((c) => c.type === 'text')?.text;
  expect(firstText).toBeTruthy();
  return JSON.parse(firstText!) as T;
}

describe('Quick Find MCP Server — Stdio Protocol Integration (M1, M2, E3–E6, L3, S4)', () => {
  const harnesses: TestHarness[] = [];
  const tempDirs: string[] = [];

  async function setupHarness(): Promise<TestHarness> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-mcp-e2e-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'data.db');

    const desktop = createQuickFindCore({ dbPath });

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [BUNDLED_SERVER_ENTRY],
      env: {
        ...process.env,
        QUICK_FIND_DB_PATH: dbPath,
      },
      stderr: 'pipe',
    });

    const client = new Client({
      name: 'quick-find-integration-test-client',
      version: '1.0.0',
    });

    await client.connect(transport);

    const harness: TestHarness = {
      dbPath,
      desktop,
      client,
      async close() {
        await client.close();
        desktop.close();
      },
    };
    harnesses.push(harness);
    return harness;
  }

  afterEach(async () => {
    while (harnesses.length > 0) {
      await harnesses.pop()?.close();
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('exposes all 12 tools with valid schemas and governance instructions over real stdio', async () => {
    const { client } = await setupHarness();

    const instructions = client.getInstructions();
    expect(instructions).toContain('list_tags');
    expect(instructions).toContain('create_tag');
    expect(instructions).toContain('NEVER');

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        'add_item',
        'create_tag',
        'delete_tag',
        'get_item',
        'list_tags',
        'move_tag',
        'relocate_item',
        'remove_item',
        'rename_tag',
        'search_items',
        'set_pinned',
        'update_item',
      ].sort(),
    );
  });

  it('M1 & M2: shares the exact same SQLite WAL database live between desktop and MCP stdio server without incrementing openCount', async () => {
    const { desktop, client } = await setupHarness();

    // 1. Desktop creates initial root tag & file record
    const examTag = desktop.tags.createTag({ name: '备考' });
    const desktopFile = desktop.items.addItem({
      type: 'file',
      target: 'C:\\Docs\\A.pptx',
      title: '桌面端收录',
    }).item;

    // 2. AI reads tag tree via MCP list_tags
    const listTagsRes = await client.callTool({ name: 'list_tags', arguments: {} });
    expect(listTagsRes.isError).toBeFalsy();
    const tagsPayload = parseToolJson<{ flat: Array<{ id: string; name: string }> }>(listTagsRes);
    expect(tagsPayload.flat.map((t) => t.name)).toEqual(['备考']);

    // 3. AI creates confirmed child tag via create_tag
    const childTagRes = await client.callTool({
      name: 'create_tag',
      arguments: { name: '家长会', parentId: examTag.id },
    });
    expect(childTagRes.isError).toBeFalsy();
    const childTag = parseToolJson<{ id: string; fullPath: string }>(childTagRes);
    expect(childTag.fullPath).toBe('备考 / 家长会');

    // Desktop immediately sees the new child tag
    expect(desktop.tags.listTags().flat.map((t) => t.fullPath)).toContain('备考 / 家长会');

    // 4. A2 & A3: AI adds normalized duplicate of desktopFile -> alreadyExisted=true
    const dupRes = await client.callTool({
      name: 'add_item',
      arguments: {
        type: 'file',
        target: 'c:/docs/a.pptx',
        description: 'Should not overwrite',
      },
    });
    expect(dupRes.isError).toBeFalsy();
    const dupPayload = parseToolJson<{ alreadyExisted: boolean; item: { id: string; title: string } }>(
      dupRes,
    );
    expect(dupPayload.alreadyExisted).toBe(true);
    expect(dupPayload.item.id).toBe(desktopFile.id);
    expect(dupPayload.item.title).toBe('桌面端收录');

    // 5. AI updates desktopFile with confirmed child tag & description, and pins it
    const updateRes = await client.callTool({
      name: 'update_item',
      arguments: {
        id: desktopFile.id,
        description: '家长会核心 PPT 要点总结',
        tagIds: [childTag.id],
      },
    });
    expect(updateRes.isError).toBeFalsy();

    const pinRes = await client.callTool({
      name: 'set_pinned',
      arguments: { id: desktopFile.id, isPinned: true },
    });
    expect(pinRes.isError).toBeFalsy();

    // Also add a URL item via MCP
    const urlRes = await client.callTool({
      name: 'add_item',
      arguments: {
        type: 'url',
        target: 'https://docs.example.com/exam?year=2026',
        title: '政策官网',
      },
    });
    expect(urlRes.isError).toBeFalsy();
    const urlItem = parseToolJson<{ item: { id: string } }>(urlRes).item;

    // 6. Search by parent tag (inherits child) + keyword, and check type/pinned/untagged filters
    const searchParent = await client.callTool({
      name: 'search_items',
      arguments: { query: '要点', tagIds: [examTag.id], pinnedOnly: true, type: 'file' },
    });
    const parentHits = parseToolJson<{ total: number; items: Array<{ id: string; openCount: number }> }>(
      searchParent,
    );
    expect(parentHits.total).toBe(1);
    expect(parentHits.items[0]?.id).toBe(desktopFile.id);
    // S4: MCP reads never increment openCount
    expect(parentHits.items[0]?.openCount).toBe(0);

    const getRes = await client.callTool({
      name: 'get_item',
      arguments: { id: desktopFile.id },
    });
    expect(parseToolJson<{ openCount: number }>(getRes).openCount).toBe(0);

    const untaggedSearch = await client.callTool({
      name: 'search_items',
      arguments: { untaggedOnly: true, type: 'url' },
    });
    expect(parseToolJson<{ items: Array<{ id: string }> }>(untaggedSearch).items.map((i) => i.id)).toEqual([
      urlItem.id,
    ]);

    // 7. Desktop immediately observes all MCP updates & removal
    const desktopSeen = desktop.items.getItem(desktopFile.id);
    expect(desktopSeen.isPinned).toBe(true);
    expect(desktopSeen.description).toBe('家长会核心 PPT 要点总结');
    expect(desktopSeen.tags[0]?.fullPath).toBe('备考 / 家长会');

    const removeRes = await client.callTool({
      name: 'remove_item',
      arguments: { id: urlItem.id },
    });
    expect(removeRes.isError).toBeFalsy();
    expect(desktop.items.searchItems()).toHaveLength(1);
  });

  it('E6: rejects implicit tag creation on add_item and update_item with structured TAG_NOT_FOUND + hint', async () => {
    const { desktop, client } = await setupHarness();

    const addFail = await client.callTool({
      name: 'add_item',
      arguments: {
        type: 'file',
        target: 'D:\\Wild\\NoAutoTag.pptx',
        tagIds: ['invented-tag-id'],
      },
    });
    expect(addFail.isError).toBe(true);
    const addErr = parseToolJson<StructuredToolErrorPayload>(addFail);
    expect(addErr.code).toBe('TAG_NOT_FOUND');
    expect(addErr.hint).toContain('list_tags');
    expect(desktop.items.searchItems()).toHaveLength(0);

    const existing = desktop.items.addItem({
      type: 'file',
      target: 'D:\\Wild\\Existing.pptx',
      title: 'Safe Title',
    }).item;

    const updateFail = await client.callTool({
      name: 'update_item',
      arguments: {
        id: existing.id,
        title: 'Should Rollback',
        tagIds: ['invented-tag-id'],
      },
    });
    expect(updateFail.isError).toBe(true);
    const updateErr = parseToolJson<StructuredToolErrorPayload>(updateFail);
    expect(updateErr.code).toBe('TAG_NOT_FOUND');
    expect(desktop.items.getItem(existing.id).title).toBe('Safe Title');
  });

  it('E3, E4, E5 & L3: enforces tag conflicts/cycles/safe-delete and file relocation conflict protection over MCP', async () => {
    const { desktop, client } = await setupHarness();

    const rootA = desktop.tags.createTag({ name: '讲座' });
    const rootB = desktop.tags.createTag({ name: '家长讲座' });
    const child = desktop.tags.createTag({ name: '纪要', parentId: rootB.id });

    const file1 = desktop.items.addItem({
      type: 'file',
      target: 'D:\\Old\\One.pptx',
      tagIds: [rootA.id, rootB.id],
    }).item;
    const file2 = desktop.items.addItem({
      type: 'file',
      target: 'D:\\Occupied\\Two.pptx',
      tagIds: [child.id],
    }).item;

    // E3: rename_tag conflict returns TAG_DUPLICATE_NAME + conflictTagId, then merges when confirmed
    const conflictRename = await client.callTool({
      name: 'rename_tag',
      arguments: { tagId: rootA.id, newName: '家长讲座' },
    });
    expect(conflictRename.isError).toBe(true);
    const renameErr = parseToolJson<StructuredToolErrorPayload>(conflictRename);
    expect(renameErr.code).toBe('TAG_DUPLICATE_NAME');
    expect(renameErr.details?.conflictTagId).toBe(rootB.id);

    const mergedRename = await client.callTool({
      name: 'rename_tag',
      arguments: { tagId: rootA.id, newName: '家长讲座', mergeIfExists: true },
    });
    expect(mergedRename.isError).toBeFalsy();
    expect(parseToolJson<{ merged: boolean }>(mergedRename).merged).toBe(true);
    expect(desktop.items.getItem(file1.id).tags.map((t) => t.id)).toEqual([rootB.id]);

    // E4: move_tag cycle rejected with TAG_CYCLE_DETECTED
    const cycleRes = await client.callTool({
      name: 'move_tag',
      arguments: { tagId: rootB.id, newParentId: child.id },
    });
    expect(cycleRes.isError).toBe(true);
    expect(parseToolJson<StructuredToolErrorPayload>(cycleRes).code).toBe('TAG_CYCLE_DETECTED');

    // E5: delete_tag with children requires childStrategy, then promote succeeds
    const silentDel = await client.callTool({
      name: 'delete_tag',
      arguments: { tagId: rootB.id },
    });
    expect(silentDel.isError).toBe(true);
    expect(parseToolJson<StructuredToolErrorPayload>(silentDel).code).toBe('TAG_HAS_CHILDREN');

    const promoteDel = await client.callTool({
      name: 'delete_tag',
      arguments: { tagId: rootB.id, childStrategy: 'promote' },
    });
    expect(promoteDel.isError).toBeFalsy();
    expect(desktop.tags.listTags().flat.find((t) => t.id === child.id)?.parentId).toBeNull();

    // L3: relocate_item onto path occupied by file2 returns PATH_CONFLICT and preserves both
    const conflictRelocate = await client.callTool({
      name: 'relocate_item',
      arguments: { id: file1.id, newTarget: 'd:/occupied/two.pptx' },
    });
    expect(conflictRelocate.isError).toBe(true);
    const relocateErr = parseToolJson<StructuredToolErrorPayload>(conflictRelocate);
    expect(relocateErr.code).toBe('PATH_CONFLICT');
    expect(relocateErr.details?.conflictingItemId).toBe(file2.id);

    // Valid relocate_item updates path & fileName
    const okRelocate = await client.callTool({
      name: 'relocate_item',
      arguments: { id: file1.id, newTarget: 'E:\\Moved\\One-Renamed.pptx' },
    });
    expect(okRelocate.isError).toBeFalsy();
    expect(desktop.items.getItem(file1.id).fileName).toBe('One-Renamed.pptx');
  });

  it('runs standalone from an isolated directory using NODE_PATH to resolve native better-sqlite3 (Phase 3 packaging readiness)', async () => {
    const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-mcp-isolated-'));
    tempDirs.push(isolatedDir);

    const copiedBundle = path.join(isolatedDir, 'index.cjs');
    fs.copyFileSync(BUNDLED_SERVER_ENTRY, copiedBundle);

    const dbPath = path.join(isolatedDir, 'data.db');
    const pkgNodeModules = path.resolve(__dirname, '..', 'node_modules');

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [copiedBundle],
      env: {
        ...process.env,
        QUICK_FIND_DB_PATH: dbPath,
        NODE_PATH: pkgNodeModules,
      },
      stderr: 'pipe',
    });

    const client = new Client({
      name: 'quick-find-isolated-bundle-test',
      version: '1.0.0',
    });

    await client.connect(transport);
    try {
      const addRes = await client.callTool({
        name: 'add_item',
        arguments: {
          type: 'url',
          target: 'https://example.com/standalone-check',
          title: 'Standalone Check',
        },
      });
      expect(addRes.isError).toBeFalsy();
      const payload = parseToolJson<{ alreadyExisted: boolean; item: { title: string } }>(addRes);
      expect(payload.alreadyExisted).toBe(false);
      expect(payload.item.title).toBe('Standalone Check');
    } finally {
      await client.close();
    }
  });
});
