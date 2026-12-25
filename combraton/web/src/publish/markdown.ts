// Words from outside in a text that a service reads as Markdown. None of them may become a heading, a
// link, a picture, a call to somebody or an order to close an issue there.
import { hidden } from "../step/secrets-values.ts";

/** A text as it stands, in the type for code. */
export function asCode(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
  const fence = "`".repeat(longest + 1);
  const room = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${room}${text}${room}${fence}`;
}

const special = /[@#<>[\]\\`*_|~&$]|:\/\/|^\W*www\.|\bGH-\d/i;
const isPlain = (word: string) =>
  !special.test(word) || new RegExp(`^${hidden.replace(/[[\]]/g, "\\$&")}[.,;!?"')]*$`).test(word);

/** A line whose words are only words. One with a sign that Markdown or the service reads is code. */
export const asWords = (line: string): string =>
  line
    .split(" ")
    .map((word) => (isPlain(word) ? word : asCode(word)))
    .join(" ")
    // What begins a list, a heading or a line across the page is a sign only at the start.
    .replace(/^(\s*)([-+=]|\d+[.)])/, (_all, space: string, sign: string) =>
      sign.length === 1 ? `${space}\\${sign}` : `${space}${sign.slice(0, -1)}\\${sign.slice(-1)}`,
    );
