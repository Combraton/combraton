// The names of steps in an answer. Each one is a small button that leads to the card of its step.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { createContext, use, useMemo } from "react";

import { type CardModel, cardsOf } from "../drawing/cards.ts";
import type { WorkPlace } from "../host.ts";
import { stepDot } from "../parts/state-word.tsx";
import { StepMark } from "../parts/step-mark.tsx";
import { WholeName } from "../parts/whole-name.tsx";
import { shownWorkflow } from "../work/reading.ts";
import type { OwnNames } from "./ask-chat.ts";
import { namesIn } from "./names.ts";

interface Steps {
  readonly cards: readonly CardModel[];
  readonly open: (stepId: string) => void;
  /** Makes these names lead to their cards in the words of an agent. */
  readonly names: OwnNames;
}

/** The steps of the drawing on screen, for the names below it. */
export const StepsContext = createContext<Steps>({
  cards: [],
  open: () => undefined,
  names: { find: () => [], Name: ({ name }) => name },
});

/** What `StepsContext` gets: the steps as their cards show them now. */
export function useSteps(
  work: WorkView,
  run: RunView | null,
  onPlace: (place: Partial<WorkPlace>) => void,
): Steps {
  const workflow = shownWorkflow(work, run);
  const written = JSON.stringify(workflow?.steps.map(({ name }) => name) ?? []);
  // What an answer is read into is kept with `names`, and a run changes every few seconds.
  const names = useMemo((): OwnNames => {
    const all: readonly string[] = JSON.parse(written);
    return { find: (text, isBold) => namesIn(text, all, isBold), Name: StepName };
  }, [written]);
  return {
    cards: workflow === null ? [] : cardsOf({ ...work, workflow, run, plainChat: null }),
    open: (stepId) => onPlace({ runId: run?.runId ?? null, stepId }),
    names,
  };
}

/** A step by its name, with its sign and the dot of its state. Pressed, it leads to the card. */
export function StepName({ name }: { readonly name: string }) {
  const { cards, open } = use(StepsContext);
  const card = cards.find(({ step }) => step.name === name);
  if (card === undefined) return name;
  const { step, agent, state } = card;
  // The words around the name can be old, and the dot is not.
  const word = state === null ? "Not started yet" : `${state.word} now`;
  const chip = (
    <button
      type="button"
      onClick={() => open(step.id)}
      className="inline-flex max-w-full cursor-pointer items-center gap-1.25 rounded-[7px] border border-input bg-card py-px ps-0.75 pe-1.75 align-middle text-[0.8125rem] leading-4.5 font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&>[data-sign]>span]:size-4 [&>[data-sign]>span]:rounded-sm [&_svg]:size-3"
    >
      <span data-sign className="contents">
        <StepMark agent={agent} kind={step.kind} />
      </span>
      {/* By this word the app keeps a full stop behind the name on the same line. */}
      <span data-slot="context-chip-label" className="min-w-0 truncate">
        {name}
      </span>
      <span
        aria-hidden
        className={`size-1.75 shrink-0 rounded-full ${stepDot(state?.tone ?? null)}`}
      />
      <span className="sr-only">{word}</span>
    </button>
  );
  return <WholeName name={`${name}: ${word}`}>{chip}</WholeName>;
}
