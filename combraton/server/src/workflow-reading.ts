// What the agent in the chat about a workflow can read. The work is always the one of that chat, by
// our own records. So the agent never says which one it means, and cannot reach another.
import { listed, type Step } from "@combraton/drawing";
import type { CallError, PathName } from "@combraton/drawing/views";
import type { DrawingRuns } from "@combraton/runner";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as SqlClient from "effect/sql/SqlClient";

import type { AppClock } from "./app-clock.ts";
import { fromRunner, wrongInput } from "./errors.ts";
import { partOf, theirs } from "./others-words.ts";
import { planOf } from "./plan-changes.ts";
import { lastProposalText } from "./proposal-list.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { eventsOf, withTaken } from "./run-past.ts";
import { scheduleText } from "./schedule-text.ts";
import { scheduleViewOf } from "./schedule-view.ts";
import { layerShownDrawings, ShownDrawings } from "./shown-drawings.ts";
import { whereDone } from "./where-done.ts";
import { layerStore, Store } from "./store.ts";
import { shownRuns, workView } from "./work-view.ts";
import { type ChatEntry, WorkflowChats } from "./workflow-chats.ts";
import { copiedText } from "./workflow-file.ts";
import { filesText, idOf, stateText, stepText, workflowText } from "./workflow-texts.ts";

/** Which part of a long text. */
interface Part {
  readonly part?: number | undefined;
}
/** On which path. Without it, the first one. */
interface OnPath extends Part {
  readonly path?: PathName | undefined;
}
type Read<How> = (chatId: string, how: How) => Effect.Effect<string, CallError>;

/** Reads a piece of work for the agent in its chat. Any other chat is refused. */
export class WorkflowReading extends Context.Service<
  WorkflowReading,
  {
    /** The goal, where each step is, and what waits for the person. */
    readonly state: Read<Part>;
    readonly step: Read<OnPath & { readonly stepId: string }>;
    /** Without a step it is the chat of the agent that drew. */
    readonly stepChat: Read<OnPath & { readonly stepId?: string | undefined }>;
    readonly drawing: Read<OnPath>;
    /** The names of the changed files. */
    readonly files: Read<OnPath>;
    /** One file of the copy of the project, or the names in one folder. Without a name, the top one. */
    readonly file: Read<Part & { readonly file?: string | undefined }>;
  }
>()("@combraton/server/workflow-reading/WorkflowReading") {}

/** The piece of work that a chat is about, with its runs. Every other chat is refused. */
export const workOf = Effect.fnUntraced(function* (chatId: string) {
  const store = yield* Store;
  const work = yield* store.workAbout(chatId);
  if (work === null) {
    return yield* wrongInput("This chat is about no workflow.", "Go on without this tool.");
  }
  return { work, runs: yield* store.runsOf(work.workId) };
});

/** The newest run of a path, or `null` before there is any. */
const runOn = Effect.fnUntraced(function* (runs: readonly RunRecord[], path: PathName = "first") {
  const run = shownRuns(runs).find((one) => one.path === path);
  if (run !== undefined || path === "first") return run ?? null;
  return yield* wrongInput("There is no new path.", 'Leave "path" out.');
});

const stepIn = Effect.fnUntraced(function* (steps: readonly Step[], stepId: string) {
  const step = steps.find(({ id }) => id === stepId);
  if (step !== undefined) return step;
  const names = listed(steps.map(({ id }) => idOf(id)));
  const next = names === "" ? "There is no drawing yet." : `Its steps are ${names}.`;
  return yield* wrongInput("This workflow has no such step.", next);
});

interface Named {
  readonly stepId: string;
  readonly path?: PathName | undefined;
}

/** A step, the run in which it was really done, and what happened there. */
const findStep = Effect.fnUntraced(function* (chatId: string, { stepId, path }: Named) {
  const { work, runs } = yield* workOf(chatId);
  const asked = yield* runOn(runs, path);
  const steps = (asked?.plan.workflow ?? work.workflow)?.steps ?? [];
  const step = yield* stepIn(steps, stepId);
  if (asked === null) return { work, step, run: null, events: [], now: undefined };
  const run = yield* whereDone({ runId: asked.runId, stepId });
  const shown = workView(work, runs).runs.find(({ runId }) => runId === asked.runId);
  const now = shown?.steps.find((one) => one.stepId === stepId);
  return { work, step, run, events: yield* eventsOf(run), now };
});

const speakers: Readonly<Record<ChatEntry["who"], string>> = {
  person: "The person",
  app: "Combraton, to the agent",
  agent: "The agent",
  action: "What the agent did",
};

/** The entries as text. What one speaker says or does at a stretch stands under one line. */
const chatText = (entries: readonly ChatEntry[]): string =>
  entries
    .flatMap(({ at, who, text }, place) => {
      const isSame = who === entries[place - 1]?.who;
      return [...(isSame ? [] : [`${speakers[who]}, ${at}:`]), theirs(text)];
    })
    .join("\n");

/** One chat. The person's own one is theirs until the run began in it. */
const readChat = Effect.fnUntraced(function* (chatId: string, work: WorkRecord, from: string) {
  const { entriesOf } = yield* WorkflowChats;
  const all = yield* entriesOf(chatId).pipe(
    Effect.catch((error) => (error.why === "notFound" ? Effect.succeed(null) : fromRunner(error))),
  );
  if (all === null) return "This chat was deleted.";
  if (chatId !== work.startedFromChat) return chatText(all);
  const own = all.filter(({ at }) => at >= from);
  const before = all.length - own.length;
  const entries = before === 1 ? "1 entry" : `${before} entries`;
  const leftOut = `The person wrote in this chat before. ${entries} from before this run ${before === 1 ? "is" : "are"} left out.`;
  return before === 0 ? chatText(own) : `${leftOut}\n${chatText(own)}`;
});

const drawingChat = Effect.fnUntraced(function* (chatId: string) {
  const { work } = yield* workOf(chatId);
  const { byAgent } = work;
  if (byAgent === null) return "No agent drew here.";
  if (byAgent.chatId === null) return "The agent that draws has no chat yet.";
  return yield* readChat(byAgent.chatId, work, "");
});

const chatOfStep = Effect.fnUntraced(function* (chatId: string, named: Named) {
  const { work, step, run, events } = yield* findStep(chatId, named);
  if (step.kind === "check" || step.kind === "question") return "This step has no chat.";
  const chats = new Set(
    events.flatMap(({ event }) =>
      (event.type === "stepStarted" || event.type === "agentRestarted") &&
      event.stepId === step.id &&
      event.chatId !== null
        ? [event.chatId]
        : [],
    ),
  );
  if (chats.size === 0) return "This step has no chat yet.";
  const texts = yield* Effect.forEach(chats, (id) => readChat(id, work, run?.startedAt ?? ""));
  const isOne = texts.length === 1;
  return texts
    .map((text, at) => (isOne ? text : `# Chat ${at + 1} of ${texts.length}\n${text}`))
    .join("\n\n");
});

const readings = {
  state: Effect.fn("WorkflowReading.state")(function* (chatId: string, how: Part) {
    const { work, runs } = yield* workOf(chatId);
    const proposal = lastProposalText(yield* (yield* Store).proposalLines(work.workId), runs);
    const state = stateText(work, runs, { isShort: false });
    const schedule = scheduleText(yield* scheduleViewOf(work.workId, runs));
    return yield* partOf([state, schedule, proposal].filter(Boolean).join("\n\n"), how);
  }),
  step: Effect.fn("WorkflowReading.step")(function* (chatId: string, how: Named & Part) {
    const { step, run, events, now } = yield* findStep(chatId, how);
    return yield* partOf(stepText(step, { run, events, ...(now && { now }) }), how);
  }),
  stepChat: Effect.fn("WorkflowReading.stepChat")(function* (
    chatId: string,
    { stepId, path, part }: OnPath & { readonly stepId?: string | undefined },
  ) {
    const text =
      stepId === undefined
        ? yield* drawingChat(chatId)
        : yield* chatOfStep(chatId, { stepId, path });
    return yield* partOf(text, { part, usual: "last" });
  }),
  drawing: Effect.fn("WorkflowReading.drawing")(function* (chatId: string, how: OnPath) {
    const { work, runs } = yield* workOf(chatId);
    const { note } = yield* ShownDrawings;
    const run = how.path === undefined ? null : yield* runOn(runs, how.path);
    if (run !== null) {
      const text = workflowText(run.plan.workflow);
      const answer = yield* partOf(text, how);
      // Only the events that this record has taken in, so the number is that of the drawing in it.
      const { plan } = planOf(run, yield* eventsOf(run));
      note(chatId, { runId: run.runId, number: plan }, text, how.part);
      return answer;
    }
    const { workflow, values, version, lastChange } = work;
    if (workflow === null) return yield* partOf("There is no drawing yet.", how);
    const { problems } = workView(work, runs);
    const wrong = problems.map(({ text }) => text);
    const text = workflowText(workflow, { values, version, lastChange, wrong });
    const answer = yield* partOf(text, how);
    note(chatId, { runId: null, number: version }, text, how.part);
    return answer;
  }),
  files: Effect.fn("WorkflowReading.files")(function* (chatId: string, how: OnPath) {
    const run = yield* runOn((yield* workOf(chatId)).runs, how.path);
    if (run === null) return yield* partOf("No run has begun.", how);
    return yield* partOf(filesText(run, withTaken(run, yield* eventsOf(run))), how);
  }),
  file: Effect.fn("WorkflowReading.file")(function* (
    chatId: string,
    { file, part }: Part & { readonly file?: string | undefined },
  ) {
    const { made, text } = yield* copiedText((yield* workOf(chatId)).work, file);
    // Before each part, so also one who reads only the third knows how old it is.
    return `${made}\n\n${yield* partOf(text, { part })}`;
  }),
};

/** Reads from the runs and the chats of this app. */
export const layerWorkflowReading = Layer.effect(
  WorkflowReading,
  Effect.gen(function* () {
    const here = Effect.provideContext(
      yield* Effect.context<
        | AppClock
        | DrawingRuns
        | FileSystem.FileSystem
        | Path.Path
        | ShownDrawings
        | SqlClient.SqlClient
        | Store
        | WorkflowChats
      >(),
    );
    return WorkflowReading.of({
      state: flow(readings.state, here),
      step: flow(readings.step, here),
      stepChat: flow(readings.stepChat, here),
      drawing: flow(readings.drawing, here),
      files: flow(readings.files, here),
      file: flow(readings.file, here),
    });
  }),
).pipe(Layer.provide([layerStore, layerShownDrawings]));
