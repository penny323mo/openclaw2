import { cookies } from "next/headers";
import { createTranslator, DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n";

export async function getCurrentLocale() {
  const cookieStore = await cookies();
  return normalizeLocale(cookieStore.get(LOCALE_COOKIE)?.value ?? DEFAULT_LOCALE);
}

export async function getServerTranslator() {
  return createTranslator(await getCurrentLocale());
}
