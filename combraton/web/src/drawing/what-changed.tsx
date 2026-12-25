import type { Workflow } from "@combraton/drawing";

import type { Told } from "./changes-told.ts";
import { layoutOf } from "./places.ts";
import { freeGround, readable } from "./view.ts";

// As wide as `Stage` makes the list, with the room at its left.
const listWidth = (ground: number) => 16 + Math.max(196, Math.min(ground / 2 - 400, 290));

/** Whether the drawing can be read beside the list on a ground of this width, with no card below it. */
export function hasRoomForChanges(workflow: Workflow, width: number): boolean {
  if (width < 1000) return false;
  const covered = { top: 0, bottom: 0, left: listWidth(width) };
  const free = freeGround({ width, height: 0 }, covered);
  return layoutOf(workflow, new Map()).width * readable <= free.width;
}

/** What the steps of a run told, newest first, beside its drawing. The cards say all of it too. */
export function WhatChanged({
  told,
  onOpen,
}: {
  readonly told: readonly Told[];
  readonly onOpen: (stepId: string) => void;
}) {
  return (
    <section aria-label="What changed" className="flex min-h-0 flex-col">
      <h2 className="mb-2 self-start rounded-full bg-ground pe-2 text-[0.8125rem] font-semibold text-muted-foreground">
        What changed
      </h2>
      <ol className="min-h-0 overflow-auto pe-1 pb-7 mask-[linear-gradient(#000_calc(100%-28px),transparent)]">
        {told.map(({ stepId, head, rest, name }) => (
          <li key={stepId} className="mb-2">
            <button
              type="button"
              onClick={() => onOpen(stepId)}
              className="flex w-full cursor-pointer flex-col gap-0.5 rounded-[10px] border bg-card px-[11px] py-2 text-left outline-none hover:border-line-loud focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <b className="text-[0.84375rem] leading-[1.35] wrap-anywhere">{head}</b>
              {rest === "" ? null : (
                <span className="line-clamp-2 text-[0.8125rem] leading-[1.4] wrap-anywhere text-soft">
                  {rest}
                </span>
              )}
              <span className="text-xs wrap-anywhere text-muted-foreground">{name}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
