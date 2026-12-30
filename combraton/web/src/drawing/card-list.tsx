import type { Workflow } from "@combraton/drawing";
import type { ComponentProps, HTMLAttributes, ReactNode } from "react";

import type { CardSign } from "../mending/change-sign.tsx";
import { useLost } from "../parts/lost.ts";
import { Card } from "./card.tsx";
import { type CardModel, seenAt, spokenLabel } from "./cards.ts";
import type { Layout } from "./places.ts";
import { spokenPath, type Whose } from "./two-paths.ts";
import type { useRoving } from "./use-roving.ts";
import type { Progress } from "./words.ts";

interface CardsProps {
  readonly workflow: Workflow;
  readonly run: Progress | null;
  readonly cards: readonly CardModel[];
  readonly layout: Layout;
  readonly roving: ReturnType<typeof useRoving>;
  readonly openId: string | null;
  readonly onOpen: (stepId: string) => void;
  /** What stands inside a card that asks the person something. */
  readonly answers: (card: CardModel) => ReactNode;
  /** On a drawing of two paths: whose card this is. */
  readonly whoseOf?: (id: string) => Whose;
  /** What a card shows of being moved and connected, and what the pointer does with all of them. */
  readonly handsOf?: (
    id: string,
    name: string,
  ) => Pick<ComponentProps<typeof Card>, "mark" | "isMoved" | "port">;
  readonly press?: HTMLAttributes<HTMLElement>;
  /** What a proposal would do with a step, or has done, by the id of its card. */
  readonly signs?: ReadonlyMap<string, CardSign>;
}

/** The cards, in the order in which the keyboard and a screen reader go through them. */
export function Cards(props: CardsProps) {
  const { workflow, run, cards, layout, roving, openId, onOpen, answers } = props;
  const { whoseOf, handsOf, press, signs } = props;
  const lost = useLost();
  const nameOf = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;
  return (
    <div className="contents" onKeyDown={roving.move} {...press}>
      {layout.order.map((id) => {
        const found = cards.find((one) => one.step.id === id);
        const place = layout.cards.get(id);
        if (!found || !place) return null;
        const card = seenAt(found, lost);
        const whose = whoseOf?.(id);
        const said = spokenLabel(card, card.step.after.map(nameOf));
        const sign = signs?.get(id);
        const first = [whose && spokenPath(card, whose), sign?.says].filter(Boolean);
        return (
          <Card
            key={id}
            card={card}
            place={place}
            draft={run === null}
            whose={whose}
            sign={sign}
            label={[...first, said].join(". ")}
            open={openId === id}
            tabbable={roving.tabbable === id}
            onOpen={() => onOpen(id)}
            onFocus={() => roving.setFocused(id)}
            {...handsOf?.(id, nameOf(id))}
          >
            {answers(card)}
          </Card>
        );
      })}
    </div>
  );
}
