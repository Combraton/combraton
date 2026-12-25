// What an agent is given from the memory of its project before it starts.
import type { CallError } from "@combraton/drawing/views";
import { type MemoryError, ProjectMemory } from "@combraton/memory";
import {
  nothingToTell,
  type Reminder,
  type RunLog,
  StepMemory,
  type StepToRemind,
} from "@combraton/runner";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";

import type { Chats } from "./chats.ts";
import { whatCounts } from "./other-paths.ts";
import { layerStore, Store } from "./store.ts";

const withoutMemory = (error: MemoryError | CallError) =>
  Effect.logWarning("A step starts without memory", { error }).pipe(Effect.as(nothingToTell));

const textFor = Effect.fn("StepMemory.textFor")(function* (step: StepToRemind) {
  const { runId, projectId, folder, stepId, round, goal, brief, agent, leftOut } = step;
  const memory = yield* ProjectMemory;
  const project = { id: projectId, folder };
  // An agent that draws is in no run.
  const run = yield* (yield* Store).run(runId).pipe(Effect.orElseSucceed(() => null));
  const workId = run?.workId ?? null;
  const { items, confirmed, others } = yield* memory.ask({
    project,
    goal: `${goal}\n${brief}`,
    files: [],
    givenTo: { runId, stepId, round },
    ...(leftOut && { without: leftOut }),
    ...(yield* whatCounts(projectId, run)),
  });
  const use = { how: "given", by: agent, workId, runId, stepId, round, chatId: null } as const;
  yield* memory
    .recordUse({ project, ids: items.map((item) => item.memory.id), use })
    .pipe(
      Effect.catch((error) =>
        Effect.logWarning("Memory cannot say who was given a note", { runId, stepId, error }),
      ),
    );
  const reminder: Reminder = { confirmed, others };
  return reminder;
}, Effect.catch(withoutMemory));

/** The memory of the project for every brief. When it does not answer, the step runs without it. */
export const layerStepMemory = Layer.effect(
  StepMemory,
  Effect.gen(function* () {
    const here = Effect.provideContext(
      yield* Effect.context<Chats | ProjectMemory | RunLog | Store>(),
    );
    return StepMemory.of({ textFor: flow(textFor, here) });
  }),
).pipe(Layer.provide(layerStore));
