// The end of what a command printed, for a page: as a terminal shows it, without keys, and short.
import { hidden, keysHidden } from "@combraton/drawing";
import type { LastLines } from "@combraton/drawing/views";
import {
  normalizeTerminalOutput,
  terminalOutputPlainText,
} from "@combraton-base/shared/terminalOutput";

const MOST_LINES = 200;
const MOST_BYTES = 64 * 1024;
/**
 * So many letters are read, and twice the lines: a key of many lines that began before the cut is seen
 * as one, and to read much more each second would keep the server from its other work.
 */
const MOST_READ = 80 * 1024;
/** So many letters of a word that is not over yet are shown. They tell nothing of a key. */
const MOST_OF_A_WORD = 7;

const isSpace = (text: string, at: number) => /\s/.test(text.charAt(at));

// A text whose beginning is lost can begin in the middle of a key, so that line or word goes.
function fromWholeWord(text: string): string {
  const line = text.indexOf("\n") + 1;
  if (line > 0 && line < text.length) return text.slice(line);
  const space = text.search(/\s/);
  return space === -1 ? "…" : text.slice(space + 1);
}

// The last word may be the first half of a key. What has no letter and no digit is none.
function withoutHalfWord(text: string): string {
  let begins = text.length;
  while (begins > 0 && !isSpace(text, begins - 1)) begins -= 1;
  const word = text.slice(begins);
  const isShown = word.length <= MOST_OF_A_WORD || !/[\p{L}\p{N}]/u.test(word);
  return isShown ? text : `${text.slice(0, begins)}…`;
}

/** What can end a value with spaces: a password in quotes, also in JSON inside a string, or in a tag. */
const ENDS = ['"', "'", "`", '\\"', "</"];
/** So far back is looked for its beginning: this line and the two before it. A longer one is no password. */
const MOST_OF_A_VALUE = 2000;

// A named value with spaces is known only by its end. So each end is put behind the text, and when that
// makes the last value a secret one, it goes now and not first when its end has come.
function withoutOpenValue(text: string): string {
  const tail = onlyLines(`${text} `, 3).slice(-MOST_OF_A_VALUE).slice(0, -1);
  for (const end of ENDS) {
    const closed = keysHidden(tail + end);
    const safe = closed.endsWith(end) ? closed.slice(0, -end.length) : closed;
    if (safe.endsWith(hidden)) return text.slice(0, text.length - tail.length) + safe;
  }
  return text;
}

// Most programs clear the line before they write over it, or write as much as was there. For the others
// it is cleared here, or half of a key could stay behind the new words.
const asTerminal = (text: string) => {
  const cleared = text.replace(/\r(?=[^\r\n])/g, "\r\u001b[K");
  return terminalOutputPlainText(normalizeTerminalOutput(cleared, Number.MAX_SAFE_INTEGER).text);
};

/** The last lines alone. A line break at the end begins no line of its own. */
function onlyLines(text: string, most: number): string {
  let from = text.endsWith("\n") ? text.length - 1 : text.length;
  for (let count = 0; count < most; count += 1) {
    // `lastIndexOf` takes a place before the text for its first letter.
    from = from === 0 ? -1 : text.lastIndexOf("\n", from - 1);
    if (from === -1) return text;
  }
  return text.slice(from + 1);
}

/** The last bytes alone, from the first whole letter on. */
function onlyBytes(text: string): string {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= MOST_BYTES) return text;
  let from = bytes.length - MOST_BYTES;
  // In UTF-8 every byte of a letter but the first one begins with the bits 10.
  while (((bytes[from] ?? 0) & 0xc0) === 0x80) from += 1;
  return new TextDecoder().decode(bytes.subarray(from));
}

/**
 * The last 200 lines or 64 KB. Keys are taken out before the cut, or half of one could be left.
 * `isCut` says that the beginning of `text` is lost, `goesOn` that its last word may not be over.
 */
export function lastLines({
  text,
  isCut,
  goesOn,
}: {
  readonly text: string;
  readonly isCut: boolean;
  readonly goesOn: boolean;
}): LastLines {
  const read = onlyLines(text.slice(-MOST_READ), 2 * MOST_LINES);
  const isTorn = isCut || read.length < text.length;
  const shown = asTerminal(isTorn ? fromWholeWord(read) : read);
  const isOver = !goesOn || isSpace(text, text.length - 1);
  const known = isOver ? shown : withoutHalfWord(shown);
  const safe = keysHidden(goesOn ? withoutOpenValue(known) : known);
  const last = onlyBytes(onlyLines(safe, MOST_LINES));
  return { text: last, isCut: isTorn || last.length < safe.length };
}
