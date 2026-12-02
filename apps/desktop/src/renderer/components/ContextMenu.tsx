import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ContextMenuEntry =
  | {
      kind: 'item';
      id: string;
      label: string;
      icon?: React.ReactNode;
      danger?: boolean;
      onSelect: () => void;
    }
  | {
      kind: 'divider';
      id: string;
    };

export type ContextMenuAnchor =
  | { kind: 'point'; x: number; y: number }
  | { kind: 'element'; element: HTMLElement; align?: 'left' | 'right' };

interface ContextMenuProps {
  open: boolean;
  anchor: ContextMenuAnchor | null;
  items: readonly ContextMenuEntry[];
  ariaLabel: string;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  open,
  anchor,
  items,
  ariaLabel,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const actionableItems = items.filter(
    (entry): entry is Extract<ContextMenuEntry, { kind: 'item' }> => entry.kind === 'item',
  );

  // Keep latest values in refs so window listener binds once per open transition (P0 #2)
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const actionableRef = useRef(actionableItems);
  actionableRef.current = actionableItems;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;

  // Reset active highlight ONLY when opening
  useEffect(() => {
    if (open) {
      setActiveIdx(0);
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !anchor) {
      setCoords(null);
      return;
    }

    const menuEl = menuRef.current;
    const width = menuEl?.offsetWidth ?? 176;
    const height = menuEl?.offsetHeight ?? items.length * 32 + 12;

    let rawX: number;
    let rawY: number;
    if (anchor.kind === 'point') {
      rawX = anchor.x;
      rawY = anchor.y;
    } else {
      const rect = anchor.element.getBoundingClientRect();
      rawX = anchor.align === 'left' ? rect.left : rect.right - width;
      rawY = rect.bottom + 4;
      if (rawY + height > window.innerHeight - 8 && rect.top - height - 4 >= 8) {
        rawY = rect.top - height - 4;
      }
    }

    const clampedX = Math.max(8, Math.min(rawX, window.innerWidth - width - 8));
    const clampedY = Math.max(8, Math.min(rawY, window.innerHeight - height - 8));
    setCoords({ x: clampedX, y: clampedY });
  }, [open, anchor, items.length]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleMouseDown = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target)) {
        return;
      }
      // Allow clicking the trigger element itself to toggle closed cleanly without pre-closing & re-opening (P1 #5)
      const currentAnchor = anchorRef.current;
      if (currentAnchor?.kind === 'element' && currentAnchor.element.contains(target)) {
        return;
      }
      onCloseRef.current();
    };

    const handleScroll = (): void => {
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent): void => {
      const list = actionableRef.current;
      const len = Math.max(1, list.length);

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIdx((idx) => (idx + 1) % len);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIdx((idx) => (idx - 1 + len) % len);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = list[activeIdxRef.current];
        if (chosen) {
          onCloseRef.current();
          chosen.onSelect();
        }
      } else if (e.key === 'Tab') {
        onCloseRef.current();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  if (!open || !anchor) {
    return null;
  }

  let itemCursor = -1;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      className="fixed z-[110] min-w-[164px] rounded-lg p-1"
      style={{
        left: coords?.x ?? 0,
        top: coords?.y ?? 0,
        visibility: coords ? 'visible' : 'hidden',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-strong)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      {items.map((entry) => {
        if (entry.kind === 'divider') {
          return (
            <div
              key={entry.id}
              role="separator"
              className="my-1 h-px"
              style={{ backgroundColor: 'var(--border)' }}
            />
          );
        }

        itemCursor += 1;
        const currentIdx = itemCursor;
        const isHighlighted = currentIdx === activeIdx;

        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-highlighted={isHighlighted ? 'true' : undefined}
            onMouseEnter={() => setActiveIdx(currentIdx)}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              entry.onSelect();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium transition-colors cursor-pointer"
            style={{
              backgroundColor: isHighlighted
                ? entry.danger
                  ? 'var(--danger-bg)'
                  : 'var(--bg-hover)'
                : 'transparent',
              color: entry.danger ? 'var(--danger)' : 'var(--text-primary)',
            }}
          >
            {entry.icon && (
              <span
                className="shrink-0"
                style={{ color: entry.danger ? 'var(--danger)' : 'var(--text-muted)' }}
              >
                {entry.icon}
              </span>
            )}
            <span className="truncate">{entry.label}</span>
          </button>
        );
      })}
    </div>,
    document.body,
  );
};
