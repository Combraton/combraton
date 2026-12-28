import type { ProjectView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";

/** Why no run can work in the folder of a project, with a button that looks again where that helps. */
export function NoRunHere({
  refusal,
  onAgain,
}: {
  readonly refusal: NonNullable<ProjectView["refusal"]>;
  readonly onAgain: () => void;
}) {
  return (
    <ProblemNote problem={refusal}>
      {/* With another folder to open, nothing would be different here. */}
      {refusal.offer ? null : (
        <Button size="small" onClick={onAgain}>
          Try again
        </Button>
      )}
    </ProblemNote>
  );
}

/** Says at the start of a workflow that none can run in this folder, before anything is filled in. */
export function FolderNote({ projectId }: { readonly projectId: string }) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const { value } = useAnswer(ask, String(tries));
  // Without an answer nobody knows, and Run says it later.
  if (!value?.refusal) return null;
  return <NoRunHere refusal={value.refusal} onAgain={() => setTries((now) => now + 1)} />;
}
