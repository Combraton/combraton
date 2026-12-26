import {
  type CheckResult,
  checkWorkflow,
  proposeBlanks,
  withBlanks,
  type Workflow,
} from "@combraton/drawing";

import { Button } from "../parts/index.ts";
import { PickBlanks } from "./pick-blanks.tsx";

/** Makes a template of a drawing, after the person has said what is different each time. */
export function MakeTemplate({
  workflow,
  picked,
  onPick,
  onFound,
}: {
  /** Missing until the drawing is loaded. */
  readonly workflow: Workflow | null | undefined;
  /** The texts that are ticked as different each time. */
  readonly picked: ReadonlySet<string>;
  readonly onPick: (picked: ReadonlySet<string>) => void;
  readonly onFound: (found: CheckResult) => void;
}) {
  const proposed = workflow ? proposeBlanks(workflow) : [];
  const make = () => {
    if (!workflow) return;
    const different = proposed.filter(({ text }) => picked.has(text));
    onFound(checkWorkflow(withBlanks(workflow, different), "person"));
  };
  return (
    <div className="flex flex-col gap-3">
      <PickBlanks proposed={proposed} picked={picked} onChange={onPick} />
      <div>
        <Button look="main" disabled={!workflow} onClick={make}>
          Make a template of it
        </Button>
      </div>
    </div>
  );
}
