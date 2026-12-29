import type { StepDetails } from "@combraton/drawing/views";
import { useCallback } from "react";

import { useCalls } from "../calls.ts";
import { type LineCommentsProps, useHost } from "../host.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Answered, useAnswer } from "../use-answer.ts";

/**
 * What the server knows about one round of a step, `null` meaning the latest. `news` changes when
 * there may be more to ask for.
 */
export function useStepDetails(
  runId: string,
  stepId: string,
  news: string,
  round: number | null,
): Answered<StepDetails> {
  const { stepDetails } = useCalls();
  const ask = useCallback(
    () => stepDetails({ runId, stepId, round }),
    [stepDetails, runId, stepId, round],
  );
  const { value, problem } = useAnswer(ask, news);
  // Details from before would look like those of now.
  return problem ? { value: null, problem } : { value, problem };
}

// Only the files as they are now can be compared, so the lines shown may be a later round's.
function Names({ files }: { readonly files: StepDetails["changedFiles"] }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        The files as they are now are under the newest round.
      </p>
      <ul className="flex flex-col gap-1">
        {files.map((file) => (
          <li key={file.path} className="font-mono text-xs wrap-anywhere">
            {file.path}
          </li>
        ))}
      </ul>
    </>
  );
}

function Difference({ file }: { readonly file: StepDetails["changedFiles"][number] }) {
  const { Patch } = useHost();
  return (
    <section className="flex shrink-0 flex-col gap-1">
      <h3 className="font-mono text-xs wrap-anywhere">
        {file.path}, {file.how}
      </h3>
      {file.patch === null ? (
        <p className="text-xs text-muted-foreground">There are no lines to show.</p>
      ) : (
        <Patch patch={file.patch} />
      )}
    </section>
  );
}

/** The files a step changed, each with its difference. Of an earlier round, their names only. */
export function Changes({
  files,
  earlier = false,
  isWorking = false,
}: {
  readonly files: StepDetails["changedFiles"];
  readonly earlier?: boolean;
  /** Its agent is still at it, so more can come. */
  readonly isWorking?: boolean;
}) {
  if (earlier) return <Names files={files} />;
  if (files.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {isWorking ? "This step has changed no files yet." : "This step changed no files."}
      </p>
    );
  }
  return files.map((file) => <Difference key={file.path} file={file} />);
}

/** The tab "Changes" of a step: the same, with comments on the lines. */
export function ChangesTab({
  answered,
  earlier,
  isWorking,
  comments,
}: {
  readonly answered: Answered<StepDetails>;
  readonly earlier: boolean;
  readonly isWorking: boolean;
  /** Where the comments go. `null` for a step that has no chat of its own here. */
  readonly comments: Pick<LineCommentsProps, "chatId" | "step" | "canSend" | "onChat"> | null;
}) {
  const { LineComments } = useHost();
  const { value, problem } = answered;
  const files = value?.changedFiles ?? [];
  const shown =
    value === null ? (
      <Waiting answered={answered} />
    ) : (
      <Changes files={files} earlier={earlier} isWorking={isWorking} />
    );
  if (comments === null || (value === null && problem === null)) return shown;
  // Also without a line to show: a comment that was begun on one still stands there.
  return (
    <LineComments {...comments} files={earlier ? [] : files}>
      {shown}
    </LineComments>
  );
}

/** Says why the details are missing, or that they are on the way. */
export function Waiting({ answered }: { readonly answered: Answered<StepDetails> }) {
  if (answered.problem) return <ProblemNote problem={answered.problem} />;
  return <p className="text-sm text-muted-foreground">Loading…</p>;
}
