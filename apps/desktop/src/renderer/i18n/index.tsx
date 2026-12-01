import React, { createContext, useContext, useMemo } from 'react';
import type { LocaleId } from '../../shared/types.js';
import { en } from './en.js';
import { zhCN, type MessageKey } from './zh-CN.js';

const DICTIONARIES: Record<LocaleId, Record<MessageKey, string>> = {
  'zh-CN': zhCN,
  en,
};

export function translate(
  locale: LocaleId,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? zhCN;
  let template = dict[key] ?? zhCN[key] ?? key;
  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      template = template.replaceAll(`{${paramKey}}`, String(paramValue));
    }
  }
  return template;
}

interface I18nContextValue {
  locale: LocaleId;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh-CN',
  t: (key, params) => translate('zh-CN', key, params),
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: LocaleId;
  children: React.ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, params) => translate(locale, key, params),
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export type { MessageKey };
