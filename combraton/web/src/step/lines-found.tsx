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
  /** Of so many outputs of checks only the end is there. */
  readonly outputs: number;
}

// One sentence for each gap, so that nobody takes "nothing found" for more than it is.
const gapWords = ({ missed, running, edits, cut, outputs }: NotSearched): string =>
  [
    outputs === 0
      ? null
      : `Of ${outputs === 1 ? "1 long output of a check" : `${outputs} long outputs of checks`} only the end was searched.`,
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
  /** Why it is not whole, where somebody knows it. */
  readonly state?: "loading" | "failed" | "there";
  /** What the lines are of, when it is not a chat. */
  readonly of?: string;
  /** What was not looked at. */
  readonly gaps?: NotSearched | null;
}

const looking = "Looking for what went wrong.";
const unknown = "Not all lines could be loaded, so nobody knows yet whether something went wrong.";

/** The sentence about the lines that were found, or `null` when there is nothing to say. */
export function foundWords(found: Found): string | null {
  const { show, query, count, whole, state = "there", of = "this chat", gaps = null } = found;
  const where = whole ? "" : " in the part that is loaded";
  if (query === "") {
    if (show !== "problems" || count > 0) return null;
    if (state !== "there") return state === "loading" ? looking : unknown;
    return `Nothing went wrong in ${whole ? of : "the part that is loaded"}.`;
  }
  const words = `“${query}”${among[show]}`;
  const what = `${words}${where}`;
  const waiting = gaps?.waiting ?? 0;
  const left = waiting > 0 ? ` Still reading ${lines(waiting)}.` : "";
  const gap = gaps === null ? "" : gapWords(gaps);
  if (count > 0) return `${lines(count)} with ${what}.${left}${gap}`;
  // Not known yet is never "nothing".
  if (state === "loading") return `Looking for ${words}.${left}${gap}`;
  if (state === "failed") {
    return `Not all lines could be loaded. In the others ${words} does not stand.${left}${gap}`;
  }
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
