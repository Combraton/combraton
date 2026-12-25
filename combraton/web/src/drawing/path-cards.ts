// What the cards of a drawing of two paths say, and which run each of them belongs to.
import type { Workflow } from "@combraton/drawing";
import type { RunView, WorkView } from "@combraton/drawing/views";

import { type CardModel, cardsOf } from "./cards.ts";
import { askedKey, cardKey, drawnPaths, joined, sharedSteps, type Whose } from "./two-paths.ts";
import type { Progress } from "./words.ts";

/** One card of a drawing of two paths, with the step and the run that a click on it opens. */
export interface PathCard {
  readonly key: string;
  readonly whose: Whose;
  readonly run: RunView;
  readonly card: CardModel;
}

/** Both paths of a piece of work, made ready to be drawn as one. */
export interface BothPaths {
  readonly runs: { readonly first: RunView; readonly second: RunView };
  readonly shared: ReadonlySet<string>;
  /** Both drawings in one, with the keys of the cards as the ids of its steps. */
  readonly workflow: Workflow;
  readonly progress: Progress;
  readonly cards: readonly PathCard[];
}

/** The two runs of a piece of work that has two paths, or `null`. */
export function twoRuns({ runs }: Pick<WorkView, "runs">): BothPaths["runs"] | null {
  const first = runs.find(({ path }) => path === "first");
  const second = runs.find(({ path }) => path === "second");
  return first && second ? { first, second } : null;
}

// A card at work does not stand out while another one waits for the person or has failed.
function quieter(cards: readonly PathCard[]): readonly PathCard[] {
  const isUrgent = cards.some(({ card }) => card.loud === "needsYou" || card.loud === "failed");
  if (!isUrgent) return cards;
  return cards.map((one) =>
    one.card.loud === "working" ? { ...one, card: { ...one.card, loud: null } } : one,
  );
}

/** Joins the two paths. A step that both share is shown as it ended on the first one. */
export function bothPaths(
  work: Pick<WorkView, "values" | "problems" | "startedFromChat">,
  runs: BothPaths["runs"],
): BothPaths {
  const { first, second } = runs;
  const shared = sharedSteps(first, second);
  const { values, problems, startedFromChat } = work;
  const of = (run: RunView) => {
    const { workflow } = run;
    const cards = cardsOf({ workflow, run, values, problems, plainChat: null, startedFromChat });
    return cards.map((card): PathCard => {
      const whose = shared.has(card.step.id) ? "both" : run.path;
      return { key: cardKey(whose, card.step.id), whose, run, card };
    });
  };
  const cards = quieter([...of(first), ...of(second).filter(({ whose }) => whose !== "both")]);
  const states = cards.map(({ key, card, run }) => ({
    stepId: key,
    state: run.steps.find(({ stepId }) => stepId === card.step.id)?.state ?? "waiting",
  }));
  const loops = [first, second].flatMap((run) =>
    run.loops.map((loop) => {
      const keyOf = (id: string) => cardKey(shared.has(id) ? "both" : run.path, id);
      return { ...loop, from: keyOf(loop.from), backTo: keyOf(loop.backTo) };
    }),
  );
  return {
    runs,
    shared,
    workflow: joined({ first: first.workflow, second: second.workflow }, shared),
    progress: { steps: [...states, { stepId: askedKey, state: "done" }], loops },
    cards,
  };
}

/** The cards by their keys, as the canvas wants them. */
export function keyedCards({ cards, workflow }: BothPaths): readonly CardModel[] {
  const steps = new Map(workflow.steps.map((step) => [step.id, step]));
  return cards.map(({ key, card }) => ({ ...card, step: steps.get(key) ?? card.step }));
}

/** The same cards with the name of their path before their own, to say aloud what changed. */
export const cardsToSay = (both: BothPaths): readonly CardModel[] =>
  keyedCards(both).map((card, index) => {
    const whose = both.cards[index]?.whose ?? "both";
    if (whose === "both") return card;
    return { ...card, step: { ...card.step, name: `${drawnPaths[whose]}, ${card.step.name}` } };
  });
