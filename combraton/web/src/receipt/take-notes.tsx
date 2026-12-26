// What a merge says after a clash, and once the files are in the person's folder.
import { showSigns } from "@combraton/drawing";
import type { MergeResult, PathName } from "@combraton/drawing/views";
import { CheckIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "../parts/button.tsx";
import { FileNames, Middle } from "./file-changes.tsx";
import { capital, counted, otherPath, thePath } from "./words.ts";

/** A merge that happened, as the server answered it. */
export type Merged = Extract<MergeResult, { result: "merged" }>;

/** After a clash: nothing was touched, which files are in the way, and what the person can do. */
export function ClashNote({
  files,
  onClose,
}: {
  readonly files: readonly string[];
  readonly onClose: () => void;
}) {
  return (
    <div role="alert" className="flex min-h-0 flex-col gap-3 text-sm">
      <p className="font-medium">Nothing was merged, and nothing in your folder was touched.</p>
      <p>
        {files.length === 1 ? "This file changed" : "These files changed"} in your folder since this
        work started, and this path changes {files.length === 1 ? "it" : "them"} too:
      </p>
      <Middle>
        <FileNames files={files} />
      </Middle>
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
  takeFocus,
}: {
  readonly path: PathName;
  readonly paths: number;
  readonly result: Merged | null;
  /** The merge happened while the page was open: the button that did it is gone. */
  readonly takeFocus: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeFocus) box.current?.focus();
  }, [takeFocus]);
  const what = paths > 1 ? capital(thePath[path]) : "This work";
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label="Merged"
      className="flex flex-col gap-2 rounded-xl border bg-card px-4 py-3 text-sm text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          <code className="font-mono text-xs wrap-anywhere">{showSigns(result.kept)}</code>.
        </p>
      ) : null}
      {result && result.files.length > 0 ? <FileNames files={result.files} boxed /> : null}
    </section>
  );
}
