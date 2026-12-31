import type { WorkRow } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { scrollIntoSight } from "../parts/into-sight.ts";
import { WholeName } from "../parts/whole-name.tsx";
import { WorkWords } from "./work-item.tsx";

const intoSight = (node: HTMLElement | null) => scrollIntoSight(node);

/** A piece of work among the results of a search. The focus stays in the field, as for a found chat. */
export function WorkOption({
  row,
  time,
  places,
  id,
  selected,
  byKeyboard,
  onHighlight,
  onSelect,
}: {
  readonly row: WorkRow;
  readonly time: ReactNode;
  readonly places: readonly string[];
  /** The field names its selected result by this. */
  readonly id: string;
  readonly selected: boolean;
  /** Whether the arrow keys chose it. It then shows a ring and comes into view. */
  readonly byKeyboard: boolean;
  readonly onHighlight: () => void;
  readonly onSelect: () => void;
}) {
  const look = `${selected ? "bg-sidebar-row-active forced-colors:outline-2 forced-colors:-outline-offset-2" : "hover:bg-sidebar-row-hover"} ${byKeyboard ? "ring-2 ring-ring ring-inset" : ""}`;
  return (
    <li role="presentation" ref={byKeyboard ? intoSight : undefined} className="list-none">
      <WholeName name={row.title}>
        <button
          type="button"
          role="option"
          id={id}
          tabIndex={-1}
          aria-selected={selected}
          onMouseMove={onHighlight}
          onPointerDown={(event) => event.preventDefault()}
          onClick={onSelect}
          className={`flex w-full cursor-pointer items-start gap-2 rounded-md px-2.5 py-1.5 text-left text-sidebar-foreground outline-none ${look}`}
        >
          <WorkWords row={row} time={time} places={places} />
        </button>
      </WholeName>
    </li>
  );
}
