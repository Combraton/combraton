import { initializeGT } from "gt-react";

import { LANGUAGE_OF_CODE, loadEnglishWords } from "../combraton/englishWords";
import { loadOptionalChunk } from "../lib/chunkReloadGuard";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "./locales";

// English is the source text, apart from our words for a few sentences.
async function loadTranslations(locale: string): Promise<unknown> {
  if (locale === DEFAULT_LOCALE) return loadEnglishWords();
  const module: { default: unknown } = await loadOptionalChunk(
    () => import(`./translations/${locale}.json`),
  );
  return module.default;
}

initializeGT({
  defaultLocale: LANGUAGE_OF_CODE,
  locales: [...SUPPORTED_LOCALES],
  loadTranslations,
});
