import { IBM_Plex_Mono, IBM_Plex_Sans, Orbitron } from "next/font/google";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { getCurrentLocale } from "@/lib/i18n/server";
import { createTranslator, localeToHtmlLang } from "@/lib/i18n";
import "./globals.css";

const bodyFont = IBM_Plex_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const displayFont = Orbitron({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const monoFont = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export async function generateMetadata() {
  const locale = await getCurrentLocale();
  const t = createTranslator(locale);

  return {
    title: t("app.title"),
    description: t("app.description"),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getCurrentLocale();

  return (
    <html lang={localeToHtmlLang(locale)}>
      <body className={`${bodyFont.variable} ${displayFont.variable} ${monoFont.variable}`}>
        <LanguageProvider initialLocale={locale}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
