// What the log of all steps shows besides the lines of the chats: made from the events of a run.
import type { RunLogChat, RunLogEvent } from "@combraton/drawing/views";
import { MOST_OUTPUT, type NumberedRunEvent, type RunEvent } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { whyRound } from "./chat-rounds.ts";
import type { RunRecord } from "./records.ts";
import { eventsOf } from "./run-past.ts";
import { notesNow, notesOf } from "./step-notes.ts";
import { Store } from "./store.ts";

type EventOf<Type extends RunEvent["type"]> = Extract<RunEvent, { readonly type: Type }>;

/** Where an event stands: the run it belongs to, and all that happened before and after it. */
interface Place {
  readonly run: RunRecord;
  readonly at: string;
  readonly before: readonly NumberedRunEvent[];
  readonly after: readonly NumberedRunEvent[];
}

const MOST_LINES = 40;

// `stepDetails` has only the last check of a round, so an earlier one has to come whole.
function endOf({ stepId, round, output }: EventOf<"checkEnded">, after: Place["after"]) {
  const lines = output.trimEnd().split("\n");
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
  const milliseconds = Date.parse(at) - Date.parse(start);
  return {
    type: "check",
    stepId,
    round,
    command,
    exitCode,
    milliseconds,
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
  const step = stepIn(place, stepId);
  if (answer.kind !== "choose" || step?.kind !== "question") return null;
  const chosen = step.answers[answer.index];
  return chosen ? { type: "answered", stepId, text: chosen.say } : null;
}

function permissionOf(event: EventOf<"permissionAnswered">, place: Place): RunLogEvent | null {
  const asked = place.before
    .map((one) => one.event)
    .findLast((one) => one.type === "permissionAsked" && one.requestId === event.requestId);
  if (asked?.type !== "permissionAsked" || event.allowed === null) return null;
  const text = `${event.allowed ? "Allowed" : "Refused"}: ${asked.detail}`;
  return { type: "answered", stepId: asked.stepId, text };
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
    case "changesUndone":
      return { type: "undone", stepId: event.stepId, files: event.files };
    case "paused":
      return pausedOf(event);
    case "continued":
      return { type: "continued", stepId: event.stepId, redo: event.redo, note: event.note };
    case "ended":
      return { type: "ended" };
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
    return line === null ? [] : [{ number, at, event: line }];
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
    event: { type: "note" as const, stepId: step.id, text },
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
