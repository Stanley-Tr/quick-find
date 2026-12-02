import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DeleteTagChildStrategy, TagNode } from '@quick-find/core';
import { AlertTriangle, X } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import { getBridge } from '../lib/bridge.js';
import { useFocusTrap } from '../lib/useFocusTrap.js';
import { SelectMenu } from './SelectMenu.js';

export type TagModalAction =
  | { kind: 'create'; parentId: string | null }
  | { kind: 'rename'; tag: TagNode }
  | { kind: 'move'; tag: TagNode }
  | { kind: 'delete'; tag: TagNode };

interface TagManageModalProps {
  action: TagModalAction;
  allTags: TagNode[];
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export const TagManageModal: React.FC<TagManageModalProps> = ({
  action,
  allTags,
  onClose,
  onCompleted,
}) => {
  const { t } = useI18n();
  const bridge = getBridge();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState(action.kind === 'rename' ? action.tag.name : '');
  const [parentId, setParentId] = useState<string>(
    action.kind === 'create'
      ? (action.parentId ?? '')
      : action.kind === 'move'
        ? (action.tag.parentId ?? '')
        : '',
  );
  const [deleteStrategy, setDeleteStrategy] = useState<DeleteTagChildStrategy>('promote');
  const [conflictName, setConflictName] = useState<string | null>(null);
  const [promoteConflict, setPromoteConflict] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useFocusTrap(dialogRef, true);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Compute direct child count for safe delete modal (E5)
  const childCount = useMemo(() => {
    if (action.kind !== 'delete') {
      return 0;
    }
    return allTags.filter((tag) => tag.parentId === action.tag.id).length;
  }, [action, allTags]);

  // Filter out self and all descendants from Move target list (E4)
  const validMoveParents = useMemo(() => {
    if (action.kind !== 'move') {
      return allTags;
    }
    const excluded = new Set<string>([action.tag.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const tag of allTags) {
        if (tag.parentId && excluded.has(tag.parentId) && !excluded.has(tag.id)) {
          excluded.add(tag.id);
          changed = true;
        }
      }
    }
    return allTags.filter((tag) => !excluded.has(tag.id));
  }, [action, allTags]);

  const executeSubmit = async (confirmMerge = false): Promise<void> => {
    setErrorMsg(null);
    setSubmitting(true);

    try {
      if (action.kind === 'create') {
        const res = await bridge.createTag({
          name,
          parentId: parentId ? parentId : null,
        });
        if (!res.ok) {
          setErrorMsg(res.error.message);
          return;
        }
        await onCompleted();
        onClose();
        return;
      }

      if (action.kind === 'rename') {
        const res = await bridge.renameTag({
          tagId: action.tag.id,
          newName: name,
          mergeIfExists: confirmMerge,
        });
        if (!res.ok) {
          if (res.error.code === 'TAG_DUPLICATE_NAME') {
            setConflictName(
              String(res.error.details?.conflictTagName ?? name.trim()),
            );
            return;
          }
          setErrorMsg(res.error.message);
          return;
        }
        await onCompleted();
        onClose();
        return;
      }

      if (action.kind === 'move') {
        const res = await bridge.moveTag({
          tagId: action.tag.id,
          newParentId: parentId ? parentId : null,
          mergeIfExists: confirmMerge,
        });
        if (!res.ok) {
          if (res.error.code === 'TAG_DUPLICATE_NAME') {
            setConflictName(
              String(res.error.details?.conflictTagName ?? action.tag.name),
            );
            return;
          }
          setErrorMsg(res.error.message);
          return;
        }
        await onCompleted();
        onClose();
        return;
      }

      if (action.kind === 'delete') {
        const res = await bridge.deleteTag({
          tagId: action.tag.id,
          ...(childCount > 0 ? { childStrategy: deleteStrategy } : {}),
          mergeOnPromoteConflict: confirmMerge,
        });
        if (!res.ok) {
          if (res.error.code === 'TAG_PROMOTE_CONFLICT') {
            setPromoteConflict(true);
            return;
          }
          setErrorMsg(res.error.message);
          return;
        }
        await onCompleted();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const titleMap: Record<TagModalAction['kind'], string> = {
    create: t('newTag'),
    rename: t('renameTag'),
    move: t('moveTag'),
    delete: t('deleteTag'),
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-manage-modal-title"
        className="w-full max-w-[440px] overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <h2 id="tag-manage-modal-title" className="m-0 text-[15px] font-semibold">
            {titleMap[action.kind]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="qf-icon-btn flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSubmit(false);
          }}
        >
          <div className="space-y-4 px-5 py-4">
            {errorMsg && (
              <div
                className="rounded-lg px-3 py-2 text-[12px]"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger)' }}
              >
                {errorMsg}
              </div>
            )}

            {(action.kind === 'create' || action.kind === 'rename') && (
              <div>
                <label className="mb-1.5 block text-[12px] font-medium">
                  {t('tagNameLabel')}
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setConflictName(null);
                  }}
                  placeholder={t('tagNamePlaceholder')}
                  className="w-full rounded-lg px-3 py-2 text-[13px]"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            {(action.kind === 'create' || action.kind === 'move') && (
              <div>
                <label className="mb-1.5 block text-[12px] font-medium">
                  {t('tagParentLabel')}
                </label>
                <SelectMenu
                  value={parentId}
                  ariaLabel={t('tagParentLabel')}
                  fullWidth
                  options={[
                    { value: '', label: t('topLevelParent') },
                    ...validMoveParents.map((tag) => ({
                      value: tag.id,
                      label: tag.fullPath,
                    })),
                  ]}
                  onChange={(nextParentId) => {
                    setParentId(nextParentId);
                    setConflictName(null);
                  }}
                />
              </div>
            )}

            {action.kind === 'delete' && childCount === 0 && (
              <p className="m-0 text-[13px]" style={{ color: 'var(--text-primary)' }}>
                {t('tagDeleteConfirmLeaf', { name: action.tag.fullPath })}
              </p>
            )}

            {action.kind === 'delete' && childCount > 0 && (
              <div className="space-y-3">
                <div
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-medium"
                  style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }}
                >
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{t('tagDeleteHasChildrenTitle', { count: childCount })}</span>
                </div>

                <div className="space-y-2">
                  {(
                    [
                      {
                        value: 'promote' as const,
                        title: t('tagDeletePromote'),
                        desc: t('tagDeletePromoteDesc'),
                      },
                      {
                        value: 'cascade' as const,
                        title: t('tagDeleteCascade'),
                        desc: t('tagDeleteCascadeDesc'),
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.value}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg p-3"
                      style={{
                        border: `1px solid ${
                          deleteStrategy === opt.value
                            ? 'var(--accent)'
                            : 'var(--border-strong)'
                        }`,
                        backgroundColor:
                          deleteStrategy === opt.value
                            ? 'var(--nav-active-bg)'
                            : 'transparent',
                      }}
                    >
                      <input
                        type="radio"
                        name="deleteStrategy"
                        checked={deleteStrategy === opt.value}
                        onChange={() => {
                          setDeleteStrategy(opt.value);
                          setPromoteConflict(false);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="text-[13px] font-medium">{opt.title}</div>
                        <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* E3 conflict merge prompt (WCAG AA/AAA high-contrast button across all 4 themes) */}
            {conflictName && (
              <div
                className="space-y-2.5 rounded-lg p-3 text-[12px]"
                style={{
                  backgroundColor: 'var(--warn-bg)',
                  color: 'var(--warn-fg)',
                  border: '1px solid var(--warn-border)',
                }}
              >
                <div>
                  {action.kind === 'rename'
                    ? t('tagRenameConflictPrompt', { name: conflictName })
                    : t('tagMoveConflictPrompt', { name: conflictName })}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void executeSubmit(true)}
                  className="rounded-md px-3 py-1.5 text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--warn-fg)',
                    color: 'var(--bg-card)',
                  }}
                >
                  {t('tagMergeConfirm')}
                </button>
              </div>
            )}

            {promoteConflict && (
              <div
                className="space-y-2.5 rounded-lg p-3 text-[12px]"
                style={{
                  backgroundColor: 'var(--warn-bg)',
                  color: 'var(--warn-fg)',
                  border: '1px solid var(--warn-border)',
                }}
              >
                <div>{t('tagPromoteConflictPrompt')}</div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void executeSubmit(true)}
                  className="rounded-md px-3 py-1.5 text-[12px] font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--warn-fg)',
                    color: 'var(--bg-card)',
                  }}
                >
                  {t('tagMergeConfirm')}
                </button>
              </div>
            )}
          </div>

          <div
            className="flex items-center justify-end gap-2 px-5 py-3"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-[12px] font-medium cursor-pointer"
              style={{
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg px-4 py-1.5 text-[12px] font-medium cursor-pointer"
              style={{
                backgroundColor:
                  action.kind === 'delete' ? 'var(--danger)' : 'var(--accent)',
                color: '#FFFFFF',
              }}
            >
              {action.kind === 'delete' ? t('deleteTag') : t('confirm')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
