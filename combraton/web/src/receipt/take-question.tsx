// The question before a merge: what will change, what is not proved, and a button that says both.
import type { FileChange, RunView } from "@combraton/drawing/views";

import { OldList } from "../result/not-checked.tsx";
import type { OpenPoint } from "../result/open-points.ts";
import { FileChanges, Middle } from "./file-changes.tsx";
import { Answers, Changed, NotProvedBox } from "./question-parts.tsx";
import { counted } from "./words.ts";

// The first thing to know about a path that did not come to its end.
function unfinishedWords(state: RunView["state"], paths: number): string | null {
  const it = paths > 1 ? "This path" : "This work";
  if (state === "done") return null;
  if (state === "ended") return `${it} did not finish: it was ended before its last step.`;
  if (state === "paused") return `${it} did not finish: it is paused.`;
  if (state === "running") return `${it} is still working. It can be taken when it has stopped.`;
  return `${it} waits for your answer. It can be taken after that.`;
}

function Above({
  state,
  files,
  paths,
  lost,
}: {
  readonly state: RunView["state"];
  readonly files: number;
  readonly paths: number;
  readonly lost: boolean;
}) {
  const first = unfinishedWords(state, paths);
  return (
    <>
      {first ? <p className="text-sm font-medium">{first}</p> : null}
      {lost ? (
        <p role="alert" className="text-sm font-medium">
          No answer came. Look at the receipt to see whether it was merged.
        </p>
      ) : null}
      <p className="text-sm">
        {files === 0
          ? "This changed no file in this project's folder, so nothing changes there."
          : `${counted(files, "file")} will change in your folder. The changes are not committed.`}
        {paths > 1 ? " The other path stays and can still be read." : ""}
      </p>
    </>
  );
}

interface ListsProps {
  readonly files: readonly FileChange[];
  /** The same list as beside the button that opened this. */
  readonly notProved: readonly OpenPoint[];
  /** Asks for that list once more, where a part of it could not be read again and may be old. */
  readonly onReadAgain?: (() => void) | null;
}

function Lists({ files, notProved, onReadAgain }: ListsProps) {
  return (
    <>
      <Middle>
        {files.length === 0 ? null : <FileChanges files={files} />}
        <NotProvedBox items={notProved} />
      </Middle>
      {onReadAgain ? <OldList onAgain={onReadAgain} /> : null}
    </>
  );
}

/** Shows what one reading said a merge would do, and merges only while that still holds. */
export function TakeQuestion({
  state,
  files,
  notProved,
  onReadAgain = null,
  paths,
  lost = false,
  changed,
  isMerging,
  onMerge,
  onAgain,
  onCancel,
}: ListsProps & {
  readonly state: RunView["state"];
  readonly paths: number;
  /** The last answer did not arrive, so the list was read again. */
  readonly lost?: boolean;
  /** A merge would no longer do what this shows. */
  readonly changed: boolean;
  readonly isMerging: boolean;
  readonly onMerge: () => void;
  readonly onAgain: () => void;
  readonly onCancel: () => void;
}) {
  const unproved = counted(notProved.length, "thing");
  return (
    <>
      <Above state={state} files={files.length} paths={paths} lost={lost} />
      <Lists {...{ files, notProved, onReadAgain }} />
      {changed && !isMerging ? <Changed onAgain={onAgain} /> : null}
      <Answers
        words={
          notProved.length === 0 ? "Merge into your folder" : `Merge with ${unproved} not proved`
        }
        off={changed || state === "running" || state === "needsYou"}
        busy="Merging into your folder."
        isBusy={isMerging}
        onYes={onMerge}
        onCancel={onCancel}
      />
    </>
  );
}
