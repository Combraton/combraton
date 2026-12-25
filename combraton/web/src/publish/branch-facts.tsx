// What both questions say about the branch: its files, and lines of the person that go along.
import { showSentence } from "@combraton/drawing";
import type { ToBranch } from "@combraton/drawing/views";
import type { ReactNode } from "react";

import { FileNames } from "../receipt/file-changes.tsx";
import { WarnBox } from "../receipt/question-parts.tsx";

/** A name from git inside a sentence. */
export function Code({ children }: { readonly children: string }) {
  return (
    <code className="rounded bg-muted box-decoration-clone px-1 py-0.5 font-mono text-xs wrap-anywhere">
      {showSentence(children)}
    </code>
  );
}

/** The files in which lines go along that the person had not committed, and what that means here. */
export function UncommittedBox({
  files,
  children,
}: {
  readonly files: ToBranch["uncommitted"];
  readonly children: ReactNode;
}) {
  if (files.length === 0) return null;
  return (
    <WarnBox title="Lines of yours that you have not committed go along">
      <div className="mt-1 flex flex-col gap-2">
        <p>
          In {files.length === 1 ? "this file" : "these files"} they cannot be told apart from what
          this run changed.
        </p>
        <FileNames files={files} />
        {children}
      </div>
    </WarnBox>
  );
}

/**
 * Says that other changes of the person are not in it, and no more than that: an agent can have copied
 * a part of them into its own files.
 */
export function LeftOut({ leftOut }: Pick<ToBranch, "leftOut">) {
  if (!leftOut) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Only these files are in it. Your other changes that are not committed are not. But when an
      agent copied something of them into these files, that goes along, and the app cannot always
      notice it.
    </p>
  );
}

/** Says that the commit has no signature, though the person's settings ask for one. */
export function Unsigned({ unsigned }: Pick<ToBranch, "unsigned">) {
  if (!unsigned) return null;
  return (
    <p className="text-sm">
      Your settings ask for signed commits. This one is not signed, so a repository that takes only
      signed ones may refuse it.
    </p>
  );
}

/** What stands in the question when the last answer did not arrive. */
export function LostNote() {
  return (
    <p role="alert" className="text-sm font-medium">
      No answer came. This is how it stands now.
    </p>
  );
}
