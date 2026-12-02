import { useEffect, useState } from 'react';

export function computeNextActiveIndex(
  current: number | null,
  delta: 1 | -1,
  count: number,
): number | null {
  if (count <= 0) {
    return null;
  }
  if (current === null) {
    return delta === 1 ? 0 : count - 1;
  }
  return (current + delta + count) % count;
}

export function resolveInitialActiveIndex(
  hasSearchQuery: boolean,
  count: number,
): number | null {
  if (count <= 0) {
    return null;
  }
  return hasSearchQuery ? 0 : null;
}

interface UseResultKeyboardNavOptions {
  itemCount: number;
  hasSearchQuery: boolean;
  disabled: boolean;
  onOpenIndex: (index: number) => void;
  onShowInFolderIndex: (index: number) => void;
}

/**
 * Manages active-card keyboard navigation (ArrowDown / ArrowUp / Enter / Ctrl+Enter).
 * - Auto-highlights index 0 when a non-empty search query returns results.
 * - Stays quiet (null) during empty-query browsing until ArrowDown/ArrowUp is pressed.
 */
export function useResultKeyboardNav({
  itemCount,
  hasSearchQuery,
  disabled,
  onOpenIndex,
  onShowInFolderIndex,
}: UseResultKeyboardNavOptions): {
  activeIndex: number | null;
  setActiveIndex: (index: number | null) => void;
} {
  const [activeIndex, setActiveIndex] = useState<number | null>(() =>
    resolveInitialActiveIndex(hasSearchQuery, itemCount),
  );

  // Reset active highlight when query mode or list count changes
  useEffect(() => {
    setActiveIndex(resolveInitialActiveIndex(hasSearchQuery, itemCount));
  }, [hasSearchQuery, itemCount]);

  useEffect(() => {
    if (disabled || itemCount <= 0) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const isTextArea = target?.tagName === 'TEXTAREA';
      if (isTextArea) {
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => computeNextActiveIndex(prev, 1, itemCount));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => computeNextActiveIndex(prev, -1, itemCount));
      } else if (e.key === 'Enter' && activeIndex !== null && activeIndex < itemCount) {
        // Avoid hijacking Enter on non-search interactive buttons/links
        const isSearchInput =
          target?.tagName === 'INPUT' && target.getAttribute('data-qf-search') === 'true';
        const isOtherInteractive =
          target &&
          !isSearchInput &&
          (target.tagName === 'BUTTON' ||
            target.tagName === 'A' ||
            target.tagName === 'INPUT' ||
            target.getAttribute('role') === 'button');
        if (isOtherInteractive) {
          return;
        }
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          onShowInFolderIndex(activeIndex);
        } else {
          onOpenIndex(activeIndex);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, itemCount, activeIndex, onOpenIndex, onShowInFolderIndex]);

  return { activeIndex, setActiveIndex };
}
