// What a piece of work has to tell the person right now, with the buttons that decide it.
import {
  answerInWords,
  capital,
  forThisRun,
  goingOn,
  inFolder,
  showCommand,
  withoutLocalPaths,
} from "@combraton/drawing";
import type { CallInput, OpenRequest, Pause, RunView, WorkView } from "@combraton/drawing/views";

import {
  canTurnAround,
  clip,
  cut,
  hashOf,
  longestText,
  readTheRest,
  type Shown,
  showHidden,
  write,
} from "./message.ts";
import { type AnyQuestion, offer, wordsMean } from "./offer.ts";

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

/**
 * The event of a run that has reached its end. It can go on after that with another plan, and then
 * its next end has another name.
 */
export const finishedOf = ({ plan = 0 }: Pick<RunView, "plan">) =>
  plan === 0 ? "finished" : `finished:${plan}`;

/** Whether an event is the end of a run. */
export const isFinished = (event: string) => /^finished(?::|$)/.test(event);

/** The first line of each message: which work it is about. */
export const heading = (work: WorkView, run: RunView) => ({
  as: "bold" as const,
  words: `${clip(work.title, 150) || "Your work"}${run.path === "second" ? " (new path)" : ""}`,
});

const nameOf = (run: RunView, stepId: string | null) =>
  clip(run.workflow.steps.find(({ id }) => id === stepId)?.name ?? "A step", 100);

// The short line on the card of each of these steps.
function cardLines(run: RunView, title: string, stepIds: readonly (string | undefined)[]): string {
  const lines = run.steps
    .filter((step) => stepIds.includes(step.stepId) && step.line !== "")
    .map((step) => `- ${nameOf(run, step.stepId)}: ${clip(withoutLocalPaths(step.line), 300)}`);
  return lines.length === 0 ? "" : `\n\n${title}:\n${lines.join("\n")}`;
}

// The steps that the question comes right after.
const saidBefore = (run: RunView, stepId: string) =>
  cardLines(run, "Before this", run.workflow.steps.find(({ id }) => id === stepId)?.after ?? []);

// The two ends of a loop that has used its rounds. What they said in full never leaves the app.
function bothSides(run: RunView, { why, stepId }: Pause): string {
  if (why !== "loopLimit" || stepId === null) return "";
  const backTo = run.workflow.loops.find(({ from }) => from === stepId)?.backTo;
  const lines = cardLines(run, "Both sides", [stepId, backTo]);
  return lines === "" ? "" : `${lines}\n\n${readTheRest}`;
}

type Permission = Extract<OpenRequest, { readonly kind: "permission" }>;

// The question itself. One of an agent says who asks, and its hidden signs are written out.
const questionOf = (run: RunView, request: AnyQuestion) =>
  request.kind === "question"
    ? request.title.trim()
    : `“${nameOf(run, request.stepId)}” asks you: ${showCommand(request.title).trim()}`;

const tooLong =
  "\n\nThe question and its answers are too long for a message. Answer it in the app.";

function askQuestion(work: WorkView, run: RunView, request: AnyQuestion, event: string): Waiting {
  const { runId } = run;
  const { requestId } = request;
  const { end, buttons } = offer(request);
  const title = heading(work, run);
  const asked = questionOf(run, request);
  const room = longestText - title.words.length - end.length - 1;
  // Nobody may answer what they cannot read to its end, by a button or in words.
  if (asked.length > room) {
    const shown = write([title, `\n${cut(asked, room + end.length - tooLong.length)}${tooLong}`]);
    return waitingFor({ runId, event, shown });
  }
  const before = request.kind === "question" ? saidBefore(run, request.stepId) : "";
  const body = cut(`${asked}${before}`, room);
  const answered = (answer: CallInput<"answer">["answer"], did: string): Choice => ({
    decision: { call: "answer", input: { runId, requestId, answer } },
    did,
  });
  const means = wordsMean(request);
  const withWords = {
    note: (note: string) => answered({ kind: "sendBack", note }, `sent it back: “${note}”`),
    answer: (text: string) => answered({ kind: "say", text }, `said “${text}”`),
  };
  const choices = buttons.map(({ words }, index) =>
    answered({ kind: "choose", index }, `chose “${words}”`),
  );
  const inWords = (own: Exclude<typeof means, null>) => (text: string) =>
    choices[answerInWords(request.answers ?? [], text) ?? -1] ?? withWords[own](text);
  return waitingFor({
    runId,
    event,
    shown: write([title, `\n${body}${end}`]),
    buttons: choices.map((does, index) => ({
      label: buttons[index]?.label ?? "",
      data: `choose:${index}`,
      does,
    })),
    withWords: means === null ? null : inWords(means),
  });
}

const commandTooLong = "The command is too long for a message.";

// Why a command cannot be allowed from a phone, or nothing when it can.
function whyNotHere(command: string, where: string, whole: Shown): string | null {
  if (command === "") return "It did not say for which command.";
  if (canTurnAround(command) || canTurnAround(where)) {
    return "The command has letters that are written from right to left. A phone can show its parts in another order.";
  }
  return whole.text.length > longestText ? commandTooLong : null;
}

type Permit = "allow" | "refuse" | "allowForRun";

/**
 * A permission from a phone is a risk. So the buttons are there only when the message holds every
 * character of the command, in the order in which it runs.
 */
function askPermission(work: WorkView, run: RunView, request: Permission, event: string): Waiting {
  const { runId } = run;
  const { requestId } = request;
  const title = heading(work, run);
  const who = `\n“${nameOf(run, request.stepId)}” asks for your permission.`;
  const inTheApp = (why: string) =>
    waitingFor({
      runId,
      event,
      shown: write([title, `${who} ${why}\n\nAnswer this one in the app.`]),
    });
  // Its list can be long, and the person must read all of it.
  if (request.mayAlso) return inTheApp("It wants to do more than run its command.");
  const { folder = "" } = request;
  // Looked at first, because writing out a very long run of backslashes would take minutes.
  if (request.title.length + request.detail.length + folder.length > longestText) {
    return inTheApp(commandTooLong);
  }
  const command = showHidden(request.detail).trim();
  const where = folder === "" ? "" : `\n${capital(inFolder(folder))}.`;
  const whole = write([
    title,
    `${who} ${showHidden(request.title).trim()}\n\n`,
    { as: "pre", words: command },
    `${where}${request.canAllowForRun ? `\n\n${forThisRun}` : ""}`,
  ]);
  const why = whyNotHere(command, where, whole);
  if (why !== null) return inTheApp(why);
  const button = (kind: Permit, label: string, did: string): Button => ({
    label,
    data: kind,
    does: { decision: { call: "answer", input: { runId, requestId, answer: { kind } } }, did },
  });
  return waitingFor({
    runId,
    event,
    shown: whole,
    // In the order of the numbers that the app gives them.
    buttons: [
      button("allow", "Allow once", "allowed it once"),
      button("refuse", "Don't allow", "did not allow it"),
      ...(request.canAllowForRun
        ? [button("allowForRun", "Allow for this run", "allowed it for this run")]
        : []),
    ],
  });
}

function askRequest(work: WorkView, run: RunView, request: OpenRequest): Waiting {
  const event = `request:${request.requestId}`;
  if (request.kind === "permission") return askPermission(work, run, request, event);
  if (request.kind === "question" || request.answers !== undefined) {
    return askQuestion(work, run, request, event);
  }
  const title = heading(work, run);
  const end = "\n\nAnswer it in its chat in Combraton.";
  const body = cut(questionOf(run, request), longestText - title.words.length - end.length - 1);
  return waitingFor({ event, runId: run.runId, shown: write([title, `\n${body}${end}`]) });
}

// The buttons of a pause. Past a failed check or review, another try comes before going on.
function pauseButtons({ runId, workflow }: RunView, pause: Pause): readonly Button[] {
  const { unproved, label } = goingOn(workflow.steps, pause);
  const goOn = (redo: boolean, words: string): Choice => ({
    decision: { call: "continueRun", input: { runId, redo, note: "" } },
    did: `chose “${words}”`,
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
  const place = pause.stepId === null ? "Paused." : `Paused at “${nameOf(run, pause.stepId)}”.`;
  const title = heading(work, run);
  const said = `${place} ${withoutLocalPaths(pause.text.trim())}${bothSides(run, pause)}`;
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
