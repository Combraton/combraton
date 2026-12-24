import { type CheckResult, checkWorkflow, proposeBlanks, withBlanks } from "@combraton/drawing";
import { useState } from "react";

import { Button, ProblemNote } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { notHereYet, useAllWork } from "../use-all-work.ts";
import { useWork } from "../use-work.ts";
import { PickBlanks } from "./pick-blanks.tsx";

function Chosen({
  workId,
  onFound,
}: {
  readonly workId: string;
  readonly onFound: (found: CheckResult) => void;
}) {
  const { state: work, problem } = useWork(workId);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const workflow = work?.workflow;
  if (problem) return <ProblemNote problem={problem} />;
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

/** Take the drawing of work that is already in this project, and pick what the template asks for. */
export function WorkWay({
  projectId,
  onFound,
}: {
  readonly projectId: string;
  readonly onFound: (found: CheckResult) => void;
}) {
  const { state: rows, problem } = useAllWork();
  const [workId, setWorkId] = useState("");
  if (problem) return <ProblemNote problem={problem} />;
  if (rows === notHereYet) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading your work…
      </p>
    );
  }
  const drawn = rows.filter((row) => row.projectId === projectId && row.steps > 0);
  if (drawn.length === 0) return <p className="text-sm">This project has no drawing yet.</p>;
  return (
    <div className="flex flex-col gap-3">
      <Field label="Which drawing?">
        <select
          value={workId}
          onChange={(event) => setWorkId(event.target.value)}
          className={fieldLook}
        >
          <option value="">Choose one</option>
          {drawn.map((row) => (
            <option key={row.workId} value={row.workId}>
              {row.title}
            </option>
          ))}
        </select>
      </Field>
      {workId ? <Chosen key={workId} workId={workId} onFound={onFound} /> : null}
    </div>
  );
}
