import en from "@/lib/i18n/en";
import zhHant from "@/lib/i18n/zh-Hant";

export const LOCALE_COOKIE = "openclaw-locale";
export const DEFAULT_LOCALE = "en";
export const SUPPORTED_LOCALES = ["en", "zh-Hant"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];
export type TranslationKey = keyof typeof en;
export type Dictionary = Record<string, string>;
export type TranslateVars = Record<string, string | number | null | undefined>;
export type Translator = (key: TranslationKey | string, vars?: TranslateVars) => string;

const dictionaries: Record<Locale, Dictionary> = {
  en,
  "zh-Hant": zhHant,
};

export function normalizeLocale(value: string | null | undefined): Locale {
  if (value === "zh-Hant" || value === "zh-TW" || value === "zh-HK") {
    return "zh-Hant";
  }
  return "en";
}

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
}

function interpolate(template: string, vars?: TranslateVars) {
  if (!vars) {
    return template;
  }

  return Object.entries(vars).reduce((result, [key, value]) => result.replaceAll(`{{${key}}}`, String(value ?? "")), template);
}

export function createTranslator(locale: Locale): Translator {
  const dictionary = getDictionary(locale);
  const fallback = getDictionary(DEFAULT_LOCALE);

  return (key, vars) => {
    const template = dictionary[key] ?? fallback[key] ?? key;
    return interpolate(template, vars);
  };
}

export function localeToHtmlLang(locale: Locale) {
  return locale === "zh-Hant" ? "zh-Hant" : "en";
}
