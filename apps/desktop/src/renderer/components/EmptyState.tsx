import React from 'react';
import { CheckCircle2, FolderPlus, Plus, SearchX } from 'lucide-react';
import { useI18n } from '../i18n/index.js';
import type { BuiltInView } from './Sidebar.js';

interface EmptyStateProps {
  totalItemCount: number;
  hasActiveFilters: boolean;
  activeView: BuiltInView;
  onAddFirst: () => void;
  onClearFilters: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  totalItemCount,
  hasActiveFilters,
  activeView,
  onAddFirst,
  onClearFilters,
}) => {
  const { t } = useI18n();

  // First-run 3-step onboarding card (only when entire index is empty)
  if (totalItemCount === 0 && !hasActiveFilters && activeView === 'all') {
    return (
      <div className="mx-auto my-8 max-w-xl">
        <div
          className="rounded-xl p-6"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <h2 className="m-0 text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('onboardTitle')}
          </h2>
          <p className="mt-1.5 mb-5 text-[13px]" style={{ color: 'var(--text-muted)' }}>
            {t('onboardSubtitle')}
          </p>

          <div
            className="divide-y rounded-lg"
            style={{
              border: '1px solid var(--border)',
              borderColor: 'var(--border)',
            }}
          >
            {[
              { title: t('onboardStep1Title'), desc: t('onboardStep1Desc') },
              { title: t('onboardStep2Title'), desc: t('onboardStep2Desc') },
              { title: t('onboardStep3Title'), desc: t('onboardStep3Desc') },
            ].map((step) => (
              <div
                key={step.title}
                className="px-4 py-3"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {step.title}
                </div>
                <div className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {step.desc}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onAddFirst}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <Plus size={15} />
              <span>{t('onboardCtaAdd')}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hasActiveFilters) {
    return (
      <div className="mx-auto my-14 flex max-w-sm flex-col items-center text-center">
        <SearchX size={28} style={{ color: 'var(--text-muted)' }} />
        <h3 className="mt-3 mb-1 text-[14px] font-semibold">{t('emptySearchTitle')}</h3>
        <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {t('emptySearchDesc')}
        </p>
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-4 rounded-md px-3 py-1.5 text-[12px] font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {t('clearFilters')}
        </button>
      </div>
    );
  }

  if (activeView === 'untagged') {
    return (
      <div className="mx-auto my-14 flex max-w-sm flex-col items-center text-center">
        <CheckCircle2 size={28} style={{ color: 'var(--accent)' }} />
        <h3 className="mt-3 mb-1 text-[14px] font-semibold">{t('emptyUntaggedTitle')}</h3>
        <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
          {t('emptyUntaggedDesc')}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto my-14 flex max-w-sm flex-col items-center text-center">
      <FolderPlus size={28} style={{ color: 'var(--text-muted)' }} />
      <h3 className="mt-3 mb-1 text-[14px] font-semibold">{t('emptyViewTitle')}</h3>
      <p className="m-0 text-[12px]" style={{ color: 'var(--text-muted)' }}>
        {t('emptyViewDesc')}
      </p>
    </div>
  );
};
