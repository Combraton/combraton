import { byItself, howOften, inFolder } from "./permission-words.ts";
import { oneLine } from "./signs.ts";
import type { NoteView, Receipt } from "./views/receipt.ts";
import { agentNames, listed } from "./words.ts";

// Every text from outside stands on one line behind a "- " or two spaces, so that none of it can
// look like a heading of the receipt, or like a line under another one.
const part = (title: string, lines: readonly string[], empty: string) =>
  `${title}\n${lines.length === 0 ? empty : lines.map((line) => `- ${line}`).join("\n")}`;

const indented = (text: string) =>
  text
    .split(/\r\n|[\r\n\u000B\u000C\u0085\u2028\u2029]/u)
    .map((line) => `  ${oneLine(line)}`)
    .join("\n");

const noteKinds = { decision: "Decided", finding: "Found out", rejected: "Turned down" };

function noteLine({ kind, text, by, confirmed, quote }: NoteView): string {
  const said = `${noteKinds[kind]}: ${oneLine(text)}`;
  if (by === "person") return said;
  const agent = by === "unknown" ? "another agent" : agentNames[by];
  if (confirmed) return `${said} (by ${agent})`;
  if (quote !== undefined) return `${said} (by ${agent}. You said: “${oneLine(quote)}”)`;
  return `${said} (by ${agent}, not confirmed)`;
}

const mostFiles = 10;
function fileLines(files: readonly string[]): readonly string[] {
  const more = files.length > mostFiles ? [`and ${files.length - mostFiles} more`] : [];
  // A line for each file: a name may hold a comma, and must not read as two.
  const lines = [...files.slice(0, mostFiles).map(oneLine), ...more];
  return [["Changed files:", ...lines].join("\n  ")];
}

/**
 * What it cost, as one sentence. What the app does not know is never shown as nothing or as zero, nor as
 * the fault of the agent: some of them say it, and it does not reach a run.
 */
export function costLine({ cost, costMissingFor }: Pick<Receipt, "cost" | "costMissingFor">) {
  if (cost === null) {
    return costMissingFor.length === 0
      ? "No agent finished a step here, so there is no cost."
      : "The app does not know what the agents cost.";
  }
  const missing = listed(costMissingFor.map((agent) => agentNames[agent]));
  const without = missing === "" ? "" : `, without ${missing}, whose cost the app does not know`;
  return `${cost > 0 && cost < 0.01 ? "Less than $0.01" : `$${cost.toFixed(2)}`}${without}.`;
}

/** How long it took, to the minute, as one sentence. */
export function timeLine(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return "It took less than a minute.";
  if (minutes < 60) return `It took ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  return `It took ${Math.floor(minutes / 60)} h ${minutes % 60} min.`;
}

/** "You dropped 2 notes." for the notes that a receipt leaves out, and `null` when there are none. */
export function droppedLine({ notesDropped = 0 }: Pick<Receipt, "notesDropped">): string | null {
  if (notesDropped === 0) return null;
  return `You dropped ${notesDropped === 1 ? "1 note" : `${notesDropped} notes`}.`;
}

/** For a run that changed nothing where the app can see it. An agent may have made a file elsewhere. */
export const noFileChanged = "No file was changed in this project's folder.";

/** Stands beside a file outside of that folder. */
export const toldNotChecked = "told by the agent, not checked";

/** Stands under "Not proved" when a command passed, so that the list is never read as all there is. */
export const commandLimit = "A command proves only what it looks at.";

/** What came out of a run, for its receipt as text. */
export interface ResultText {
  /** Who said it, and what the person has to know before they read it. */
  readonly lines: readonly string[];
  /** The last answer of an agent, with its own lines. */
  readonly words: string | null;
  /** Files outside of the project, which are only told. */
  readonly outside?: readonly string[];
}

interface More {
  /** For a second path, whose time and cost do not count what it took over from the first. */
  readonly onlyOwnSteps?: boolean;
  /** Stands first, with the changed files. Without it they stand under "Done". */
  readonly result?: ResultText | null;
  /** All that is open, with who says so, in place of the bare sentences of the receipt. */
  readonly open?: readonly { readonly words: string; readonly source: string }[];
}

function resultPart({ lines, words, outside = [] }: ResultText, files: readonly string[]) {
  const told = [`Files outside the project, ${toldNotChecked}:`, ...outside.map(oneLine)];
  return [
    "Result",
    ...lines.map(oneLine),
    ...(words === null ? [] : [indented(words)]),
    ...[...files, ...(outside.length === 0 ? [] : [told.join("\n  ")])].map((line) => `- ${line}`),
  ].join("\n");
}

// What a command proves is no thing that is open, so it stands under the list and not in it.
function openPart({ notProved, proved }: Receipt, open: More["open"]): string {
  const lines =
    open?.map(({ words, source }) => `${oneLine(words)} (${oneLine(source)})`) ??
    notProved.map(oneLine);
  if (proved.length === 0) return part("Not proved", lines, "No command checked this work.");
  const listed = part("Not proved", lines, commandLimit);
  return lines.length === 0 ? listed : `${listed}\n${commandLimit}`;
}

/** A receipt as plain text, to copy into a message or a pull request, in the order of its page. */
export function receiptText(
  receipt: Receipt,
  { onlyOwnSteps = false, result = null, open }: More = {},
): string {
  const done = receipt.done.map(({ name, line }) =>
    line === "" ? oneLine(name) : `${oneLine(name)}: ${oneLine(line)}`,
  );
  const proved = receipt.proved.map(
    ({ name, command, line }) => `${oneLine(name)}: ${oneLine(line)} (${oneLine(command)})`,
  );
  const allowed = (receipt.allowedByItself ?? []).map(
    ({ name, command, folder, times }) =>
      `${oneLine(name)}: ${byItself} ${oneLine(command)} ${inFolder(folder)}${howOften(times)}`,
  );
  const files = receipt.files.length === 0 ? [noFileChanged] : fileLines(receipt.files);
  const own = receipt.decisions.filter(({ by }) => by === "person");
  const fromAgents = receipt.decisions.filter(({ by }) => by !== "person");
  const dropped = droppedLine(receipt) ?? [];
  const counted = onlyOwnSteps ? " Only the steps this path ran itself are counted." : "";
  const filesDone = result !== null || done.length === 0 ? [] : files;
  return [
    ...(result === null ? [] : [resultPart(result, files)]),
    openPart(receipt, open),
    part("Proved", proved, "Nothing. No command checked the result."),
    `Asked\n${indented(receipt.asked)}`,
    part("Done", [...done, ...filesDone], "Nothing."),
    part("Decisions", own.map(noteLine), "None."),
    ...(allowed.length === 0 ? [] : [part("Permissions", allowed, "")]),
    part(
      "Notes from the agents",
      fromAgents.map(noteLine).concat(dropped),
      "No agent wrote a note.",
    ),
    `Cost and time\n${costLine(receipt)} ${timeLine(receipt.milliseconds)}${counted}`,
  ].join("\n\n");
}
