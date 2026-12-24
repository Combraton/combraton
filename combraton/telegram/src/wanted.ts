// What a piece of work has to tell the person right now, with the buttons that decide it.
import type {
  CallInput,
  OpenRequest,
  Pause,
  Receipt,
  RunView,
  WorkView,
} from "@combraton/drawing/views";

import { clip, cut, longestText, type Shown, showHidden, write } from "./message.ts";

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
export interface Button extends Choice {
  readonly label: string;
  readonly data: string;
}

/** Something that waits for the person. `event` names it, and no two events have the same name. */
export interface Waiting {
  readonly runId: string;
  readonly event: string;
  readonly shown: Shown;
  readonly buttons: readonly Button[];
  /** What words in reply to the message do. `null` when only the buttons work. */
  readonly withWords: ((note: string) => Choice) | null;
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

function askQuestion(work: WorkView, run: RunView, request: Question): Omit<Waiting, "event"> {
  const { runId } = run;
  const { requestId } = request;
  const full = request.answers.map(
    ({ say, then }) => `${say}${then === "end" ? " (ends the work)" : ""}`,
  );
  // A phone cuts a long label without a word, so long answers stand in the text, with a number.
  const isLong = full.some((label) => label.length > longestLabel);
  const list = full.map((label, index) => `${index + 1}. ${clip(label, 300)}`).join("\n");
  const reply = "Or reply to this message, and your words go back with it as a note.";
  const end = cut(
    `${isLong ? `\n\n${list}` : ""}${request.canSendBack ? `\n\n${reply}` : ""}`,
    longestText / 2,
  );
  const title = heading(work, run);
  const room = longestText - title.words.length - end.length - 1;
  const body = cut(`${request.title.trim()}${saidBefore(run, request.stepId)}`, room);
  return {
    runId,
    shown: write([title, `\n${body}${end}`]),
    buttons: request.answers.map(({ say }, index) => ({
      label: isLong ? String(index + 1) : (full[index] ?? say),
      data: `choose:${index}`,
      decision: {
        call: "answer",
        input: { runId, requestId, answer: { kind: "choose", index } },
      },
      did: `chose "${say}"`,
    })),
    withWords: request.canSendBack
      ? (note) => ({
          decision: {
            call: "answer",
            input: { runId, requestId, answer: { kind: "sendBack", note } },
          },
          did: `sent it back: "${note}"`,
        })
      : null,
  };
}

/**
 * A permission from a phone is a risk. So the buttons are there only when the message holds every
 * character of the command.
 */
function askPermission(work: WorkView, run: RunView, request: Permission): Omit<Waiting, "event"> {
  const { runId } = run;
  const { requestId } = request;
  const title = heading(work, run);
  const who = `\n"${nameOf(run, request.stepId)}" asks for your permission.`;
  const command = showHidden(request.detail).trim();
  const whole = write([
    title,
    `${who} ${showHidden(request.title).trim()}\n\n`,
    { as: "pre", words: command },
  ]);
  if (command === "" || whole.text.length > longestText) {
    const why =
      command === ""
        ? "It did not say for which command."
        : "The command is too long for a message.";
    const shown = write([title, `${who} ${why}\n\nAnswer this one in the app.`]);
    return { runId, shown, buttons: [], withWords: null };
  }
  const button = (kind: "allow" | "refuse", label: string, did: string): Button => ({
    label,
    data: kind,
    decision: { call: "answer", input: { runId, requestId, answer: { kind } } },
    did,
  });
  return {
    runId,
    shown: whole,
    buttons: [button("allow", "Allow", "allowed it"), button("refuse", "Refuse", "refused it")],
    withWords: null,
  };
}

function askRequest(work: WorkView, run: RunView, request: OpenRequest): Waiting {
  const event = `request:${request.requestId}`;
  if (request.kind === "question") return { event, ...askQuestion(work, run, request) };
  if (request.kind === "permission") return { event, ...askPermission(work, run, request) };
  const title = heading(work, run);
  const end = "\n\nAnswer it in its chat in Combraton.";
  const asks = `"${nameOf(run, request.stepId)}" asks you: ${request.title.trim()}`;
  const body = cut(asks, longestText - title.words.length - end.length - 1);
  const shown = write([title, `\n${body}${end}`]);
  return { event, runId: run.runId, shown, buttons: [], withWords: null };
}

const pauseButtons = {
  continue: { label: "Continue", did: 'chose "Continue"' },
  redo: { label: "Redo the step", did: 'chose "Redo the step"' },
  end: { label: "End the run", did: "ended the run" },
};

function tellPause(work: WorkView, run: RunView, pause: Pause): Waiting {
  const { runId } = run;
  const step = run.steps.find(({ stepId }) => stepId === pause.stepId);
  const place = pause.stepId === null ? "Paused." : `Paused at "${nameOf(run, pause.stepId)}".`;
  const title = heading(work, run);
  const body = cut(`${place} ${pause.text.trim()}`, longestText - title.words.length - 1);
  return {
    runId,
    // A pause has no name of its own. The same step can fail again, but not at the same moment.
    event: ["pause", pause.why, pause.stepId, step?.round, step?.endedAt].join(":"),
    shown: write([title, `\n${body}`]),
    buttons: pause.actions.map((action) => ({
      ...pauseButtons[action],
      data: action,
      decision:
        action === "end"
          ? { call: "endRun", input: { runId } }
          : { call: "continueRun", input: { runId, redo: action === "redo", note: "" } },
    })),
    withWords: null,
  };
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
    part("Not proved", receipt.notProved, "Nothing that we know of."),
  ];
  return write([title, `\nThe work is finished.\n\n${cut(parts.join("\n\n"), 3600)}`]);
}
