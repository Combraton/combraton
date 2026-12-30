// What becomes less looked at: a step that no longer waits for a question, a check or a review, and one that
// a loop no longer covers. These sentences come first. An arrow is small, and what runs without the
// person's yes is not.
import { type Drawings, pairSteps, type Said, stepCalled } from "./change-words.ts";
import { isGuard, stepsBefore, type StepsBefore } from "./order.ts";
import { asSentence, capital, listed, quoted } from "./words.ts";
import type { AgentStep, Loop, Step, Workflow } from "./workflow.ts";

type Guard = Exclude<Step, AgentStep>;

/** What some steps lost. */
interface Lost {
  readonly about: "waits" | "loop";
  readonly steps: readonly Step[];
  readonly weight: number;
  /** The sentence, with every one of these steps in it. */
  readonly words: string;
  /** Another sentence says why already: the guard is gone, or its loop is another one. */
  readonly follows: boolean;
}

const weights = { question: 130, check: 120, review: 110 } as const;
const nouns = { question: "your answer to", check: "the check", review: "the review" } as const;
const unnamed = {
  question: "your answer to a question without a name",
  check: "a check without a name",
  review: "a review without a name",
} as const;

const isUnnamed = ({ name }: Step) => name.trim() === "";

/** All of them, those without a name only as how many they are. */
function namesOf(steps: readonly Step[]): string {
  const names = steps.filter((step) => !isUnnamed(step)).map(({ name }) => quoted(name));
  const others = steps.length - names.length;
  const rest = others === 1 ? "a step without a name" : `${others} steps without a name`;
  return listed(others === 0 ? names : [...names, rest]);
}

/** The steps that are there before and after, also one that was given to somebody of another kind. */
const survivors = ({ before, after, pairs }: Drawings): Drawings["pairs"] => {
  const known = new Set(pairs.flat());
  const others = before.steps.flatMap((old) => {
    const step = after.steps.find(({ id }) => id === old.id);
    return step === undefined || known.has(old) || known.has(step) ? [] : [[old, step] as const];
  });
  return [...pairs, ...others];
};

const waitsFor = (guard: Guard, steps: readonly Step[]): string => {
  const { kind, name } = guard;
  const which = isUnnamed(guard) ? unnamed[kind] : `${nouns[kind]} ${quoted(name)}`;
  return `${capital(namesOf(steps))} no longer ${steps.length === 1 ? "waits" : "wait"} for ${which}`;
};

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
    return { about: "waits", steps, weight, words: waitsFor(guard, steps), follows };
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
    const words = `The loop of ${stepCalled(guard)} no longer covers ${namesOf(steps)}`;
    // Less than that nothing proves the result any more, and more than all the rest.
    return [{ about: "loop", steps, weight: follows ? 54 : 95, words, follows }];
  });
}

const allLost = (drawings: Drawings): readonly Lost[] =>
  [...lostWaits(drawings), ...lostLoops(drawings)]
    .filter(({ steps }) => steps.length > 0)
    .toSorted((one, other) => other.weight - one.weight);

/** One sentence for each question, check, review and loop that some steps are without from now on. */
export const describeWaits = (drawings: Drawings): readonly Said[] =>
  allLost(drawings).map(({ weight, words, follows }) => ({ weight, sentence: words, follows }));

/** The same sentences, as what a person must not overlook. `stepId` is the first of the steps in each. */
export const describeLostGuards = (before: Workflow, after: Workflow) =>
  allLost({ before, after, pairs: pairSteps(before, after) }).flatMap(
    ({ about, steps: [first], words }) =>
      first === undefined ? [] : [{ stepId: first.id, about, text: asSentence(words) }],
  );
