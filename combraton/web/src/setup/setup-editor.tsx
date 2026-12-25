import type { ProjectSetup, ProjectView } from "@combraton/drawing/views";
import { useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, ProblemNote } from "../parts/index.ts";
import { KeptUnsaved } from "../parts/kept-unsaved.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { savedAsTyped } from "../work/keeps-words.ts";
import { firstTyped, SetupFields, setupOf, type SetupTyped } from "./setup-fields.tsx";

// What was changed and not saved yet, by project, so that a look elsewhere loses nothing.
const drafts = new KeptUnsaved<SetupTyped>();

/** Waits for a save of the answer that is on its way. */
export const setupSaved = (projectId: string) => drafts.saved(projectId);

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
        await drafts.save(projectId, place, () => saveProjectSetup({ projectId, setup }));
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
  const unsaved = saved === null || isChanged;
  return { typed, change, save, wasAsked: saved !== null, isChanged, unsaved, doing, problem };
}

/** What was asked before the first run, to change. The next run takes what is saved here. */
export function SetupEditor({ project }: { readonly project: ProjectView }) {
  const { typed, change, save, unsaved, doing, problem, ...kept } = useKeptSetup(project);
  const word = doing
    ? "Saving…"
    : !kept.wasAsked
      ? "You were not asked yet."
      : unsaved
        ? "Not saved yet."
        : "Saved. The next run takes this.";
  return (
    <form
      {...(kept.isChanged ? {} : savedAsTyped)}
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
          Save answer
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {word}
        </p>
      </div>
    </form>
  );
}
