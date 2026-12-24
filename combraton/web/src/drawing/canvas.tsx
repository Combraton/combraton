import { rowsOf, type Workflow } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { type ReactNode, useRef } from "react";

import { Arrows } from "./arrows.tsx";
import { Card } from "./card.tsx";
import { type CardModel, spokenLabel } from "./cards.ts";
import { LoopNotes } from "./loop-notes.tsx";
import { useBoxes } from "./use-boxes.ts";
import { useRoving } from "./use-roving.ts";

// With loops, their words get a column at the side as soon as there is room for one.
const sideColumn =
  "@xl:grid-cols-[minmax(0,1fr)_minmax(0,14rem)] @4xl:grid-cols-[minmax(0,1fr)_18rem]";

interface CanvasProps {
  readonly workflow: Workflow;
  readonly run: RunView | null;
  readonly cards: readonly CardModel[];
  readonly openId: string | null;
  readonly onOpen: (stepId: string) => void;
  /** What stands inside a card that asks the person something. */
  readonly answers: (card: CardModel) => ReactNode;
}

/** The cards in rows from top to bottom, with their arrows. The arrow keys move between them. */
export function Canvas({ workflow, run, cards, openId, onOpen, answers }: CanvasProps) {
  const root = useRef<HTMLDivElement>(null);
  const rows = rowsOf(workflow);
  const boxes = useBoxes(root, rows.flat().join(" "));
  const first = cards.find((card) => card.loud)?.step.id ?? rows[0]?.[0];
  const { tabbable, setFocused, move } = useRoving(root, rows, first, openId);
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  const card = (id: string) => {
    const found = cards.find((one) => one.step.id === id);
    if (!found) return null;
    return (
      <Card
        key={id}
        card={found}
        label={spokenLabel(found, found.step.after.map(nameOf))}
        open={openId === id}
        tabbable={tabbable === id}
        onOpen={() => onOpen(id)}
        onFocus={() => setFocused(id)}
      >
        {answers(found)}
      </Card>
    );
  };
  const loops = workflow.loops.length > 0;
  return (
    <div
      ref={root}
      role="group"
      aria-label="The drawing"
      onKeyDown={move}
      className={`relative isolate flex flex-col gap-7 ps-4 ${loops ? "pe-10 @xl:pe-0" : "pe-4"}`}
    >
      <Arrows workflow={workflow} boxes={boxes} />
      {rows.map((ids) => (
        <div key={ids.join(" ")} className={`grid items-center gap-y-2 ${loops ? sideColumn : ""}`}>
          {/* Cards that had to stack keep room between them for the words of an arrow. */}
          <div className="flex flex-wrap items-stretch justify-center gap-x-4 gap-y-7">
            {ids.map(card)}
          </div>
          {loops ? <LoopNotes workflow={workflow} run={run} ids={ids} /> : null}
        </div>
      ))}
    </div>
  );
}
