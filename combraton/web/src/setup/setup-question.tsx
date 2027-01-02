import type { ProjectView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";
import { NoRunHere } from "./folder-note.tsx";
import { firstTyped, SetupFields, setupOf } from "./setup-fields.tsx";

function SetupForm({
  project,
  saves,
  onDone,
  onClose,
}: {
  readonly project: ProjectView;
  readonly saves: string;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const { saveProjectSetup } = useCalls();
  const sending = useSend();
  const [typed, setTyped] = useState(() => firstTyped(project));
  const save = async () => {
    const { projectId } = project;
    const saved = await sending.send(() => saveProjectSetup({ projectId, setup: setupOf(typed) }));
    if (saved) onDone();
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SetupFields project={project} typed={typed} change={setTyped} takesKeyboard />
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Not now</Button>
        <Button type="submit" look="main" disabled={sending.off}>
          {saves}
        </Button>
      </div>
    </form>
  );
}

/** The one question before the first run in a project: how to make its new folder ready. */
export function SetupQuestion({
  projectId,
  saves = "Save and run",
  onDone,
  onClose,
}: {
  readonly projectId: string;
  /** What the button does, where nothing starts after the answer. */
  readonly saves?: string;
  /** The answer is saved. The run starts now, unless `saves` says something else. */
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const { getProject } = useCalls();
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const [tries, setTries] = useState(0);
  const { value: project, problem } = useAnswer(ask, String(tries));
  const refusal = project?.refusal;
  return (
    <Dialog
      title={project?.setup ? "A new copy of your project" : "Before the first run"}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        Each run works in its own copy of your project, so your files stay as they are until you
        merge. A new copy has no installed packages and none of the files that git ignores. The
        answer is kept for this project, and you can change it under Before a run, at the end of the
        page Templates.
      </p>
      {problem ? <ProblemNote problem={problem} /> : null}
      {refusal ? <NoRunHere refusal={refusal} onAgain={() => setTries((now) => now + 1)} /> : null}
      {project === null || refusal ? (
        <Button onClick={onClose}>Close</Button>
      ) : (
        <SetupForm {...{ project, saves, onDone, onClose }} />
      )}
    </Dialog>
  );
}
