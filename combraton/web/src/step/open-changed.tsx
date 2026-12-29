// The button that opens a file which a step changed, at the first line that it changed there.
import { firstChangedLine } from "@combraton/drawing";
import type { StepDetails } from "@combraton/drawing/views";

import { nameAndFolder } from "../files/file-words.ts";
import { OpenFile } from "../files/open-in.tsx";

/** The line is where the step left it. A later step can have moved it. */
export function OpenChanged({
  runId,
  file: { path, how, patch },
}: {
  readonly runId: string;
  readonly file: StepDetails["changedFiles"][number];
}) {
  if (how === "removed") return null;
  const line = patch === null ? null : firstChangedLine(patch);
  return (
    <OpenFile where={{ kind: "run", runId }} {...{ path, line }} name={nameAndFolder(path).name} />
  );
}
