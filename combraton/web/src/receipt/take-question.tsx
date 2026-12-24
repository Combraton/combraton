// The question before a merge: what will change, what is not proved, and a button that says both.
import { commandLimit, showSentence } from "@combraton/drawing";
import type { FileChange, RunView } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";

import { Button } from "../parts/button.tsx";
import { FileChanges, Middle } from "./file-changes.tsx";
import { counted } from "./words.ts";

// Every item in words and none cut off. An empty list means that a command passed, and that is not
// all there is to know.
function NotProvedBox({ items }: { readonly items: readonly string[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{commandLimit}</p>;
  return (
    <div className="rounded-lg border border-warning/48 bg-warning/8 px-3 py-2 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
        Not proved
      </p>
      <ul aria-label="Not proved" className="mt-1 list-disc pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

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
          ? "This changed no file, so nothing in your folder changes."
          : `${counted(files, "file")} will change in your folder. The changes are not committed.`}
        {paths > 1 ? " The other path stays and can still be read." : ""}
      </p>
    </>
  );
}

// Turned off by `aria-disabled` while a merge is under way, so that the keyboard stays on it.
const held = "aria-disabled:cursor-default aria-disabled:opacity-64";

function Answers({
  words,
  off,
  isMerging,
  onMerge,
  onCancel,
}: {
  readonly words: string;
  readonly off: boolean;
  readonly isMerging: boolean;
  readonly onMerge: () => void;
  readonly onCancel: () => void;
}) {
  const unlessMerging = (act: () => void) => () => {
    if (!isMerging) act();
  };
  return (
    <>
      <p role="status" className="text-sm empty:hidden">
        {isMerging ? "Merging into your folder." : ""}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          look="quiet"
          className={held}
          aria-disabled={isMerging || undefined}
          onClick={unlessMerging(onCancel)}
        >
          Cancel
        </Button>
        <Button
          look="main"
          className={held}
          disabled={off}
          aria-disabled={isMerging || undefined}
          onClick={unlessMerging(onMerge)}
        >
          {words}
        </Button>
      </div>
    </>
  );
}

function Changed({ onAgain }: { readonly onAgain: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="font-medium">This has changed since you opened it.</span>
      <Button size="small" autoFocus onClick={onAgain}>
        Look again
      </Button>
    </div>
  );
}

/** Shows what one reading said a merge would do, and merges only while that still holds. */
export function TakeQuestion({
  state,
  files,
  notProved,
  paths,
  lost = false,
  changed,
  isMerging,
  onMerge,
  onAgain,
  onCancel,
}: {
  readonly state: RunView["state"];
  readonly files: readonly FileChange[];
  readonly notProved: readonly string[];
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
      <Middle>
        {files.length === 0 ? null : <FileChanges files={files} />}
        <NotProvedBox items={notProved.map(showSentence)} />
      </Middle>
      {changed && !isMerging ? <Changed onAgain={onAgain} /> : null}
      <Answers
        words={
          notProved.length === 0 ? "Merge into your folder" : `Merge with ${unproved} not proved`
        }
        off={changed || state === "running" || state === "needsYou"}
        isMerging={isMerging}
        onMerge={onMerge}
        onCancel={onCancel}
      />
    </>
  );
}
