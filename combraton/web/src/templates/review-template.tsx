import {
  type CheckResult,
  checkWorkflow,
  fixProblem,
  type Problem,
  type Workflow,
} from "@combraton/drawing";
import { useEffect, useRef, useState } from "react";

import { filled } from "../drawing/words.ts";
import { problemKey } from "../edit/checks.ts";
import { Button } from "../parts/index.ts";
import { CommandList } from "../parts/command-list.tsx";
import { SaveForm } from "./save-form.tsx";
import { StepsInFull } from "./steps-in-full.tsx";

// What stops the template from being saved, each with "Fix it" where there is one safe way.
function MustFix({
  workflow,
  problems,
  onFix,
}: {
  readonly workflow: Workflow | null;
  readonly problems: readonly Problem[];
  readonly onFix: (mended: Workflow) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // The first problem gets the keyboard.
  useEffect(() => (list.current?.querySelector("button") ?? list.current)?.focus(), []);
  if (problems.length === 0) return null;
  return (
    <div ref={list} tabIndex={-1} className="flex flex-col gap-1.5 outline-none" role="alert">
      <p className="text-sm font-semibold text-destructive-foreground">
        {workflow ? "It cannot be saved like this:" : "There is no template here yet:"}
      </p>
      <ul className="flex flex-col gap-1.5">
        {problems.map((problem) => {
          const mended = workflow && fixProblem(workflow, problem);
          return (
            <li key={problemKey(problem)} className="flex gap-2">
              <span className="min-w-0 flex-1 text-sm wrap-anywhere">{problem.text}</span>
              {mended ? (
                <Button size="small" onClick={() => onFix(mended)}>
                  Fix it
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A drawing that is about to become a template: every command of it, then what is wrong, then save. */
export function ReviewTemplate({
  projectId,
  found,
  onBack,
  onSaved,
}: {
  readonly projectId: string;
  readonly found: CheckResult;
  readonly onBack: () => void;
  readonly onSaved: (name: string) => void;
}) {
  const [workflow, setWorkflow] = useState(found.workflow);
  // What was found is told as it came: the server also knows which models belong to which agent.
  const isAsFound = workflow === null || workflow === found.workflow;
  const problems = isAsFound ? found.problems : checkWorkflow(workflow, "person").problems;
  const mustFix = problems.filter(({ level }) => level === "mustFix");
  return (
    <div className="flex flex-col gap-3">
      <MustFix workflow={workflow} problems={mustFix} onFix={setWorkflow} />
      {workflow ? (
        <>
          <p className="text-sm font-medium">Read every command and step before you save it.</p>
          <CommandList workflow={workflow} values={{}} />
          <p className="text-sm wrap-anywhere">{filled(workflow.summary, workflow, {})}</p>
          <StepsInFull workflow={workflow} values={{}} />
          <SaveForm
            projectId={projectId}
            workflow={workflow}
            blocked={mustFix.length > 0}
            onChange={setWorkflow}
            onSaved={onSaved}
          />
        </>
      ) : null}
      <div>
        <Button look="quiet" onClick={onBack}>
          Start over
        </Button>
      </div>
    </div>
  );
}
