// The files that changed: each says what happened to it, and a click shows the difference.
import { showSigns } from "@combraton/drawing";
import type { FileChange } from "@combraton/drawing/views";
import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { useHost } from "../host.ts";

/** What happened to a file, as the word before its name. */
export const howWords: Readonly<Record<FileChange["how"], string>> = {
  added: "New",
  changed: "Changed",
  removed: "Removed",
};

/** A line with a file's name that opens to show more. `how` stands before the name. */
export function OpenFile({
  how,
  path,
  opened = false,
  children,
}: {
  readonly how: string;
  readonly path: string;
  /** Whether it is open at first. */
  readonly opened?: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(opened);
  const id = useId();
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-baseline gap-1.5 rounded-md py-1 text-left text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronRightIcon
          aria-hidden
          className={`size-3.5 shrink-0 self-center ${open ? "rotate-90" : ""}`}
        />
        <span className="shrink-0 text-muted-foreground">{how}</span>{" "}
        <span className="min-w-0 font-mono wrap-anywhere whitespace-pre-wrap">
          {showSigns(path)}
        </span>
      </button>
      {open ? <div id={id}>{children}</div> : null}
    </li>
  );
}

/** The difference of one file, or why there is none to show. */
export function Difference({ patch }: { readonly patch: string | null }) {
  const { Patch } = useHost();
  if (patch === null) {
    return (
      <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
        This file is not text, or is too large, to show.
      </p>
    );
  }
  return <Patch patch={patch} />;
}

/**
 * The part of a dialog that scrolls, so that what is above and below it stays. An opened difference
 * gets some height even in a low window.
 */
export function Middle({ children }: { readonly children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="What changes"
      tabIndex={0}
      className="min-h-10 space-y-4 overflow-y-auto rounded-lg outline-none empty:hidden focus-visible:ring-2 focus-visible:ring-ring has-[[aria-expanded=true]]:min-h-24"
    >
      {children}
    </div>
  );
}

/** Every file that a merge would change. The list is whole: the dialog's middle scrolls it. */
export function FileChanges({ files }: { readonly files: readonly FileChange[] }) {
  return (
    <ul aria-label="Files" className="rounded-lg border bg-background px-1.5 py-1">
      {files.map(({ path, how, patch }) => (
        <OpenFile key={path} how={howWords[how]} path={path}>
          <Difference patch={patch} />
        </OpenFile>
      ))}
    </ul>
  );
}

/** Names of files alone. `boxed` scrolls a long list, for where nothing has to be decided. */
export function FileNames({
  files,
  boxed = false,
}: {
  readonly files: readonly string[];
  readonly boxed?: boolean;
}) {
  return (
    <ul
      tabIndex={boxed ? 0 : undefined}
      aria-label="Files"
      className={`rounded-lg border bg-background px-3 py-1.5 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring ${boxed ? "max-h-32 overflow-auto" : ""}`}
    >
      {files.map((file) => (
        <li key={file} className="py-0.5 wrap-anywhere whitespace-pre-wrap">
          {showSigns(file)}
        </li>
      ))}
    </ul>
  );
}
