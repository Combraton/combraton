// Edits by chance, the same for the same seed, for the tests that try very many stories.
import { stepsAfter } from "@combraton/drawing";

import type { Drawing } from "./bring-together.ts";
import type { Edit } from "./drawing-store.ts";
import { addStepAfter, changeStep, moveEarlier, removeStep, setLoop } from "./step-edits.ts";

/** Numbers below a bound, the same ones for the same seed every time. */
export function chance(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}
/** What `chance` gives. */
export type Chance = ReturnType<typeof chance>;

type Kind = (drawing: Drawing, stepId: string, otherId: string, word: string) => Drawing;
const on = ({ values }: Drawing, workflow: Drawing["workflow"]) => ({ values, workflow });

const kinds: readonly Kind[] = [
  (now, _, __, word) => on(now, { ...now.workflow, name: word }),
  (now, _, __, word) => on(now, { ...now.workflow, summary: word }),
  (now, _, __, word) => ({ ...now, values: { ...now.values, what_to_build: word } }),
  (now, id, _, word) =>
    on(
      now,
      changeStep(now.workflow, id, (step) => ({ ...step, name: word })),
    ),
  (now, id, _, word) =>
    on(
      now,
      changeStep(now.workflow, id, (step) =>
        step.kind === "agent" ? { ...step, brief: word } : step,
      ),
    ),
  (now, id) => on(now, addStepAfter(now.workflow, id, "review", ["codex"]).workflow),
  (now, id) => on(now, addStepAfter(now.workflow, id, "agent", ["claude"]).workflow),
  (now, id) => (now.workflow.steps.length > 1 ? on(now, removeStep(now.workflow, id)) : now),
  (now, id) => on(now, moveEarlier(now.workflow, id) ?? now.workflow),
  (now, id, other) =>
    id === other || stepsAfter(now.workflow, id).has(other)
      ? now
      : on(
          now,
          changeStep(now.workflow, id, (step) => ({ ...step, after: [other] })),
        ),
  (now, id, other) =>
    stepsAfter(now.workflow, other).has(id) ? on(now, setLoop(now.workflow, id, other, 2)) : now,
];

/** One edit by chance, of whatever steps the drawing has when it is made. */
export function edit(pick: Chance): Edit {
  const [kind, at, to, word] = [pick(kinds.length), pick(8), pick(8), `w${pick(5)}`];
  return (now) => {
    const ids = now.workflow.steps.map(({ id }) => id);
    const [id, other] = [ids[at % ids.length], ids[to % ids.length]];
    const make = kinds[kind];
    return make && id && other ? make(now, id, other, word) : now;
  };
}

/** The ends of arrows and loops that name a step that is not there. */
export function loose(drawing: Drawing | null) {
  const { steps = [], loops = [] } = drawing?.workflow ?? {};
  const there = new Set(steps.map(({ id }) => id));
  const ends = [
    ...steps.flatMap(({ after }) => after),
    ...loops.flatMap((l) => [l.from, l.backTo]),
  ];
  return ends.filter((id) => !there.has(id));
}
