import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FolderOpen,
  Palette,
  RefreshCw,
  Server,
  Sliders,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  LocaleId,
  McpConfigInfo,
  ThemeId,
} from '../../shared/types.js';
import { useI18n } from '../i18n/index.js';
import { getBridge } from '../lib/bridge.js';
import { useFocusTrap } from '../lib/useFocusTrap.js';
import { SelectMenu } from './SelectMenu.js';
import { ShortcutRecorder } from './ShortcutRecorder.js';

type SettingsTab = 'appearance' | 'general' | 'data' | 'mcp';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<{ shortcutError?: string }>;
  onCheckBrokenNow: () => Promise<void>;
  onDataImported: () => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'warn') => void;
  onClose: () => void;
}

const THEME_PREVIEWS: Array<{
  id: ThemeId;
  labelKey:
    | 'themeSlateCobalt'
    | 'themeNordicPine'
    | 'themeObsidianCarbon'
    | 'themeLinearNeutral';
  bg: string;
  sidebar: string;
  card: string;
  accent: string;
  border: string;
  text: string;
}> = [
  {
    id: 'slate-cobalt',
    labelKey: 'themeSlateCobalt',
    bg: '#F6F7F9',
    sidebar: '#EEF1F5',
    card: '#FFFFFF',
    accent: '#2563EB',
    border: '#E2E6EE',
    text: '#151922',
  },
  {
    id: 'nordic-pine',
    labelKey: 'themeNordicPine',
    bg: '#F4F6F5',
    sidebar: '#EBF0ED',
    card: '#FFFFFF',
    accent: '#1F6F5B',
    border: '#D9E2DD',
    text: '#16211D',
  },
  {
    id: 'obsidian-carbon',
    labelKey: 'themeObsidianCarbon',
    bg: '#111318',
    sidebar: '#0D0F14',
    card: '#181B22',
    accent: '#3B82F6',
    border: '#262B36',
    text: '#E6E8EE',
  },
  {
    id: 'linear-neutral',
    labelKey: 'themeLinearNeutral',
    bg: '#FAFAFA',
    sidebar: '#F2F2F3',
    card: '#FFFFFF',
    accent: '#18181B',
    border: '#E4E4E7',
    text: '#18181B',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onCheckBrokenNow,
  onDataImported,
  onNotify,
  onClose,
}) => {
  const { t } = useI18n();
  const bridge = getBridge();
  const dialogRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [mcpInfo, setMcpInfo] = useState<McpConfigInfo | null>(null);
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [checkingBroken, setCheckingBroken] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  useFocusTrap(dialogRef, true);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !recordingShortcut) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, recordingShortcut]);

  useEffect(() => {
    if (tab === 'mcp') {
      void bridge.getMcpConfig().then((res) => {
        if (res.ok) {
          setMcpInfo(res.data);
        }
      });
    }
  }, [tab, bridge]);

  const handleCommitShortcut = async (accelerator: string): Promise<void> => {
    setShortcutError(null);
    const res = await onUpdateSettings({ globalShortcut: accelerator });
    if (res.shortcutError) {
      setShortcutError(res.shortcutError);
    } else {
      onNotify(t('shortcutSavedToast'));
    }
  };

  const handleExport = async (): Promise<void> => {
    const res = await bridge.exportJsonBackup();
    if (!res.ok) {
      onNotify(res.error.message, 'warn');
      return;
    }
    if (!res.data.canceled) {
      onNotify(
        t('exportSuccessToast', {
          items: res.data.itemCount ?? 0,
          tags: res.data.tagCount ?? 0,
        }),
      );
    }
  };

  const handleImport = async (mode: 'merge' | 'overwrite'): Promise<void> => {
    const res = await bridge.importJsonBackup(mode);
    setConfirmOverwrite(false);
    if (!res.ok) {
      onNotify(res.error.message, 'warn');
      return;
    }
    if (!res.data.canceled && res.data.result) {
      await onDataImported();
      onNotify(
        t('importSuccessToast', {
          addedItems: res.data.result.addedItems,
          skippedItems: res.data.result.skippedItems,
          addedTags: res.data.result.addedTags,
        }),
      );
    }
  };

  const handleCopyMcpConfig = async (): Promise<void> => {
    if (!mcpInfo) {
      return;
    }
    await bridge.copyText(mcpInfo.configJson);
    setCopiedMcp(true);
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = setTimeout(() => setCopiedMcp(false), 1600);
  };

  const navTabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'appearance', label: t('settingsTabAppearance'), icon: <Palette size={15} /> },
    { id: 'general', label: t('settingsTabGeneral'), icon: <Sliders size={15} /> },
    { id: 'data', label: t('settingsTabData'), icon: <Database size={15} /> },
    { id: 'mcp', label: t('settingsTabMcp'), icon: <Server size={15} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="flex h-[540px] max-h-[90vh] w-full max-w-[740px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* Top bar */}
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <h2 id="settings-modal-title" className="m-0 text-[15px] font-semibold">
            {t('settingsTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="qf-icon-btn flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Left category nav + right Setting Rows pane (DESIGN.md §4) */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            className="flex shrink-0 gap-1 overflow-x-auto p-2.5 sm:w-[196px] sm:flex-col sm:overflow-visible"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderRight: '1px solid var(--border)',
            }}
          >
            {navTabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-[12px] font-medium transition-colors cursor-pointer ${
                    active ? '' : 'qf-nav-row'
                  }`}
                  style={{
                    backgroundColor: active ? 'var(--nav-active-bg)' : 'transparent',
                    color: active ? 'var(--nav-active-fg)' : 'var(--text-primary)',
                  }}
                >
                  <span className="opacity-80">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 flex-1 overflow-y-auto px-6 py-4">
            {tab === 'appearance' && (
              <div>
                {/* 4 Mini-window theme thumbnails */}
                <div className="pb-5" style={{ borderBottom: '1px solid var(--border)' }}>
                  <div className="text-[13px] font-semibold">{t('themeLabel')}</div>
                  <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {t('themeDesc')}
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-3">
                    {THEME_PREVIEWS.map((preview) => {
                      const active = settings.theme === preview.id;
                      return (
                        <button
                          key={preview.id}
                          type="button"
                          onClick={() => void onUpdateSettings({ theme: preview.id })}
                          className="group rounded-lg p-2 text-left transition-all cursor-pointer"
                          style={{
                            border: `2px solid ${
                              active ? 'var(--accent)' : 'var(--border)'
                            }`,
                            backgroundColor: active
                              ? 'var(--nav-active-bg)'
                              : 'var(--bg-card)',
                          }}
                        >
                          {/* Miniature window thumbnail */}
                          <div
                            className="flex h-16 overflow-hidden rounded-md"
                            style={{
                              backgroundColor: preview.bg,
                              border: `1px solid ${preview.border}`,
                            }}
                          >
                            <div
                              className="w-1/4 p-1.5 space-y-1"
                              style={{
                                backgroundColor: preview.sidebar,
                                borderRight: `1px solid ${preview.border}`,
                              }}
                            >
                              <div
                                className="h-1.5 w-3/4 rounded-full"
                                style={{ backgroundColor: preview.accent }}
                              />
                              <div
                                className="h-1 w-full rounded-full opacity-30"
                                style={{ backgroundColor: preview.text }}
                              />
                              <div
                                className="h-1 w-2/3 rounded-full opacity-25"
                                style={{ backgroundColor: preview.text }}
                              />
                            </div>
                            <div className="flex-1 p-1.5 space-y-1.5">
                              <div
                                className="h-2.5 rounded"
                                style={{
                                  backgroundColor: preview.card,
                                  border: `1px solid ${preview.border}`,
                                }}
                              />
                              <div
                                className="flex h-7 overflow-hidden rounded"
                                style={{
                                  backgroundColor: preview.card,
                                  border: `1px solid ${preview.border}`,
                                }}
                              >
                                <div
                                  className="w-1 shrink-0"
                                  style={{ backgroundColor: preview.accent }}
                                />
                                <div className="flex-1 p-1 space-y-1">
                                  <div
                                    className="h-1.5 w-1/2 rounded-full opacity-70"
                                    style={{ backgroundColor: preview.text }}
                                  />
                                  <div
                                    className="h-1 w-4/5 rounded-full opacity-30"
                                    style={{ backgroundColor: preview.text }}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="mt-2 flex items-center justify-between px-0.5">
                            <span className="text-[12px] font-medium">
                              {t(preview.labelKey)}
                            </span>
                            {active && (
                              <Check size={14} style={{ color: 'var(--accent)' }} />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Language Setting Row */}
                <SettingRow title={t('localeLabel')} description={t('localeDesc')} noBorder>
                  <SelectMenu<LocaleId>
                    value={settings.locale}
                    ariaLabel={t('localeLabel')}
                    compact
                    align="right"
                    options={[
                      { value: 'zh-CN', label: t('localeZh') },
                      { value: 'en', label: t('localeEn') },
                    ]}
                    onChange={(locale) => void onUpdateSettings({ locale })}
                  />
                </SettingRow>
              </div>
            )}

            {tab === 'general' && (
              <div>
                <SettingRow
                  title={t('closeToTrayLabel')}
                  description={t('closeToTrayDesc')}
                >
                  <ToggleSwitch
                    checked={settings.closeToTray}
                    ariaLabel={t('closeToTrayLabel')}
                    onChange={(checked) => void onUpdateSettings({ closeToTray: checked })}
                  />
                </SettingRow>

                <SettingRow
                  title={t('globalShortcutToggleLabel')}
                  description={t('globalShortcutToggleDesc')}
                >
                  <ToggleSwitch
                    checked={settings.globalShortcutEnabled}
                    ariaLabel={t('globalShortcutToggleLabel')}
                    onChange={(checked) =>
                      void onUpdateSettings({ globalShortcutEnabled: checked })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title={t('globalShortcutKeyLabel')}
                  description={t('globalShortcutKeyDesc')}
                >
                  <ShortcutRecorder
                    value={settings.globalShortcut}
                    disabled={!settings.globalShortcutEnabled}
                    error={shortcutError}
                    onCommit={handleCommitShortcut}
                    onRecordingChange={setRecordingShortcut}
                  />
                </SettingRow>

                <SettingRow
                  title={t('checkBrokenStartupLabel')}
                  description={t('checkBrokenStartupDesc')}
                >
                  <ToggleSwitch
                    checked={settings.checkBrokenOnStartup}
                    ariaLabel={t('checkBrokenStartupLabel')}
                    onChange={(checked) =>
                      void onUpdateSettings({ checkBrokenOnStartup: checked })
                    }
                  />
                </SettingRow>

                <SettingRow
                  title={t('checkBrokenNowLabel')}
                  description={t('checkBrokenNowDesc')}
                >
                  <button
                    type="button"
                    disabled={checkingBroken}
                    onClick={async () => {
                      setCheckingBroken(true);
                      try {
                        await onCheckBrokenNow();
                      } finally {
                        setCheckingBroken(false);
                      }
                    }}
                    className="qf-icon-btn inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <RefreshCw size={13} className={checkingBroken ? 'animate-spin' : ''} />
                    <span>{t('checkBrokenNowBtn')}</span>
                  </button>
                </SettingRow>

                {/* Compact read-only In-App Keyboard Shortcuts reference (N4) */}
                <div className="pt-4">
                  <div className="text-[13px] font-medium">{t('inAppShortcutsTitle')}</div>
                  <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {t('inAppShortcutsDesc')}
                  </div>
                  <div
                    className="mt-2.5 grid grid-cols-1 gap-x-4 gap-y-2 rounded-lg p-3 sm:grid-cols-2"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {[
                      { keys: 'Ctrl+K / /', label: t('shortcutDescFocusSearch') },
                      { keys: '↓ / ↑', label: t('shortcutDescNavResults') },
                      { keys: 'Enter / Ctrl+Enter', label: t('shortcutDescOpenResult') },
                      { keys: '#', label: t('shortcutDescHashTag') },
                      { keys: 'Ctrl+B', label: t('shortcutDescToggleSidebar') },
                      { keys: 'Ctrl+N', label: t('shortcutDescAddItem') },
                      { keys: 'Ctrl+Z', label: t('shortcutDescUndo') },
                      { keys: 'Ctrl+,', label: t('shortcutDescOpenSettings') },
                    ].map((row) => (
                      <div
                        key={row.keys}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span style={{ color: 'var(--text-muted)' }}>{row.label}</span>
                        <kbd
                          className="font-mono-path shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            border: '1px solid var(--border-strong)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {row.keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'data' && (
              <div>
                <SettingRow title={t('dataDirLabel')} description={t('dataDirDesc')}>
                  <button
                    type="button"
                    onClick={() => void bridge.openDataDir()}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <FolderOpen size={13} />
                    <span>{t('openDataDirBtn')}</span>
                  </button>
                </SettingRow>

                <SettingRow title={t('exportJsonLabel')} description={t('exportJsonDesc')}>
                  <button
                    type="button"
                    onClick={() => void handleExport()}
                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Download size={13} />
                    <span>{t('exportJsonBtn')}</span>
                  </button>
                </SettingRow>

                <SettingRow
                  title={t('importJsonLabel')}
                  description={t('importJsonDesc')}
                  noBorder
                >
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void handleImport('merge')}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      <Upload size={13} />
                      <span>{t('importMergeBtn')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmOverwrite(true)}
                      className="rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger)',
                      }}
                    >
                      {t('importOverwriteBtn')}
                    </button>
                  </div>
                </SettingRow>

                {confirmOverwrite && (
                  <div
                    className="mt-2 space-y-2.5 rounded-lg p-3 text-[12px]"
                    style={{
                      backgroundColor: 'var(--warn-bg)',
                      color: 'var(--warn-fg)',
                      border: '1px solid var(--warn-border)',
                    }}
                  >
                    <div>{t('importOverwriteConfirm')}</div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleImport('overwrite')}
                        className="rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer"
                        style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
                      >
                        {t('confirm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmOverwrite(false)}
                        className="rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'mcp' && (
              <div className="space-y-4">
                <div className="pb-3.5" style={{ borderBottom: '1px solid var(--border)' }}>
                  <div className="text-[13px] font-semibold">{t('mcpDbPathLabel')}</div>
                  <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {t('mcpDbPathDesc')}
                  </div>
                  <div
                    className="font-mono-path mt-2 rounded-md px-2.5 py-1.5 text-[12px] break-all"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {mcpInfo?.dbPath ?? t('loading')}
                  </div>
                </div>

                <SettingRow title={t('mcpLastSyncLabel')} description="">
                  <span className="tabular-nums text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    {mcpInfo?.lastExternalSyncAt
                      ? new Date(mcpInfo.lastExternalSyncAt).toLocaleString()
                      : t('mcpLastSyncNever')}
                  </span>
                </SettingRow>

                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-semibold">
                        {t('mcpConfigSnippetLabel')}
                      </div>
                      <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        {t('mcpConfigSnippetDesc')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyMcpConfig()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      {copiedMcp ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedMcp ? t('actionCopied') : t('copyConfigBtn')}</span>
                    </button>
                  </div>

                  <pre
                    className="font-mono-path mt-2.5 max-h-56 overflow-auto rounded-lg p-3 text-[11px] leading-relaxed"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {mcpInfo?.configJson ?? t('loading')}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingRowProps {
  title: string;
  description: string;
  noBorder?: boolean;
  children: React.ReactNode;
}

const SettingRow: React.FC<SettingRowProps> = ({
  title,
  description,
  noBorder,
  children,
}) => (
  <div
    className="flex flex-wrap items-center justify-between gap-3 py-3.5 sm:flex-nowrap sm:gap-4"
    style={{ borderBottom: noBorder ? 'none' : '1px solid var(--border)' }}
  >
    <div className="min-w-0 flex-1">
      <div className="text-[13px] font-medium">{title}</div>
      {description && (
        <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {description}
        </div>
      )}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
);

const ToggleSwitch: React.FC<{
  checked: boolean;
  ariaLabel: string;
  onChange: (checked: boolean) => void;
}> = ({ checked, ariaLabel, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-label={ariaLabel}
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
    style={{
      backgroundColor: checked ? 'var(--accent)' : 'var(--toggle-off)',
    }}
  >
    <span
      className="inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform"
      style={{
        transform: checked ? 'translateX(19px)' : 'translateX(3px)',
      }}
    />
  </button>
);
