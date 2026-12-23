import { EXCEPTIONS, LEFT_OUT, RULES } from "./rules.ts";

/** True for a file in a folder that we do not carry. */
export const isLeftOut = (path: string) => LEFT_OUT.some((folder) => path.startsWith(folder));

// Characters that no text uses. Between them stands the number of a word that stays.
const OPEN = "\uE000";
const CLOSE = "\uE001";
const HELD = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");

/** `text` of the file at `path` with our name wherever T3's was, apart from the exceptions. */
export function renameText(path: string, text: string): string {
  const exceptions = EXCEPTIONS.filter((exception) => exception.path.test(path));
  if (exceptions.some(({ words }) => words === undefined)) return text;
  const held: string[] = [];
  let renamed = text;
  for (const { words } of exceptions) {
    if (!words) continue;
    renamed = renamed.replace(words, (word) => `${OPEN}${held.push(word) - 1}${CLOSE}`);
  }
  for (const { find, ours } of RULES) {
    // `replace` has one form for words and one for functions, so TypeScript wants to see which.
    renamed = typeof ours === "string" ? renamed.replace(find, ours) : renamed.replace(find, ours);
  }
  return renamed.replace(HELD, (_, index) => held[Number(index)] ?? "");
}

/** The path our tree uses for a file of T3. */
export const renamePath = (path: string): string => renameText(path, path);
