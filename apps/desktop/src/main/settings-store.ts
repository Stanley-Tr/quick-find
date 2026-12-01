import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_APP_SETTINGS,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  type AppSettings,
  type LocaleId,
  type ThemeId,
} from '../shared/types.js';

const VALID_THEMES = new Set<ThemeId>([
  'slate-cobalt',
  'nordic-pine',
  'obsidian-carbon',
  'linear-neutral',
]);

const VALID_LOCALES = new Set<LocaleId>(['zh-CN', 'en']);

export function sanitizeSettings(raw: unknown): AppSettings {
  const input =
    typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};

  const theme: ThemeId =
    typeof input.theme === 'string' && VALID_THEMES.has(input.theme as ThemeId)
      ? (input.theme as ThemeId)
      : DEFAULT_APP_SETTINGS.theme;

  const locale: LocaleId =
    typeof input.locale === 'string' && VALID_LOCALES.has(input.locale as LocaleId)
      ? (input.locale as LocaleId)
      : DEFAULT_APP_SETTINGS.locale;

  const rawBounds =
    typeof input.windowBounds === 'object' && input.windowBounds !== null
      ? (input.windowBounds as Record<string, unknown>)
      : {};

  const width =
    typeof rawBounds.width === 'number' && Number.isFinite(rawBounds.width)
      ? Math.max(MIN_WINDOW_WIDTH, Math.round(rawBounds.width))
      : DEFAULT_APP_SETTINGS.windowBounds.width;

  const height =
    typeof rawBounds.height === 'number' && Number.isFinite(rawBounds.height)
      ? Math.max(MIN_WINDOW_HEIGHT, Math.round(rawBounds.height))
      : DEFAULT_APP_SETTINGS.windowBounds.height;

  const globalShortcut =
    typeof input.globalShortcut === 'string' && input.globalShortcut.trim().length > 0
      ? input.globalShortcut.trim()
      : DEFAULT_APP_SETTINGS.globalShortcut;

  return {
    theme,
    locale,
    sidebarExpanded:
      typeof input.sidebarExpanded === 'boolean'
        ? input.sidebarExpanded
        : DEFAULT_APP_SETTINGS.sidebarExpanded,
    closeToTray:
      typeof input.closeToTray === 'boolean'
        ? input.closeToTray
        : DEFAULT_APP_SETTINGS.closeToTray,
    globalShortcutEnabled:
      typeof input.globalShortcutEnabled === 'boolean'
        ? input.globalShortcutEnabled
        : DEFAULT_APP_SETTINGS.globalShortcutEnabled,
    globalShortcut,
    checkBrokenOnStartup:
      typeof input.checkBrokenOnStartup === 'boolean'
        ? input.checkBrokenOnStartup
        : DEFAULT_APP_SETTINGS.checkBrokenOnStartup,
    windowBounds: { width, height },
  };
}

export class SettingsStore {
  private readonly filePath: string;
  private cache: AppSettings;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.cache = this.loadFromDisk();
  }

  public get(): AppSettings {
    return {
      ...this.cache,
      windowBounds: { ...this.cache.windowBounds },
    };
  }

  public update(patch: Partial<AppSettings>): AppSettings {
    const merged: AppSettings = sanitizeSettings({
      ...this.cache,
      ...patch,
      windowBounds: patch.windowBounds
        ? { ...this.cache.windowBounds, ...patch.windowBounds }
        : this.cache.windowBounds,
    });
    this.cache = merged;
    this.saveToDisk(merged);
    return this.get();
  }

  private loadFromDisk(): AppSettings {
    try {
      if (!fs.existsSync(this.filePath)) {
        return sanitizeSettings({});
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      return sanitizeSettings(JSON.parse(raw));
    } catch {
      return sanitizeSettings({});
    }
  }

  private saveToDisk(settings: AppSettings): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(settings, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }
}
