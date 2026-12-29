// What becomes less looked at: a step that no longer waits for a question, a check or a review, and one that
// a loop no longer covers. These sentences come first. An arrow is small, and what runs without the
// person's yes is not.
import { type Drawings, pairSteps, type Said } from "./change-words.ts";
import { isGuard, stepsBefore, type StepsBefore } from "./order.ts";
import { asSentence, listed, quoted } from "./words.ts";
import type { AgentStep, Loop, Step, Workflow } from "./workflow.ts";

type Guard = Exclude<Step, AgentStep>;

/** What some steps lost. */
interface Lost {
  readonly about: "waits" | "loop";
  readonly steps: readonly Step[];
  readonly weight: number;
  /** How the sentence begins and goes on, for these steps. */
  readonly say: (steps: readonly Step[]) => string;
  /** Another sentence says why already: the guard is gone, or its loop is another one. */
  readonly follows: boolean;
}

const weights = { question: 130, check: 120, review: 110 } as const;
const nouns = { question: "your answer to", check: "the check", review: "the review" } as const;

const namesOf = (steps: readonly Step[]) => listed(steps.map(({ name }) => quoted(name)));

/** The steps that are there before and after, also one that was given to somebody of another kind. */
const survivors = ({ before, after, pairs }: Drawings): Drawings["pairs"] => {
  const known = new Set(pairs.flat());
  const others = before.steps.flatMap((old) => {
    const step = after.steps.find(({ id }) => id === old.id);
    return step === undefined || known.has(old) || known.has(step) ? [] : [[old, step] as const];
  });
  return [...pairs, ...others];
};

const waitsFor = (guard: Guard) => (steps: readonly Step[]) =>
  `${namesOf(steps)} no longer ${steps.length === 1 ? "waits" : "wait"} for ${nouns[guard.kind]} ${quoted(guard.name)}`;

/** What no longer comes before some steps, however far before it was. */
function lostWaits(drawings: Drawings): readonly Lost[] {
  const { before, after, pairs } = drawings;
  const [then, now] = [stepsBefore(before), stepsBefore(after)];
  const both = survivors(drawings);
  return before.steps.filter(isGuard).map((old): Lost => {
    const next = pairs.find(([one]) => one === old)?.[1];
    const isBefore = (step: Step) => next !== undefined && now.get(step.id)?.has(next.id) === true;
    const steps = both
      .filter(([one, step]) => one !== old && then.get(one.id)?.has(old.id) && !isBefore(step))
      .map(([, step]) => step);
    const guard = next !== undefined && isGuard(next) ? next : old;
    const weight = weights[guard.kind];
    const follows = next === undefined;
    return { about: "waits", steps, weight, say: waitsFor(guard), follows };
  });
}

/** The steps from where a step sends the work back to until that step. */
function coveredBy(order: StepsBefore, loops: readonly Loop[], from: string): ReadonlySet<string> {
  const targets = loops.map(({ backTo }) => backTo);
  const earlier = [...(order.get(from) ?? [])];
  return new Set(
    earlier.filter((id) => targets.some((to) => to === id || order.get(id)?.has(to) === true)),
  );
}

/** What the loops of a step no longer cover. One that is gone itself covers nothing, and is told as gone. */
function lostLoops(drawings: Drawings): readonly Lost[] {
  const { before, after, pairs } = drawings;
  const [then, now] = [stepsBefore(before), stepsBefore(after)];
  const both = survivors(drawings);
  const newId = (id: string) => pairs.find(([one]) => one.id === id)?.[1].id ?? id;
  return pairs.flatMap(([old, guard]): readonly Lost[] => {
    const had = before.loops.filter(({ from }) => from === old.id);
    if (had.length === 0) return [];
    const has = after.loops.filter(({ from }) => from === guard.id);
    const [covered, still] = [coveredBy(then, had, old.id), coveredBy(now, has, guard.id)];
    const steps = both
      .filter(([one, step]) => covered.has(one.id) && !still.has(step.id))
      .map(([, step]) => step);
    const follows = had.some((loop) => !has.some(({ backTo }) => backTo === newId(loop.backTo)));
    const say = (some: readonly Step[]) =>
      `The loop of ${quoted(guard.name)} no longer covers ${namesOf(some)}`;
    // Less than that nothing proves the result any more, and more than all the rest.
    return [{ about: "loop", steps, weight: follows ? 54 : 95, say, follows }];
  });
}

const allLost = (drawings: Drawings): readonly Lost[] =>
  [...lostWaits(drawings), ...lostLoops(drawings)]
    .filter(({ steps }) => steps.length > 0)
    .toSorted((one, other) => other.weight - one.weight);

/** One sentence for each question, check, review and loop that some steps are without from now on. */
export const describeWaits = (drawings: Drawings): readonly Said[] =>
  allLost(drawings).map(({ weight, say, steps, follows }) => ({
    weight,
    sentence: say(steps),
    follows,
  }));

/** The same for each step by itself, so that a page can mark it. */
export const describeLostGuards = (before: Workflow, after: Workflow) =>
  allLost({ before, after, pairs: pairSteps(before, after) }).flatMap(({ about, steps, say }) =>
    steps.map((step) => ({ stepId: step.id, about, text: asSentence(say([step])) })),
  );
