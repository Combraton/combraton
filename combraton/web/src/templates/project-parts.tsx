// The two parts at the end of the page of templates: what every drawing and every run follows.
import type { CallError, ProjectView } from "@combraton/drawing/views";
import { type ReactNode, type RefObject, useId } from "react";

import { useHost } from "../host.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { pageCard } from "../parts/page.tsx";
import { NoRunHere } from "../setup/folder-note.tsx";
import { SetupEditor } from "../setup/setup-editor.tsx";
import type { Answered } from "../use-answer.ts";
import { RulesEditor } from "./drawing-rules.tsx";
import { useProject } from "./use-project.ts";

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

// What the server holds, or that it is on its way. Why it is not here stands once above both parts.
function Asked({
  answer: { value, problem },
  loading,
  children,
}: {
  readonly answer: Answered<ProjectView>;
  readonly loading: string;
  readonly children: (project: ProjectView) => ReactNode;
}) {
  if (value !== null) return children(value);
  if (problem !== null) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {loading}
    </p>
  );
}

// One note for both parts, because one call brings both.
function Failed({
  problem,
  onAgain,
}: {
  readonly problem: CallError | null;
  readonly onAgain: () => void;
}) {
  if (problem === null) return null;
  return (
    <ProblemNote problem={problem}>
      <Button size="small" onClick={onAgain}>
        Try again
      </Button>
    </ProblemNote>
  );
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
  const { problem, onAgain, ...asked } = useProject(projectId);
  const project = useHost().projectName(projectId) || "this project";
  return (
    <>
      <Failed problem={problem} onAgain={onAgain} />
      <Part
        heading={rules}
        title="Your rules for drawing"
        sentence={`Given to the agent every time it draws a workflow in ${project}.`}
      >
        {(headingId) => (
          <Asked answer={asked.rules} loading="Loading your rules…">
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
          <Asked answer={asked.setup} loading="Loading your answer…">
            {(view) =>
              view.refusal ? (
                <NoRunHere refusal={view.refusal} onAgain={onAgain} />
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
