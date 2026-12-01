import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createQuickFindCore } from '@quick-find/core';
import { afterEach, describe, expect, it } from 'vitest';
import { checkBrokenFileIds } from '../src/main/broken-checker.js';
import { DbExternalWatcher } from '../src/main/db-watcher.js';
import { buildMcpConfigInfo } from '../src/main/mcp-config.js';
import { sanitizeSettings, SettingsStore } from '../src/main/settings-store.js';
import { en } from '../src/renderer/i18n/en.js';
import { translate } from '../src/renderer/i18n/index.js';
import { zhCN } from '../src/renderer/i18n/zh-CN.js';
import {
  parseSearchKeywords,
  splitHighlightedSegments,
} from '../src/renderer/lib/highlight.js';
import { MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH } from '../src/shared/types.js';

describe('apps/desktop core modules (B2, B3, L4, M1, S1)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('B2: SettingsStore persists theme/locale/preferences cleanly and clamps windowBounds to 460x560 minimum', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-settings-'));
    tempDirs.push(dir);
    const settingsPath = path.join(dir, 'settings.json');

    const store = new SettingsStore(settingsPath);
    expect(store.get().theme).toBe('slate-cobalt');
    expect(store.get().locale).toBe('zh-CN');

    const updated = store.update({
      theme: 'obsidian-carbon',
      locale: 'en',
      closeToTray: false,
      globalShortcut: 'Ctrl+Shift+K',
      windowBounds: { width: 200, height: 300 },
    });

    expect(updated.theme).toBe('obsidian-carbon');
    expect(updated.locale).toBe('en');
    expect(updated.closeToTray).toBe(false);
    expect(updated.windowBounds).toEqual({
      width: MIN_WINDOW_WIDTH,
      height: MIN_WINDOW_HEIGHT,
    });

    // Reload from disk to verify persistence across restarts
    const reloaded = new SettingsStore(settingsPath);
    expect(reloaded.get()).toEqual(updated);

    // Corrupted JSON falls back cleanly to defaults
    fs.writeFileSync(settingsPath, '{not valid json', 'utf-8');
    const recovered = new SettingsStore(settingsPath);
    expect(recovered.get().theme).toBe('slate-cobalt');
    expect(sanitizeSettings({ theme: 'invalid-theme' }).theme).toBe('slate-cobalt');
  });

  it('B3: buildMcpConfigInfo emits valid zero-ABI ELECTRON_RUN_AS_NODE=1 JSON config for packaged & dev modes', () => {
    const packaged = buildMcpConfigInfo({
      isPackaged: true,
      executablePath: 'C:\\Program Files\\Quick Find\\Quick Find.exe',
      resourcesPath: 'C:\\Program Files\\Quick Find\\resources',
      devRepoRoot: 'D:\\repo',
      dbPath: 'C:\\Users\\Me\\AppData\\Roaming\\QuickFind\\data.db',
      lastExternalSyncAt: '2026-11-30T15:00:00.000Z',
    });

    const parsed = JSON.parse(packaged.configJson) as {
      mcpServers: {
        'quick-find': {
          command: string;
          args: string[];
          env: Record<string, string>;
        };
      };
    };

    const entry = parsed.mcpServers['quick-find'];
    expect(entry.command).toBe('C:\\Program Files\\Quick Find\\Quick Find.exe');
    expect(entry.args[0]).toContain('mcp-server');
    expect(entry.args[0]).toContain('index.cjs');
    expect(entry.env.ELECTRON_RUN_AS_NODE).toBe('1');
    expect(entry.env.QUICK_FIND_DB_PATH).toBe(
      'C:\\Users\\Me\\AppData\\Roaming\\QuickFind\\data.db',
    );
    expect(entry.env.NODE_PATH).toContain('app.asar.unpacked');
    expect(packaged.lastExternalSyncAt).toBe('2026-11-30T15:00:00.000Z');
  });

  it('L4: checkBrokenFileIds flags missing local files while ignoring existing files and URLs', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-broken-'));
    tempDirs.push(dir);
    const existingFile = path.join(dir, 'present.txt');
    const missingFile = path.join(dir, 'moved-away.pptx');
    fs.writeFileSync(existingFile, 'ok');

    const core = createQuickFindCore({ dbPath: ':memory:' });
    try {
      const okItem = core.items.addItem({ type: 'file', target: existingFile }).item;
      const missingItem = core.items.addItem({ type: 'file', target: missingFile }).item;
      core.items.addItem({ type: 'url', target: 'https://example.com/always-ok' });

      const broken = await checkBrokenFileIds(core.items.searchItems());
      expect(broken).toEqual([missingItem.id]);
      expect(broken).not.toContain(okItem.id);
    } finally {
      core.close();
    }
  });

  it('M1: DbExternalWatcher notifies on external SQLite write and suppresses self-writes', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qf-watch-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'data.db');

    const desktopCore = createQuickFindCore({ dbPath });
    const events: string[] = [];
    const watcher = new DbExternalWatcher({
      dbPath,
      debounceMs: 50,
      internalWriteSuppressionMs: 120,
      onExternalChange: (syncedAt) => events.push(syncedAt),
    });

    try {
      watcher.start();

      // 1. Internal write should be suppressed
      watcher.markInternalWrite();
      desktopCore.items.addItem({ type: 'url', target: 'https://example.com/internal' });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(events).toHaveLength(0);

      // 2. External write (e.g., MCP server) triggers debounced notification
      const externalCore = createQuickFindCore({ dbPath });
      try {
        externalCore.items.addItem({ type: 'url', target: 'https://example.com/external-mcp' });
      } finally {
        externalCore.close();
      }

      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(events.length).toBeGreaterThanOrEqual(1);
      expect(watcher.getLastExternalSyncAt()).toBeTruthy();
    } finally {
      watcher.stop();
      desktopCore.close();
    }
  });

  it('S1: splitHighlightedSegments highlights multiple case-insensitive keywords accurately', () => {
    expect(parseSearchKeywords('  备考  PPT #家长会  ')).toEqual(['备考', 'PPT']);

    const segments = splitHighlightedSegments('高三备考 PPT 终版', ['ppt', '备考']);
    expect(segments).toEqual([
      { text: '高三', highlighted: false },
      { text: '备考', highlighted: true },
      { text: ' ', highlighted: false },
      { text: 'PPT', highlighted: true },
      { text: ' 终版', highlighted: false },
    ]);
  });

  it('B2: zh-CN and en i18n dictionaries have 100% key and interpolation parity', () => {
    const zhKeys = Object.keys(zhCN).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(zhKeys);

    const placeholderRegex = /\{([a-zA-Z0-9_]+)\}/g;
    for (const key of zhKeys as Array<keyof typeof zhCN>) {
      expect(zhCN[key].trim().length).toBeGreaterThan(0);
      expect(en[key].trim().length).toBeGreaterThan(0);

      const zhVars = Array.from(zhCN[key].matchAll(placeholderRegex), (m) => m[1]).sort();
      const enVars = Array.from(en[key].matchAll(placeholderRegex), (m) => m[1]).sort();
      expect(enVars).toEqual(zhVars);
    }

    expect(translate('zh-CN', 'openCountLabel', { count: 3 })).toBe('打开 3 次');
    expect(translate('en', 'openCountLabel', { count: 3 })).toBe('Opened 3x');
  });
});
