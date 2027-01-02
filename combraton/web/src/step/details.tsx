import { isInLfs, noFileChanged, showSigns } from "@combraton/drawing";
import type { StepDetails } from "@combraton/drawing/views";
import { useMemo } from "react";

import { useCalls } from "../calls.ts";
import { cannotShow } from "../files/file-words.ts";
import { follower, useFollowed } from "../files/follower.ts";
import { useHost } from "../host.ts";
import type { LineCommentsProps } from "../line-comments.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import type { Answered } from "../use-answer.ts";
import { SteadyBox, useSteadyLines } from "./steady-lines.tsx";

/** What is known of a round of a step. `last` is the answer from before a problem. */
export interface AnsweredDetails extends Answered<StepDetails> {
  readonly last: StepDetails | null;
  /** Asks once more. */
  readonly again: () => void;
}

/**
 * What the server knows about one round of a step, `null` meaning the latest. `news` changes when
 * there may be more to ask for.
 */
export function useStepDetails(
  runId: string,
  stepId: string,
  news: string,
  round: number | null,
): AnsweredDetails {
  const { stepDetails } = useCalls();
  const question = useMemo(
    () => follower(() => stepDetails({ runId, stepId, round })),
    [stepDetails, runId, stepId, round],
  );
  const { value: last, problem } = useFollowed(question, news);
  // Details from before would look like those of now.
  return { value: problem ? null : last, problem, last, again: question.again };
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
            {showSigns(file.path)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** What stands beside a file, and in place of its lines when there are none. */
type FileParts = Pick<LineCommentsProps, "renderOpen" | "renderPicture">;

// Nobody wrote the small text that git has for a file in Git LFS, so its lines say nothing.
const withoutSmallText = (file: StepDetails["changedFiles"][number]) =>
  file.patch !== null && isInLfs(file.patch) ? { ...file, patch: null, content: file.patch } : file;

function Difference({
  file,
  files,
  renderOpen,
  renderPicture,
}: FileParts & {
  readonly file: StepDetails["changedFiles"][number];
  readonly files: StepDetails["changedFiles"];
}) {
  const { Patch } = useHost();
  return (
    <section className="flex shrink-0 flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 font-mono text-xs wrap-anywhere">
          {showSigns(file.path)}, {file.how}
        </h3>
        {renderOpen?.(file)}
      </div>
      {file.patch === null ? (
        (renderPicture?.(file, files) ?? (
          <p className="text-xs text-muted-foreground">{cannotShow}</p>
        ))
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
  ...parts
}: FileParts & {
  readonly files: StepDetails["changedFiles"];
  readonly earlier?: boolean;
  /** Its agent is still at it, so more can come. */
  readonly isWorking?: boolean;
}) {
  if (earlier) return <Names files={files} />;
  if (files.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {/* It names the folder, because a step can have made files outside of it. */}
        {isWorking ? "This step has changed no files yet." : noFileChanged}
      </p>
    );
  }
  return files.map((file) => <Difference key={file.path} {...{ file, files }} {...parts} />);
}

/** The tab "Changes" of a step: the same, with comments on the lines. */
export function ChangesTab({
  answered,
  round,
  earlier,
  isWorking,
  comments,
  ...parts
}: FileParts & {
  readonly answered: AnsweredDetails;
  /** The round that the person looks at. */
  readonly round: number;
  readonly earlier: boolean;
  readonly isWorking: boolean;
  /** Where the comments go. `null` for a step that has no chat of its own here. */
  readonly comments: Pick<LineCommentsProps, "chatId" | "step" | "canSend" | "onChat"> | null;
}) {
  const { LineComments } = useHost();
  const { problem } = answered;
  const { box, files: steady, isOld, showNewest } = useSteadyLines(answered, round);
  const files = useMemo(() => steady?.map(withoutSmallText) ?? null, [steady]);
  const shown = files === null ? null : <Changes {...{ files, earlier, isWorking }} {...parts} />;
  const isWaiting = files === null && problem === null;
  return (
    <SteadyBox {...{ box, isOld }} onNewest={showNewest}>
      {files === null || problem ? <Waiting answered={answered} /> : null}
      {comments === null || isWaiting ? (
        shown
      ) : (
        // Also without a line to show: a comment that was begun on one still stands there.
        <LineComments {...comments} files={earlier ? [] : (files ?? [])} {...parts}>
          {shown}
        </LineComments>
      )}
    </SteadyBox>
  );
}

/** Says why the details are missing, or that they are on the way. */
export function Waiting({
  answered: { problem, again },
}: {
  readonly answered: Pick<AnsweredDetails, "problem" | "again">;
}) {
  if (problem) {
    return (
      <ProblemNote problem={problem}>
        <Button size="small" onClick={again}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  return <p className="text-sm text-muted-foreground">Loading…</p>;
}
