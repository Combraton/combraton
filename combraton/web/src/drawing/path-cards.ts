// What the cards of a drawing of two paths say, and which run each of them belongs to.
import { asSentence, type Workflow } from "@combraton/drawing";
import type { PathName, RunView, WorkView } from "@combraton/drawing/views";

import { type CardModel, cardsOf, isOlderAnswer } from "./cards.ts";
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

/** What stands beside the name of each path. */
export function pathSays({ first }: BothPaths["runs"]): Readonly<Record<PathName, string>> {
  const goesOn = {
    running: "still working",
    needsYou: "waits for you",
    paused: "paused",
    done: "kept as it was",
    ended: "kept as it was",
  } as const;
  return { first: goesOn[first.state], second: "your change" };
}

// Both paths have the step, but the new one has not done it. What passed there proves nothing here,
// and a later note may say otherwise than an answer.
function sharedCard(card: CardModel, second: RunView): CardModel {
  const { step, state } = card;
  if (step.kind === "check" && state) {
    const isProved = state.tone === "proved";
    const word = `${state.word} on the first path`;
    const told = isProved || card.command !== null ? "" : card.line;
    return {
      ...card,
      state: { word, tone: isProved ? "quiet" : state.tone },
      says: told ? `${word}. ${told}` : word,
      during: null,
      command: null,
      showsCommand: false,
      line: `${told ? `${asSentence(told)} ` : ""}It did not run on the new path`,
    };
  }
  const view = second.steps.find(({ stepId }) => stepId === step.id);
  if (!isOlderAnswer(step, view, second)) return card;
  return { ...card, warning: "Your note for the new path came later and counts more there." };
}

// A card at work does not stand out while another one waits for the person or has failed. While the
// new path goes on, an old failure of the first one does not stand out either.
function quieter(all: readonly PathCard[], second: RunView): readonly PathCard[] {
  const cards = all.map((one) => {
    const isOld = one.run !== second && one.card.loud === "failed" && second.endedAt === null;
    return isOld ? { ...one, card: { ...one.card, loud: null } } : one;
  });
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
    const about = { values, problems, plainChat: null, startedFromChat };
    const cards = cardsOf({ workflow, run, shared, ...about });
    return cards.map((card): PathCard => {
      const whose = shared.has(card.step.id) ? "both" : run.path;
      const own = whose === "both" ? sharedCard(card, second) : card;
      return { key: cardKey(whose, card.step.id), whose, run, card: own };
    });
  };
  const own = of(second).filter(({ whose }) => whose !== "both");
  const cards = quieter([...of(first), ...own], second);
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
