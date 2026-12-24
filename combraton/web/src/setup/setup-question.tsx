import type { ProjectView } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAnswer } from "../use-answer.ts";
import { useSend } from "../use-send.ts";
import { filesToChoose } from "./files.ts";
import { mayHoldSecrets } from "./secret.ts";

/** Why a project cannot run a drawing at all. */
const noRun = {
  notGit: "This folder is not a git repository, so no run can get its own copy of it.",
  noCommit: "This project has no commit yet, so no run can get its own copy of it.",
};

function IgnoredFiles({
  files,
  chosen,
  onChange,
}: {
  readonly files: readonly string[];
  readonly chosen: ReadonlySet<string>;
  readonly onChange: (chosen: ReadonlySet<string>) => void;
}) {
  if (files.length === 0) return null;
  const toggle = (file: string) => {
    const next = new Set(chosen);
    if (!next.delete(file)) next.add(file);
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-1.5 text-sm">
      <legend className="mb-1 font-medium">Copy these files that git ignores</legend>
      {files.map((file) => (
        <label key={file} className="flex items-center gap-2">
          <input type="checkbox" checked={chosen.has(file)} onChange={() => toggle(file)} />
          <span className="font-mono text-xs">{file}</span>
          {mayHoldSecrets(file) ? (
            <span className="text-xs text-warning-foreground">May hold passwords or keys.</span>
          ) : null}
        </label>
      ))}
    </fieldset>
  );
}

function CommandField({
  command,
  onChange,
}: {
  readonly command: string;
  readonly onChange: (command: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      Command that makes a new copy ready
      <input
        // The form arrives after the dialog opened, so it asks for the keyboard itself.
        autoFocus
        value={command}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Leave empty if none is needed"
        className="rounded-lg border border-input bg-popover px-2.5 py-1.5 font-mono text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}

// Nothing is ticked beforehand: a file is copied only when the person says so.
function SetupForm({
  project,
  onDone,
  onClose,
}: {
  readonly project: ProjectView;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const { saveProjectSetup } = useCalls();
  const sending = useSend();
  // A saved answer is what the person changes. Before there is one, the command we suggest.
  const [command, setCommand] = useState(
    project.setup
      ? (project.setup.prepareCommand ?? "")
      : (project.suggestion.prepareCommand ?? ""),
  );
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(project.setup?.copyFiles));
  const save = async () => {
    const setup = { prepareCommand: command.trim() || null, copyFiles: [...chosen] };
    const saved = await sending.send(() =>
      saveProjectSetup({ projectId: project.projectId, setup }),
    );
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
      <CommandField command={command} onChange={setCommand} />
      <IgnoredFiles
        files={filesToChoose(project.suggestion.ignoredFiles, project.setup?.copyFiles)}
        chosen={chosen}
        onChange={setChosen}
      />
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Not now</Button>
        <Button type="submit" look="main" disabled={sending.off}>
          Save and run
        </Button>
      </div>
    </form>
  );
}

/** The one question before the first run in a project: how to make its new folder ready. */
export function SetupQuestion({
  projectId,
  onDone,
  onClose,
}: {
  readonly projectId: string;
  /** The answer is saved. The run starts now. */
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const { getProject } = useCalls();
  const ask = useCallback(() => getProject({ projectId }), [getProject, projectId]);
  const { value: project, problem } = useAnswer(ask);
  return (
    <Dialog
      title={project?.setup ? "A new copy of your project" : "Before the first run"}
      onClose={onClose}
    >
      <p className="text-sm text-muted-foreground">
        Each run works in its own copy of your project, so your files stay as they are until you
        merge. A new copy has no installed packages and none of the files that git ignores. The
        answer is kept for this project.
      </p>
      {problem ? <ProblemNote problem={problem} /> : null}
      {project === null ? null : project.problem ? (
        <p className="text-sm">{noRun[project.problem]}</p>
      ) : (
        <SetupForm project={project} onDone={onDone} onClose={onClose} />
      )}
      {project === null || project.problem ? <Button onClick={onClose}>Close</Button> : null}
    </Dialog>
  );
}
