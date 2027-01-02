// What an agent reads about a whole workflow: where it stands, its drawing and one of its steps.
import {
  agentNames,
  capital,
  isChatCard,
  keysHidden,
  type Step,
  thePath,
  type Workflow,
} from "@combraton/drawing";
import type { OpenRequest, RunView, StepView, WorkView } from "@combraton/drawing/views";
import { MOST_OUTPUT, type NumberedRunEvent, type RunEvent, type StepEnd } from "@combraton/runner";

import { lastLines } from "./last-lines.ts";
import { theirName, theirs } from "./others-words.ts";
import { type RunRecord, type WorkRecord } from "./records.ts";
import { changedBy, type EndedRound, endedRounds } from "./run-past.ts";
import { drawingWords, workView } from "./work-view.ts";

/** An id as our tools take it. One with other signs cannot look like a line of ours. */
export const idOf = (id: string): string => (/^[\w.-]{1,80}$/.test(id) ? id : theirName(id));

const doneBy = (step: Step): string => {
  if (step.kind === "check") return "a command";
  if (step.kind === "question") return "a question to the person";
  return `by ${agentNames[step.agent]}`;
};

const states: Readonly<Record<StepView["state"] | RunView["state"], string>> = {
  waiting: "waiting",
  working: "working",
  needsYou: "waits for the person",
  done: "done",
  failed: "failed",
  stopped: "stopped",
  running: "at work",
  paused: "paused, and the person decides how it goes on",
  ended: "given up",
};

/** Where a step stands, for its line. */
interface Standing {
  readonly now: StepView | undefined;
  /** The step of an older run from which this run began. Else what is taken over is of the first path. */
  readonly begunFrom: RunView["begunFrom"];
}

const takenFrom = (step: Step, begunFrom: Standing["begunFrom"]): string => {
  // Its line says whether anything was taken from it.
  if (isChatCard(step)) return "from a chat of the person";
  return `taken over from ${begunFrom === undefined ? "the first path" : "an older run"}`;
};

const lineOf = (step: Step, { now, begunFrom }: Standing, isShort: boolean): string => {
  const line = `- ${idOf(step.id)}: ${theirName(step.name)}, ${doneBy(step)}`;
  if (now === undefined) return line;
  // It did not run here, so it has no round.
  const taken = now.reused ? `, ${takenFrom(step, begunFrom)}` : "";
  const state = `${line}, ${states[now.state]}${taken}`;
  if (isShort || (now.round === 0 && !now.reused)) return state;
  const round = now.round === 0 ? "" : `, round ${now.round}`;
  const warning = now.warning === null ? "" : ` ${theirName(now.warning)}`;
  return `${state}${round}: ${theirName(now.line)}${warning}`;
};

const requestOf = (request: OpenRequest): string => {
  const at = `at ${theirName(request.stepId)}: ${theirName(request.title)}`;
  if (request.kind === "permission") return `- a permission ${at} ${theirName(request.detail)}`;
  const answers = (request.answers ?? []).map(({ say }) => theirName(say)).join(", ");
  return `- a question ${at}${answers === "" ? "" : `, with the answers ${answers}`}`;
};

const waitsIn = ({ requests }: RunView): readonly string[] =>
  requests.length === 0
    ? []
    : [
        "This is open. Only the person can answer it, at the drawing. You cannot, and must not say that you did:",
        ...requests.map(requestOf),
      ];

const runText = (run: RunView, isShort: boolean): string => {
  const { workflow, state, path, startedAt, endedAt, mergedAt, now, begunFrom } = run;
  const standing = (id: string) => ({
    now: run.steps.find(({ stepId }) => stepId === id),
    begunFrom,
  });
  const until = endedAt === null ? "" : `, ended ${endedAt}`;
  const merged = mergedAt === null ? "" : `, merged into the project ${mergedAt}`;
  return [
    `# ${capital(thePath[path])}`,
    `${capital(states[state])}. Began ${startedAt}${until}${merged}. The page says: ${theirName(now)}`,
    ...workflow.steps.map((step) => lineOf(step, standing(step.id), isShort)),
    ...waitsIn(run),
  ].join("\n");
};

const drawingText = (work: WorkRecord, { runs, workflow, version }: WorkView): string[] => {
  const isNews = runs.length === 0 || work.drawingState === "drawing";
  const count = workflow === null ? "There is none yet." : `It has the number ${version}.`;
  const steps = runs.length === 0 ? (workflow?.steps ?? []) : [];
  return [
    `# The drawing\n${count}${isNews ? ` ${drawingWords(work)}` : ""}`,
    ...steps.map((step) => lineOf(step, { now: undefined, begunFrom: undefined }, true)),
  ];
};

type Copied = NonNullable<NonNullable<WorkRecord["workflowChat"]>["copied"]>;

/** When the copy was made, before all that is told from it: nobody may take an old file for the one of now. */
export const copyMade = ({ from }: Pick<Copied, "from">): string =>
  `# Your copy of the project\nIt was made ${from}, from the files as they were then.`;

/** Nobody makes the copy anew when a run is merged later, so what is in it hangs on the times. */
const copyText = (copied: Copied, runs: readonly RunRecord[]): string => {
  const { from, until } = copied;
  const merged = runs.flatMap(({ startedAt, mergedAt }) => {
    if (mergedAt === null || mergedAt > until) return [];
    const run = `The run that began ${startedAt} was merged into the project`;
    return mergedAt > from
      ? `${run} while the copy was made, so what its steps changed may be in it, or only a part of it.`
      : `${run} before that, at ${mergedAt}, so what its steps changed is in it.`;
  });
  const none =
    "Combraton merged no run of this workflow before that. Of a merge outside of Combraton it does not know.";
  return [copyMade(copied), ...(merged.length === 0 ? [none] : merged)].join(" ");
};

/** Where a work stands. The short one is for the first message, and has no results. */
export function stateText(
  work: WorkRecord,
  runs: readonly RunRecord[],
  { isShort }: { readonly isShort: boolean },
): string {
  const view = workView(work, runs);
  const goal = view.runs.at(-1)?.goal ?? view.goal;
  const older = runs.length - view.runs.length;
  const copied = work.workflowChat?.copied;
  return [
    ...(copied === undefined ? [] : [copyText(copied, runs)]),
    `# What the person wants\n${theirs(goal)}`,
    drawingText(work, view).join("\n"),
    ...view.runs.map((run) => runText(run, isShort)),
    ...(older > 0 ? [`Earlier runs that no tool here tells about: ${older}.`] : []),
  ].join("\n\n");
}

// Before it is written down: a line break is "\n" then, and that letter would hide a key behind it.
const withoutKeys = (_name: string, value: unknown) =>
  typeof value === "string" ? keysHidden(value) : value;

/** The whole drawing, as it is written down. */
export const workflowText = (workflow: Workflow, more: object = {}): string =>
  theirs(JSON.stringify({ ...workflow, ...more }, withoutKeys, 2));

const listOf = (title: string, all: readonly string[] | undefined): readonly string[] =>
  all === undefined || all.length === 0 ? [] : [title, ...all.map((one) => `  ${theirName(one)}`)];

const textOf = (title: string, text: string | null): readonly string[] =>
  text === null || text.trim() === "" ? [] : [title, theirs(text)];

const verdicts = { approved: "It approved the work.", sendBack: "It sent the work back." };

const endText = (one: EndedRound): readonly string[] => {
  const end: StepEnd = one.end;
  return [
    `Round ${one.round} ended: ${end.outcome}.${end.verdict === null ? "" : ` ${verdicts[end.verdict]}`}`,
    ...textOf("Its result in one line:", end.result),
    ...textOf("Why it ended so:", end.reason),
    ...textOf("What it wants changed:", end.mustChange),
    ...textOf("The last answer of its agent:", end.said),
    ...listOf("What its agent did not check:", end.notChecked),
    ...listOf("Files it changed:", changedBy(one)),
    ...listOf(
      "Files it says it made outside the folder of the run:",
      end.made?.map(({ path }) => path),
    ),
    ...listOf(
      "What it noted:",
      end.notes.map(({ text }) => text),
    ),
  ];
};

const askedOf = (step: Step): readonly string[] => {
  if (step.kind === "check") return textOf("The command:", step.command);
  if (step.kind === "agent" || step.kind === "review") return textOf("Its brief:", step.brief);
  return [
    ...textOf("The question:", step.question),
    ...listOf(
      "Its answers:",
      step.answers.map(({ say }) => say),
    ),
  ];
};

type CommandEnded = Extract<RunEvent, { readonly type: "checkEnded" }>;

/** What a command printed, without the half of a key where its text was cut or the command stopped. */
const printedBy = ({ exitCode, output }: Pick<CommandEnded, "exitCode" | "output">) => {
  const isCut = output.length >= MOST_OUTPUT;
  if (exitCode !== null) return lastLines({ text: output, isCut, goesOn: false });
  // The last line is ours. It says why the command has no end of its own.
  const ours = output.lastIndexOf("\n") + 1;
  const printed = lastLines({ text: output.slice(0, ours), isCut, goesOn: true });
  return { ...printed, text: `${printed.text.trimEnd()}\n${output.slice(ours)}` };
};

const lastCommand = (events: readonly NumberedRunEvent[], stepId: string): readonly string[] => {
  const last = events.findLast(
    ({ event }) => event.type === "checkEnded" && event.stepId === stepId,
  )?.event;
  if (last?.type !== "checkEnded") return [];
  const how = last.exitCode === null ? "was stopped" : `ended with exit code ${last.exitCode}`;
  const { text, isCut } = printedBy(last);
  const cut = isCut ? " Only the end of it is here." : "";
  return [`The command ${how}.${cut} What it printed:`, theirs(text)];
};

interface Happened extends Standing {
  /** The run in which the step was really done, and its events. */
  readonly run: RunRecord | null;
  readonly events: readonly NumberedRunEvent[];
}

/** One step and what came out of it: the last round whole, and of those before only the line. */
export function stepText(step: Step, { run, events, ...standing }: Happened): string {
  const rounds =
    run === null ? [] : endedRounds(run, events).filter((one) => one.step.id === step.id);
  const last = rounds.at(-1);
  const earlier = rounds.slice(0, -1);
  return [
    lineOf(step, standing, false),
    ...askedOf(step),
    ...earlier.map(
      ({ round, end }) =>
        `Round ${round} ended before: ${end.verdict === null ? end.outcome : verdicts[end.verdict]} ${theirName(end.result)}`,
    ),
    ...(last === undefined ? [] : endText(last)),
    ...lastCommand(events, step.id),
  ].join("\n");
}

/** The names of the files that each step changed, as the end of each round says it. */
export function filesText(run: RunRecord, events: readonly NumberedRunEvent[]): string {
  const rounds = endedRounds(run, events);
  const lines = run.plan.workflow.steps.flatMap((step) => {
    const names = new Set(rounds.filter((one) => one.step.id === step.id).flatMap(changedBy));
    return listOf(`- ${idOf(step.id)}:`, [...names]);
  });
  if (lines.length === 0) return "No step that has ended changed a file.";
  return ["Only the names. What is different in them, no tool here tells.", ...lines].join("\n");
}
