// Above a drawing with two paths: which of them it shows, and how the second one came.
import type { PathName, RunView } from "@combraton/drawing/views";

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

/** The switch between the paths, with the person's note on the path that was tried beside the first. */
export function PathLine({
  shown,
  second,
  onShow,
}: {
  readonly shown: ShownPaths;
  readonly second: RunView;
  readonly onShow: (shown: ShownPaths) => void;
}) {
  // The note is shown as on the receipt, with no sign in it that hides or turns letters.
  const { branchedFrom, workflow } = shownRun(second);
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex">
        <Choice
          label="Which path this drawing shows"
          options={options}
          value={shown}
          onChange={onShow}
        />
      </div>
      {branchedFrom && shown !== "first" ? (
        <p className="text-muted-foreground">{branchWords(branchedFrom, workflow)}</p>
      ) : null}
    </div>
  );
}
