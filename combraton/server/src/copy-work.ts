// "Copy with a new goal": a new draft with the steps and the answers of another piece of work.
import { type Workflow, withoutChatCard } from "@combraton/drawing";
import type { CallInput } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { isBeingDrawn, notNow, wrongInput } from "./errors.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";
import { createWork } from "./works.ts";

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

/** Makes the copy. The old work stays as it is, and nothing runs yet. */
export const copyWork = Effect.fn("copyWork")(function* (input: CallInput<"copyWork">) {
  const { workId, seen } = input;
  const store = yield* Store;
  const work = yield* store.work(workId);
  if (work.drawingState === "drawing") return yield* isBeingDrawn();
  if (work.workflow === null) return yield* notNow("There is no drawing yet.", "Draw one first.");
  if (work.version !== seen) {
    return yield* notNow(
      "This drawing has changed since you looked at it.",
      "Look at it again, then make the copy once more.",
    );
  }
  const goal = input.goal.trim();
  if (goal === "") {
    return yield* wrongInput("There is no goal yet.", "Say what you want to have done.");
  }
  // The copy began in no chat, so it has no step that is one.
  const drawn = withoutChatCard(work.workflow);
  const { projectId } = work;
  const others = (yield* store.works).filter((one) => one.projectId === projectId);
  const workflow = { ...drawn, name: nameFor(drawn.name, others) };
  const { goal: typed, values } = withNewGoal(work, drawn, goal);
  return yield* createWork(
    { projectId, goal: typed, from: { kind: "workflow", workflow, values }, chatId: null },
    workId,
  );
});
