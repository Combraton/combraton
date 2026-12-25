import {
  type CheckResult,
  checkWorkflow,
  proposeBlanks,
  withBlanks,
  type Workflow,
} from "@combraton/drawing";
import { useState } from "react";

import { Button } from "../parts/index.ts";
import { PickBlanks } from "./pick-blanks.tsx";

/** Makes a template of a drawing, after the person has said what is different each time. */
export function MakeTemplate({
  workflow,
  onFound,
}: {
  /** Missing until the drawing is loaded. */
  readonly workflow: Workflow | null | undefined;
  readonly onFound: (found: CheckResult) => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const proposed = workflow ? proposeBlanks(workflow) : [];
  const make = () => {
    if (!workflow) return;
    const different = proposed.filter(({ text }) => picked.has(text));
    onFound(checkWorkflow(withBlanks(workflow, different), "person"));
  };
  return (
    <div className="flex flex-col gap-3">
      <PickBlanks proposed={proposed} picked={picked} onChange={setPicked} />
      <div>
        <Button look="main" disabled={!workflow} onClick={make}>
          Make a template of it
        </Button>
      </div>
    </div>
  );
}
