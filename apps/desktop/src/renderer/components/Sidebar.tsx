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
  Pencil,
  Pin,
  Plus,
  Settings,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import appIconUrl from '../../../../../assets/quick-find-icon.png';
import { useI18n } from '../i18n/index.js';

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
  onDropFiles: (files: FileList) => void;
  onPickFilesQuickAdd: () => void;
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
  onDropFiles,
  onPickFilesQuickAdd,
}) => {
  const { t } = useI18n();
  const [collapsedTagIds, setCollapsedTagIds] = useState<Set<string>>(() => new Set());
  const [dropZoneActive, setDropZoneActive] = useState(false);

  const toggleCollapse = (tagId: string, event: React.MouseEvent): void => {
    event.stopPropagation();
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

  const renderTreeNodes = (nodes: TagTreeNode[], depth: number): React.ReactNode => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = collapsedTagIds.has(node.id);
      const isSelected = selectedTagIds.includes(node.id);

      return (
        <div key={node.id} className="select-none">
          <div
            role="button"
            tabIndex={0}
            onClick={() => onToggleTag(node.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggleTag(node.id);
              }
            }}
            className="group flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] cursor-pointer transition-colors"
            style={{
              backgroundColor: isSelected ? 'var(--nav-active-bg)' : undefined,
              color: isSelected ? 'var(--nav-active-fg)' : 'var(--text-primary)',
            }}
            onMouseEnter={(e) => {
              if (!isSelected) {
                e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isSelected) {
                e.currentTarget.style.backgroundColor = 'transparent';
              }
            }}
          >
            <button
              type="button"
              aria-label={isCollapsed ? 'Expand' : 'Collapse'}
              onClick={(e) => hasChildren && toggleCollapse(node.id, e)}
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
                hasChildren ? 'opacity-70 hover:opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>

            <Tag size={12} className="shrink-0 opacity-70" />
            <span className="min-w-0 flex-1 truncate font-medium" title={node.fullPath}>
              {node.name}
            </span>

            {/* Hover action buttons for governed tag tree management */}
            <div className="hidden items-center gap-0.5 group-hover:flex">
              <button
                type="button"
                title={t('newChildTag')}
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateTag(node.id);
                }}
                className="qf-tree-action rounded p-0.5 cursor-pointer"
              >
                <Plus size={12} />
              </button>
              <button
                type="button"
                title={t('renameTag')}
                onClick={(e) => {
                  e.stopPropagation();
                  onRenameTag(node);
                }}
                className="qf-tree-action rounded p-0.5 cursor-pointer"
              >
                <Pencil size={11} />
              </button>
              <button
                type="button"
                title={t('moveTag')}
                onClick={(e) => {
                  e.stopPropagation();
                  onMoveTag(node);
                }}
                className="qf-tree-action rounded p-0.5 cursor-pointer"
              >
                <FolderInput size={11} />
              </button>
              <button
                type="button"
                title={t('deleteTag')}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteTag(node);
                }}
                className="qf-tree-action rounded p-0.5 cursor-pointer"
                style={{ color: 'var(--danger)' }}
              >
                <Trash2 size={11} />
              </button>
            </div>

            <span
              className="tabular-nums text-[11px] shrink-0 group-hover:hidden"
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

      {/* Scrollable nav + tag tree */}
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
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectView(item.id)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isActive ? 'var(--nav-active-bg)' : 'transparent',
                    color: isActive ? 'var(--nav-active-fg)' : 'var(--text-primary)',
                  }}
                  onMouseEnter={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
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
              onClick={() => onCreateTag(null)}
              className="flex h-5 w-5 items-center justify-center rounded transition-colors cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                e.currentTarget.style.color = 'var(--text-primary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--text-muted)';
              }}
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

      {/* Drag-and-Drop quick add zone */}
      <div className="px-2.5 pb-2">
        <button
          type="button"
          onClick={onPickFilesQuickAdd}
          onDragOver={(e) => {
            e.preventDefault();
            setDropZoneActive(true);
          }}
          onDragLeave={() => setDropZoneActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDropZoneActive(false);
            if (e.dataTransfer.files.length > 0) {
              onDropFiles(e.dataTransfer.files);
            }
          }}
          className="flex w-full flex-col items-center justify-center gap-1 rounded-lg px-2.5 py-2.5 text-center transition-colors cursor-pointer"
          style={{
            border: `1px dashed ${dropZoneActive ? 'var(--accent)' : 'var(--border-strong)'}`,
            backgroundColor: dropZoneActive ? 'var(--nav-active-bg)' : 'transparent',
            color: 'var(--text-muted)',
          }}
        >
          <Upload size={14} style={{ color: dropZoneActive ? 'var(--accent)' : 'var(--text-muted)' }} />
          <span className="text-[12px] font-medium" style={{ color: 'var(--text-primary)' }}>
            {t('dropZoneTitle')}
          </span>
          <span className="text-[11px]">{t('dropZoneSubtitle')}</span>
        </button>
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
          className="flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
            e.currentTarget.style.color = 'var(--text-primary)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = 'var(--text-muted)';
          }}
        >
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
};
