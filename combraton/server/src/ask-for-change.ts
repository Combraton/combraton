import { CallError, type CallInput } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Drawings, isMeant, newByAgent, wordsForAgent } from "./draw.ts";
import { isBeingDrawn, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { nameOfModel } from "./models.ts";
import { folderToRunIn } from "./project-setup.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { ByAgent, WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { stepToWrite, withDecision } from "./written-step.ts";

/** Says that the model is gone, and forgets it, so that the next try takes the usual one. */
const refuseGone = Effect.fnUntraced(function* (workId: string, model: string) {
  yield* (yield* Store).changeWork(workId, (now) =>
    Effect.succeed({ ...now, byAgent: now.byAgent && { ...now.byAgent, model: null } }),
  );
  return yield* new CallError({
    reason: "agentFailed",
    message: `${yield* nameOfModel(model)} is not offered any more.`,
    nextAction: "Ask again, and the usual model draws.",
  });
});

/** The agent that drew here last, or the first one that is ready. */
const whoDraws = Effect.fnUntraced(function* ({ workId, byAgent }: WorkRecord) {
  const agents = yield* ReadyAgents;
  const ready = yield* agents.list;
  if (byAgent !== null && ready.includes(byAgent.agent)) {
    const { agent, model } = byAgent;
    const isGone = model !== null && !(yield* agents.offers(agent, model));
    return isGone ? yield* refuseGone(workId, model) : byAgent;
  }
  const [agent] = ready;
  if (agent !== undefined) return { agent, model: null };
  return yield* new CallError({
    reason: "agentFailed",
    message: "No agent is ready to draw.",
    nextAction: "Sign in to one in the settings.",
  });
});

// Refuses what cannot be asked for now. A step that a run works with is not written under it.
const refuseToAsk = Effect.fnUntraced(function* (
  { workId, archived, workflow }: WorkRecord,
  { words, mends }: Pick<CallInput<"askForChange">, "words" | "mends">,
) {
  if (archived) return yield* notNow("This work is in the archive.", "Unarchive it first.");
  if (mends === undefined) {
    if (workflow === null || words !== "") return;
    return yield* wrongInput("Nothing is asked for yet.", "Say what should be different.");
  }
  const runs = yield* (yield* Store).runsOf(workId);
  if (runs.some(({ endedAt }) => endedAt === null)) {
    return yield* notNow("This work is running.", "Wait until the run has ended.");
  }
});

/** The work whose agent begins now. Refused where another one is still at it. */
const begun = Effect.fnUntraced(function* (
  now: WorkRecord,
  byAgent: ByAgent,
  stepId: string | undefined,
) {
  if (now.drawingState === "drawing") return yield* isBeingDrawn();
  const { words, startedAt } = byAgent;
  // Looked at in the moment of the press: the step can be right, or gone, since the page was sent.
  const mends = stepId === undefined ? undefined : yield* stepToWrite(now, stepId);
  const next: WorkRecord = {
    ...now,
    byAgent: { ...byAgent, ...(mends && { mends }) },
    origin: now.workflow === null ? { kind: "agent", agent: byAgent.agent } : now.origin,
    drawingState: "drawing",
    sentBack: 0,
    // Also when no drawing comes out of it: they wrote it for this work.
    written:
      words === "" ? now.written : now.written && [...now.written, { text: words, at: startedAt }],
    updatedAt: startedAt,
  };
  return next;
});

/**
 * Lets an agent change a drawing as the person says in words, or write what is missing in one step.
 * Where there is no drawing yet, it draws the goal again, and `words` may be empty.
 */
export const askForChange = Effect.fn("askForChange")(function* (input: CallInput<"askForChange">) {
  const { workId, mends } = input;
  const store = yield* Store;
  const words = mends === undefined ? yield* wordsForAgent(input.words) : "";
  const ask = Effect.gen(function* () {
    const work = yield* store.work(workId);
    yield* refuseToAsk(work, { words, ...(mends && { mends }) });
    yield* folderToRunIn(work.projectId, "ask again");
    const byAgent = yield* newByAgent(yield* whoDraws(work), words, work.byAgent?.copies);
    yield* store.changeWork(workId, (now) => begun(now, byAgent, mends?.stepId));
    yield* (yield* Live).refresh(workId);
    yield* (yield* Drawings).begin(workId);
  });
  // Not while a run of it is about to start.
  yield* (yield* Following).oneByOne(workId)(ask);
  return {};
});

/**
 * Stops the agent that draws, also while a run goes on. A drawing that was there before stays. Where
 * nobody draws, the person has decided on what an agent wrote into a step, or nothing happens. A page
 * that is behind stops and decides nothing, and gets the state of now.
 */
export const stopDrawing = Effect.fn("stopDrawing")(function* ({
  workId,
  seen,
}: CallInput<"stopDrawing">) {
  yield* (yield* Drawings).stop(workId, seen);
  const at = DateTime.formatIso(yield* DateTime.now);
  // Looked at in the moment of the change: another agent can have begun since.
  yield* (yield* Store).changeWork(workId, (now) =>
    Effect.succeed(
      isMeant(now, seen) && now.byAgent?.mends?.after !== undefined ? withDecision(now, at) : now,
    ),
  );
  yield* (yield* Live).refresh(workId);
  return {};
});
