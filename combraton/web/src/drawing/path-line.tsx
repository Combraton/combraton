// In the line over a drawing with two paths: which of them it shows, and how the second one came.
import type { PathName, RunView } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { Choice } from "../parts/choice.tsx";
import { WholeName } from "../parts/whole-name.tsx";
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
    <>
      <Choice
        label="Which path this drawing shows"
        options={options}
        value={shown}
        onChange={onShow}
      />
      {children}
      {branchedFrom && shown !== "first" ? (
        // A long note is whole on the receipt and in the tip. Here it leaves the drawing its room. It has a
        // row of its own at the end, so that the buttons of the line stand beside the switch.
        <WholeName name={branchWords(branchedFrom, workflow)}>
          <p className="order-last line-clamp-2 basis-full wrap-anywhere">
            {branchWords(branchedFrom, workflow)}
          </p>
        </WholeName>
      ) : null}
    </>
  );
}
