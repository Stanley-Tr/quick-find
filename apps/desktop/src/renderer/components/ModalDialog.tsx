import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import { useFocusTrap } from '../lib/useFocusTrap.js';

export type ModalDialogSize = 'sm' | 'md' | 'lg';

interface ModalDialogProps {
  title: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  /** Optional hook invoked on Escape before default close; return true if handled (prevents close). */
  onEscape?: () => boolean;
  size?: ModalDialogSize;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<ModalDialogSize, string> = {
  sm: 'max-w-[440px]',
  md: 'max-h-[88vh] max-w-[560px]',
  lg: 'h-[540px] max-h-[90vh] max-w-[740px]',
};

/**
 * Unified desktop modal shell (Design C from codebase-design).
 * Owns focus trapping, ARIA labeling, backdrop dismiss, and defaultPrevented-aware Escape handling
 * so nested popovers (SelectMenu / ShortcutRecorder) cancel cleanly without closing the dialog.
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  title,
  onClose,
  closeOnBackdrop = true,
  closeOnEscape = true,
  onEscape,
  size = 'md',
  children,
}) => {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, true);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) {
        return;
      }
      if (onEscape?.()) {
        e.preventDefault();
        return;
      }
      if (closeOnEscape) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, closeOnEscape, onEscape]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && closeOnBackdrop) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`flex w-full flex-col overflow-hidden rounded-xl outline-none ${SIZE_CLASSES[size]}`}
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="flex shrink-0 items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <h2 id={titleId} className="m-0 text-[15px] font-semibold">
            {title}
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

        {children}
      </div>
    </div>
  );
};
