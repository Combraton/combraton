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

/** What it cost, as one sentence. What no agent reported is never shown as nothing or as zero. */
export function costLine({ cost, costMissingFor }: Pick<Receipt, "cost" | "costMissingFor">) {
  if (cost === null) {
    return costMissingFor.length === 0
      ? "No agent finished a step here, so there is no cost."
      : "No agent reported its cost.";
  }
  const missing = listed(costMissingFor.map((agent) => agentNames[agent]));
  const without = missing === "" ? "" : `, without ${missing}, which did not report it`;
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

/**
 * A receipt as plain text, to copy into a message or a pull request. `onlyOwnSteps` is for a second
 * path, whose time and cost do not count what it took over from the first.
 */
export function receiptText(
  receipt: Receipt,
  { onlyOwnSteps = false }: { readonly onlyOwnSteps?: boolean } = {},
): string {
  const limit = receipt.proved.length > 0 ? [commandLimit] : [];
  const unproved = [...receipt.notProved.map(oneLine), ...limit];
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
  return [
    `Asked\n${indented(receipt.asked)}`,
    part("Done", [...done, ...(done.length === 0 ? [] : files)], "Nothing."),
    part("Proved", proved, "Nothing. No command checked the result."),
    part("Not proved", unproved, "No command checked this work."),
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
