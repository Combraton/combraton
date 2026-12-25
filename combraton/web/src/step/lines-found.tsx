import type { ChatShow } from "../host.ts";

const lines = (count: number) => (count === 1 ? "1 line" : `${count} lines`);

const commands = (count: number) => (count === 1 ? "a command" : `${count} commands`);

const among: Readonly<Record<ChatShow, string>> = {
  everything: "",
  problems: " among the problems",
  messages: " among the messages",
};

/** What there is to say about the lines of a chat that are shown. */
export interface Found {
  readonly show: ChatShow;
  /** What the person searches for. Empty when they do not. */
  readonly query: string;
  readonly count: number;
  /** All of the chat is loaded, so "nothing" is said about all of it. */
  readonly whole: boolean;
  /** So many commands are still to be read, because their output is not in the chat. */
  readonly waiting?: number;
  /** What so many commands printed could not be read. */
  readonly missed?: number;
}

/** The sentence about the lines that were found, or `null` when there is nothing to say. */
export function foundWords({
  show,
  query,
  count,
  whole,
  waiting = 0,
  missed = 0,
}: Found): string | null {
  const where = whole ? "" : " in the part that is loaded";
  if (query === "") {
    if (show !== "problems" || count > 0) return null;
    return `Nothing went wrong in ${whole ? "this chat" : "the part that is loaded"}.`;
  }
  const what = `"${query}"${among[show]}${where}`;
  const left = waiting > 0 ? ` Still reading what ${commands(waiting)} printed.` : "";
  const gap = missed > 0 ? ` What ${commands(missed)} printed could not be read.` : "";
  if (count > 0) return `${lines(count)} with ${what}.${left}${gap}`;
  return waiting > 0 ? `Looking for ${what}.${left}` : `Nothing found for ${what}.${gap}`;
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
