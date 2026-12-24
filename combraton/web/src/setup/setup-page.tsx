import type { ProjectSetup, ProjectView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { keepKeyboard } from "../parts/keep-keyboard.ts";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { useAnswer } from "../use-answer.ts";
import { noRun, SetupFields, useSetupDraft } from "./setup-fields.tsx";

const isSame = (one: ProjectSetup, other: ProjectSetup) =>
  one.prepareCommand === other.prepareCommand &&
  one.copyFiles.length === other.copyFiles.length &&
  one.copyFiles.every((file) => other.copyFiles.includes(file));

/** The saved answer, to change. The next run takes what is saved here. */
export function SetupEditor({ project }: { readonly project: ProjectView }) {
  const { saveProjectSetup } = useCalls();
  const { doing, problem, run } = useDoing();
  const draft = useSetupDraft(project);
  const [saved, setSaved] = useState(project.setup);
  const { setup } = draft;
  const unsaved = saved === null || !isSame(saved, setup);
  useWarnBeforeClose((saved !== null && unsaved) || doing);
  const save = () =>
    run(
      () => saveProjectSetup({ projectId: project.projectId, setup }),
      () => setSaved(setup),
    );
  const word = doing
    ? "Saving…"
    : saved === null
      ? "You were not asked yet."
      : unsaved
        ? "Not saved yet."
        : "Saved. The next run takes this.";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unsaved && !doing) save();
      }}
    >
      <SetupFields project={project} draft={draft} />
      {problem ? <ProblemNote problem={problem} /> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" look="main" disabled={!unsaved || doing}>
          Save
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {word}
        </p>
      </div>
    </form>
  );
}

/** What was asked before the first run in a project, to look at and to change later. */
export function SetupPage({ projectId }: { readonly projectId: string }) {
  const { getProject } = useCalls();
  const [tries, setTries] = useState(0);
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const { value: project, problem } = useAnswer(ask, String(tries));
  return (
    <div
      ref={keepKeyboard}
      tabIndex={-1}
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 outline-none"
    >
      <p className="text-sm text-muted-foreground">
        Each run works in its own new copy of your project. This says how the copy is made ready.
        Copies of earlier runs stay as they are, with the files that they got.
      </p>
      {problem ? (
        <ProblemNote problem={problem}>
          <Button size="small" onClick={() => setTries((now) => now + 1)}>
            Try again
          </Button>
        </ProblemNote>
      ) : project === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your answer…
        </p>
      ) : project.problem ? (
        <p className="text-sm">{noRun[project.problem]}</p>
      ) : (
        <SetupEditor key={projectId} project={project} />
      )}
    </div>
  );
}
