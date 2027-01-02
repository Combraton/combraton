// What the log of all steps shows besides the lines of the chats: made from the events of a run.
import { checkLine, inFolder, keysHidden, showCommand, showSigns } from "@combraton/drawing";
import type { RunLogChat, RunLogEvent } from "@combraton/drawing/views";
import { answerAt, MOST_OUTPUT, type NumberedRunEvent, type RunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { whyRound } from "./chat-rounds.ts";
import { logLineWithoutKeys } from "./keys-in-view.ts";
import { shortFolder } from "./permissions-view.ts";
import { planLineOf } from "./plan-changes.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { notesNow, notesOf } from "./step-notes.ts";
import { Store } from "./store.ts";
import { passed } from "./worked-time.ts";

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

/** Where an event stands: the run it belongs to, and all that happened before and after it. */
interface Place {
  readonly run: RunRecord;
  readonly at: string;
  readonly before: readonly NumberedRunEvent[];
  readonly after: readonly NumberedRunEvent[];
}

const MOST_LINES = 40;

// `stepDetails` has only the last check of a round, so an earlier one has to come whole. Keys go before
// the cut, which could leave half of one. What was saved stays as it is.
function endOf({ stepId, round, output }: EventOf<"checkEnded">, after: Place["after"]) {
  const lines = keysHidden(output.trimEnd()).split("\n");
  const isLast = !after.some(
    ({ event }) => event.type === "checkEnded" && event.stepId === stepId && event.round === round,
  );
  const shown = isLast ? lines.slice(-MOST_LINES) : lines;
  return {
    output: shown.join("\n"),
    missing: lines.length - shown.length,
    cutOff: output.length >= MOST_OUTPUT,
  };
}

const stepIn = ({ run }: Place, stepId: string) =>
  run.plan.workflow.steps.find(({ id }) => id === stepId);

const isStartOf = (stepId: string) => (one: NumberedRunEvent) =>
  one.event.type === "stepStarted" && one.event.stepId === stepId;

function roundOf(event: EventOf<"stepStarted">, { run, before }: Place): RunLogEvent | null {
  const { stepId, round } = event;
  if (round < 2) return null;
  const events = before.map((one) => one.event);
  const reasons = whyRound(run, events, event);
  if (reasons.length > 0) return { type: "round", stepId, round, reasons };
  const since = events.slice(before.findLastIndex(isStartOf(stepId)) + 1);
  const isAfterFix = since.some(({ type }) => type === "sentBack");
  return isAfterFix ? { type: "round", stepId, round, reasons } : null;
}

function checkOf(event: EventOf<"checkEnded">, { at, before, after }: Place): RunLogEvent {
  const { stepId, round, command, exitCode } = event;
  const start = before.findLast(isStartOf(stepId))?.at ?? at;
  return {
    type: "check",
    stepId,
    round,
    command,
    exitCode,
    line: checkLine(exitCode, event.output),
    milliseconds: passed(start, at),
    ...endOf(event, after),
  };
}

function askedOf({ stepId }: EventOf<"asked">, place: Place): RunLogEvent | null {
  const step = stepIn(place, stepId);
  return step?.kind === "question" ? { type: "asked", stepId, text: step.question } : null;
}

function answeredOf({ stepId, answer }: EventOf<"answered">, place: Place): RunLogEvent | null {
  if (answer.kind === "sendBack") {
    return { type: "answered", stepId, text: `Sent it back: ${answer.note}` };
  }
  const text = answerAt(stepIn(place, stepId), answer);
  return text === undefined ? null : { type: "answered", stepId, text };
}

const askedIn = (requestId: string, { before }: Place) =>
  before
    .flatMap(({ event }) => (event.type === "permissionAsked" ? [event] : []))
    .findLast((one) => one.requestId === requestId);

function whatOf({ detail, wholeCommand: whole }: EventOf<"permissionAsked">, { run }: Place) {
  if (whole === undefined) return detail;
  return `${showCommand(whole.command)} ${inFolder(shortFolder(run.folder, whole.folder))}`;
}

function permissionOf(event: EventOf<"permissionAnswered">, place: Place): RunLogEvent | null {
  const asked = askedIn(event.requestId, place);
  if (asked === undefined || event.allowed === null) return null;
  const { stepId, mayAlso = [] } = asked;
  const what = whatOf(asked, place);
  if (!event.allowed) return { type: "answered", stepId, text: `Did not allow: ${what}` };
  const said = event.forRun ? "Allowed for this run" : "Allowed";
  const more = mayAlso.map(showSigns).join(", ");
  const also = more === "" ? "" : `. The agent may also: ${more}`;
  return { type: "answered", stepId, text: `${said}: ${what}${also}` };
}

function takenBackOf(requestId: string, place: Place): RunLogEvent | null {
  const asked = askedIn(requestId, place);
  if (asked === undefined) return null;
  const text = `Took back for this run: ${whatOf(asked, place)}`;
  return { type: "answered", stepId: asked.stepId, text };
}

function byItselfOf(event: EventOf<"allowedByItself">, { run, after }: Place): RunLogEvent | null {
  const { requestId, stepId, wholeCommand } = event;
  // It did not arrive when its request is asked or closed after it. Then the person answered.
  const isLost = after.some(
    ({ event: later }) =>
      (later.type === "permissionAsked" || later.type === "permissionAnswered") &&
      later.requestId === requestId,
  );
  if (isLost) return null;
  const { command, folder } = wholeCommand;
  return { type: "allowedByItself", stepId, command, folder: shortFolder(run.folder, folder) };
}

const pausedOf = ({ stepId, text, why }: EventOf<"paused">): RunLogEvent => ({
  type: "paused",
  stepId,
  text,
  byYou: why === "youStopped",
});

function lineOf(event: RunEvent, place: Place): RunLogEvent | null {
  switch (event.type) {
    case "stepStarted":
      return roundOf(event, place);
    case "checkEnded":
      return checkOf(event, place);
    case "asked":
      return askedOf(event, place);
    case "answered":
      return answeredOf(event, place);
    case "permissionAnswered":
      return permissionOf(event, place);
    case "permissionTakenBack":
      return takenBackOf(event.requestId, place);
    case "allowedByItself":
      return byItselfOf(event, place);
    case "changesUndone":
      return { type: "undone", stepId: event.stepId, files: event.files };
    case "paused":
      // The end of the run comes right after it, and its line says who ended it.
      return event.why === "runEnded" ? null : pausedOf(event);
    case "continued":
      return { type: "continued", stepId: event.stepId, redo: event.redo, note: event.note };
    case "planChanged":
    case "wentOn":
      return planLineOf(place.run, [...place.before, { number: 0, at: place.at, event }]);
    case "ended": {
      const { endedAtLimit } = place.run.seen;
      return { type: "ended", ...(endedAtLimit !== undefined && { atLimit: endedAtLimit }) };
    }
    default:
      return null;
  }
}

/** The lines of the log that need nothing but the events of the run. */
export const linesOf = (run: RunRecord, events: readonly NumberedRunEvent[]) =>
  events.flatMap(({ number, at, event }, index) => {
    const line = lineOf(event, {
      run,
      at,
      before: events.slice(0, index),
      after: events.slice(index + 1),
    });
    return line === null ? [] : [{ number, at, event: logLineWithoutKeys(line, event) }];
  });

/** The chats in which the steps worked, each with its first start and its last end in this run. */
export function chatsOf(events: readonly NumberedRunEvent[]): readonly RunLogChat[] {
  const chats = new Map<string, RunLogChat>();
  const open = new Map<string, string>();
  const close = (stepId: string, at: string) => {
    const chat = chats.get(open.get(stepId) ?? "");
    if (chat) chats.set(chat.chatId, { ...chat, to: at });
    open.delete(stepId);
  };
  for (const { at, event } of events) {
    if (event.type === "stepEnded") close(event.stepId, at);
    if (event.type !== "stepStarted" && event.type !== "agentRestarted") continue;
    const { stepId, chatId } = event;
    if (chatId === null) continue;
    if (open.get(stepId) !== chatId) close(stepId, at);
    chats.set(chatId, { stepId, chatId, from: chats.get(chatId)?.from ?? at, to: null });
    open.set(stepId, chatId);
  }
  return [...chats.values()];
}

// The notes that a step left, without those that the person has dropped since.
const noteLines = Effect.fnUntraced(function* (
  run: RunRecord,
  { number, at, event }: NumberedRunEvent,
) {
  if (event.type !== "stepEnded" || event.end.notes.length === 0) return [];
  const step = run.plan.workflow.steps.find(({ id }) => id === event.stepId);
  if (!step) return [];
  const { notes } = yield* notesNow(run, notesOf(run, step, event.end));
  return notes.map(({ text }) => ({
    number,
    at,
    event: logLineWithoutKeys({ type: "note", stepId: step.id, text }, event),
  }));
});

/** What happened in a run that the chats of its agents do not tell, and which chats these are. */
export const runLog = Effect.fn("runLog")(function* ({ runId }: { readonly runId: string }) {
  const run = yield* (yield* Store).run(runId);
  const events = yield* eventsOf(run);
  const notes = yield* Effect.forEach(events, (one) => noteLines(run, one));
  const lines = [...linesOf(run, events), ...notes.flat()];
  return { chats: chatsOf(events), lines: lines.toSorted((a, b) => a.number - b.number) };
});
