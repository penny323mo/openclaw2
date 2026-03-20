import en from './i18n/en.json';
import zhTW from './i18n/zh-TW.json';

export const LANGUAGES = ['en', 'zh-TW'] as const;

export type Language = (typeof LANGUAGES)[number];
export type Translator = (key: string, values?: Record<string, string | number>) => string;

const DICTIONARIES: Record<Language, Record<string, unknown>> = {
  en,
  'zh-TW': zhTW,
};

export function createTranslator(language: Language): Translator {
  const dictionary = DICTIONARIES[language] ?? DICTIONARIES.en;

  return (key, values = {}) => {
    const raw = lookup(dictionary, key) ?? lookup(DICTIONARIES.en, key) ?? key;
    return Object.entries(values).reduce(
      (message, [name, value]) => message.replaceAll(`{{${name}}}`, String(value)),
      raw,
    );
  };
}

function lookup(dictionary: Record<string, unknown>, key: string) {
  const value = key.split('.').reduce<unknown>((current, segment) => {
    if (current && typeof current === 'object' && segment in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[segment];
    }

    return null;
  }, dictionary);

  return typeof value === 'string' ? value : null;
}
