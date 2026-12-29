// The plus on the arrow below the open card, and the kinds of step that it adds there.
import { PlusIcon } from "lucide-react";

import { Menu, type MenuEntry } from "../parts/menu.tsx";
import type { StepKind } from "./step-edits.ts";

const kinds: readonly (readonly [StepKind, string])[] = [
  ["review", "A review"],
  ["agent", "An agent"],
  ["check", "A command"],
  ["question", "A question to you"],
];

/** One entry of a menu for each kind of step that can be added. */
export const kindEntries = (add: (kind: StepKind) => void): readonly MenuEntry[] =>
  kinds.map(([kind, says]) => ({ says, onPick: () => add(kind) }));

/** The plus itself, half way to the next row of cards. It stands inside the card that it belongs to. */
export const AddHere = ({
  name,
  onAdd,
}: {
  /** The name of the step that the new one comes after. */
  readonly name: string;
  readonly onAdd: (kind: StepKind) => void;
}) => (
  <div
    data-add-here
    className="absolute top-full left-1/2 mt-3.75 flex -translate-1/2 before:absolute before:bottom-1/2 before:left-1/2 before:-z-1 before:h-3.75 before:w-0.5 before:-translate-x-1/2 before:bg-line-loud"
  >
    <Menu
      label={`Add a step after ${name}`}
      sign={<PlusIcon aria-hidden />}
      isBesideCard
      parts={[{ title: "Add a step here", entries: kindEntries(onAdd) }]}
      className="size-6.5! rounded-full! border-foreground! bg-card! text-foreground!"
    />
  </div>
);
