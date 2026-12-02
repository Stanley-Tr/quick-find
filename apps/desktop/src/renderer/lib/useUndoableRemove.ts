import { useCallback, useEffect, useRef, useState } from 'react';
import type { ItemRecord } from '@quick-find/core';
import type { UndoEntry } from '../components/UndoToast.js';

const UNDO_TIMEOUT_MS = 5000;
const TICK_MS = 100;

interface UseUndoableRemoveOptions {
  onCommitRemove: (itemId: string) => Promise<void>;
  disableCtrlZ: boolean;
}

/**
 * Manages optimistic 5-second undoable removal with:
 * - Immediate commit of any prior pending delete on rapid removals or beforeunload
 * - Pause/resume on toast hover or focus (WCAG 2.2.1)
 * - Global Ctrl+Z undo shortcut while toast is active
 */
export function useUndoableRemove({
  onCommitRemove,
  disableCtrlZ,
}: UseUndoableRemoveOptions): {
  hiddenItemId: string | null;
  undoEntry: UndoEntry | null;
  scheduleRemove: (item: ItemRecord) => Promise<void>;
  undoRemove: () => void;
  setPaused: (paused: boolean) => void;
} {
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [paused, setPaused] = useState(false);
  const pendingItemRef = useRef<ItemRecord | null>(null);
  const remainingMsRef = useRef<number>(0);
  const onCommitRef = useRef(onCommitRemove);
  onCommitRef.current = onCommitRemove;

  const commitPendingNow = useCallback(async () => {
    const pending = pendingItemRef.current;
    if (!pending) {
      return;
    }
    pendingItemRef.current = null;
    remainingMsRef.current = 0;
    setPaused(false);
    setUndoEntry(null);
    await onCommitRef.current(pending.id);
  }, []);

  const scheduleRemove = useCallback(
    async (item: ItemRecord) => {
      await commitPendingNow();
      const label = item.title.trim() || item.fileName || item.target;
      pendingItemRef.current = item;
      remainingMsRef.current = UNDO_TIMEOUT_MS;
      setPaused(false);
      setUndoEntry({
        itemId: item.id,
        label,
        remainingMs: UNDO_TIMEOUT_MS,
      });
    },
    [commitPendingNow],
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

  // Countdown tick (pauses while hovered or focused)
  useEffect(() => {
    if (!undoEntry || paused) {
      return;
    }
    const interval = setInterval(() => {
      const next = Math.max(0, remainingMsRef.current - TICK_MS);
      remainingMsRef.current = next;
      if (next <= 0) {
        clearInterval(interval);
        void commitPendingNow();
      } else {
        setUndoEntry((prev) => (prev ? { ...prev, remainingMs: next } : null));
      }
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [undoEntry !== null, paused, commitPendingNow]);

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

  // Ctrl+Z shortcut while Undo toast is visible and no modal/input owns undo
  useEffect(() => {
    if (!undoEntry || disableCtrlZ) {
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
  }, [undoEntry, disableCtrlZ, undoRemove]);

  return {
    hiddenItemId: undoEntry?.itemId ?? null,
    undoEntry,
    scheduleRemove,
    undoRemove,
    setPaused,
  };
}
