import { SquareIcon } from "lucide-react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useSend } from "../use-send.ts";

/** Stops the agent or command of one step. The run then waits for the person. */
export function StopStep({ runId, stepId }: { readonly runId: string; readonly stepId: string }) {
  const { stopStep } = useCalls();
  const sending = useSend();
  return (
    <>
      <Button
        size="small"
        disabled={sending.off}
        onClick={() => void sending.send(() => stopStep({ runId, stepId }))}
      >
        <SquareIcon aria-hidden />
        Stop
      </Button>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </>
  );
}
