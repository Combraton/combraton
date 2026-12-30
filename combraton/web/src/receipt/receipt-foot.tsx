// What can be done with the receipt that was just read. It stays at the lower edge of the page.
import type { Receipt, RunView } from "@combraton/drawing/views";

import { useIsOld } from "../again/all-runs.ts";
import { BranchButton, canBranch } from "../compare/branch-button.tsx";
import { showNewPath } from "../drawing/new-path.tsx";
import { PageButtons } from "../parts/page.tsx";
import { PublishButtons } from "../publish/publish-buttons.tsx";
import type { WorkScreenProps } from "../work/work-screen-props.ts";
import { TakeBeside } from "./take-beside.tsx";
import type { Merged } from "./take-notes.tsx";
import type { Typed } from "./typed.ts";

interface FootProps extends WorkScreenProps {
  readonly run: RunView;
  readonly receipt: Receipt | null;
  /** A merge was answered here, whether or not the run already says so. */
  readonly isTaken: boolean;
  /** What the person typed in the questions behind these buttons. */
  readonly typed: Typed;
  readonly onTyped: (change: Partial<Typed>) => void;
  readonly onTaken: (result: Merged) => void;
}

/** Merging with what nobody checked above it, and the other ways on from here. */
export function ReceiptFoot(props: FootProps) {
  const { work, run, receipt, isTaken, typed, onTyped, onPlace, onTaken } = props;
  const paths = work.runs.length;
  const isMerged = isTaken || work.runs.some((one) => one.mergedAt !== null);
  const canTake = !isMerged && (paths > 1 || receipt?.files.length !== 0);
  const canPublish = receipt !== null && receipt.files.length > 0 && !run.folderRemoved;
  const isOld = useIsOld(run.runId);
  const canStart = paths === 1 && !isMerged && canBranch(run) && !isOld;
  if (!canTake && !canPublish && !canStart && paths === 1) return null;
  const others = (
    <>
      {canPublish ? (
        <PublishButtons key={`publish ${run.runId}`} {...{ work, run, receipt, typed, onTyped }} />
      ) : null}
      <BranchButton
        {...{ run, canStart }}
        onCompare={paths > 1 ? () => onPlace({ page: "compare" }) : null}
        chosen={typed.branch}
        onChosen={(branch) => onTyped({ branch })}
        onStarted={showNewPath(onPlace)}
      />
    </>
  );
  return (
    <PageButtons underSheet>
      {canTake ? (
        <TakeBeside key={run.runId} {...{ run, paths, onTaken }}>
          {others}
        </TakeBeside>
      ) : (
        others
      )}
    </PageButtons>
  );
}
