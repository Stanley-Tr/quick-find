import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ItemRecord, SortBy, TagNode, TagTreeNode } from '@quick-find/core';
import {
  ArrowDownWideNarrow,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
} from '../shared/types.js';
import { AddEditItemModal } from './components/AddEditItemModal.js';
import { EmptyState } from './components/EmptyState.js';
import { ItemCard } from './components/ItemCard.js';
import { SettingsModal } from './components/SettingsModal.js';
import { Sidebar, type BuiltInView, type ViewCounts } from './components/Sidebar.js';
import { TagManageModal, type TagModalAction } from './components/TagManageModal.js';
import { UndoToast, type ToastNotice, type UndoEntry } from './components/UndoToast.js';
import { I18nProvider, useI18n } from './i18n/index.js';
import { getBridge } from './lib/bridge.js';
import { parseSearchKeywords } from './lib/highlight.js';

const WIDE_BREAKPOINT = 860;
const UNDO_TIMEOUT_MS = 5000;

function normalizePathForQuickLookup(rawPath: string): string {
  const unified = rawPath.trim().replaceAll('/', '\\').replace(/\\+/g, '\\').replace(/\\+$/, '');
  return unified.toLowerCase();
}

function extractHashQuery(input: string): { active: boolean; token: string } {
  const match = /(?:^|\s)#([^\s]*)$/.exec(input);
  if (!match) {
    return { active: false, token: '' };
  }
  return { active: true, token: (match[1] ?? '').toLowerCase() };
}

function stripTrailingHashToken(input: string): string {
  return input.replace(/(?:^|\s)#[^\s]*$/, '').trim();
}

interface PendingDelete {
  item: ItemRecord;
  timer: ReturnType<typeof setTimeout>;
}

const DesktopAppContent: React.FC<{
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<{ shortcutError?: string }>;
}> = ({ settings, onUpdateSettings }) => {
  const { t } = useI18n();
  const bridge = getBridge();

  // Responsive layout state
  const [isWide, setIsWide] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= WIDE_BREAKPOINT : true,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Core data state
  const [allItemsCache, setAllItemsCache] = useState<ItemRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [tagTree, setTagTree] = useState<TagTreeNode[]>([]);
  const [flatTags, setFlatTags] = useState<TagNode[]>([]);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());

  // Filter & search state
  const [activeView, setActiveView] = useState<BuiltInView>('all');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('recent_active');
  const [hashHighlightIdx, setHashHighlightIdx] = useState(0);

  // Modals & drag state
  const [addEditModal, setAddEditModal] = useState<{
    mode: 'add' | 'edit';
    item?: ItemRecord | null;
    initialFilePath?: string | null;
    duplicateLoaded?: boolean;
  } | null>(null);
  const [tagModal, setTagModal] = useState<TagModalAction | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [windowDragActive, setWindowDragActive] = useState(false);

  // 5-second Undo & toast notices
  const pendingDeleteRef = useRef<PendingDelete | null>(null);
  const [hiddenItemId, setHiddenItemId] = useState<string | null>(null);
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const showNotice = useCallback((message: string, tone: 'info' | 'warn' = 'info') => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    setNotice({ id: Date.now(), message, tone });
    noticeTimerRef.current = setTimeout(() => {
      setNotice(null);
    }, 3600);
  }, []);

  // Load tags & unfiltered baseline counts + filtered items
  const loadTags = useCallback(async () => {
    const res = await bridge.listTags();
    if (res.ok) {
      setTagTree(res.data.tree);
      setFlatTags(res.data.flat);
      const validIds = new Set(res.data.flat.map((tag) => tag.id));
      setSelectedTagIds((prev) => prev.filter((id) => validIds.has(id)));
    }
  }, [bridge]);

  const effectiveQuery = useMemo(
    () => stripTrailingHashToken(searchQuery),
    [searchQuery],
  );

  const loadItems = useCallback(async () => {
    const [allRes, filteredRes] = await Promise.all([
      bridge.searchItems({ sortBy }),
      bridge.searchItems({
        query: effectiveQuery || undefined,
        tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
        untaggedOnly: activeView === 'untagged' ? true : undefined,
        pinnedOnly: activeView === 'pinned' ? true : undefined,
        type:
          activeView === 'files'
            ? 'file'
            : activeView === 'urls'
              ? 'url'
              : undefined,
        sortBy,
      }),
    ]);

    if (allRes.ok) {
      setAllItemsCache(allRes.data);
    }
    if (filteredRes.ok) {
      setItems(filteredRes.data);
    }
  }, [bridge, effectiveQuery, selectedTagIds, activeView, sortBy]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadTags(), loadItems()]);
  }, [loadTags, loadItems]);

  useEffect(() => {
    void loadTags();
  }, [loadTags]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  // Responsive breakpoint listener
  useEffect(() => {
    const onResize = (): void => {
      const nextWide = window.innerWidth >= WIDE_BREAKPOINT;
      setIsWide(nextWide);
      if (nextWide) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Push events from Electron main process
  useEffect(() => {
    const offExternal = bridge.onExternalDbChanged(() => {
      void refreshAll();
      showNotice(t('externalSyncToast'));
    });
    const offFocus = bridge.onFocusSearch(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    const offBroken = bridge.onBrokenFilesChecked((ids) => {
      setBrokenIds(new Set(ids));
    });
    return () => {
      offExternal();
      offFocus();
      offBroken();
    };
  }, [bridge, refreshAll, showNotice, t]);

  // Flush any pending 5-second delete before window unload so removal isn't lost
  const commitPendingDeleteNow = useCallback(async () => {
    const pending = pendingDeleteRef.current;
    if (!pending) {
      return;
    }
    clearTimeout(pending.timer);
    pendingDeleteRef.current = null;
    setHiddenItemId(null);
    setUndoEntry(null);
    await bridge.removeItem(pending.item.id);
    await refreshAll();
  }, [bridge, refreshAll]);

  useEffect(() => {
    const onBeforeUnload = (): void => {
      const pending = pendingDeleteRef.current;
      if (pending) {
        clearTimeout(pending.timer);
        pendingDeleteRef.current = null;
        void bridge.removeItem(pending.item.id);
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [bridge]);

  // Global keyboard shortcuts (DESIGN.md §6)
  const toggleSidebar = useCallback(() => {
    if (isWide) {
      void onUpdateSettings({ sidebarExpanded: !settings.sidebarExpanded });
    } else {
      setDrawerOpen((open) => !open);
    }
  }, [isWide, onUpdateSettings, settings.sidebarExpanded]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (addEditModal || tagModal || settingsOpen) {
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const inEditable =
        targetEl?.tagName === 'INPUT' ||
        targetEl?.tagName === 'TEXTAREA' ||
        targetEl?.tagName === 'SELECT' ||
        targetEl?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (!inEditable && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setAddEditModal({ mode: 'add' });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addEditModal, settingsOpen, tagModal, toggleSidebar]);

  // Derived visible items & counts (excluding pending-undo item optimistically)
  const visibleItems = useMemo(
    () => (hiddenItemId ? items.filter((item) => item.id !== hiddenItemId) : items),
    [items, hiddenItemId],
  );

  const visibleBaseline = useMemo(
    () =>
      hiddenItemId
        ? allItemsCache.filter((item) => item.id !== hiddenItemId)
        : allItemsCache,
    [allItemsCache, hiddenItemId],
  );

  const viewCounts: ViewCounts = useMemo(() => {
    let untagged = 0;
    let pinned = 0;
    let files = 0;
    let urls = 0;
    for (const item of visibleBaseline) {
      if (item.tags.length === 0) untagged += 1;
      if (item.isPinned) pinned += 1;
      if (item.type === 'file') files += 1;
      if (item.type === 'url') urls += 1;
    }
    return {
      all: visibleBaseline.length,
      untagged,
      pinned,
      files,
      urls,
    };
  }, [visibleBaseline]);

  const highlightKeywords = useMemo(
    () => parseSearchKeywords(effectiveQuery),
    [effectiveQuery],
  );

  // `#` tag autocomplete popover inside search input
  const hashState = useMemo(() => extractHashQuery(searchQuery), [searchQuery]);
  const hashMatches = useMemo(() => {
    if (!hashState.active) {
      return [];
    }
    return flatTags
      .filter(
        (tag) =>
          !selectedTagIds.includes(tag.id) &&
          (hashState.token.length === 0 ||
            tag.name.toLowerCase().includes(hashState.token) ||
            tag.fullPath.toLowerCase().includes(hashState.token)),
      )
      .slice(0, 8);
  }, [hashState, flatTags, selectedTagIds]);

  useEffect(() => {
    setHashHighlightIdx(0);
  }, [hashState.token, hashState.active]);

  const selectHashTag = (tag: TagNode): void => {
    setSelectedTagIds((prev) => (prev.includes(tag.id) ? prev : [...prev, tag.id]));
    if (activeView === 'untagged') {
      setActiveView('all');
    }
    setSearchQuery((prev) => stripTrailingHashToken(prev));
    searchInputRef.current?.focus();
  };

  // Drag & Drop handling (A4: single file -> editor/duplicate; multi-file -> batch untagged; folders -> friendly hint)
  const handleDroppedPaths = useCallback(
    async (rawPaths: string[]) => {
      if (rawPaths.length === 0) {
        return;
      }

      const inspectRes = await bridge.inspectDroppedPaths(rawPaths);
      if (!inspectRes.ok) {
        showNotice(inspectRes.error.message, 'warn');
        return;
      }

      const { files, folders } = inspectRes.data;
      if (folders.length > 0) {
        showNotice(t('dropFolderHint', { count: folders.length }), 'warn');
      }

      if (files.length === 0) {
        return;
      }

      if (files.length === 1 && files[0]) {
        const droppedPath = files[0];
        const norm = normalizePathForQuickLookup(droppedPath);
        const existing = allItemsCache.find(
          (item) =>
            item.type === 'file' &&
            normalizePathForQuickLookup(item.target) === norm,
        );
        if (existing) {
          setAddEditModal({ mode: 'edit', item: existing, duplicateLoaded: true });
        } else {
          setAddEditModal({ mode: 'add', initialFilePath: droppedPath });
        }
        return;
      }

      const batchRes = await bridge.addItemsBatch(
        files.map((filePath) => ({ type: 'file', target: filePath })),
      );
      if (!batchRes.ok) {
        showNotice(batchRes.error.message, 'warn');
        return;
      }

      await refreshAll();
      const addedCount = batchRes.data.added.length;
      const skippedCount = batchRes.data.skipped.length;
      if (addedCount === 0) {
        showNotice(t('dropBatchAllSkipped', { skipped: skippedCount }), 'info');
      } else if (skippedCount > 0) {
        showNotice(
          t('dropBatchSummaryWithSkipped', {
            added: addedCount,
            skipped: skippedCount,
          }),
          'info',
        );
      } else {
        showNotice(t('dropBatchSummary', { added: addedCount }), 'info');
      }
    },
    [allItemsCache, bridge, refreshAll, showNotice, t],
  );

  const handleDropFileList = useCallback(
    (fileList: FileList) => {
      const paths: string[] = [];
      for (let i = 0; i < fileList.length; i += 1) {
        const file = fileList.item(i);
        if (!file) continue;
        const resolved = bridge.getPathForFile(file);
        if (resolved) {
          paths.push(resolved);
        }
      }
      void handleDroppedPaths(paths);
    },
    [bridge, handleDroppedPaths],
  );

  const handleQuickPickFiles = useCallback(async () => {
    const res = await bridge.pickFiles(true);
    if (res.ok && res.data.length > 0) {
      await handleDroppedPaths(res.data);
    }
  }, [bridge, handleDroppedPaths]);

  // Item actions
  const handleRelocateItem = useCallback(
    async (item: ItemRecord) => {
      const picked = await bridge.pickRelocateFile(item.target);
      if (!picked.ok || !picked.data) {
        return; // L2: canceled -> keep record unchanged
      }
      const res = await bridge.relocateItem(item.id, picked.data);
      if (!res.ok) {
        if (res.error.code === 'PATH_CONFLICT') {
          showNotice(t('relocateConflict'), 'warn');
        } else {
          showNotice(res.error.message, 'warn');
        }
        return;
      }
      setBrokenIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      await refreshAll();
      showNotice(t('relocateSuccess'));
    },
    [bridge, refreshAll, showNotice, t],
  );

  const handleOpenItem = useCallback(
    async (item: ItemRecord) => {
      const res = await bridge.openItem(item.id);
      if (!res.ok) {
        showNotice(res.error.message, 'warn');
        return;
      }
      if (res.data.missingFile) {
        setBrokenIds((prev) => new Set(prev).add(item.id));
        showNotice(t('brokenFilePrompt'), 'warn');
        await handleRelocateItem(item);
        return;
      }
      if (!res.data.opened && res.data.errorMessage) {
        showNotice(res.data.errorMessage, 'warn');
        return;
      }
      setBrokenIds((prev) => {
        if (!prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      await loadItems();
    },
    [bridge, handleRelocateItem, loadItems, showNotice, t],
  );

  const handleRemoveItemWithUndo = useCallback(
    async (item: ItemRecord) => {
      // Commit any prior pending delete first so rapid removals never drop deletes
      await commitPendingDeleteNow();

      const label = item.title.trim() || item.fileName || item.target;
      setHiddenItemId(item.id);
      setUndoEntry({
        itemId: item.id,
        label,
        expiresAt: Date.now() + UNDO_TIMEOUT_MS,
      });

      const timer = setTimeout(() => {
        pendingDeleteRef.current = null;
        setHiddenItemId(null);
        setUndoEntry(null);
        void bridge.removeItem(item.id).then(() => refreshAll());
      }, UNDO_TIMEOUT_MS);

      pendingDeleteRef.current = { item, timer };
    },
    [bridge, commitPendingDeleteNow, refreshAll],
  );

  const handleUndoRemove = useCallback(() => {
    const pending = pendingDeleteRef.current;
    if (!pending) {
      return;
    }
    clearTimeout(pending.timer);
    pendingDeleteRef.current = null;
    setHiddenItemId(null);
    setUndoEntry(null);
  }, []);

  const handleCheckBrokenNow = useCallback(async () => {
    const res = await bridge.checkBrokenFiles();
    if (!res.ok) {
      showNotice(res.error.message, 'warn');
      return;
    }
    setBrokenIds(new Set(res.data));
    if (res.data.length === 0) {
      showNotice(t('brokenCheckDoneNone'));
    } else {
      showNotice(t('brokenCheckDoneSome', { count: res.data.length }), 'warn');
    }
  }, [bridge, showNotice, t]);

  const toggleTagFilter = useCallback((tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
    setActiveView((prev) => (prev === 'untagged' ? 'all' : prev));
    if (!isWide) {
      setDrawerOpen(false);
    }
  }, [isWide]);

  const sidebarHidden = (!isWide && !drawerOpen) || (isWide && !settings.sidebarExpanded);
  const showCollapsedUntaggedDot = sidebarHidden && viewCounts.untagged > 0;
  const showTopbarSettingsIcon = !isWide || !settings.sidebarExpanded;
  const hasFilterStrip = activeView !== 'all' || selectedTagIds.length > 0;
  const hasActiveFilters = hasFilterStrip || effectiveQuery.length > 0;

  const tagById = useMemo(
    () => new Map(flatTags.map((tag) => [tag.id, tag])),
    [flatTags],
  );

  const viewLabelMap: Record<BuiltInView, string> = {
    all: t('viewAll'),
    untagged: t('viewUntagged'),
    pinned: t('viewPinned'),
    files: t('viewFiles'),
    urls: t('viewUrls'),
  };

  const sidebarElement = (
    <Sidebar
      activeView={activeView}
      viewCounts={viewCounts}
      tagTree={tagTree}
      selectedTagIds={selectedTagIds}
      onSelectView={(view) => {
        setActiveView(view);
        if (view === 'untagged') {
          setSelectedTagIds([]);
        }
        if (!isWide) {
          setDrawerOpen(false);
        }
      }}
      onToggleTag={toggleTagFilter}
      onCreateTag={(parentId) => setTagModal({ kind: 'create', parentId })}
      onRenameTag={(tag) => setTagModal({ kind: 'rename', tag })}
      onMoveTag={(tag) => setTagModal({ kind: 'move', tag })}
      onDeleteTag={(tag) => setTagModal({ kind: 'delete', tag })}
      onOpenSettings={() => {
        setDrawerOpen(false);
        setSettingsOpen(true);
      }}
      onDropFiles={handleDropFileList}
      onPickFilesQuickAdd={() => void handleQuickPickFiles()}
    />
  );

  return (
    <div
      className="relative flex h-full w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setWindowDragActive(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) {
          setWindowDragActive(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setWindowDragActive(false);
        if (e.dataTransfer.files.length > 0) {
          handleDropFileList(e.dataTransfer.files);
        }
      }}
    >
      {/* Wide Mode: fixed left sidebar (collapsible in-place via Ctrl+B) */}
      {isWide && settings.sidebarExpanded && sidebarElement}

      {/* Narrow Mode: slide-over drawer */}
      {!isWide && drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/40"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setDrawerOpen(false);
            }
          }}
        >
          <div className="h-full max-w-[85vw] shadow-2xl">{sidebarElement}</div>
        </div>
      )}

      {/* Main Single-Column Stream */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top toolbar: Sidebar Toggle + Pure Search + Sort + Add (+ Settings icon when collapsed) */}
        <header
          className="shrink-0 px-4 py-3"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div className="flex items-center gap-2">
            {/* Sidebar Toggle Button with collapsed-untagged amber dot */}
            <button
              type="button"
              onClick={toggleSidebar}
              title={t('toggleSidebarTooltip')}
              aria-label={t('toggleSidebarTooltip')}
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <PanelLeft size={16} />
              {showCollapsedUntaggedDot && (
                <span
                  aria-label={t('viewUntagged')}
                  className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--warn-border)' }}
                />
              )}
            </button>

            {/* Pure Search Box (no tag chips inside) + `#` keyboard tag autocomplete popover */}
            <div className="relative min-w-0 flex-1">
              <div
                className="flex h-9 items-center gap-2 rounded-lg px-3"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                <Search size={15} className="shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (!hashState.active || hashMatches.length === 0) {
                      if (e.key === 'Escape' && searchQuery) {
                        setSearchQuery('');
                      }
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setHashHighlightIdx((idx) => (idx + 1) % hashMatches.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setHashHighlightIdx(
                        (idx) => (idx - 1 + hashMatches.length) % hashMatches.length,
                      );
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      const chosen = hashMatches[hashHighlightIdx];
                      if (chosen) {
                        selectHashTag(chosen);
                      }
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setSearchQuery((prev) => stripTrailingHashToken(prev));
                    }
                  }}
                  placeholder={t('searchPlaceholder')}
                  className="min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label={t('clearFilters')}
                    onClick={() => setSearchQuery('')}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X size={13} />
                  </button>
                ) : (
                  <kbd
                    className="font-mono-path hidden shrink-0 rounded px-1.5 py-0.5 text-[11px] sm:inline-block"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {t('searchShortcutHint')}
                  </kbd>
                )}
              </div>

              {/* `#` existing tag tree autocomplete popover */}
              {hashState.active && (
                <div
                  className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-lg"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid var(--border-strong)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                >
                  <div
                    className="px-3 py-1.5 text-[11px] font-medium"
                    style={{
                      color: 'var(--text-muted)',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    {t('tagAutocompleteTitle')}
                  </div>
                  {hashMatches.length === 0 ? (
                    <div
                      className="px-3 py-2.5 text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('tagAutocompleteEmpty')}
                    </div>
                  ) : (
                    <div className="max-h-52 overflow-y-auto p-1">
                      {hashMatches.map((tag, idx) => {
                        const highlighted = idx === hashHighlightIdx;
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectHashTag(tag);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] cursor-pointer"
                            style={{
                              backgroundColor: highlighted
                                ? 'var(--nav-active-bg)'
                                : 'transparent',
                              color: highlighted
                                ? 'var(--nav-active-fg)'
                                : 'var(--text-primary)',
                            }}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <Tag size={12} className="shrink-0 opacity-75" />
                              <span className="truncate">{tag.fullPath}</span>
                            </span>
                            <span
                              className="tabular-nums shrink-0 text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {tag.subtreeItemCount}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sort selector */}
            <div className="relative hidden shrink-0 items-center sm:flex">
              <ArrowDownWideNarrow
                size={13}
                className="pointer-events-none absolute left-2.5"
                style={{ color: 'var(--text-muted)' }}
              />
              <select
                aria-label="Sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="h-9 rounded-lg pr-2.5 pl-7 text-[12px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="recent_active">{t('sortRecentActive')}</option>
                <option value="most_used">{t('sortMostUsed')}</option>
                <option value="newest">{t('sortNewest')}</option>
              </select>
            </div>

            {/* Primary + Add button */}
            <button
              type="button"
              title={t('addBtnTooltip')}
              onClick={() => setAddEditModal({ mode: 'add' })}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <Plus size={15} />
              <span>{t('addBtn')}</span>
            </button>

            {/* Quiet icon-only Settings button ONLY when sidebar is collapsed or in narrow mode (DESIGN.md §4) */}
            {showTopbarSettingsIcon && (
              <button
                type="button"
                title={t('settingsTooltip')}
                aria-label={t('settingsTooltip')}
                onClick={() => setSettingsOpen(true)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-muted)',
                }}
              >
                <Settings size={16} />
              </button>
            )}
          </div>

          {/* On-demand Filter Strip: collapses completely (0px) when no view/tag filter active (DESIGN.md signature move #4) */}
          {hasFilterStrip && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {activeView !== 'all' && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium"
                  style={{
                    backgroundColor: 'var(--nav-active-bg)',
                    color: 'var(--nav-active-fg)',
                  }}
                >
                  <span>{viewLabelMap[activeView]}</span>
                  <button
                    type="button"
                    aria-label={t('clearFilters')}
                    onClick={() => setActiveView('all')}
                    className="rounded-full p-0.5 hover:bg-black/10 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}

              {selectedTagIds.map((tagId) => {
                const tag = tagById.get(tagId);
                if (!tag) return null;
                return (
                  <span
                    key={tagId}
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--tag-bg)',
                      color: 'var(--tag-fg)',
                    }}
                  >
                    <Tag size={11} />
                    <span>{tag.fullPath}</span>
                    <button
                      type="button"
                      aria-label={t('clearFilters')}
                      onClick={() =>
                        setSelectedTagIds((prev) => prev.filter((id) => id !== tagId))
                      }
                      className="rounded-full p-0.5 hover:bg-black/10 cursor-pointer"
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setActiveView('all');
                  setSelectedTagIds([]);
                }}
                className="ml-1 text-[12px] font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('clearFilters')}
              </button>

              <span
                className="tabular-nums ml-auto text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('filterResultCount', { count: visibleItems.length })}
              </span>
            </div>
          )}

          {/* Compact sort selector row on narrow screens (< 640px) */}
          <div className="mt-2 flex items-center justify-between sm:hidden">
            <span className="tabular-nums text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('filterResultCount', { count: visibleItems.length })}
            </span>
            <select
              aria-label="Sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="rounded-md px-2 py-1 text-[12px]"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="recent_active">{t('sortRecentActive')}</option>
              <option value="most_used">{t('sortMostUsed')}</option>
              <option value="newest">{t('sortNewest')}</option>
            </select>
          </div>
        </header>

        {/* Scrollable single-column full-detail card stream */}
        <section className="flex-1 overflow-y-auto px-4 py-4">
          {visibleItems.length === 0 ? (
            <EmptyState
              totalItemCount={viewCounts.all}
              hasActiveFilters={hasActiveFilters}
              activeView={activeView}
              onAddFirst={() => setAddEditModal({ mode: 'add' })}
              onClearFilters={() => {
                setActiveView('all');
                setSelectedTagIds([]);
                setSearchQuery('');
              }}
            />
          ) : (
            <div className="mx-auto max-w-4xl space-y-2.5 pb-12">
              {visibleItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  keywords={highlightKeywords}
                  isBroken={brokenIds.has(item.id)}
                  selectedTagIds={selectedTagIds}
                  onOpen={(targetItem) => void handleOpenItem(targetItem)}
                  onShowInFolder={(targetItem) =>
                    void bridge.showInFolder(targetItem.target)
                  }
                  onCopyTarget={(targetItem) => {
                    void bridge.copyText(targetItem.target);
                  }}
                  onTogglePin={(targetItem) =>
                    void bridge
                      .setPinned(targetItem.id, !targetItem.isPinned)
                      .then(() => loadItems())
                  }
                  onEdit={(targetItem) =>
                    setAddEditModal({ mode: 'edit', item: targetItem })
                  }
                  onRelocate={(targetItem) => void handleRelocateItem(targetItem)}
                  onRemove={(targetItem) => void handleRemoveItemWithUndo(targetItem)}
                  onToggleTagFilter={toggleTagFilter}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Whole-window Drag-and-Drop Overlay */}
      {windowDragActive && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }}
        >
          <div
            className="flex flex-col items-center rounded-2xl px-10 py-8 text-center"
            style={{
              backgroundColor: 'var(--bg-card)',
              border: '2px dashed var(--accent)',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            <Upload size={32} style={{ color: 'var(--accent)' }} />
            <div className="mt-3 text-[15px] font-semibold">{t('dropOverlayTitle')}</div>
            <div className="mt-1 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              {t('dropOverlaySubtitle')}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {addEditModal && (
        <AddEditItemModal
          mode={addEditModal.mode}
          initialItem={addEditModal.item}
          initialFilePath={addEditModal.initialFilePath}
          duplicateLoaded={addEditModal.duplicateLoaded}
          allTags={flatTags}
          onClose={() => setAddEditModal(null)}
          onSaved={async () => {
            setAddEditModal(null);
            await refreshAll();
          }}
          onTagsChanged={loadTags}
        />
      )}

      {tagModal && (
        <TagManageModal
          action={tagModal}
          allTags={flatTags}
          onClose={() => setTagModal(null)}
          onCompleted={refreshAll}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={onUpdateSettings}
          onCheckBrokenNow={handleCheckBrokenNow}
          onDataImported={refreshAll}
          onNotify={showNotice}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 5-second Undo & Toast Notifications */}
      <UndoToast
        undoEntry={undoEntry}
        notice={notice}
        onUndo={handleUndoRemove}
        onDismissNotice={() => setNotice(null)}
      />
    </div>
  );
};

export const App: React.FC = () => {
  const bridge = getBridge();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  useEffect(() => {
    void bridge.getSettings().then((res) => {
      if (res.ok) {
        setSettings(res.data);
      }
    });
  }, [bridge]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.locale;
    document.title = settings.locale === 'zh-CN' ? 'Quick Find · 速寻' : 'Quick Find';
  }, [settings.theme, settings.locale]);

  const handleUpdateSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<{ shortcutError?: string }> => {
      const res = await bridge.updateSettings(patch);
      if (res.ok) {
        setSettings(res.data.settings);
        return { shortcutError: res.data.shortcutError };
      }
      return {};
    },
    [bridge],
  );

  return (
    <I18nProvider locale={settings.locale}>
      <DesktopAppContent
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
      />
    </I18nProvider>
  );
};
