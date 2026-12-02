import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import {
  DEFAULT_GLOBAL_SHORTCUT,
  formatKeyEventToAccelerator,
} from '../lib/shortcut.js';

interface ShortcutRecorderProps {
  value: string;
  disabled?: boolean;
  error?: string | null;
  onCommit: (accelerator: string) => Promise<void>;
  onRecordingChange?: (recording: boolean) => void;
}

export const ShortcutRecorder: React.FC<ShortcutRecorderProps> = ({
  value,
  disabled = false,
  error,
  onCommit,
  onRecordingChange,
}) => {
  const { t } = useI18n();
  const [recording, setRecording] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const setRecordingState = (next: boolean): void => {
    setRecording(next);
    onRecordingChange?.(next);
  };

  useEffect(() => {
    if (disabled && recording) {
      setRecordingState(false);
    }
  }, [disabled, recording]);

  useEffect(() => {
    if (!recording) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();

      const result = formatKeyEventToAccelerator({
        key: e.key,
        code: e.code,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        shiftKey: e.shiftKey,
        metaKey: e.metaKey,
      });

      if (result.status === 'cancel') {
        setHintError(null);
        setRecordingState(false);
        return;
      }

      if (result.status === 'modifier_only') {
        return;
      }

      if (result.status === 'missing_modifier') {
        setHintError(t('shortcutNeedModifier'));
        return;
      }

      if (result.status === 'unsupported_key') {
        setHintError(t('shortcutUnsupportedKey'));
        return;
      }

      setHintError(null);
      setRecordingState(false);
      void onCommit(result.accelerator);
    };

    const handleMouseDown = (e: MouseEvent): void => {
      if (buttonRef.current && !buttonRef.current.contains(e.target as Node)) {
        setHintError(null);
        setRecordingState(false);
      }
    };

    // Capture phase so Escape cancels recording before SettingsModal's window keydown listener
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [recording, onCommit, t]);

  const activeError = hintError ?? error ?? null;
  const isDefault = value === DEFAULT_GLOBAL_SHORTCUT;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-pressed={recording}
          aria-label={t('globalShortcutKeyLabel')}
          onClick={() => {
            setHintError(null);
            setRecordingState(!recording);
          }}
          className="font-mono-path inline-flex h-8 min-w-[148px] items-center justify-center gap-1.5 rounded-md px-3 text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50"
          style={{
            backgroundColor: recording ? 'var(--nav-active-bg)' : 'var(--bg-input)',
            border: `1px solid ${recording ? 'var(--accent)' : 'var(--border-strong)'}`,
            color: recording ? 'var(--nav-active-fg)' : 'var(--text-primary)',
            boxShadow: recording ? '0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent)' : 'none',
          }}
        >
          <Keyboard size={13} className="shrink-0 opacity-75" />
          <span>{recording ? t('shortcutRecordingPrompt') : value}</span>
        </button>

        {!isDefault && (
          <button
            type="button"
            disabled={disabled}
            title={t('shortcutResetDefault', { shortcut: DEFAULT_GLOBAL_SHORTCUT })}
            aria-label={t('shortcutResetDefault', { shortcut: DEFAULT_GLOBAL_SHORTCUT })}
            onClick={() => {
              setHintError(null);
              setRecordingState(false);
              void onCommit(DEFAULT_GLOBAL_SHORTCUT);
            }}
            className="qf-icon-btn flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-path)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-muted)',
            }}
          >
            <RotateCcw size={13} />
          </button>
        )}
      </div>

      <span className="sr-only" aria-live="polite">
        {recording ? t('shortcutRecordingPrompt') : value}
      </span>

      {activeError && (
        <span
          className="max-w-[260px] text-right text-[11px]"
          style={{ color: 'var(--danger)' }}
        >
          {activeError}
        </span>
      )}
    </div>
  );
};
