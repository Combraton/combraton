import type { Told } from "./changes-told.ts";

/** So wide must the ground be, so that the list and the drawing have room beside each other. */
export const roomForChanges = 1000;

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
