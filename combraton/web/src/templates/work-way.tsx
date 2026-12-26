import type { CheckResult } from "@combraton/drawing";

import { ProblemNote } from "../parts/index.ts";
import { Field, fieldLook } from "../parts/field.tsx";
import { notHereYet, useAllWork } from "../use-all-work.ts";
import { useWork } from "../use-work.ts";
import { useNewPlace, wayTexts, wayTicks } from "./kept.ts";
import { MakeTemplate } from "./make-template.tsx";

function Chosen({
  kept,
  place,
  workId,
  onFound,
}: {
  /** Names the ticks that are kept. */
  readonly kept: string;
  readonly place: string;
  readonly workId: string;
  readonly onFound: (found: CheckResult) => void;
}) {
  const { state: work, problem } = useWork(workId);
  const [picked, setPicked] = wayTicks.useKept(kept, place);
  if (problem) return <ProblemNote problem={problem} />;
  const workflow = work?.workflow && {
    ...work.workflow,
    name: work.title,
    useWhen: "You want the same steps again.",
  };
  return <MakeTemplate {...{ workflow, picked, onFound }} onPick={setPicked} />;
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
  const place = useNewPlace(projectId);
  // Chosen from a list and not typed, so it holds nothing back.
  const [kept, setKept] = wayTexts.useKept(`${projectId} work`);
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
  // Its work can be gone since it was chosen.
  const workId = drawn.some((row) => row.workId === kept) ? kept : "";
  return (
    <div className="flex flex-col gap-3">
      <Field label="Which drawing?">
        <select
          value={workId}
          onChange={(event) => setKept(event.target.value)}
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
      {workId ? (
        <Chosen key={workId} kept={`${projectId} work ${workId}`} {...{ place, workId, onFound }} />
      ) : null}
    </div>
  );
}
