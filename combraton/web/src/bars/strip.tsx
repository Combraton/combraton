import type { ReactNode } from "react";

import { breakButtons } from "../parts/button.tsx";

// The strip never hides more than this much of the drawing: then it scrolls inside. What is taken
// off is the part of the window that the top line has.
const room = "max-h-[max(6rem,(100dvh-5.5rem)*0.45-5rem)] overflow-auto";

const edges = {
  quiet: "border-line-strong",
  bad: "border-error",
  waiting: "border-warning",
};

/** The card over a drawing, with one row for each thing there is to say. */
export function Strip({
  edge = "quiet",
  children,
}: {
  /** Red where something is broken, amber where the person stopped it. */
  readonly edge?: keyof typeof edges;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={`min-w-0 flex-[1_1_30rem] rounded-[10px] border bg-card text-[0.8125rem] text-card-foreground shadow-card *:px-2 *:not-first:border-t ${room} ${breakButtons} ${edges[edge]}`}
    >
      {children}
    </div>
  );
}

/** One line of the strip: words first, buttons after them, and below them where it is narrow. */
export const stripRow = "flex min-h-9.5 flex-wrap items-center gap-x-2 gap-y-1.5 py-1.25";
