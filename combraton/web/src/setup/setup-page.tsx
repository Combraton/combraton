import type { ProjectSetup, ProjectView } from "@combraton/drawing/views";
import { useCallback, useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { PageColumn, PageTop, pageCard } from "../parts/page.tsx";
import { useWarnBeforeClose } from "../parts/warn-before-close.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { useAnswer } from "../use-answer.ts";
import { firstTyped, noRun, SetupFields, setupOf, type SetupTyped } from "./setup-fields.tsx";

// What was changed and not saved yet, by project, so that a look elsewhere loses nothing.
const drafts = new KeptUnsaved<SetupTyped>();

const isSame = (one: ProjectSetup, other: ProjectSetup) =>
  one.prepareCommand === other.prepareCommand &&
  one.copyFiles.length === other.copyFiles.length &&
  one.copyFiles.every((file) => other.copyFiles.includes(file));

const placeIn = (project: string) => (project ? `Before a run in ${project}` : "Before a run");

// What stands in the fields and what is saved, kept until both are the same.
function useKeptSetup(project: ProjectView) {
  const { projectId } = project;
  const { saveProjectSetup } = useCalls();
  const place = placeIn(useHost().projectName(projectId));
  const { doing, problem, run } = useDoing();
  const [typed, setTyped] = useState(() => drafts.get(projectId) ?? firstTyped(project));
  const [saved, setSaved] = useState(project.setup);
  const change = (next: SetupTyped) => {
    drafts.set(projectId, next, place);
    setTyped(next);
  };
  const save = () => {
    const setup = setupOf(typed);
    run(
      async () => {
        await saveProjectSetup({ projectId, setup });
        // What was changed meanwhile is not saved yet, so it stays.
        const kept = drafts.get(projectId);
        if (kept && isSame(setupOf(kept), setup)) drafts.delete(projectId);
      },
      () => setSaved(setup),
    );
  };
  // Before the first answer, what we suggest is not the person's own.
  const isChanged = !isSame(saved ?? setupOf(firstTyped(project)), setupOf(typed));
  useEffect(() => {
    if (!isChanged && !doing) drafts.delete(projectId);
  }, [isChanged, doing, projectId]);
  useWarnBeforeClose(doing, place);
  const unsaved = saved === null || isChanged;
  return { typed, change, save, wasAsked: saved !== null, unsaved, doing, problem };
}

// The saved answer, to change. The next run takes what is saved here.
function SetupEditor({ project }: { readonly project: ProjectView }) {
  const { typed, change, save, wasAsked, unsaved, doing, problem } = useKeptSetup(project);
  const word = doing
    ? "Saving…"
    : !wasAsked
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
      <SetupFields project={project} typed={typed} change={change} />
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
    <PageColumn>
      <PageTop
        title="Before a run"
        sentence="Each run works in its own new copy of your project. This says how the copy is made ready. Copies of earlier runs stay as they are, with the files that they got."
      />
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
        <div className={`max-w-2xl ${pageCard}`}>
          <SetupEditor key={projectId} project={project} />
        </div>
      )}
    </PageColumn>
  );
}
