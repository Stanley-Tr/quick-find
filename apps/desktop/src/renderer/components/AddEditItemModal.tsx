import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ItemRecord, ItemType, TagNode } from '@quick-find/core';
import { Check, FileText, FolderOpen, Globe, Info, Plus, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import { getBridge } from '../lib/bridge.js';
import { useFocusTrap } from '../lib/useFocusTrap.js';
import { SelectMenu } from './SelectMenu.js';

interface AddEditItemModalProps {
  mode: 'add' | 'edit';
  initialItem?: ItemRecord | null;
  initialFilePath?: string | null;
  duplicateLoaded?: boolean;
  allTags: TagNode[];
  onClose: () => void;
  onSaved: (item: ItemRecord) => void;
  onTagsChanged: () => Promise<void>;
}

export const AddEditItemModal: React.FC<AddEditItemModalProps> = ({
  mode,
  initialItem,
  initialFilePath,
  duplicateLoaded = false,
  allTags,
  onClose,
  onSaved,
  onTagsChanged,
}) => {
  const { t } = useI18n();
  const bridge = getBridge();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [editingItem, setEditingItem] = useState<ItemRecord | null>(
    mode === 'edit' ? (initialItem ?? null) : null,
  );
  const [showDuplicateBanner, setShowDuplicateBanner] = useState(duplicateLoaded);
  const [type, setType] = useState<ItemType>(initialItem?.type ?? 'file');
  const [target, setTarget] = useState<string>(
    initialItem?.target ?? initialFilePath ?? '',
  );
  const [title, setTitle] = useState<string>(initialItem?.title ?? '');
  const [description, setDescription] = useState<string>(initialItem?.description ?? '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    initialItem?.tags.map((tag) => tag.id) ?? [],
  );
  const [tagSearch, setTagSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Explicit inline "New Tag" sub-form (E6: never implicit)
  const [creatingTag, setCreatingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagParentId, setNewTagParentId] = useState<string>('');
  const [newTagError, setNewTagError] = useState<string | null>(null);

  useFocusTrap(dialogRef, true);

  const isDirty = useMemo(() => {
    const baseTarget = editingItem?.target ?? initialFilePath ?? '';
    const baseTitle = editingItem?.title ?? '';
    const baseDesc = editingItem?.description ?? '';
    const baseTags = (editingItem?.tags.map((tag) => tag.id) ?? []).slice().sort().join(',');
    const currentTags = selectedTagIds.slice().sort().join(',');
    return (
      target !== baseTarget ||
      title !== baseTitle ||
      description !== baseDesc ||
      currentTags !== baseTags
    );
  }, [editingItem, initialFilePath, target, title, description, selectedTagIds]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) {
      return allTags;
    }
    return allTags.filter(
      (tag) =>
        tag.name.toLowerCase().includes(q) || tag.fullPath.toLowerCase().includes(q),
    );
  }, [allTags, tagSearch]);

  const toggleTagId = (tagId: string): void => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const handlePickFile = async (): Promise<void> => {
    const res = await bridge.pickFiles(false);
    if (res.ok && res.data.length > 0 && res.data[0]) {
      setTarget(res.data[0]);
      setErrorMsg(null);
    }
  };

  const handleCreateTagExplicitly = async (): Promise<void> => {
    setNewTagError(null);
    const trimmed = newTagName.trim();
    if (!trimmed) {
      return;
    }
    const res = await bridge.createTag({
      name: trimmed,
      parentId: newTagParentId ? newTagParentId : null,
    });
    if (!res.ok) {
      setNewTagError(res.error.message);
      return;
    }
    await onTagsChanged();
    setSelectedTagIds((prev) => (prev.includes(res.data.id) ? prev : [...prev, res.data.id]));
    setNewTagName('');
    setNewTagParentId('');
    setCreatingTag(false);
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);

    try {
      if (editingItem) {
        const res = await bridge.updateItem({
          id: editingItem.id,
          title,
          description,
          tagIds: selectedTagIds,
        });
        if (!res.ok) {
          setErrorMsg(res.error.message);
          return;
        }
        onSaved(res.data);
        return;
      }

      const addRes = await bridge.addItem({
        type,
        target,
        title,
        description,
        tagIds: selectedTagIds,
      });

      if (!addRes.ok) {
        setErrorMsg(addRes.error.message);
        return;
      }

      // A2: if path/URL already existed, switch modal seamlessly into editing existing record
      if (addRes.data.alreadyExisted) {
        const existing = addRes.data.item;
        setEditingItem(existing);
        setType(existing.type);
        setTarget(existing.target);
        setTitle(existing.title);
        setDescription(existing.description);
        setSelectedTagIds(existing.tags.map((tag) => tag.id));
        setShowDuplicateBanner(true);
        return;
      }

      onSaved(addRes.data.item);
    } finally {
      setSaving(false);
    }
  };

  const isEditMode = editingItem !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isDirty) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-edit-modal-title"
        className="flex max-h-[88vh] w-full max-w-[560px] flex-col overflow-hidden rounded-xl"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-3.5"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <h2 id="add-edit-modal-title" className="m-0 text-[15px] font-semibold">
            {isEditMode ? t('editModalTitle') : t('addModalTitle')}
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

        {/* Form body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {showDuplicateBanner && (
              <div
                className="flex items-start gap-2 rounded-lg px-3 py-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--nav-active-bg)',
                  color: 'var(--nav-active-fg)',
                }}
              >
                <Info size={14} className="mt-0.5 shrink-0" />
                <span>{t('duplicateNotice')}</span>
              </div>
            )}

            {errorMsg && (
              <div
                className="rounded-lg px-3 py-2 text-[12px]"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger)' }}
              >
                {errorMsg}
              </div>
            )}

            {/* Type switcher (only when adding new item) */}
            {!isEditMode && (
              <div
                className="inline-flex rounded-lg p-0.5"
                style={{
                  backgroundColor: 'var(--bg-path)',
                  border: '1px solid var(--border)',
                }}
              >
                {(['file', 'url'] as const).map((option) => {
                  const active = type === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        setType(option);
                        setErrorMsg(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                        boxShadow: active ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      {option === 'file' ? <FileText size={13} /> : <Globe size={13} />}
                      <span>{option === 'file' ? t('typeFile') : t('typeUrl')}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Target input */}
            <div>
              <label className="mb-1.5 block text-[12px] font-medium">
                {type === 'file' ? t('fieldTargetFile') : t('fieldTargetUrl')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={target}
                  disabled={isEditMode}
                  required
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder={
                    type === 'file'
                      ? t('targetFilePlaceholder')
                      : t('targetUrlPlaceholder')
                  }
                  className="font-mono-path min-w-0 flex-1 rounded-lg px-3 py-2 text-[12px] disabled:opacity-70"
                  style={{
                    backgroundColor: isEditMode ? 'var(--bg-path)' : 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                {!isEditMode && type === 'file' && (
                  <button
                    type="button"
                    onClick={handlePickFile}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-path)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <FolderOpen size={14} />
                    <span>{t('pickFileBtn')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Title */}
            <div>
              <label className="mb-1.5 block text-[12px] font-medium">
                {t('fieldTitle')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('titlePlaceholder')}
                className="w-full rounded-lg px-3 py-2 text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Full description */}
            <div>
              <label className="mb-1.5 block text-[12px] font-medium">
                {t('fieldDescription')}
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('descriptionPlaceholder')}
                className="w-full resize-y rounded-lg px-3 py-2 text-[13px] leading-[1.6]"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Governed Tag Tree Picker (E6: search & check existing tags only) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-[12px] font-medium">{t('fieldTags')}</label>
                <button
                  type="button"
                  onClick={() => setCreatingTag((v) => !v)}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[12px] font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Plus size={12} />
                  <span>{t('createNewTagInline')}</span>
                </button>
              </div>

              {creatingTag && (
                <div
                  className="mb-2.5 space-y-2 rounded-lg p-3"
                  style={{
                    backgroundColor: 'var(--bg-path)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTagName}
                      onChange={(e) => setNewTagName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleCreateTagExplicitly();
                        }
                      }}
                      placeholder={t('tagNamePlaceholder')}
                      className="min-w-0 flex-1 rounded-md px-2.5 py-1.5 text-[12px]"
                      style={{
                        backgroundColor: 'var(--bg-input)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <SelectMenu
                      value={newTagParentId}
                      ariaLabel={t('tagParentLabel')}
                      compact
                      className="max-w-[180px]"
                      options={[
                        { value: '', label: t('topLevelParent') },
                        ...allTags.map((tag) => ({ value: tag.id, label: tag.fullPath })),
                      ]}
                      onChange={setNewTagParentId}
                    />
                    <button
                      type="button"
                      onClick={handleCreateTagExplicitly}
                      className="rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      {t('create')}
                    </button>
                  </div>
                  {newTagError && (
                    <div className="text-[12px]" style={{ color: 'var(--danger)' }}>
                      {newTagError}
                    </div>
                  )}
                </div>
              )}

              <div
                className="overflow-hidden rounded-lg"
                style={{ border: '1px solid var(--border-strong)' }}
              >
                <div
                  className="qf-search-wrap flex items-center gap-2 px-2.5 py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <Search size={13} style={{ color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={tagSearch}
                    onChange={(e) => setTagSearch(e.target.value)}
                    placeholder={t('filterTagsPlaceholder')}
                    className="w-full border-0 bg-transparent text-[12px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>

                <div
                  className="max-h-36 overflow-y-auto p-1.5"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  {filteredTags.length === 0 ? (
                    <div
                      className="px-2 py-3 text-center text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {t('tagAutocompleteEmpty')}
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {filteredTags.map((tag) => {
                        const checked = selectedTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleTagId(tag.id)}
                            className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12px] transition-colors cursor-pointer"
                            style={{
                              backgroundColor: checked
                                ? 'var(--nav-active-bg)'
                                : 'transparent',
                              color: checked
                                ? 'var(--nav-active-fg)'
                                : 'var(--text-primary)',
                            }}
                          >
                            <span
                              className="flex h-4 w-4 shrink-0 items-center justify-center rounded"
                              style={{
                                backgroundColor: checked
                                  ? 'var(--accent)'
                                  : 'transparent',
                                border: `1px solid ${
                                  checked ? 'var(--accent)' : 'var(--border-strong)'
                                }`,
                                color: 'var(--accent-fg)',
                              }}
                            >
                              {checked && <Check size={11} />}
                            </span>
                            <span className="truncate">{tag.fullPath}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {selectedTagIds.length === 0 && (
                <div className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {t('noTagsSelected')}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div
            className="flex items-center justify-end gap-2 px-5 py-3"
            style={{ borderTop: '1px solid var(--border)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-[12px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'transparent',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg px-4 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
