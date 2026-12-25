import type { ReactNode } from "react";

import { keepKeyboard } from "../parts/keep-keyboard.ts";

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
      ref={keepKeyboard}
      tabIndex={-1}
      className="relative flex max-w-full flex-col items-center gap-2 outline-none @max-lg:w-full"
    >
      {above}
      <div className="flex max-h-[45dvh] min-h-16 max-w-full flex-wrap items-center gap-x-3.5 gap-y-2 overflow-auto rounded-2xl border bg-card py-2.25 ps-3.5 pe-2.5 text-card-foreground shadow-raised @max-lg:w-full">
        {tools ? (
          <div className="flex gap-1.5 self-stretch border-e pe-3.5 *:items-center">{tools}</div>
        ) : null}
        <div className="flex min-w-0 flex-auto flex-col text-[0.8125rem] wrap-anywhere *:max-w-[34rem] @max-lg:basis-48">
          {words}
        </div>
        {children ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden @max-lg:w-full @max-lg:justify-end">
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
