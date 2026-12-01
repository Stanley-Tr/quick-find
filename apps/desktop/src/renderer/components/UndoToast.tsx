import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useI18n } from '../i18n/index.js';

export interface UndoEntry {
  itemId: string;
  label: string;
  expiresAt: number;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'warn';
}

interface UndoToastProps {
  undoEntry: UndoEntry | null;
  notice: ToastNotice | null;
  onUndo: () => void;
  onDismissNotice: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  undoEntry,
  notice,
  onUndo,
  onDismissNotice,
}) => {
  const { t } = useI18n();
  const [remainingSec, setRemainingSec] = useState(5);

  useEffect(() => {
    if (!undoEntry) {
      return;
    }
    const update = () => {
      const secs = Math.max(1, Math.ceil((undoEntry.expiresAt - Date.now()) / 1000));
      setRemainingSec(secs);
    };
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [undoEntry]);

  if (!undoEntry && !notice) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed right-4 bottom-4 left-4 z-40 flex flex-col items-center gap-2">
      {undoEntry && (
        <div
          role="status"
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
            className="tabular-nums inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[12px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            <RotateCcw size={12} />
            <span>
              {t('undoAction')} ({remainingSec}s)
            </span>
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
