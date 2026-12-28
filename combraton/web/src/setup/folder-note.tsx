import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";

const ofFolder: readonly string[] = ["notGit", "noCommit", "cannotRun"];

/** Says at the start of a workflow that none can run in this folder, before anything is filled in. */
export function FolderNote({ projectId }: { readonly projectId: string }) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const { problem } = useAnswer(ask, String(tries));
  // Without an answer nobody knows, and Run says it later.
  if (problem === null || !ofFolder.includes(problem.reason)) return null;
  return (
    <ProblemNote problem={problem}>
      {/* With another folder to open, nothing would be different here. */}
      {problem.offer ? null : (
        <Button size="small" onClick={() => setTries((now) => now + 1)}>
          Try again
        </Button>
      )}
    </ProblemNote>
  );
}
