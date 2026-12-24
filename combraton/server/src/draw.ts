// Agents that draw: a new drawing for a goal, or another one after the person asked for a change.
import {
  type AgentId,
  agentNames,
  type CheckResult,
  describeChange,
  type Workflow,
} from "@combraton/drawing";
import { CallError } from "@combraton/drawing/views";
import { type RunFolders, type StepMemory, StepRunner } from "@combraton/runner";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as FiberMap from "effect/FiberMap";
import type * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Path from "effect/Path";
import type * as SqlClient from "effect/sql/SqlClient";

import { answerKey, askToDraw, drawingCutOff } from "./ask-to-draw.ts";
import { makeCopy, removeCopy } from "./drawing-copy.ts";
import { promptFor } from "./drawing-prompt.ts";
import { wrongInput } from "./errors.ts";
import { cardOfChat, titleOf } from "./goal.ts";
import { Live } from "./live.ts";
import { projectFolderOf } from "./project-setup.ts";
import type { Projects } from "./projects.ts";
import type { ReadyAgents } from "./ready-agents.ts";
import type { ByAgent, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

const LONGEST_WORDS = 20_000;
const number = new Intl.NumberFormat("en-US");

type Needs =
  | FileSystem.FileSystem
  | Live
  | Path.Path
  | Projects
  | ReadyAgents
  | RunFolders
  | SqlClient.SqlClient
  | StepMemory
  | StepRunner
  | Store;

/** The agents that draw right now. They go on when the page is left. */
export class Drawings extends Context.Service<
  Drawings,
  {
    /** Lets the agent draw that the saved work names. */
    readonly begin: (workId: string) => Effect.Effect<void, CallError>;
    /** Stops the agent of a work. When none draws there, nothing happens. */
    readonly stop: (workId: string) => Effect.Effect<void, CallError>;
    /** The same, and then removes the copy of the project. Nobody waits for that. */
    readonly putAway: (workId: string) => Effect.Effect<void, CallError>;
  }
>()("@combraton/server/draw/Drawings") {}

/** Who draws, as it is saved with a work before anything happens. */
export const newByAgent = Effect.fnUntraced(function* (
  who: Pick<ByAgent, "agent" | "model">,
  words: string,
  /** The copy of the drawing before this one. It goes when this one begins. */
  folder: string | null = null,
) {
  const byAgent: ByAgent = {
    agent: who.agent,
    model: who.model,
    drawingId: yield* (yield* SecureRandom.SecureRandom).uuidV4(),
    words,
    chatId: null,
    startedAt: DateTime.formatIso(yield* DateTime.now),
    folder,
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

const saidAboutChange = (agent: AgentId, before: Workflow, after: Workflow): string => {
  if (Equal.equals(before, after)) return `${agentNames[agent]} left the drawing as it was.`;
  return describeChange(before, after) ?? "Only names and descriptions are different now.";
};

/** The work with something new about the agent that draws. */
const withAgent = (work: WorkRecord, news: Partial<ByAgent>): WorkRecord => ({
  ...work,
  byAgent: work.byAgent && { ...work.byAgent, ...news },
});

/** The work with a trouble. A drawing that was there before stays, and can still run. */
const withTrouble = (
  work: WorkRecord,
  { message, nextAction }: Pick<CallError, "message" | "nextAction">,
): WorkRecord => ({
  ...withAgent(work, { trouble: { message, nextAction } }),
  drawingState: work.workflow === null ? "couldNotDraw" : "draft",
  lastChange:
    work.workflow === null ? work.lastChange : `The drawing is as it was. ${message} ${nextAction}`,
});

/** The work with what the agent gave. A change that cannot run never replaces a drawing. */
function withDrawing(work: WorkRecord, agent: AgentId, given: CheckResult, isRunning: boolean) {
  const { workflow, problems, canRun } = given;
  const name = agentNames[agent];
  if (workflow === null || (work.workflow !== null && !canRun)) {
    const wrong = problems.find(({ level }) => level === "mustFix")?.text ?? "";
    const message = `${name} tried 3 times, but its drawing does not work. ${wrong}`.trim();
    return withTrouble(work, { message, nextAction: "Say it in other words." });
  }
  const before = work.workflow;
  const said = before === null ? null : saidAboutChange(agent, before, workflow);
  const later = isRunning ? " The run that goes on now keeps its drawing." : "";
  const next: WorkRecord = {
    ...work,
    workflow,
    drawingState: "draft",
    title: titleOf({ ...work, workflow }),
    startedFromStep: work.startedFromChat === null ? null : cardOfChat(workflow),
    lastChange: said === null ? null : `${said}${later}`,
  };
  return next;
}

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
        ? { ...how(work), updatedAt }
        : work,
    ),
  );
  yield* (yield* Live).refresh(workId);
});

const draw = Effect.fn("Drawings.draw")(function* (work: WorkRecord, byAgent: ByAgent) {
  const { workId, projectId } = work;
  const { drawingId, agent, model } = byAgent;
  const changeThis = (how: (work: WorkRecord) => WorkRecord) => change(workId, drawingId, how);
  const givenUp = (trouble: Pick<CallError, "message" | "nextAction">) =>
    changeThis((now) => withTrouble(now, trouble));
  yield* Effect.gen(function* () {
    const prompt = yield* promptFor(work, byAgent);
    if (byAgent.folder !== null) yield* removeCopy(byAgent.folder);
    // A copy that was made is always known, so that it can be removed.
    const folder = yield* Effect.uninterruptibleMask((interruptible) =>
      projectFolderOf(projectId).pipe(
        Effect.flatMap((project) => interruptible(makeCopy(drawingId, project))),
        Effect.tap((made) => changeThis((now) => withAgent(now, { folder: made }))),
      ),
    );
    const given = yield* askToDraw(
      {
        drawingId,
        projectId,
        folder,
        agent,
        model,
        title: `Drawing: ${work.title}`,
        prompt,
      },
      {
        started: ({ chatId }) => changeThis((now) => withAgent(now, { chatId })),
        sentBack: (times) => changeThis((now) => ({ ...now, sentBack: times })),
      },
    );
    const runs = yield* (yield* Store).runsOf(workId);
    const isRunning = runs.some(({ endedAt }) => endedAt === null);
    yield* changeThis((now) => withDrawing(now, agent, given, isRunning));
  }).pipe(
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

/** Stops the agent itself. That can take half a minute. */
const stopAgent = Effect.fnUntraced(function* ({ byAgent, sentBack }: WorkRecord) {
  if (byAgent === null || byAgent.chatId === null) return;
  const { drawingId, chatId } = byAgent;
  yield* (yield* StepRunner)
    .stopStep({ key: answerKey(drawingId, sentBack), chatId })
    .pipe(
      Effect.catch((error) =>
        Effect.logWarning("An agent that draws could not be stopped", { drawingId, error }),
      ),
    );
});

/** Removes the copy of a work, and forgets it unless a new one has come meanwhile. */
const removeCopyOf = Effect.fnUntraced(function* (workId: string, folder: string) {
  if (!(yield* removeCopy(folder))) return;
  yield* (yield* Store).changeWork(workId, (work) =>
    Effect.succeed(work.byAgent?.folder === folder ? withAgent(work, { folder: null }) : work),
  );
});

const make = Effect.gen(function* () {
  const here = Effect.provideContext(yield* Effect.context<Needs>());
  const store = yield* Store;
  const fibers = yield* FiberMap.make<string>();

  // Nobody has to wait until the agent has really stopped. Only `then` does.
  const cutOff = Effect.fnUntraced(function* (
    workId: string,
    why: "restarted" | "youStopped",
    then: Effect.Effect<void, never, Needs> = Effect.void,
  ) {
    const work = yield* store.work(workId);
    if (work.drawingState !== "drawing" || work.byAgent === null) {
      return yield* Effect.asVoid(Effect.forkDetach(then));
    }
    const { drawingId, agent } = work.byAgent;
    yield* Effect.forkDetach(Effect.andThen(stopAgent(work), then));
    yield* change(workId, drawingId, (now) => withTrouble(now, drawingCutOff(agent, why)));
  }, here);

  for (const { workId, drawingState } of yield* store.works) {
    if (drawingState === "drawing") yield* cutOff(workId, "restarted");
  }
  return Drawings.of({
    begin: Effect.fn("Drawings.begin")(function* (workId) {
      const work = yield* store.work(workId);
      // It can have been stopped before it began.
      if (work.byAgent === null || work.drawingState !== "drawing") return;
      // The call that starts it cannot be interrupted, but the drawing can.
      const drawing = Effect.interruptible(here(draw(work, work.byAgent)));
      yield* FiberMap.run(fibers, workId, drawing);
    }),
    stop: Effect.fn("Drawings.stop")(function* (workId) {
      yield* FiberMap.remove(fibers, workId);
      yield* cutOff(workId, "youStopped");
    }),
    putAway: Effect.fn("Drawings.putAway")(function* (workId) {
      yield* FiberMap.remove(fibers, workId);
      // Read now: when the agent has stopped, there can be a new drawing with a copy of its own.
      const folder = (yield* store.work(workId)).byAgent?.folder ?? null;
      const then = folder === null ? Effect.void : Effect.ignore(removeCopyOf(workId, folder));
      yield* cutOff(workId, "youStopped", then);
    }),
  });
});

/** Drawings that were cut off by a stop of the app say so, and wait for the person. */
export const layerDrawings = Layer.effect(Drawings, make);
