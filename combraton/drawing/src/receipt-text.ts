import { canProve, isWriter, stepsBefore } from "./order.ts";
import type { NoteView, Receipt } from "./views/receipt.ts";
import type { StepView } from "./views/run-view.ts";
import { agentNames, called } from "./words.ts";
import type { Step, Workflow } from "./workflow.ts";

const part = (title: string, lines: readonly string[], empty: string) =>
  `${title}\n${lines.length === 0 ? empty : lines.map((line) => `- ${line}`).join("\n")}`;

const noteKinds = { decision: "Decided", finding: "Found out", rejected: "Turned down" };

function noteLine({ kind, text, by, confirmed }: NoteView): string {
  const author = by === "person" ? "you" : agentNames[by];
  return `${noteKinds[kind]}: ${text} (by ${author}${confirmed || by === "person" ? "" : ", not confirmed by you"})`;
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

/** A receipt as plain text, to copy into a message or a pull request. */
export function receiptText(receipt: Receipt): string {
  const done = receipt.done.map(({ name, line }) => (line === "" ? name : `${name}: ${line}`));
  const proved = receipt.proved.map(({ name, command, line }) => `${name}: ${line} (${command})`);
  return [
    `Asked\n${receipt.asked}`,
    part("Done", [...done, ...fileLines(receipt.files)], "Nothing."),
    part("Proved", proved, "Nothing. No command checked the result."),
    part("Not proved", receipt.notProved, "Nothing that we know of."),
    part("Decisions", receipt.decisions.map(noteLine), "None."),
    `Cost\n${costLine(receipt)} ${timeLine(receipt.milliseconds)}`,
  ].join("\n\n");
}

/**
 * What no command checked, one sentence for each finished step. A step is checked when a command
 * passed after it. A review is also covered when the changes it looked at are.
 */
export function notProvedOf(
  workflow: Workflow,
  views: ReadonlyArray<Pick<StepView, "stepId" | "state" | "proved">>,
): readonly string[] {
  const { steps } = workflow;
  const before = stepsBefore(workflow);
  const viewOf = (step: Step) => views.find(({ stepId }) => stepId === step.id);
  const passed = steps.filter(canProve).filter((step) => viewOf(step)?.proved === true);
  const isChecked = (step: Step) => passed.some(({ id }) => before.get(id)?.has(step.id));
  const reviews = steps.filter(({ kind }) => kind === "review");
  return steps.flatMap((step) => {
    const state = viewOf(step)?.state;
    const name = called(step, steps);
    if (step.kind === "check") return state === "failed" ? [`${name} did not pass.`] : [];
    if (state !== "done" || step.kind === "question" || isChecked(step)) return [];
    const agent = agentNames[step.agent];
    if (step.kind === "review") {
      const seen = steps.filter((other) => isWriter(other) && before.get(step.id)?.has(other.id));
      if (seen.length > 0 && seen.every(isChecked)) return [];
      const which = reviews.length > 1 ? ` in ${name}` : "";
      return [`The review by ${agent}${which} is an opinion. No command checked it.`];
    }
    return isWriter(step)
      ? [`${agent} changed files in ${name}. No command checked it after that.`]
      : [`What ${agent} says in ${name} is not proved. No command checked it.`];
  });
}
