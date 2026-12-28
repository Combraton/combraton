import { CallError } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import { Drawings, newByAgent, wordsForAgent } from "./draw.ts";
import { isBeingDrawn, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { Live } from "./live.ts";
import { nameOfModel } from "./models.ts";
import { folderToRunIn } from "./project-setup.ts";
import { ReadyAgents } from "./ready-agents.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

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

/**
 * Lets an agent change a drawing as the person says in words. Where there is no drawing yet, it draws
 * the goal again, and `words` may be empty.
 */
export const askForChange = Effect.fn("askForChange")(function* (input: {
  readonly workId: string;
  readonly words: string;
}) {
  const { workId } = input;
  const store = yield* Store;
  const words = yield* wordsForAgent(input.words);
  const ask = Effect.gen(function* () {
    const work = yield* store.work(workId);
    if (work.archived) {
      return yield* notNow("This work is in the archive.", "Unarchive it first.");
    }
    if (work.workflow !== null && words === "") {
      return yield* wrongInput("Nothing is asked for yet.", "Say what should be different.");
    }
    yield* folderToRunIn(work.projectId, "ask again");
    const byAgent = yield* newByAgent(yield* whoDraws(work), words, work.byAgent?.copies);
    const updatedAt = DateTime.formatIso(yield* DateTime.now);
    yield* store.changeWork(workId, (now) =>
      now.drawingState === "drawing"
        ? isBeingDrawn()
        : Effect.succeed({
            ...now,
            byAgent,
            origin: now.workflow === null ? { kind: "agent", agent: byAgent.agent } : now.origin,
            drawingState: "drawing",
            sentBack: 0,
            // Also when no drawing comes out of it: they wrote it for this work.
            written:
              words === ""
                ? now.written
                : now.written && [...now.written, { text: words, at: updatedAt }],
            updatedAt,
          }),
    );
    yield* (yield* Live).refresh(workId);
    yield* (yield* Drawings).begin(workId);
  });
  // Not while a run of it is about to start.
  yield* (yield* Following).oneByOne(workId)(ask);
  return {};
});

/**
 * Stops the agent that draws, also while a run goes on. A drawing that was there before stays. Where
 * nobody draws, nothing happens.
 */
export const stopDrawing = Effect.fn("stopDrawing")(function* (input: { readonly workId: string }) {
  yield* (yield* Drawings).stop(input.workId);
  return {};
});
