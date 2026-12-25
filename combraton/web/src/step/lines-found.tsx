import type { ChatShow } from "../host.ts";

const lines = (count: number) => (count === 1 ? "1 line" : `${count} lines`);

const among: Readonly<Record<ChatShow, string>> = {
  everything: "",
  problems: " among the problems",
  messages: " among the messages",
};

/** What a search did not look at. */
export interface NotSearched {
  /** So many lines are still to be read, because only a part of them is in the chat. */
  readonly waiting: number;
  /** So many lines could not be read to their end. */
  readonly missed: number;
  /** Something still runs, and what it has printed is not in the chat yet. */
  readonly running: boolean;
  /** There are edits. Their text is not in the chat. */
  readonly edits: boolean;
  /** A text was so long that only its beginning came. */
  readonly cut: boolean;
}

// One sentence for each gap, so that nobody takes "nothing found" for more than it is.
const gapWords = ({ missed, running, edits, cut }: NotSearched): string =>
  [
    missed === 0 ? null : `${lines(missed)} could not be read to the end.`,
    running ? "What still runs was not searched." : null,
    edits ? "The text of edits was not searched." : null,
    cut ? "Of a very long text only the beginning was searched." : null,
  ]
    .filter((sentence) => sentence !== null)
    .map((sentence) => ` ${sentence}`)
    .join("");

/** What there is to say about the lines of a chat that are shown. */
interface Found {
  readonly show: ChatShow;
  /** What the person searches for. Empty when they do not. */
  readonly query: string;
  readonly count: number;
  /** All of the chat is loaded, so "nothing" is said about all of it. */
  readonly whole: boolean;
  /** What the lines are of, when it is not a chat. */
  readonly of?: string;
  /** What was not looked at. */
  readonly gaps?: NotSearched | null;
}

/** The sentence about the lines that were found, or `null` when there is nothing to say. */
export function foundWords(found: Found): string | null {
  const { show, query, count, whole, of = "this chat", gaps = null } = found;
  const where = whole ? "" : " in the part that is loaded";
  if (query === "") {
    if (show !== "problems" || count > 0) return null;
    return `Nothing went wrong in ${whole ? of : "the part that is loaded"}.`;
  }
  const what = `"${query}"${among[show]}${where}`;
  const waiting = gaps?.waiting ?? 0;
  const left = waiting > 0 ? ` Still reading ${lines(waiting)}.` : "";
  const gap = gaps === null ? "" : gapWords(gaps);
  if (count > 0) return `${lines(count)} with ${what}.${left}${gap}`;
  return waiting > 0 ? `Looking for ${what}.${left}${gap}` : `Nothing found for ${what}.${gap}`;
}

/** Says above the lines of a chat how many there are of those that the person asked for. */
export function LinesFound(found: Found) {
  return (
    <p
      role="status"
      className="shrink-0 px-4 pt-2 text-xs wrap-anywhere text-muted-foreground empty:hidden"
    >
      {foundWords(found)}
    </p>
  );
}
