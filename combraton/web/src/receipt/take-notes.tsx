// What a merge says: before it, after a clash, and once the files are in the person's folder.
import type { MergeResult, PathName } from "@combraton/drawing/views";
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "../parts/button.tsx";
import { counted, otherPath, thePath } from "./words.ts";

/** A merge that happened, as the server answered it. */
export type Merged = Extract<MergeResult, { result: "merged" }>;

/** File names, in a box that scrolls when there are many. */
export function FileNames({ files }: { readonly files: readonly string[] }) {
  return (
    <ul
      tabIndex={0}
      aria-label="Files"
      className="max-h-32 overflow-auto rounded-lg border bg-background px-3 py-1.5 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {files.map((file) => (
        <li key={file} className="py-0.5 break-all">
          {file}
        </li>
      ))}
    </ul>
  );
}

// Every item in words, because a count alone tells nobody what they take on.
function NotProvedBox({ items }: { readonly items: readonly string[] }) {
  return (
    <div className="rounded-lg border border-warning/48 bg-warning/8 px-3 py-2 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
        Not proved
      </p>
      <ul
        tabIndex={0}
        aria-label="Not proved"
        className="mt-1 max-h-40 list-disc overflow-auto pl-5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Before a merge: what will change, what is not proved, and a button that says both. */
export function TakeQuestion({
  files,
  notProved,
  paths,
  off,
  changed = false,
  onMerge,
  onCancel,
}: {
  readonly files: readonly string[];
  readonly notProved: readonly string[];
  readonly paths: number;
  readonly off: boolean;
  /** The list is not the one the person saw a moment ago: the keyboard goes to "Cancel". */
  readonly changed?: boolean;
  readonly onMerge: () => void;
  readonly onCancel: () => void;
}) {
  const unproved = counted(notProved.length, "thing");
  return (
    <>
      <p className="text-sm">
        {files.length === 0
          ? "This changed no file, so nothing in your folder changes."
          : `${counted(files.length, "file")} will change in your folder. The changes are not committed.`}
        {paths > 1 ? " The other path stays and can still be read." : ""}
      </p>
      {files.length === 0 ? null : <FileNames files={files} />}
      {notProved.length === 0 ? null : <NotProvedBox items={notProved} />}
      <div className="flex flex-wrap justify-end gap-2">
        <Button look="quiet" autoFocus={changed} onClick={onCancel}>
          Cancel
        </Button>
        <Button look="main" disabled={off} onClick={onMerge}>
          {notProved.length === 0 ? "Merge into your folder" : `Merge with ${unproved} not proved`}
        </Button>
      </div>
    </>
  );
}

/** After a clash: nothing was touched, which files are in the way, and what the person can do. */
export function ClashNote({
  files,
  onClose,
}: {
  readonly files: readonly string[];
  readonly onClose: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col gap-3 text-sm">
      <p className="font-medium">Nothing was merged, and nothing in your folder was touched.</p>
      <p>
        {files.length === 1 ? "This file changed" : "These files changed"} in your folder since this
        work started, and this path changes {files.length === 1 ? "it" : "them"} too:
      </p>
      <FileNames files={files} />
      <p>
        Put your own changes aside, for example on a git branch of their own, until{" "}
        {files.length === 1 ? "this file is" : "these files are"} as when the work started. Then
        take it again. Or leave your folder as it is and copy over by hand what you want.
      </p>
      <div className="flex justify-end">
        <Button autoFocus onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

/**
 * Where the changes are after a merge. `result` is the answer to the click just made, or `null`
 * when the page only knows that it was merged.
 */
export function MergedNote({
  path,
  paths,
  result,
}: {
  readonly path: PathName;
  readonly paths: number;
  readonly result: Merged | null;
}) {
  const box = useRef<HTMLElement>(null);
  const isNew = result !== null;
  // The button that was pressed is gone, so the keyboard goes to what it did.
  useEffect(() => {
    if (isNew) box.current?.focus();
  }, [isNew]);
  const what = paths > 1 ? `The ${path} path` : "This work";
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label="Merged"
      className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="flex items-center gap-2 font-medium">
        <CheckIcon aria-hidden className="size-4 shrink-0" />
        {what} was merged into your folder.
      </p>
      <p>
        {result === null
          ? "The changes went there uncommitted, for you to look at and commit."
          : `${counted(result.files.length, "file")} changed there. Nothing is committed: look at the changes and commit them yourself.`}
        {paths > 1 ? ` ${capital(thePath[otherPath(path)])} stays and can still be read.` : ""}
      </p>
      {result?.kept ? (
        <p>
          Some files were saved once more while they were being merged. The new files are in place,
          and the older ones from that moment are in{" "}
          <code className="font-mono text-xs break-all">{result.kept}</code>.
        </p>
      ) : null}
      {result && result.files.length > 0 ? <FileNames files={result.files} /> : null}
    </section>
  );
}

const capital = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
