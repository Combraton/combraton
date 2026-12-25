// Above a drawing with two paths: which one it shows, and how the second one came.
import type { RunView, WorkView } from "@combraton/drawing/views";

import { shownRun } from "../receipt/shown.ts";
import { branchWords } from "../receipt/words.ts";
import { PathSwitch } from "../work/path-switch.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";

/** The switch between the paths, with the person's note on the path that was tried beside the first. */
export function PathLine({
  work,
  run,
  onPlace,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly onPlace: WorkScreenProps["onPlace"];
}) {
  // The note is shown as on the receipt, with no sign in it that hides or turns letters.
  const { branchedFrom, workflow } = shownRun(run);
  return (
    <div className="flex max-w-full flex-col gap-1 self-start text-[0.8125rem]">
      <div className="flex">
        <PathSwitch
          label="Which path this drawing shows"
          runs={work.runs}
          run={run}
          page="drawing"
          onPlace={onPlace}
        />
      </div>
      {branchedFrom ? (
        <p className="self-start rounded-md bg-ground px-1.5 wrap-anywhere text-muted-foreground">
          {branchWords(branchedFrom, workflow)}
        </p>
      ) : null}
    </div>
  );
}
