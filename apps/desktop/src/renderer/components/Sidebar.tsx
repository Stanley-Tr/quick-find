import React, { useState } from 'react';
import type { TagNode, TagTreeNode } from '@quick-find/core';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderInput,
  Globe,
  Inbox,
  Layers,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Settings,
  Tag,
  Trash2,
} from 'lucide-react';
import appIconUrl from '../../../../../assets/quick-find-icon.png';
import { useI18n } from '../i18n/index.js';
import {
  ContextMenu,
  type ContextMenuAnchor,
  type ContextMenuEntry,
} from './ContextMenu.js';

export type BuiltInView = 'all' | 'untagged' | 'pinned' | 'files' | 'urls';

export interface ViewCounts {
  all: number;
  untagged: number;
  pinned: number;
  files: number;
  urls: number;
}

interface SidebarProps {
  activeView: BuiltInView;
  viewCounts: ViewCounts;
  tagTree: TagTreeNode[];
  selectedTagIds: string[];
  onSelectView: (view: BuiltInView) => void;
  onToggleTag: (tagId: string) => void;
  onCreateTag: (parentId: string | null) => void;
  onRenameTag: (tag: TagNode) => void;
  onMoveTag: (tag: TagNode) => void;
  onDeleteTag: (tag: TagNode) => void;
  onOpenSettings: () => void;
}

interface TagMenuState {
  node: TagNode;
  anchor: ContextMenuAnchor;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  viewCounts,
  tagTree,
  selectedTagIds,
  onSelectView,
  onToggleTag,
  onCreateTag,
  onRenameTag,
  onMoveTag,
  onDeleteTag,
  onOpenSettings,
}) => {
  const { t } = useI18n();
  const [collapsedTagIds, setCollapsedTagIds] = useState<Set<string>>(() => new Set());
  const [tagMenu, setTagMenu] = useState<TagMenuState | null>(null);

  const toggleCollapse = (tagId: string): void => {
    setCollapsedTagIds((prev) => {
      const next = new Set(prev);
      if (next.has(tagId)) {
        next.delete(tagId);
      } else {
        next.add(tagId);
      }
      return next;
    });
  };

  const navItems: Array<{
    id: BuiltInView;
    label: string;
    count: number;
    icon: React.ReactNode;
    highlightUntagged?: boolean;
  }> = [
    { id: 'all', label: t('viewAll'), count: viewCounts.all, icon: <Layers size={15} /> },
    {
      id: 'untagged',
      label: t('viewUntagged'),
      count: viewCounts.untagged,
      icon: <Inbox size={15} />,
      highlightUntagged: viewCounts.untagged > 0,
    },
    { id: 'pinned', label: t('viewPinned'), count: viewCounts.pinned, icon: <Pin size={15} /> },
    { id: 'files', label: t('viewFiles'), count: viewCounts.files, icon: <FileText size={15} /> },
    { id: 'urls', label: t('viewUrls'), count: viewCounts.urls, icon: <Globe size={15} /> },
  ];

  const toggleTagMenuAtElement = (node: TagNode, element: HTMLElement): void => {
    setTagMenu((prev) =>
      prev?.node.id === node.id
        ? null
        : {
            node,
            anchor: { kind: 'element', element, align: 'right' },
          },
    );
  };

  const tagMenuEntries: ContextMenuEntry[] = tagMenu
    ? [
        {
          kind: 'item',
          id: 'new-child',
          label: t('newChildTag'),
          icon: <Plus size={13} />,
          onSelect: () => onCreateTag(tagMenu.node.id),
        },
        {
          kind: 'item',
          id: 'rename',
          label: t('renameTag'),
          icon: <Pencil size={13} />,
          onSelect: () => onRenameTag(tagMenu.node),
        },
        {
          kind: 'item',
          id: 'move',
          label: t('moveTag'),
          icon: <FolderInput size={13} />,
          onSelect: () => onMoveTag(tagMenu.node),
        },
        { kind: 'divider', id: 'div-danger' },
        {
          kind: 'item',
          id: 'delete',
          label: t('deleteTag'),
          icon: <Trash2 size={13} />,
          danger: true,
          onSelect: () => onDeleteTag(tagMenu.node),
        },
      ]
    : [];

  const renderTreeNodes = (nodes: TagTreeNode[], depth: number): React.ReactNode => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsedTagIds.has(node.id);
      const isSelected = selectedTagIds.includes(node.id);
      const isMenuOpenForNode = tagMenu?.node.id === node.id;

      return (
        <div key={node.id} className="select-none">
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              setTagMenu({
                node,
                anchor: { kind: 'point', x: e.clientX, y: e.clientY },
              });
            }}
            className={`group flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] transition-colors ${
              isSelected ? '' : 'qf-nav-row'
            }`}
            style={{
              backgroundColor: isSelected ? 'var(--nav-active-bg)' : undefined,
              color: isSelected ? 'var(--nav-active-fg)' : 'var(--text-primary)',
            }}
          >
            {hasChildren ? (
              <button
                type="button"
                aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                aria-expanded={!isCollapsed}
                onClick={() => toggleCollapse(node.id)}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100 cursor-pointer"
              >
                {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
              </button>
            ) : (
              <span className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}

            <button
              type="button"
              onClick={() => onToggleTag(node.id)}
              title={node.fullPath}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium cursor-pointer"
            >
              <Tag size={12} className="shrink-0 opacity-70" />
              <span className="truncate">{node.name}</span>
            </button>

            {/* Right-click + single hover/focus-within `···` trigger (DESIGN.md §4) */}
            <button
              type="button"
              aria-label={t('tagActionsMenu')}
              title={t('moreActions')}
              onClick={(e) => {
                e.stopPropagation();
                toggleTagMenuAtElement(node, e.currentTarget);
              }}
              className={`qf-tree-action h-5 w-5 shrink-0 items-center justify-center rounded cursor-pointer ${
                isMenuOpenForNode
                  ? 'flex'
                  : 'hidden group-hover:flex group-focus-within:flex'
              }`}
              style={{
                color: isSelected ? 'var(--nav-active-fg)' : 'var(--text-muted)',
              }}
            >
              <MoreHorizontal size={13} />
            </button>

            <span
              className={`tabular-nums shrink-0 text-[11px] ${
                isMenuOpenForNode
                  ? 'hidden'
                  : 'group-hover:hidden group-focus-within:hidden'
              }`}
              style={{ color: isSelected ? 'var(--nav-active-fg)' : 'var(--text-muted)' }}
            >
              {node.subtreeItemCount}
            </span>
          </div>

          {/* Signature move #3: Crisp 1px vertical indent guide line for N-level nesting */}
          {hasChildren && !isCollapsed && (
            <div
              className="ml-3 pl-2"
              style={{ borderLeft: '1px solid var(--border)' }}
            >
              {renderTreeNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <aside
      className="flex h-full w-[248px] shrink-0 flex-col select-none"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderRight: '1px solid var(--border)',
      }}
    >
      {/* App brand header with real Quick Find icon */}
      <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={appIconUrl}
            alt="Quick Find"
            width={22}
            height={22}
            className="h-[22px] w-[22px] shrink-0 rounded-md"
          />
          <span className="truncate text-[14px] font-semibold tracking-tight">
            {t('appName')}
          </span>
        </div>
      </div>

      {/* Full-height scrollable nav + N-level tag tree (no permanent dashed dropzone) */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        {/* Built-in views */}
        <div className="mt-1 mb-3">
          <div
            className="px-2 pb-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('viewsSection')}
          </div>
          <nav className="space-y-0.5" aria-label={t('viewsSection')}>
            {navItems.map((item) => {
              const isActive = activeView === item.id && selectedTagIds.length === 0;
              const isSubtleActive =
                activeView === item.id && activeView !== 'all' && selectedTagIds.length > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                    isActive ? '' : 'qf-nav-row'
                  }`}
                  style={{
                    backgroundColor: isActive
                      ? 'var(--nav-active-bg)'
                      : isSubtleActive
                        ? 'var(--bg-hover)'
                        : 'transparent',
                    color: isActive ? 'var(--nav-active-fg)' : 'var(--text-primary)',
                  }}
                >
                  <span className="shrink-0 opacity-80">{item.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
                  <span
                    className="tabular-nums rounded-full px-1.5 py-0.5 text-[11px] leading-none"
                    style={
                      item.highlightUntagged
                        ? {
                            backgroundColor: 'var(--warn-bg)',
                            color: 'var(--warn-fg)',
                          }
                        : {
                            color: isActive ? 'var(--nav-active-fg)' : 'var(--text-muted)',
                          }
                    }
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* N-Level Tag Tree */}
        <div className="mt-2">
          <div className="flex items-center justify-between px-2 pb-1">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {t('tagsSection')}
            </span>
            <button
              type="button"
              title={t('newTag')}
              aria-label={t('newTag')}
              onClick={() => onCreateTag(null)}
              className="qf-icon-btn flex h-5 w-5 items-center justify-center rounded transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <Plus size={13} />
            </button>
          </div>

          {tagTree.length === 0 ? (
            <div
              className="px-2 py-3 text-[12px]"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('tagsEmpty')}
            </div>
          ) : (
            <div className="space-y-0.5">{renderTreeNodes(tagTree, 0)}</div>
          )}
        </div>
      </div>

      {/* Bottom footer: Mainstream icon-only Settings button anchored bottom-left (DESIGN.md §4) */}
      <div
        className="flex items-center justify-between px-2.5 py-2"
        style={{ borderTop: '1px solid var(--border)' }}
      >
        <button
          type="button"
          aria-label={t('settingsTooltip')}
          title={t('settingsTooltip')}
          onClick={onOpenSettings}
          className="qf-icon-btn flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <Settings size={16} />
        </button>
      </div>

      <ContextMenu
        open={tagMenu !== null}
        anchor={tagMenu?.anchor ?? null}
        items={tagMenuEntries}
        ariaLabel={t('tagActionsMenu')}
        onClose={() => setTagMenu(null)}
      />
    </aside>
  );
};
