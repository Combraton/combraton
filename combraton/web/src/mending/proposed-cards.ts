// The drawing as it would be after a press on "Apply": its cards, and beside them those that would go.
import type { Workflow } from "@combraton/drawing";
import type { PressOfProposal, RunView, WorkView } from "@combraton/drawing/views";

import { type CardModel, type Cards, cardsOf } from "../drawing/cards.ts";
import { type Box, cardWidth, usualHeight } from "../drawing/geometry.ts";
import { rowsSeen } from "../drawing/keys.ts";
import type { Layout } from "../drawing/places.ts";
import { filledLabels } from "../drawing/words.ts";
import { drawingWithoutKeys } from "../work/work-without-keys.ts";
import type { StepChange } from "./change-sign.tsx";
import { stepRowsOf } from "./proposal-rows.ts";

/** A proposed drawing, ready to be drawn. */
export interface ProposedDrawing {
  /** The run that would go on with it, or `null`: it would start nothing. */
  readonly run: RunView | null;
  /** The drawing after the press. The steps that would go are not in it. */
  readonly workflow: Workflow;
  /** The cards of all steps, also of those that would go. */
  readonly cards: readonly CardModel[];
  readonly gone: readonly string[];
  readonly signs: ReadonlyMap<string, StepChange>;
}

// What goes has not begun, or it could not go. So its card has no state, only that it goes.
function goneCard(card: CardModel, before: Workflow): CardModel {
  const hasLoop = before.loops.some(({ from }) => from === card.step.id);
  const says = hasLoop ? "Goes away, with its loop" : "Goes away";
  const quiet = { uses: null, during: null, command: null, showsCommand: false, leads: null };
  return { ...card, ...quiet, line: "", state: null, says };
}

/** The drawing that this press would make, read from the press alone. */
export function proposedDrawing(
  can: PressOfProposal,
  work: Pick<WorkView, "runs" | "values" | "startedFromChat">,
  runId: string | null,
  usedBy?: Cards["usedBy"],
): ProposedDrawing {
  const { values, startedFromChat } = work;
  const isOfRun = can.on === "run" || can.on === "afterEnd";
  const ran = isOfRun ? work.runs.find((one) => one.runId === runId) : undefined;
  // A run that is over would go on, so nothing of it stands there as left out.
  const run = ran ? { ...ran, endedAt: null } : null;
  const asShown = (drawing: Workflow) => filledLabels(drawingWithoutKeys(drawing), values);
  const [before, workflow] = [asShown(can.before), asShown(can.after)];
  const about = { run, values, startedFromChat, plainChat: null, ...(usedBy && { usedBy }) };
  const signs = new Map(stepRowsOf(can, values).map(({ stepId, what }) => [stepId, what]));
  const own = cardsOf({ ...about, workflow, problems: can.stillWrong });
  const old = cardsOf({ ...about, workflow: before, problems: [] });
  const isNewCommand = ({ step }: CardModel) =>
    can.commands.some(({ stepId }) => stepId === step.id);
  const gone = old.filter(({ step }) => signs.get(step.id) === "Removed");
  return {
    run,
    workflow,
    cards: [
      ...own.map((card) => (isNewCommand(card) ? { ...card, showsCommand: true } : card)),
      ...gone.map((card) => goneCard(card, before)),
    ],
    gone: gone.map(({ step }) => step.id),
    signs,
  };
}

/** Puts the cards of the steps that would go in a column of their own, right of everything else. */
export function withGone(
  layout: Layout,
  { gone, cards }: Pick<ProposedDrawing, "gone" | "cards">,
  heights: ReadonlyMap<string, number>,
  text: number,
): Layout {
  if (gone.length === 0) return layout;
  const left = layout.width + 14 * text;
  const all = new Map<string, Box>(layout.cards);
  let free = 12;
  for (const id of gone) {
    const after = cards.find(({ step }) => step.id === id)?.step.after ?? [];
    // Beside what it had waited for, or below the one that goes too.
    const beside = after.flatMap((one) => layout.cards.get(one)?.bottom ?? []);
    const top = Math.max(free, ...beside);
    const bottom = top + (heights.get(id) ?? usualHeight * text);
    all.set(id, { left, top, right: left + cardWidth * text, bottom });
    free = bottom + 30 * text;
  }
  return {
    ...layout,
    width: left + cardWidth * text + 12,
    height: Math.max(layout.height, ...[...all.values()].map(({ bottom }) => bottom + 12)),
    cards: all,
    order: [...layout.order, ...gone],
    rows: rowsSeen(all, usualHeight * text),
  };
}

/** How many steps would be new, others or gone: "1 new, 1 changed, 1 removed." */
export function countWords(signs: ReadonlyMap<string, StepChange>): string {
  const all = [...signs.values()];
  const words = (["New", "Changed", "Removed"] as const).flatMap((what) => {
    const count = all.filter((one) => one === what).length;
    return count === 0 ? [] : [`${count} ${what.toLowerCase()}`];
  });
  return words.length === 0 ? "No step is another one." : `${words.join(", ")}.`;
}
