import type { CheckResult } from "@combraton/drawing";

import { problemKey } from "../edit/checks.ts";
import { Button } from "../parts/button.tsx";

/** What the checker has against a file. One that holds a drawing can be opened and mended. */
export function FileFaults({
  found,
  onOpen,
  onBack,
}: {
  readonly found: CheckResult;
  readonly onOpen: (found: CheckResult) => void;
  readonly onBack: () => void;
}) {
  const { workflow, problems } = found;
  const broken = problems.filter(({ level }) => level === "mustFix");
  const things = broken.length === 1 ? "1 problem" : `${broken.length} problems`;
  return (
    <div className="flex flex-col gap-3">
      <div
        role="alert"
        className="flex flex-col gap-1.5 rounded-lg border border-error/40 bg-error-surface px-3 py-2 text-sm"
      >
        <p className="font-semibold wrap-anywhere">
          {workflow
            ? `“${workflow.name}” cannot be saved yet. ${things} to fix.`
            : "There is no template here yet:"}
        </p>
        <ul className="flex list-disc flex-col gap-1 ps-5 wrap-anywhere">
          {broken.map((problem) => (
            <li key={problemKey(problem)}>{problem.text}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        {workflow ? (
          <Button look="main" onClick={() => onOpen(found)}>
            Open it and fix
          </Button>
        ) : null}
        <Button look="quiet" onClick={onBack}>
          Start over
        </Button>
      </div>
    </div>
  );
}
