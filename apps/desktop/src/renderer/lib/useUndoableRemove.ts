import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemRecord } from '@quick-find/core';

export interface UndoEntry {
  itemId: string;
  label: string;
  remainingMs: number;
}

const UNDO_TIMEOUT_MS = 5000;
const TICK_MS = 100;

interface UseUndoableRemoveOptions {
  onCommitRemove: (itemId: string) => Promise<void>;
  disableCtrlZ: boolean;
}

/**
 * Manages optimistic 5-second undoable removal with:
 * - Race-free synchronous pending handoff & serialized commit queue on rapid removals (P1 #7)
 * - Pause/resume on toast hover or focus (WCAG 2.2.1)
 * - Stable global Ctrl+Z listener (only bound while active, not re-bound every 100ms tick)
 */
export function useUndoableRemove({
  onCommitRemove,
  disableCtrlZ,
}: UseUndoableRemoveOptions): {
  hiddenItemId: string | null;
  undoEntry: UndoEntry | null;
  scheduleRemove: (item: ItemRecord) => void;
  undoRemove: () => void;
  setPaused: (paused: boolean) => void;
} {
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [paused, setPaused] = useState(false);
  const pendingItemRef = useRef<ItemRecord | null>(null);
  const remainingMsRef = useRef<number>(0);
  const commitChainRef = useRef<Promise<void>>(Promise.resolve());
  const onCommitRef = useRef(onCommitRemove);
  onCommitRef.current = onCommitRemove;

  const enqueueCommit = useCallback((itemId: string) => {
    commitChainRef.current = commitChainRef.current
      .then(() => onCommitRef.current(itemId))
      .catch(() => {
        // Keep queue alive even if a single commit fails
      });
  }, []);

  const commitPendingNow = useCallback(() => {
    const pending = pendingItemRef.current;
    if (!pending) {
      return;
    }
    pendingItemRef.current = null;
    remainingMsRef.current = 0;
    setPaused(false);
    setUndoEntry(null);
    enqueueCommit(pending.id);
  }, [enqueueCommit]);

  const scheduleRemove = useCallback(
    (item: ItemRecord) => {
      // Synchronously capture any prior pending delete before installing the new one (fixes rapid triple-delete race)
      const prior = pendingItemRef.current;
      const label = item.title.trim() || item.fileName || item.target;
      pendingItemRef.current = item;
      remainingMsRef.current = UNDO_TIMEOUT_MS;
      setPaused(false);
      setUndoEntry({
        itemId: item.id,
        label,
        remainingMs: UNDO_TIMEOUT_MS,
      });

      if (prior && prior.id !== item.id) {
        enqueueCommit(prior.id);
      }
    },
    [enqueueCommit],
  );

  const undoRemove = useCallback(() => {
    if (!pendingItemRef.current) {
      return;
    }
    pendingItemRef.current = null;
    remainingMsRef.current = 0;
    setPaused(false);
    setUndoEntry(null);
  }, []);

  const hasUndo = undoEntry !== null;

  // Countdown tick (pauses while hovered or focused)
  useEffect(() => {
    if (!hasUndo || paused) {
      return;
    }
    const interval = setInterval(() => {
      const next = Math.max(0, remainingMsRef.current - TICK_MS);
      remainingMsRef.current = next;
      if (next <= 0) {
        clearInterval(interval);
        commitPendingNow();
      } else {
        setUndoEntry((prev) => (prev ? { ...prev, remainingMs: next } : null));
      }
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [hasUndo, paused, commitPendingNow]);

  // Flush before window unload so removal isn't lost
  useEffect(() => {
    const onBeforeUnload = (): void => {
      const pending = pendingItemRef.current;
      if (pending) {
        pendingItemRef.current = null;
        void onCommitRef.current(pending.id);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Stable Ctrl+Z listener (depends on boolean hasUndo, not the 100ms-ticking undoEntry object)
  useEffect(() => {
    if (!hasUndo || disableCtrlZ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (inEditable) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoRemove();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasUndo, disableCtrlZ, undoRemove]);

  return {
    hiddenItemId: undoEntry?.itemId ?? null,
    undoEntry,
    scheduleRemove,
    undoRemove,
    setPaused,
  };
}
