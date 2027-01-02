import type { ReactNode } from "react";

import { breakButtons } from "../parts/button.tsx";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { barRoom } from "./room.ts";

interface BarProps {
  /** What changes the drawing. Only a draft has it. */
  readonly tools?: ReactNode;
  /** What stands over the bar for a while, or belongs to a button in it. */
  readonly above?: ReactNode;
  /** A small button that has to stay in sight. On a phone it stands before everything else. */
  readonly first?: ReactNode;
  /** The name of the path that it speaks of, where the drawing shows two. */
  readonly path?: string | undefined;
  readonly words: ReactNode;
  /** The buttons. */
  readonly children?: ReactNode;
}

/**
 * The bar under a drawing: tools on the left, two lines about now, and the buttons. It is as wide as
 * what is in it. On a phone it takes the whole width, with the words above the buttons.
 */
export function Bar({ tools, above, first, path, words, children }: BarProps) {
  return (
    <div
      data-covers
      ref={keepKeyboard}
      tabIndex={-1}
      className="relative flex max-w-full flex-col items-center gap-2 outline-none @max-lg:w-full"
    >
      {above}
      <SoftScroll
        className={`max-w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-raised @max-lg:w-full ${breakButtons}`}
        inner={`flex min-h-16 items-center gap-x-3.5 gap-y-2 py-2.25 ps-3.5 pe-2.5 @max-lg:flex-col @max-lg:items-stretch ${barRoom}`}
      >
        <Say {...{ tools, first, path, words }} />
        {children ? (
          <div className="flex flex-wrap items-center justify-end gap-2 empty:hidden @max-lg:shrink-0">
            {children}
          </div>
        ) : null}
      </SoftScroll>
    </div>
  );
}

// A line between the tools and the words. It stands before the words, so when they go to a row of
// their own it lies outside of what is seen, and never stands alone.
const divider =
  "relative before:absolute before:inset-y-0 before:-start-3.5 before:border-s before:border-border @max-lg:before:hidden";

// The words scroll first, so that the buttons beside them stay.
function Say({ tools, first, path, words }: Pick<BarProps, "tools" | "first" | "path" | "words">) {
  return (
    <SoftScroll
      className="flex min-h-9 min-w-40 flex-auto flex-col justify-center @max-lg:min-w-0"
      inner="flex min-h-0 flex-wrap items-center gap-x-3.5 gap-y-2"
    >
      {tools ? (
        <div className="flex flex-wrap items-center gap-1.5 self-stretch pe-3.5 @max-lg:pe-0">
          {tools}
        </div>
      ) : null}
      {first ? (
        // Between the tools and the words it keeps clear of the line that divides them.
        <div className="empty:hidden @max-lg:-order-1 @lg:pe-3.5 @3xl:order-1 @3xl:pe-0">
          {first}
        </div>
      ) : null}
      <div
        className={`flex min-w-0 flex-auto flex-col text-[0.8125rem] wrap-anywhere *:max-w-[34rem] @max-lg:basis-48 ${tools ? divider : ""}`}
      >
        {path ? <p className="text-xs font-semibold text-muted-foreground">{path}</p> : null}
        {words}
      </div>
    </SoftScroll>
  );
}

/** The first line of the bar. */
export const barTitle = "text-sm font-bold";

/** The quiet line under it. */
export const barLine = "text-muted-foreground";

/** A way to somewhere else inside a sentence of a bar. */
export const barLink =
  "cursor-pointer rounded-sm text-start underline decoration-line-loud underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring";
