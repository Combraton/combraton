// Agents that draw: a new drawing for a goal, or another one after the person asked for a change.
import { CallError, type CallInput } from "@combraton/drawing/views";
import { oneByOne, type RunFolders, type StepMemory, type StepRunner } from "@combraton/runner";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import type * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as SqlClient from "effect/sql/SqlClient";

import { askToDraw, drawingCutOff } from "./ask-to-draw.ts";
import type { Chats } from "./chats.ts";
import { makeCopy } from "./drawing-copy.ts";
import { endDrawing, olderCopies, removeCopies } from "./drawing-end.ts";
import { promptFor } from "./drawing-prompt.ts";
import {
  withChat,
  withChatCard,
  withCheckerAtWork,
  withCopy,
  withSentBack,
  withTime,
} from "./drawn.ts";
import { wrongInput } from "./errors.ts";
import type { Following } from "./following.ts";
import { chatBefore } from "./from-chat.ts";
import { goalNow } from "./goal-now.ts";
import { LONGEST_WORDS } from "./goal.ts";
import { Live } from "./live.ts";
import { projectFolderOf } from "./project-setup.ts";
import type { Projects } from "./projects.ts";
import { putOldAway } from "./put-old-away.ts";
import type { ReadyAgents } from "./ready-agents.ts";
import type { ByAgent, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { WorkflowCopies } from "./workflow-copies.ts";
import { withAnswer, withGivenUp } from "./written-step.ts";

const number = new Intl.NumberFormat("en-US");

type Needs =
  | Chats
  | FileSystem.FileSystem
  | Following
  | Live
  | Path.Path
  | Projects
  | ReadyAgents
  | RunFolders
  | SqlClient.SqlClient
  | StepMemory
  | StepRunner
  | Store
  | WorkflowCopies;

type Seen = CallInput<"stopDrawing">["seen"];

/** Whether the agent of a work is still where a page saw it. A page that does not say means any. */
export const isMeant = ({ byAgent, drawingState }: WorkRecord, seen: Seen): boolean =>
  seen === undefined ||
  (byAgent?.startedAt === seen.startedAt && (drawingState === "drawing") === seen.isDrawing);

/** The agents that draw right now. They go on when the page is left. */
export class Drawings extends Context.Service<
  Drawings,
  {
    /** Lets the agent draw that the saved work names. */
    readonly begin: (workId: string) => Effect.Effect<void, CallError>;
    /** Stops the agent of a work, or only the one that was seen. When none draws there, nothing happens. */
    readonly stop: (workId: string, seen?: Seen) => Effect.Effect<void, CallError>;
    /** The same, and then removes the copies of the project. Nobody waits for that. */
    readonly archive: (workId: string) => Effect.Effect<void, CallError>;
    /** Archives the draft whose place a work takes, once that has a drawing. Nobody waits for it. */
    readonly putOldAway: (workId: string) => Effect.Effect<void>;
  }
>()("@combraton/server/draw/Drawings") {}

/** Who draws, as it is saved with a work before anything happens. */
export const newByAgent = Effect.fnUntraced(function* (
  who: Pick<ByAgent, "agent" | "model">,
  words: string,
  /** Those of the drawings before this one. They go when this one begins. */
  copies: ByAgent["copies"] = [],
) {
  const byAgent: ByAgent = {
    agent: who.agent,
    model: who.model,
    drawingId: yield* (yield* SecureRandom.SecureRandom).uuidV4(),
    words,
    chatId: null,
    startedAt: DateTime.formatIso(yield* DateTime.now),
    copies,
    trouble: null,
  };
  return byAgent;
});

/** What a person typed for an agent. It must fit into what an agent can read at once. */
export const wordsForAgent = Effect.fnUntraced(function* (text: string) {
  const words = text.trim();
  if (words.length <= LONGEST_WORDS) return words;
  return yield* wrongInput(
    `This text has ${number.format(words.length)} characters. At most ${number.format(LONGEST_WORDS)} fit.`,
    "Put the details into a file of the project, and name that file here.",
  );
});

/** Changes a work as long as this drawing is still the one that is wanted, and tells the pages. */
const change = Effect.fnUntraced(function* (
  workId: string,
  drawingId: string,
  how: (work: WorkRecord) => WorkRecord,
) {
  const updatedAt = DateTime.formatIso(yield* DateTime.now);
  yield* (yield* Store).changeWork(workId, (work) =>
    Effect.succeed(
      work.drawingState === "drawing" && work.byAgent?.drawingId === drawingId
        ? withTime(work, how(work), updatedAt)
        : work,
    ),
  );
  yield* (yield* Live).refresh(workId);
});

/** Does something for a work in the background, after what was asked for before it. */
type Later = (todo: Effect.Effect<void, CallError, Needs>) => Effect.Effect<void>;

/** Lets the agent draw, and saves what it gave. */
const askAndSave = Effect.fnUntraced(function* (work: WorkRecord, byAgent: ByAgent, later: Later) {
  const { workId, projectId } = work;
  const { drawingId, agent, model, mends } = byAgent;
  const changeThis = (how: (work: WorkRecord) => WorkRecord) => change(workId, drawingId, how);
  const goal = (yield* goalNow(work)) ?? "";
  const prompt = yield* promptFor({ ...work, goal }, byAgent);
  yield* later(removeCopies(workId, olderCopies(byAgent)));
  // A copy that was made is always known, so that it can be removed.
  const copy = yield* Effect.uninterruptibleMask((interruptible) =>
    projectFolderOf(projectId).pipe(
      Effect.flatMap((project) => interruptible(makeCopy(drawingId, project))),
      Effect.tap((made) => changeThis((now) => withCopy(now, made))),
    ),
  );
  const title = `Drawing: ${work.title}`;
  const writes =
    mends && work.workflow ? { workflow: work.workflow, stepId: mends.stepId } : undefined;
  const task = { drawingId, projectId, copy, agent, model, title, prompt };
  const given = yield* askToDraw(
    { ...task, doneStep: work.startedFromStep, ...(writes && { writes }) },
    {
      // Kept also when the drawing was stopped just now: the chat is there, and it is ours.
      started: Effect.fnUntraced(function* ({ chatId }) {
        yield* (yield* Store).keepChats(workId, [chatId]);
        yield* changeThis((now) => withChat(now, chatId));
      }),
      checking: changeThis(withCheckerAtWork),
      sentBack: (times, found) => changeThis((now) => withSentBack(now, times, found)),
    },
  );
  const runs = yield* (yield* Store).runsOf(workId);
  const isRunning = runs.some(({ endedAt }) => endedAt === null);
  const chat = yield* chatBefore(work.startedFromChat);
  yield* changeThis((now) =>
    withAnswer(now, withChatCard(now, given, chat?.agent ?? null), isRunning),
  );
});

const draw = Effect.fn("Drawings.draw")(function* (
  work: WorkRecord,
  byAgent: ByAgent,
  later: Later,
) {
  const { workId } = work;
  const { drawingId } = byAgent;
  const givenUp = Effect.fnUntraced(function* (trouble: Pick<CallError, "message" | "nextAction">) {
    const now = yield* (yield* Store).work(workId);
    yield* change(workId, drawingId, (latest) => withGivenUp(latest, trouble));
    if (now.byAgent?.drawingId === drawingId) yield* later(endDrawing(now));
    // A stop in between would find nobody who draws, and leave the agent at work.
  }, Effect.uninterruptible);
  yield* askAndSave(work, byAgent, later).pipe(
    Effect.catch(givenUp),
    Effect.catchDefect((cause) =>
      Effect.logError("A drawing broke off", { workId, cause }).pipe(
        Effect.andThen(
          givenUp({
            message: "Combraton lost sight of this drawing.",
            nextAction: "Let it draw again.",
          }),
        ),
      ),
    ),
    Effect.catch((error) => Effect.logError("A drawing could not be saved", { workId, error })),
  );
});

type LaterFor = (workId: string) => Later;

/** For each work a `Later`: a copy can go only when the agent in it has ended. */
const makeLater = Effect.map(Effect.context<Needs>(), (services) => {
  const inTurn = oneByOne();
  return (workId: string): Later =>
    (todo) =>
      todo.pipe(
        Effect.catch((error) => Effect.logError("A drawing left something", { workId, error })),
        Effect.provideContext(services),
        inTurn(workId),
        Effect.forkDetach({ startImmediately: true }),
        Effect.asVoid,
      );
});

/** The draft goes first, and then the copies in which agents drew it. */
const putAwayWith = (laterFor: LaterFor) => (workId: string) =>
  laterFor(workId)(
    Effect.gen(function* () {
      const old = yield* putOldAway(workId);
      if (old !== null) yield* (yield* WorkflowCopies).remove(old.workId);
      if (old?.byAgent) yield* laterFor(old.workId)(removeCopies(old.workId, old.byAgent.copies));
    }),
  );

// The draft goes also when a stop comes in the moment in which the new drawing is there.
const drawAndPutAway = (work: WorkRecord, byAgent: ByAgent, laterFor: LaterFor) =>
  Effect.interruptible(draw(work, byAgent, laterFor(work.workId))).pipe(
    Effect.ensuring(putAwayWith(laterFor)(work.workId)),
  );

// Nobody has to wait until the agent has really stopped.
const cutOffWith = (laterFor: LaterFor) =>
  Effect.fnUntraced(function* (workId: string, why: "restarted" | "youStopped", seen?: Seen) {
    const work = yield* (yield* Store).work(workId);
    // Another one can be asked for since the first look. It begins only after this.
    if (!isMeant(work, seen)) return;
    if (work.drawingState !== "drawing" || work.byAgent === null) return;
    const { drawingId, agent } = work.byAgent;
    // First this, or an old app that still ends could save another reason.
    yield* change(workId, drawingId, (now) => withGivenUp(now, drawingCutOff(agent, why)));
    yield* laterFor(workId)(endDrawing(work));
  });

const make = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const store = yield* Store;
  const fibers = yield* FiberMap.make<string>();
  const laterFor = yield* makeLater;
  const putAway = putAwayWith(laterFor);
  const locks = oneByOne();
  // A stop must not come between a look at the work and the start of its drawing.
  const inTurn = <A, E, R>(todo: Effect.Effect<A, E, R>, workId: string) => locks(workId)(todo);

  const cutOff = flow(cutOffWith(laterFor), here);

  for (const { workId, byAgent, archived } of yield* store.works) {
    yield* cutOff(workId, "restarted");
    yield* putAway(workId);
    if (byAgent === null) continue;
    // Those that could not go before the app was stopped.
    yield* laterFor(workId)(removeCopies(workId, archived ? byAgent.copies : olderCopies(byAgent)));
  }
  return Drawings.of({
    begin: Effect.fn("Drawings.begin")(function* (workId) {
      const work = yield* store.work(workId);
      // It can have been stopped before it began.
      if (work.byAgent === null || work.drawingState !== "drawing") return;
      // The call that starts it cannot be interrupted, but the drawing can.
      yield* FiberMap.run(fibers, workId, here(drawAndPutAway(work, work.byAgent, laterFor)));
    }, inTurn),
    stop: Effect.fn("Drawings.stop")(function* (workId, seen) {
      if (!isMeant(yield* store.work(workId), seen)) return;
      yield* FiberMap.remove(fibers, workId);
      yield* cutOff(workId, "youStopped", seen);
    }, inTurn),
    archive: Effect.fn("Drawings.archive")(function* (workId) {
      yield* FiberMap.remove(fibers, workId);
      // Read now: by the time the agent has stopped, a new drawing can have a copy of its own.
      const copies = (yield* store.work(workId)).byAgent?.copies ?? [];
      yield* cutOff(workId, "youStopped");
      yield* laterFor(workId)(removeCopies(workId, copies));
    }, inTurn),
    putOldAway: putAway,
  });
});

/** Drawings that were cut off by a stop of the app say so, and wait for the person. */
export const layerDrawings = Layer.effect(Drawings, make);
