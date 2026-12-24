import type { NoteView, Receipt } from "./views/receipt.ts";
import { agentNames } from "./words.ts";

const part = (title: string, lines: readonly string[], empty: string) =>
  `${title}\n${lines.length === 0 ? empty : lines.map((line) => `- ${line}`).join("\n")}`;

const noteKinds = { decision: "Decided", finding: "Found out", rejected: "Turned down" };

function noteLine({ kind, text, by, confirmed }: NoteView): string {
  const names = { ...agentNames, person: "you", unknown: "another agent" };
  return `${noteKinds[kind]}: ${text} (by ${names[by]}${confirmed || by === "person" ? "" : ", not confirmed by you"})`;
}

const mostFiles = 10;
function fileLines(files: readonly string[]): readonly string[] {
  if (files.length === 0) return [];
  const more = files.length > mostFiles ? ` and ${files.length - mostFiles} more` : "";
  return [`Changed files: ${files.slice(0, mostFiles).join(", ")}${more}`];
}

function costLine({ cost, costMissingFor }: Receipt): string {
  if (cost === null) return "No agent reported its cost.";
  const missing = costMissingFor.map((agent) => agentNames[agent]).join(" and ");
  const without = missing === "" ? "" : `, without ${missing}, which did not report it`;
  return `${cost > 0 && cost < 0.01 ? "Less than $0.01" : `$${cost.toFixed(2)}`}${without}.`;
}

function timeLine(milliseconds: number): string {
  const minutes = Math.round(milliseconds / 60_000);
  if (minutes < 1) return "It took less than a minute.";
  if (minutes < 60) return `It took ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  return `It took ${Math.floor(minutes / 60)} h ${minutes % 60} min.`;
}

const droppedLines = ({ notesDropped = 0 }: Receipt) =>
  notesDropped === 0
    ? []
    : [`You dropped ${notesDropped === 1 ? "1 note" : `${notesDropped} notes`}.`];

/** A receipt as plain text, to copy into a message or a pull request. */
export function receiptText(receipt: Receipt): string {
  const done = receipt.done.map(({ name, line }) => (line === "" ? name : `${name}: ${line}`));
  const proved = receipt.proved.map(({ name, command, line }) => `${name}: ${line} (${command})`);
  return [
    `Asked\n${receipt.asked}`,
    part("Done", [...done, ...fileLines(receipt.files)], "Nothing."),
    part("Proved", proved, "Nothing. No command checked the result."),
    part("Not proved", receipt.notProved, "Nothing that we know of."),
    part("Decisions", [...receipt.decisions.map(noteLine), ...droppedLines(receipt)], "None."),
    `Cost\n${costLine(receipt)} ${timeLine(receipt.milliseconds)}`,
  ].join("\n\n");
}
