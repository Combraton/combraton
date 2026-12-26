import type { ReactNode } from "react";

import { breakButtons } from "../parts/button.tsx";
import { SoftScroll } from "../parts/soft-scroll.tsx";
import { stripRoom } from "./room.ts";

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
    <SoftScroll
      className={`min-w-0 flex-[1_1_30rem] overflow-hidden rounded-[10px] border bg-card text-[0.8125rem] text-card-foreground shadow-card ${breakButtons} ${edges[edge]}`}
      inner={`*:px-2 *:not-first:border-t ${stripRoom}`}
    >
      {children}
    </SoftScroll>
  );
}

/** One line of the strip: words first, buttons after them, and below them where it is narrow. */
export const stripRow = "flex min-h-9.5 flex-wrap items-center gap-x-2 gap-y-1.5 py-1.25";
