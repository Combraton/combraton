import type { ReactNode } from "react";

import { breakButtons } from "../parts/button.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";

// Never more than this much of the drawing. The words scroll first, so that the buttons stay.
const card = [
  "flex max-h-[max(6rem,(100dvh-5.5rem)*0.35)] min-h-16 max-w-full items-center gap-x-3.5 gap-y-2",
  "overflow-auto rounded-2xl border bg-card py-2.25 ps-3.5 pe-2.5 text-card-foreground shadow-raised",
  "@max-lg:w-full @max-lg:flex-col @max-lg:items-stretch",
  breakButtons,
].join(" ");

/**
 * The bar under a drawing: tools on the left, two lines about now, and the buttons. It is as wide as
 * what is in it. On a phone it takes the whole width, with the words above the buttons.
 */
export function Bar({
  tools,
  above,
  words,
  children,
}: {
  /** What changes the drawing. Only a draft has it. */
  readonly tools?: ReactNode;
  /** What stands over the bar for a while, or belongs to a button in it. */
  readonly above?: ReactNode;
  readonly words: ReactNode;
  /** The buttons. */
  readonly children?: ReactNode;
}) {
  return (
    <div
      data-covers
      ref={keepKeyboard}
      tabIndex={-1}
      className="relative flex max-w-full flex-col items-center gap-2 outline-none @max-lg:w-full"
    >
      {above}
      <div className={card}>
        <div className="flex min-h-10 min-w-40 flex-auto @max-lg:min-w-0 flex-wrap items-center gap-x-3.5 gap-y-2 overflow-auto">
          {tools ? (
            <div className="flex items-center gap-1.5 self-stretch border-e pe-3.5">{tools}</div>
          ) : null}
          <div className="flex min-w-0 flex-auto flex-col text-[0.8125rem] wrap-anywhere *:max-w-[34rem] @max-lg:basis-48">
            {words}
          </div>
        </div>
        {children ? (
          <div className="flex flex-wrap items-center justify-end gap-2 empty:hidden @max-lg:shrink-0">
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The first line of the bar. */
export const barTitle = "text-sm font-bold";

/** The quiet line under it. */
export const barLine = "text-muted-foreground";
