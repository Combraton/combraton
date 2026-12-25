// The two parts at the end of the page of templates: what every drawing and every run follows.
import type { ProjectView } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useCallback, useId, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { pageCard } from "../parts/page.tsx";
import { SetupEditor, setupSaved } from "../setup/setup-editor.tsx";
import { noRun } from "../setup/setup-fields.tsx";
import { type Answered, useAnswer } from "../use-answer.ts";
import { RulesEditor, rulesSaved } from "./drawing-rules.tsx";

interface PartProps {
  /** Takes the keyboard when the person is led to this part. */
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly title: string;
  readonly sentence: string;
  readonly children: (headingId: string) => ReactNode;
}

function Part({ heading, title, sentence, children }: PartProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-1 flex max-w-160 flex-col">
      <h2
        ref={heading}
        id={id}
        tabIndex={-1}
        className="scroll-mt-4 text-[0.9375rem] leading-5.5 font-bold outline-none"
      >
        {title}
      </h2>
      <p className="mb-1.5 text-[0.8125rem] text-muted-foreground">{sentence}</p>
      {children(id)}
    </section>
  );
}

// What the server holds, or that it is on its way, or why it is not here.
function Asked({
  answer: { value, problem },
  loading,
  onAgain,
  children,
}: {
  readonly answer: Answered<ProjectView>;
  readonly loading: string;
  readonly onAgain: () => void;
  readonly children: (project: ProjectView) => ReactNode;
}) {
  if (problem) {
    return (
      <ProblemNote problem={problem}>
        <Button size="small" onClick={onAgain}>
          Try again
        </Button>
      </ProblemNote>
    );
  }
  if (value !== null) return children(value);
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {loading}
    </p>
  );
}

// Both parts are in one answer of the server.
function useProject(projectId: string) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const ask = useCallback(async () => {
    await Promise.all([rulesSaved(projectId), setupSaved(projectId)]);
    return getProject({ projectId });
  }, [getProject, projectId]);
  return { answer: useAnswer(ask, String(tries)), onAgain: () => setTries((now) => now + 1) };
}

/** The person's rules for every agent that draws in a project, and how a copy for a run is made ready. */
export function ProjectParts({
  projectId,
  rules,
  setup,
}: {
  readonly projectId: string;
  readonly rules: PartProps["heading"];
  readonly setup: PartProps["heading"];
}) {
  const asked = useProject(projectId);
  const project = useHost().projectName(projectId) || "this project";
  return (
    <>
      <Part
        heading={rules}
        title="Your rules for drawing"
        sentence={`Given to the agent every time it draws a workflow in ${project}.`}
      >
        {(headingId) => (
          <Asked {...asked} loading="Loading your rules…">
            {({ drawingRules }) => (
              <RulesEditor key={projectId} rules={drawingRules} {...{ projectId, headingId }} />
            )}
          </Asked>
        )}
      </Part>
      <Part
        heading={setup}
        title="Before a run"
        sentence="Each run works in its own new copy of your project. This says how the copy is made ready. Copies of earlier runs stay as they are, with the files that they got."
      >
        {() => (
          <Asked {...asked} loading="Loading your answer…">
            {(view) =>
              view.problem ? (
                <p className="text-sm">{noRun[view.problem]}</p>
              ) : (
                <div className={pageCard}>
                  <SetupEditor key={projectId} project={view} />
                </div>
              )
            }
          </Asked>
        )}
      </Part>
    </>
  );
}
