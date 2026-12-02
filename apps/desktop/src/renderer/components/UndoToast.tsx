import React, { useRef } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import type { UndoEntry } from '../lib/useUndoableRemove.js';

export type { UndoEntry };

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'warn';
}

interface UndoToastProps {
  undoEntry: UndoEntry | null;
  notice: ToastNotice | null;
  onUndo: () => void;
  onPauseUndo?: (paused: boolean) => void;
  onDismissNotice: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  undoEntry,
  notice,
  onUndo,
  onPauseUndo,
  onDismissNotice,
}) => {
  const { t } = useI18n();
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);

  const syncPause = (): void => {
    onPauseUndo?.(hoveredRef.current || focusedRef.current);
  };

  if (!undoEntry && !notice) {
    return null;
  }

  const remainingSec = undoEntry
    ? Math.max(1, Math.ceil(undoEntry.remainingMs / 1000))
    : 0;

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 left-4 z-40 flex flex-col items-center gap-2">
      {undoEntry && (
        <div
          role="status"
          onMouseEnter={() => {
            hoveredRef.current = true;
            syncPause();
          }}
          onMouseLeave={() => {
            hoveredRef.current = false;
            syncPause();
          }}
          onFocus={() => {
            focusedRef.current = true;
            syncPause();
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              focusedRef.current = false;
              syncPause();
            }
          }}
          className="pointer-events-auto flex items-center gap-3 rounded-lg px-4 py-2.5 text-[12px] font-medium"
          style={{
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-card)',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          <span className="max-w-[280px] truncate">
            {t('undoRemovedMsg', { name: undoEntry.label })}
          </span>
          <button
            type="button"
            onClick={onUndo}
            className="tabular-nums inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <RotateCcw size={12} />
            <span>
              {t('undoAction')} ({remainingSec}s)
            </span>
            <kbd className="font-mono-path rounded bg-black/20 px-1 py-0.5 text-[10px] font-normal">
              Ctrl+Z
            </kbd>
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="pointer-events-auto flex items-center gap-2.5 rounded-lg px-3.5 py-2 text-[12px] font-medium"
          style={{
            backgroundColor:
              notice.tone === 'warn' ? 'var(--warn-bg)' : 'var(--bg-card)',
            color: notice.tone === 'warn' ? 'var(--warn-fg)' : 'var(--text-primary)',
            border: `1px solid ${
              notice.tone === 'warn' ? 'var(--warn-border)' : 'var(--border-strong)'
            }`,
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label={t('close')}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
};
