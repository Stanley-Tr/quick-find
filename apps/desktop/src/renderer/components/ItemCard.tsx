import React, { useState } from 'react';
import type { ItemRecord } from '@quick-find/core';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Link2,
  Pencil,
  Pin,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import { HighlightedText } from './HighlightedText.js';

interface ItemCardProps {
  item: ItemRecord;
  keywords: readonly string[];
  isBroken: boolean;
  selectedTagIds: readonly string[];
  onOpen: (item: ItemRecord) => void;
  onShowInFolder: (item: ItemRecord) => void;
  onCopyTarget: (item: ItemRecord) => void;
  onTogglePin: (item: ItemRecord) => void;
  onEdit: (item: ItemRecord) => void;
  onRelocate: (item: ItemRecord) => void;
  onRemove: (item: ItemRecord) => void;
  onToggleTagFilter: (tagId: string) => void;
}

export const ItemCard: React.FC<ItemCardProps> = ({
  item,
  keywords,
  isBroken,
  selectedTagIds,
  onOpen,
  onShowInFolder,
  onCopyTarget,
  onTogglePin,
  onEdit,
  onRelocate,
  onRemove,
  onToggleTagFilter,
}) => {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const displayTitle =
    item.title.trim() ||
    (item.type === 'file' ? item.fileName || item.target : item.target);

  const statusAttr = isBroken ? 'broken' : item.isPinned ? 'pinned' : 'normal';

  const handleCopy = (): void => {
    onCopyTarget(item);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <article
      className="qf-card rounded-lg px-4 py-3.5"
      data-status={statusAttr}
    >
      {/* Header row: Type icon + Title + Status badges + Open count */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <span
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded"
            style={{
              backgroundColor: 'var(--bg-path)',
              color: item.type === 'file' ? 'var(--accent)' : 'var(--text-muted)',
            }}
            title={item.type === 'file' ? t('typeFile') : t('typeUrl')}
          >
            {item.type === 'file' ? <FileText size={13} /> : <Globe size={13} />}
          </span>

          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="text-left text-[14px] font-semibold leading-[1.4] hover:underline break-words cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              <HighlightedText text={displayTitle} keywords={keywords} />
            </button>

            {item.title.trim() && item.type === 'file' && item.fileName && (
              <div
                className="mt-0.5 text-[12px] break-all"
                style={{ color: 'var(--text-muted)' }}
              >
                <HighlightedText text={item.fileName} keywords={keywords} />
              </div>
            )}
          </div>
        </div>

        {/* Status pills + tabular open count */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {isBroken && (
            <button
              type="button"
              onClick={() => onRelocate(item)}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--warn-bg)',
                color: 'var(--warn-fg)',
                border: '1px solid var(--warn-border)',
              }}
              title={t('brokenFilePrompt')}
            >
              <AlertTriangle size={11} />
              <span>{t('brokenBadge')}</span>
            </button>
          )}

          {item.isPinned && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--nav-active-bg)',
                color: 'var(--nav-active-fg)',
              }}
            >
              <Pin size={10} />
              <span>{t('pinnedBadge')}</span>
            </span>
          )}

          <span
            className="tabular-nums text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('openCountLabel', { count: item.openCount })}
          </span>
        </div>
      </div>

      {/* Signature move #2: Monospace Path / URL Capsule (full path, never truncated) */}
      <div
        onClick={() => onOpen(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(item);
          }
        }}
        className="font-mono-path mt-2 rounded-md px-2.5 py-1.5 text-[12px] leading-[1.45] break-all cursor-pointer transition-colors"
        style={{
          backgroundColor: 'var(--bg-path)',
          color: 'var(--text-muted)',
          border: '1px solid var(--border)',
        }}
      >
        <HighlightedText text={item.target} keywords={keywords} />
      </div>

      {/* Full untruncated description (PRODUCT.md principle #1 & S2) */}
      {item.description.trim().length > 0 && (
        <p
          className="mt-2.5 mb-0 whitespace-pre-wrap break-words text-[13px] leading-[1.65]"
          style={{ color: 'var(--text-primary)' }}
        >
          <HighlightedText text={item.description} keywords={keywords} />
        </p>
      )}

      {/* Tags & quick actions footer */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.tags.map((tag) => {
            const isSelected = selectedTagIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => onToggleTagFilter(tag.id)}
                className="inline-flex items-center rounded-md px-2 py-0.5 text-[12px] font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: isSelected ? 'var(--accent)' : 'var(--tag-bg)',
                  color: isSelected ? 'var(--accent-fg)' : 'var(--tag-fg)',
                }}
              >
                <HighlightedText text={tag.fullPath} keywords={keywords} />
              </button>
            );
          })}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-1">
          <ActionButton
            icon={<ExternalLink size={13} />}
            label={t('actionOpen')}
            onClick={() => onOpen(item)}
            primary
          />

          {item.type === 'file' && (
            <ActionButton
              icon={<FolderOpen size={13} />}
              label={t('actionShowInFolder')}
              onClick={() => onShowInFolder(item)}
            />
          )}

          <ActionButton
            icon={copied ? <Check size={13} /> : <Copy size={13} />}
            label={
              copied
                ? t('actionCopied')
                : item.type === 'file'
                  ? t('actionCopy')
                  : t('actionCopyUrl')
            }
            onClick={handleCopy}
          />

          <ActionButton
            icon={<Pin size={13} />}
            label={item.isPinned ? t('actionUnpin') : t('actionPin')}
            onClick={() => onTogglePin(item)}
            iconOnly
          />

          <ActionButton
            icon={<Pencil size={13} />}
            label={t('actionEdit')}
            onClick={() => onEdit(item)}
            iconOnly
          />

          {item.type === 'file' && (
            <ActionButton
              icon={<Link2 size={13} />}
              label={t('actionRelocate')}
              onClick={() => onRelocate(item)}
              iconOnly
              warn={isBroken}
            />
          )}

          <ActionButton
            icon={<Trash2 size={13} />}
            label={t('actionRemove')}
            onClick={() => onRemove(item)}
            iconOnly
            danger
          />
        </div>
      </div>
    </article>
  );
};

interface ActionButtonProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  iconOnly?: boolean;
  primary?: boolean;
  danger?: boolean;
  warn?: boolean;
}

const ActionButton: React.FC<ActionButtonProps> = ({
  icon,
  label,
  onClick,
  iconOnly,
  primary,
  danger,
  warn,
}) => {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
        iconOnly ? 'h-7 w-7 justify-center' : 'h-7 px-2'
      }`}
      style={{
        backgroundColor: warn ? 'var(--warn-bg)' : 'transparent',
        color: danger
          ? 'var(--danger)'
          : warn
            ? 'var(--warn-fg)'
            : primary
              ? 'var(--accent)'
              : 'var(--text-muted)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = danger
          ? 'var(--danger-bg)'
          : warn
            ? 'var(--warn-bg)'
            : 'var(--bg-hover)';
        if (!danger && !warn && !primary) {
          e.currentTarget.style.color = 'var(--text-primary)';
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = warn ? 'var(--warn-bg)' : 'transparent';
        if (!danger && !warn && !primary) {
          e.currentTarget.style.color = 'var(--text-muted)';
        }
      }}
    >
      {icon}
      {!iconOnly && <span>{label}</span>}
    </button>
  );
};
