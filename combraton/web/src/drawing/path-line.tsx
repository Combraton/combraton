// Above a drawing with two paths: which of them it shows, and how the second one came.
import type { PathName, RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Choice } from "../parts/choice.tsx";
import { shownRun } from "../receipt/shown.ts";
import { branchWords } from "../receipt/words.ts";
import { drawnPaths } from "./two-paths.ts";

/** What a drawing with two paths can show: both of them, or one alone. */
export type ShownPaths = "both" | PathName;

const options = [
  { value: "both", label: "Both" },
  { value: "first", label: drawnPaths.first },
  { value: "second", label: drawnPaths.second },
] as const;

/**
 * The switch between the paths, what the drawing is for beside it, and below them the person's note on
 * the path that was tried beside the first.
 */
export function PathLine({
  shown,
  second,
  onShow,
  children,
}: {
  readonly shown: ShownPaths;
  readonly second: RunView;
  readonly onShow: (shown: ShownPaths) => void;
  readonly children?: ReactNode;
}) {
  // The note is shown as on the receipt, with no sign in it that hides or turns letters.
  const { branchedFrom, workflow } = shownRun(second);
  return (
    <div className="pointer-events-none! flex max-w-full flex-col gap-1 text-[0.8125rem] *:pointer-events-auto">
      <div className="pointer-events-none! flex flex-wrap items-center gap-x-2 gap-y-1 *:pointer-events-auto">
        <Choice
          label="Which path this drawing shows"
          options={options}
          value={shown}
          onChange={onShow}
        />
        {/* In the middle beside the switch, or below it where there is no room. */}
        <div className="pointer-events-none! flex max-w-full min-w-0 flex-auto">{children}</div>
      </div>
      {branchedFrom && shown !== "first" ? (
        <p className="self-start rounded-md bg-ground px-1.5 wrap-anywhere text-muted-foreground">
          {branchWords(branchedFrom, workflow)}
        </p>
      ) : null}
    </div>
  );
}
