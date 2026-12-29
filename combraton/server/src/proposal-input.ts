// Reads the drawing that the agent in the chat about a workflow proposes. It names only what becomes
// different in a step, so nothing gets lost that it did not see: a key was hidden from it, for example.
import {
  checkWorkflow,
  hidden,
  keysHidden,
  restoreChatCard,
  type Step,
  type Workflow,
} from "@combraton/drawing";
import * as Effect from "effect/Effect";

import { wrongInput } from "./errors.ts";
import { newProblems } from "./proposal-place.ts";

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `before` with the fields that are given. `null` takes one out, and what was read hidden stays. */
const withFields = (before: Fields, given: Fields): Fields => {
  const changed = Object.entries(given).map(([name, value]) => {
    const old = before[name];
    return [name, typeof old === "string" && value === keysHidden(old) ? old : value];
  });
  const all = Object.entries({ ...before, ...Object.fromEntries(changed) });
  return Object.fromEntries(all.filter(([, value]) => value !== null));
};

/** A step that is there needs only what becomes different. One of another kind is a new one. */
const stepFrom = (steps: readonly Step[], given: unknown): unknown => {
  if (!isFields(given)) return given;
  const old = steps.find(({ id }) => id === given.id);
  const isSameKind = old !== undefined && (given.kind ?? old.kind) === old.kind;
  return withFields(isSameKind ? old : {}, given);
};

const textsIn = (value: unknown): readonly string[] => {
  if (typeof value === "string") return [value];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(textsIn) : [];
};

const MOST_TOLD = 5;
const mendIt = "Change this, then propose again.";

/** The whole drawing that an agent wants in the place of the one of now, or what is wrong with it. */
export const drawingFrom = Effect.fnUntraced(function* (now: Workflow, given: Fields) {
  const { steps = now.steps, ...rest } = given;
  const drawn = {
    ...withFields(now, rest),
    steps: Array.isArray(steps) ? steps.map((step) => stepFrom(now.steps, step)) : steps,
  };
  const { workflow, problems } = checkWorkflow(drawn, "agent");
  const read = workflow === null ? null : restoreChatCard(now, workflow);
  const wrong = read === null ? problems : newProblems([now], read, "agent");
  if (read === null || wrong.length > 0) {
    const told = wrong.slice(0, MOST_TOLD).map(({ text }) => text);
    return yield* wrongInput(told.join(" "), mendIt);
  }
  const known = new Set(textsIn(now));
  const isWithKey = (text: string) => text.includes(hidden) || keysHidden(text) !== text;
  if (textsIn(read).some((text) => !known.has(text) && isWithKey(text))) {
    return yield* wrongInput(
      `A new text here has a key in it, or a place where one was hidden: ${hidden}.`,
      "Leave out each field that stays as it is, and write no key into a drawing.",
    );
  }
  return read;
});
