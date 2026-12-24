import type { StepDetails } from "@combraton/drawing/views";
import { useCallback, useMemo } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { type Answered, useAnswer } from "../use-answer.ts";
import { Part } from "./step-plan.tsx";

/** What the server knows about one step. `news` changes when there may be more to ask for. */
export function useStepDetails(runId: string, stepId: string, news: string): Answered<StepDetails> {
  const { stepDetails } = useCalls();
  // A new object whenever there is news, so that the same question is asked again.
  const wanted = useMemo(() => ({ runId, stepId, news }), [runId, stepId, news]);
  const ask = useCallback(
    () => stepDetails({ runId: wanted.runId, stepId: wanted.stepId, round: null }),
    [stepDetails, wanted],
  );
  return useAnswer(ask);
}

/** The command of a check, how it ended and what it printed. */
export function CommandResult({ command }: { readonly command: StepDetails["command"] }) {
  if (command === null) return null;
  return (
    <>
      <Part title="Command">
        <code className="rounded-lg border bg-muted/48 px-2 py-1.5 font-mono text-xs">
          {command.command}
        </code>
        <p className="text-xs text-muted-foreground">
          {command.exitCode === null
            ? "It has not ended yet."
            : `It ended with exit code ${command.exitCode}.`}
        </p>
      </Part>
      <Part title="Output">
        <pre className="overflow-auto rounded-lg border bg-muted/48 p-2 font-mono text-xs whitespace-pre-wrap">
          {command.output === "" ? "Nothing was printed." : command.output}
        </pre>
      </Part>
    </>
  );
}

/** The files a step changed, each with its difference. */
export function Changes({ files }: { readonly files: StepDetails["changedFiles"] }) {
  const { Patch } = useHost();
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">This step changed no files.</p>;
  }
  return files.map((file) => (
    <section key={file.path} className="flex flex-col gap-1">
      <h3 className="font-mono text-xs break-all">
        {file.path}, {file.how}
      </h3>
      {file.patch === null ? (
        <p className="text-xs text-muted-foreground">Not a text file.</p>
      ) : (
        <Patch patch={file.patch} />
      )}
    </section>
  ));
}

/** What the step was given: its brief word for word, and what the project remembers. */
export function Given({ details }: { readonly details: StepDetails }) {
  const { brief, memoryGiven, notSearched } = details;
  return (
    <>
      <Part title="What it was told">
        <p className="text-sm leading-5 whitespace-pre-wrap">
          {brief ?? "It has not been told anything yet."}
        </p>
      </Part>
      <Part title="What the project remembers, given to it">
        {memoryGiven.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing.</p>
        ) : (
          <ul className="flex list-disc flex-col gap-1 ps-4 text-sm">
            {memoryGiven.map((memory) => (
              <li key={memory.memoryId}>
                {memory.text}
                {memory.maybeOutdated ? (
                  <span className="text-warning-foreground"> May be out of date.</span>
                ) : null}
                {memory.confirmed ? null : (
                  <span className="text-muted-foreground"> Nobody has confirmed it.</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Part>
      {notSearched.length === 0 ? null : (
        <Part title="Not looked through">
          <p className="text-sm">{notSearched.join(", ")}</p>
        </Part>
      )}
    </>
  );
}

/** Says why the details are missing, or that they are on the way. */
export function Waiting({ answered }: { readonly answered: Answered<StepDetails> }) {
  if (answered.problem) return <ProblemNote problem={answered.problem} />;
  return <p className="text-sm text-muted-foreground">Loading…</p>;
}
