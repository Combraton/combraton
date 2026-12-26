import { cleanerOf } from "@combraton/drawing";

/**
 * Writes a text that goes out of the app. `write` puts each text it takes through `clean`: whole,
 * before it cuts a part off, which could leave half a key, and alone, so that one that hides
 * everything before it hides nothing of another. `home` is the person's home folder.
 */
export function safeText(
  home: string | null,
  write: (clean: (text: string) => string) => string,
): string {
  const texts: string[] = [];
  // The first time it only shows its texts, because each can give away a name that stands in another.
  write((text) => {
    texts.push(text);
    return text;
  });
  return write(cleanerOf(texts, home));
}
