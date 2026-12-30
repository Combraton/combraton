// "Copy with a new goal": a new draft with the steps and the answers of another piece of work, and
// another goal for it as long as it did not run.
import { goalChanged, type Workflow, withoutChatCard } from "@combraton/drawing";
import type { CallInput } from "@combraton/drawing/views";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { isBeingDrawn, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { titleOf } from "./goal.ts";
import { Live } from "./live.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { createWork } from "./works.ts";
import { writtenAfter, writtenWithGoal } from "./written.ts";

const isCopy = /^Copy (?:\d+ )?of /;

/** "Copy of" the name, or "Copy 2 of" it, when other work of the project is called so already. */
const nameFor = (name: string, works: readonly WorkRecord[]): string => {
  const bare = name.replace(isCopy, "");
  const taken = new Set(works.map(({ workflow }) => workflow?.name));
  let copy = `Copy of ${bare}`;
  for (let number = 2; taken.has(copy); number += 1) copy = `Copy ${number} of ${bare}`;
  return copy;
};

/**
 * The new goal, in the place where the person said the old one. Who started from a template typed no
 * goal: it is their answer to its first question. In a drawing of a chat it is what the chat says.
 */
const withNewGoal = (work: WorkRecord, { blanks }: Workflow, goal: string) => {
  const { goal: old, values, origin } = work;
  const [first] = blanks;
  return old === "" && origin.kind !== "chat" && first !== undefined
    ? { goal: "", values: { ...values, [first.id]: goal } }
    : { goal, values };
};

/** The drawing that the person looked at, and the goal they typed. `then` is what they wanted to do. */
const readyFor = Effect.fnUntraced(function* (
  work: WorkRecord,
  { seen, goal: typed }: CallInput<"copyWork">,
  then: "make the copy" | "change the goal",
) {
  const { drawingState, workflow, version } = work;
  if (drawingState === "drawing") return yield* isBeingDrawn();
  if (workflow === null) return yield* notNow("There is no drawing yet.", "Draw one first.");
  if (version !== seen) {
    return yield* notNow(
      "This drawing has changed since you looked at it.",
      `Look at it again, then ${then} once more.`,
    );
  }
  const goal = typed.trim();
  if (goal === "") {
    return yield* wrongInput("There is no goal yet.", "Say what you want to have done.");
  }
  return { workflow, goal };
});

/** Makes the copy. The old work stays as it is, and nothing runs yet. */
export const copyWork = Effect.fn("copyWork")(function* (input: CallInput<"copyWork">) {
  const { workId } = input;
  const store = yield* Store;
  const work = yield* store.work(workId);
  const { workflow: old, goal } = yield* readyFor(work, input, "make the copy");
  // The copy began in no chat, so it has no step that is one.
  const drawn = withoutChatCard(old);
  const { projectId } = work;
  const others = (yield* store.works).filter((one) => one.projectId === projectId);
  const workflow = { ...drawn, name: nameFor(drawn.name, others) };
  const { goal: typed, values } = withNewGoal(work, drawn, goal);
  return yield* createWork(
    { projectId, goal: typed, from: { kind: "workflow", workflow, values }, chatId: null },
    workId,
  );
});

/** The sentence about the last change stays, and this one stands behind it only once. */
const saidWithGoal = (said: string | null) => {
  if (said === null) return goalChanged;
  return said.endsWith(goalChanged) ? said : `${said} ${goalChanged}`;
};

/** The copy with another goal. Its steps stay, and it refuses what the person did not look at. */
const withGoal = Effect.fnUntraced(function* (
  work: WorkRecord,
  input: CallInput<"changeCopyGoal">,
  updatedAt: string,
) {
  const { workflow, goal: next } = yield* readyFor(work, input, "change the goal");
  const { goal, values } = withNewGoal(work, workflow, next);
  if (goal === work.goal && Equal.equals(values, work.values)) return work;
  const written =
    goal === work.goal
      ? writtenAfter(work, { workflow, values, updatedAt })
      : writtenWithGoal(work, goal, updatedAt);
  const changed = { ...work, goal, values, written, updatedAt };
  return { ...changed, title: titleOf(changed), lastChange: saidWithGoal(work.lastChange) };
});

/** Changes the goal of a copy before its first run. */
export const changeCopyGoal = Effect.fn("changeCopyGoal")(function* (
  input: CallInput<"changeCopyGoal">,
) {
  const { workId } = input;
  const store = yield* Store;
  const change = Effect.gen(function* () {
    const { origin } = yield* store.work(workId);
    const next = "Make a copy with a new goal.";
    if (origin.kind !== "person" || origin.copyOf === undefined) {
      return yield* notNow("Only the goal of a copy can be changed.", next);
    }
    if ((yield* store.runsOf(workId)).length > 0) {
      return yield* notNow("This work has run already, so its goal stays.", next);
    }
    const now = DateTime.formatIso(yield* DateTime.now);
    yield* store.changeWork(workId, (work) => withGoal(work, input, now));
  });
  // Not while its first run is about to start.
  yield* (yield* Following).oneByOne(workId)(change);
  yield* (yield* Live).refresh(workId);
  return {};
});
