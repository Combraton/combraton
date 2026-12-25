// What a person answers about a new copy of their project. The question before the first run and the
// project's page ask the same.
import type { ProjectSetup, ProjectView } from "@combraton/drawing/views";

import { filesToChoose } from "./files.ts";
import { mayHoldSecrets } from "./secret.ts";

/** Why a project cannot run a drawing at all. */
export const noRun = {
  notGit: "This folder is not a git repository, so no run can get its own copy of it.",
  noCommit: "This project has no commit yet, so no run can get its own copy of it.",
};

/** What the person has typed and ticked. */
export interface SetupTyped {
  readonly command: string;
  readonly chosen: ReadonlySet<string>;
}

/** The answer that this makes. */
export const setupOf = ({ command, chosen }: SetupTyped): ProjectSetup => ({
  prepareCommand: command.trim() || null,
  copyFiles: [...chosen],
});

/** What stands in the fields, and what a change does. */
export interface SetupDraft {
  readonly typed: SetupTyped;
  readonly change: (typed: SetupTyped) => void;
}

/**
 * Starts from the saved answer, and before there is one from the command we suggest. No file is
 * ticked beforehand: it is copied only when the person says so.
 */
export const firstTyped = ({ setup: saved, suggestion }: ProjectView): SetupTyped => ({
  command: (saved ?? suggestion).prepareCommand ?? "",
  chosen: new Set(saved?.copyFiles),
});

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
          <input
            type="checkbox"
            className="accent-primary"
            checked={chosen.has(file)}
            onChange={() => toggle(file)}
          />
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
  takesKeyboard,
  onChange,
}: {
  readonly command: string;
  readonly takesKeyboard: boolean;
  readonly onChange: (command: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      Command that makes a new copy ready
      <input
        autoFocus={takesKeyboard}
        value={command}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Leave empty if none is needed"
        className="rounded-lg border border-input bg-popover px-2.5 py-1.5 font-mono text-xs font-normal outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </label>
  );
}

/** The command that makes a new copy ready, and the ignored files that may be copied into it. */
export function SetupFields({
  project,
  typed,
  change,
  takesKeyboard = false,
}: SetupDraft & {
  readonly project: ProjectView;
  /** For a dialog whose fields arrive after it has opened. */
  readonly takesKeyboard?: boolean;
}) {
  return (
    <>
      <CommandField
        command={typed.command}
        takesKeyboard={takesKeyboard}
        onChange={(command) => change({ ...typed, command })}
      />
      <IgnoredFiles
        files={filesToChoose(project.suggestion.ignoredFiles, project.setup?.copyFiles)}
        chosen={typed.chosen}
        onChange={(chosen) => change({ ...typed, chosen })}
      />
    </>
  );
}
