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

export interface ContextMenuPosition {
  x: number;
  y: number;
}

interface ContextMenuProps {
  open: boolean;
  position: ContextMenuPosition | null;
  items: readonly ContextMenuEntry[];
  ariaLabel: string;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  open,
  position,
  items,
  ariaLabel,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<ContextMenuPosition | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);

  const actionableItems = items.filter(
    (entry): entry is Extract<ContextMenuEntry, { kind: 'item' }> => entry.kind === 'item',
  );

  useLayoutEffect(() => {
    if (!open || !position) {
      setCoords(null);
      return;
    }

    const menuEl = menuRef.current;
    const width = menuEl?.offsetWidth ?? 176;
    const height = menuEl?.offsetHeight ?? items.length * 32 + 12;
    const clampedX = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
    const clampedY = Math.max(8, Math.min(position.y, window.innerHeight - height - 8));
    setCoords({ x: clampedX, y: clampedY });
  }, [open, position, items.length]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setActiveIdx(0);

    const handleMouseDown = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleScroll = (): void => {
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((idx) => (idx + 1) % Math.max(1, actionableItems.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx(
          (idx) =>
            (idx - 1 + Math.max(1, actionableItems.length)) %
            Math.max(1, actionableItems.length),
        );
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const chosen = actionableItems[activeIdx];
        if (chosen) {
          onClose();
          chosen.onSelect();
        }
      } else if (e.key === 'Tab') {
        onClose();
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
  }, [open, actionableItems, activeIdx, onClose]);

  if (!open || !position) {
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
        left: coords?.x ?? position.x,
        top: coords?.y ?? position.y,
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
