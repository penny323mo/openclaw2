"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTranslator,
  DEFAULT_LOCALE,
  type Locale,
  LOCALE_COOKIE,
  normalizeLocale,
  type TranslationKey,
  type TranslateVars,
} from "@/lib/i18n";

type LanguageContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey | string, vars?: TranslateVars) => string;
  pending: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [optimisticLocale, setOptimisticLocale] = useState<Locale | null>(null);
  const [pending, startTransition] = useTransition();
  const locale = pending ? optimisticLocale ?? initialLocale : initialLocale;
  const t = createTranslator(locale);

  useEffect(() => {
    window.localStorage.setItem(LOCALE_COOKIE, locale);
    document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = locale;
  }, [locale]);

  function setLocale(nextLocale: Locale) {
    const normalized = normalizeLocale(nextLocale);
    window.localStorage.setItem(LOCALE_COOKIE, normalized);
    document.cookie = `${LOCALE_COOKIE}=${normalized}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = normalized;
    setOptimisticLocale(normalized);
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t, pending }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("Language context is missing");
  }
  return context;
}

export function useLocaleValue(value: string | null | undefined) {
  return normalizeLocale(value ?? DEFAULT_LOCALE);
}
