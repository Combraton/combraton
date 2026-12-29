// The button that opens a file which a step changed, at the first line that it changed there.
import { firstChangedLine } from "@combraton/drawing";
import type { RunView, StepDetails } from "@combraton/drawing/views";

import { nameAndFolder } from "../files/file-words.ts";
import { OpenFile } from "../files/open-in.tsx";
import { useRunFiles } from "../files/run-files.ts";

interface OpenChangedProps {
  readonly run: RunView;
  readonly file: StepDetails["changedFiles"][number];
}

function Open({ run: { runId }, file: { path, patch } }: OpenChangedProps) {
  const line = patch === null ? null : firstChangedLine(patch);
  return (
    <OpenFile where={{ kind: "run", runId }} {...{ path, line }} name={nameAndFolder(path).name} />
  );
}

// After a merge the files are in the project, and that can have left the app since.
function OpenInProject(props: OpenChangedProps) {
  const { value } = useRunFiles(props.run);
  return value?.place.folder === null ? null : <Open {...props} />;
}

/** The line is where the step left it. A later step can have moved it. */
export function OpenChanged(props: OpenChangedProps) {
  const { run, file } = props;
  if (file.how === "removed") return null;
  return run.mergedAt === null ? <Open {...props} /> : <OpenInProject {...props} />;
}
