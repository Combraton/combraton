// What a piece of work has to tell the person right now, with the buttons that decide it.
import { commandLimit, goingOn, givesUp } from "@combraton/drawing";
import type {
  CallInput,
  OpenRequest,
  Pause,
  Receipt,
  RunView,
  WorkView,
} from "@combraton/drawing/views";

import {
  canTurnAround,
  clip,
  cut,
  hashOf,
  longestText,
  type Shown,
  showHidden,
  write,
} from "./message.ts";

/** One of the calls that the app itself makes when the person decides something. */
export type Decision =
  | { readonly call: "answer"; readonly input: CallInput<"answer"> }
  | { readonly call: "continueRun"; readonly input: CallInput<"continueRun"> }
  | { readonly call: "endRun"; readonly input: CallInput<"endRun"> };

/** A decision, and what the message says about it afterwards, such as `chose "Yes"`. */
export interface Choice {
  readonly decision: Decision;
  readonly did: string;
}

/** A button under a message. `data` is what Telegram sends back when it is tapped. */
export interface Button {
  readonly label: string;
  readonly data: string;
  /** What a tap does. Ending a run cannot be taken back, so that asks first, and "keep" is the "No". */
  readonly does: Choice | "askToEnd" | "keep";
}

/** Something that waits for the person. `event` names it, and no two events have the same name. */
export interface Waiting {
  readonly runId: string;
  readonly event: string;
  readonly shown: Shown;
  readonly buttons: readonly Button[];
  /** The buttons that take their place while the message asks whether to end the run. */
  readonly endButtons: readonly Button[];
  /** The same can happen again under the same name, once it was decided. */
  readonly canRepeat: boolean;
  /** What words in reply to the message do. `null` when only the buttons work. */
  readonly withWords: ((note: string) => Choice) | null;
}

// Puts a message together. Each button holds what was shown above it, so that a tap which comes late
// cannot decide about something else.
function waitingFor(
  parts: Pick<Waiting, "runId" | "event" | "shown"> &
    Partial<Pick<Waiting, "buttons" | "endButtons" | "canRepeat" | "withWords">>,
): Waiting {
  const { buttons = [], endButtons = [], canRepeat = false, withWords = null } = parts;
  const hash = hashOf(parts.shown);
  const marked = (all: readonly Button[]) =>
    all.map((button) => ({ ...button, data: `${button.data}:${hash}` }));
  return {
    ...parts,
    buttons: marked(buttons),
    endButtons: marked(endButtons),
    canRepeat,
    withWords,
  };
}

/** The event of a run that has reached its end. */
export const finished = "finished";

const heading = (work: WorkView, run: RunView) => ({
  as: "bold" as const,
  words: `${clip(work.title, 150) || "Your work"}${run.path === "second" ? " (second path)" : ""}`,
});

const nameOf = (run: RunView, stepId: string | null) =>
  clip(run.workflow.steps.find(({ id }) => id === stepId)?.name ?? "A step", 100);

// One line for each step that the question comes right after.
function saidBefore(run: RunView, stepId: string): string {
  const before = run.workflow.steps.find(({ id }) => id === stepId)?.after ?? [];
  const lines = run.steps
    .filter((step) => before.includes(step.stepId) && step.line !== "")
    .map((step) => `- ${nameOf(run, step.stepId)}: ${clip(step.line, 300)}`);
  return lines.length === 0 ? "" : `\n\nBefore this:\n${lines.join("\n")}`;
}

const longestLabel = 40;

type Question = Extract<OpenRequest, { readonly kind: "question" }>;
type Permission = Extract<OpenRequest, { readonly kind: "permission" }>;

const tooLong = "The answers are too long for a message. Pick one in the app.";
const withNote = "Or reply to this message, and your words go back with it as a note.";

// What stands below the question, and the label of each answer. There are no labels when not every
// answer fits, because nobody may pick a number whose words they cannot read.
function offer({ answers, canSendBack }: Question) {
  const full = answers.map((answer) => {
    const { say } = answer;
    const ends = givesUp(answers, answer) ? " (ends the work)" : "";
    return { label: `${say}${ends}`, listed: `${clip(say, 300)}${ends}` };
  });
  const reply = canSendBack ? `\n\n${withNote}` : "";
  // A phone cuts a long label without a word, so long answers stand in the text, with a number.
  if (full.every(({ label }) => label.length <= longestLabel)) {
    return { end: reply, labels: full.map(({ label }) => label) };
  }
  const list = full.map(({ listed }, index) => `${index + 1}. ${listed}`).join("\n");
  return list.length > longestText / 2
    ? { end: `\n\n${tooLong}${reply}`, labels: null }
    : { end: `\n\n${list}${reply}`, labels: full.map((_one, index) => String(index + 1)) };
}

function askQuestion(work: WorkView, run: RunView, request: Question, event: string): Waiting {
  const { runId } = run;
  const { requestId } = request;
  const { end, labels } = offer(request);
  const title = heading(work, run);
  const room = longestText - title.words.length - end.length - 1;
  const body = cut(`${request.title.trim()}${saidBefore(run, request.stepId)}`, room);
  const answered = (answer: CallInput<"answer">["answer"], did: string): Choice => ({
    decision: { call: "answer", input: { runId, requestId, answer } },
    did,
  });
  return waitingFor({
    runId,
    event,
    shown: write([title, `\n${body}${end}`]),
    buttons: (labels ?? []).map((label, index) => ({
      label,
      data: `choose:${index}`,
      does: answered({ kind: "choose", index }, `chose "${request.answers[index]?.say ?? label}"`),
    })),
    withWords: request.canSendBack
      ? (note) => answered({ kind: "sendBack", note }, `sent it back: "${note}"`)
      : null,
  });
}

const commandTooLong = "The command is too long for a message.";

// Why a command cannot be allowed from a phone, or nothing when it can.
function whyNotHere(command: string, whole: Shown): string | null {
  if (command === "") return "It did not say for which command.";
  if (canTurnAround(command)) {
    return "The command has letters that are written from right to left. A phone can show its parts in another order.";
  }
  return whole.text.length > longestText ? commandTooLong : null;
}

/**
 * A permission from a phone is a risk. So the buttons are there only when the message holds every
 * character of the command, in the order in which it runs.
 */
function askPermission(work: WorkView, run: RunView, request: Permission, event: string): Waiting {
  const { runId } = run;
  const { requestId } = request;
  const title = heading(work, run);
  const who = `\n"${nameOf(run, request.stepId)}" asks for your permission.`;
  const inTheApp = (why: string) =>
    waitingFor({
      runId,
      event,
      shown: write([title, `${who} ${why}\n\nAnswer this one in the app.`]),
    });
  // Looked at first, because writing out a very long run of backslashes would take minutes.
  if (request.title.length + request.detail.length > longestText) return inTheApp(commandTooLong);
  const command = showHidden(request.detail).trim();
  const whole = write([
    title,
    `${who} ${showHidden(request.title).trim()}\n\n`,
    { as: "pre", words: command },
  ]);
  const why = whyNotHere(command, whole);
  if (why !== null) return inTheApp(why);
  const button = (kind: "allow" | "refuse", label: string, did: string): Button => ({
    label,
    data: kind,
    does: { decision: { call: "answer", input: { runId, requestId, answer: { kind } } }, did },
  });
  return waitingFor({
    runId,
    event,
    shown: whole,
    buttons: [button("allow", "Allow", "allowed it"), button("refuse", "Refuse", "refused it")],
  });
}

function askRequest(work: WorkView, run: RunView, request: OpenRequest): Waiting {
  const event = `request:${request.requestId}`;
  if (request.kind === "question") return askQuestion(work, run, request, event);
  if (request.kind === "permission") return askPermission(work, run, request, event);
  const title = heading(work, run);
  const end = "\n\nAnswer it in its chat in Combraton.";
  const asks = `"${nameOf(run, request.stepId)}" asks you: ${request.title.trim()}`;
  const body = cut(asks, longestText - title.words.length - end.length - 1);
  return waitingFor({ event, runId: run.runId, shown: write([title, `\n${body}${end}`]) });
}

// The buttons of a pause. Past a failed check or review, another try comes before going on.
function pauseButtons({ runId, workflow }: RunView, pause: Pause): readonly Button[] {
  const { unproved, label } = goingOn(workflow.steps, pause);
  const goOn = (redo: boolean, words: string): Choice => ({
    decision: { call: "continueRun", input: { runId, redo, note: "" } },
    did: `chose "${words}"`,
  });
  const redoLabel = "Redo the step";
  const all = {
    continue: { label, data: "continue", does: goOn(false, label) },
    redo: { label: redoLabel, data: "redo", does: goOn(true, redoLabel) },
    end: { label: "End the run", data: "end", does: "askToEnd" },
  } as const;
  const order = unproved
    ? (["redo", "continue", "end"] as const)
    : (["continue", "redo", "end"] as const);
  return order.filter((action) => pause.actions.includes(action)).map((action) => all[action]);
}

function tellPause(work: WorkView, run: RunView, pause: Pause): Waiting {
  const { runId } = run;
  const step = run.steps.find(({ stepId }) => stepId === pause.stepId);
  const place = pause.stepId === null ? "Paused." : `Paused at "${nameOf(run, pause.stepId)}".`;
  const title = heading(work, run);
  // Each side is short here, so that a long one cannot push the other out of the message.
  const sides = (pause.sides ?? []).map((one) => `\n\n${one.title}:\n${cut(one.text.trim(), 800)}`);
  const said = `${place} ${pause.text.trim()}${sides.join("")}`;
  const body = cut(said, longestText - title.words.length - 1);
  const ended: Choice = {
    decision: { call: "endRun", input: { runId } },
    did: "ended the run",
  };
  return waitingFor({
    runId,
    // A pause has no name of its own. The same step can fail again, but not at the same moment.
    event: ["pause", pause.why, pause.stepId, step?.round, step?.endedAt].join(":"),
    shown: write([title, `\n${body}`]),
    buttons: pauseButtons(run, pause),
    endButtons: [
      { label: "Yes, end the run", data: "yes", does: ended },
      { label: "No", data: "no", does: "keep" },
    ],
    canRepeat: pause.stepId === null,
  });
}

/** Everything of a piece of work that waits for the person. Normal progress gives nothing. */
export const waitingOf = (work: WorkView): readonly Waiting[] =>
  work.runs.flatMap((run) => {
    if (run.state === "done" || run.state === "ended") return [];
    return [
      ...run.requests.map((request) => askRequest(work, run, request)),
      ...(run.pause === null ? [] : [tellPause(work, run, run.pause)]),
    ];
  });

const mostLines = 6;

function part(title: string, lines: readonly string[], empty: string): string {
  if (lines.length === 0) return `${title}\n${empty}`;
  const shown = lines.slice(0, mostLines).map((line) => `- ${clip(line, 170)}`);
  const more = lines.length - shown.length;
  return [title, ...shown, ...(more > 0 ? [`- And ${more} more, in Combraton.`] : [])].join("\n");
}

/** The short receipt of a run that has reached its end. Without a receipt it says so. */
export function finishedMessage(work: WorkView, run: RunView, receipt: Receipt | null): Shown {
  const title = heading(work, run);
  if (receipt === null) {
    return write([title, `\n${clip(run.now, 500)}\n\nOpen Combraton to read the receipt.`]);
  }
  const limit = receipt.proved.length > 0 ? [commandLimit] : [];
  const unproved = [...receipt.notProved, ...limit];
  const parts = [
    part(
      "Done",
      receipt.done.map(({ name, line }) => (line === "" ? name : `${name}: ${line}`)),
      "Nothing.",
    ),
    part(
      "Proved",
      receipt.proved.map(({ name, line }) => `${name}: ${line}`),
      "Nothing. No command checked the result.",
    ),
    part("Not proved", unproved, "No command checked this work."),
  ];
  // After one path went into the person's folder, the other one never can.
  const isWaiting = receipt.files.length > 0 && work.runs.every((one) => one.mergedAt === null);
  const first = `The work is finished.${isWaiting ? " Not in your folder yet." : ""}`;
  return write([title, `\n${first}\n\n${cut(parts.join("\n\n"), 3600)}`]);
}
