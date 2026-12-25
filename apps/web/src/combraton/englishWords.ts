// The app's sentences where ours say it in another word: a "chat" and not a "thread". Those that count
// stand there too, because the browser counts in its own language in a sentence that is not in the
// list. The list is made by `combraton/scripts/check-words.ts`.
import { loadOptionalChunk } from "../lib/chunkReloadGuard";

/**
 * What the library is told that the sentences in the code are written in. It looks up nothing in that
 * language, so English has to be another one. Nobody speaks this one: the code is kept for private use.
 */
export const LANGUAGE_OF_CODE = "qaa";

/** Our words for English. Without them the sentences stay as they are in the code. */
export async function loadEnglishWords(): Promise<unknown> {
  try {
    return (await loadOptionalChunk(() => import("./englishWords.json"))).default;
  } catch (error) {
    console.warn("Could not load our words", error);
    return {};
  }
}
