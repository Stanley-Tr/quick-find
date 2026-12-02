import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectMenuOption<T extends string = string> {
  value: T;
  label: string;
}

interface SelectMenuProps<T extends string = string> {
  value: T;
  options: readonly SelectMenuOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  compact?: boolean;
  fullWidth?: boolean;
  align?: 'left' | 'right';
}

interface MenuCoords {
  top: number;
  left: number;
  minWidth: number;
  maxHeight: number;
}

export function SelectMenu<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  icon,
  disabled = false,
  className = '',
  compact = false,
  fullWidth = false,
  align = 'left',
}: SelectMenuProps<T>): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const selectedOption = options[selectedIndex];

  // Keep latest values in refs so the open-state window listener never tears down or resets highlightIdx (P0 #1)
  const highlightIdxRef = useRef(highlightIdx);
  highlightIdxRef.current = highlightIdx;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Reset highlight to selected option ONLY when transitioning into open
  useEffect(() => {
    if (open) {
      setHighlightIdx(selectedIndex);
    }
  }, [open, selectedIndex]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) {
      return;
    }
    const updatePosition = (): void => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const spaceBelow = viewportH - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const estimatedHeight = Math.min(240, optionsRef.current.length * 32 + 12);
      const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
      const maxHeight = Math.max(120, Math.min(240, openUpward ? spaceAbove : spaceBelow));
      const minWidth = Math.max(rect.width, 140);
      const rawLeft = align === 'right' ? rect.right - minWidth : rect.left;
      const left = Math.max(8, Math.min(rawLeft, viewportW - minWidth - 8));
      const top = openUpward
        ? Math.max(8, rect.top - Math.min(estimatedHeight, maxHeight) - 4)
        : rect.bottom + 4;

      setCoords({ top, left, minWidth, maxHeight });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleMouseDown = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        listRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent): void => {
      const currentOptions = optionsRef.current;
      const len = Math.max(1, currentOptions.length);

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightIdx((idx) => (idx + 1) % len);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightIdx((idx) => (idx - 1 + len) % len);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = currentOptions[highlightIdxRef.current];
        if (chosen) {
          onChangeRef.current(chosen.value);
        }
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setOpen((v) => !v);
          }
        }}
        onKeyDown={(e) => {
          if (
            !open &&
            (e.key === 'ArrowDown' ||
              e.key === 'ArrowUp' ||
              e.key === 'Enter' ||
              e.key === ' ')
          ) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
        className={`qf-select-trigger inline-flex items-center justify-between gap-2 rounded-lg text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
          compact ? 'h-8 px-2.5' : 'h-9 px-2.5'
        } ${fullWidth ? 'w-full' : ''} ${className}`}
        style={{
          backgroundColor: 'var(--bg-input)',
          border: `1px solid ${open ? 'var(--accent)' : 'var(--border-strong)'}`,
          color: 'var(--text-primary)',
        }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {icon && (
            <span className="shrink-0" style={{ color: 'var(--text-muted)' }}>
              {icon}
            </span>
          )}
          <span className="truncate">{selectedOption?.label ?? ''}</span>
        </span>
        <ChevronDown
          size={13}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--text-muted)' }}
        />
      </button>

      {open &&
        coords &&
        createPortal(
          <div
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            className="fixed z-[100] overflow-y-auto rounded-lg p-1"
            style={{
              top: coords.top,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: 'min(320px, calc(100vw - 16px))',
              maxHeight: coords.maxHeight,
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-popover)',
            }}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-highlighted={isHighlighted ? 'true' : undefined}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isHighlighted
                      ? 'var(--nav-active-bg)'
                      : 'transparent',
                    color: isSelected
                      ? 'var(--nav-active-fg)'
                      : 'var(--text-primary)',
                    fontWeight: isSelected ? 600 : 400,
                  }}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check
                      size={13}
                      className="shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
