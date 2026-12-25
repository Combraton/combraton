import { showSigns } from "@combraton/drawing";
import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "../parts/button.tsx";
import { counted } from "../receipt/words.ts";

/** A file that an answer changed, with the lines it put in and took out. */
export interface ChangedFile {
  readonly path: string;
  readonly added: number;
  readonly removed: number;
}

/** What the last answer of a normal chat changed. */
export interface ChangedFiles {
  /** All that changed, also what is not in `files`. The card "Done" says the same number. */
  readonly count: number;
  readonly added: number;
  readonly removed: number;
  /** Of very many files the app knows only the first. */
  readonly files: readonly ChangedFile[];
}

const inView = 6;

// Nobody counts the lines of a file that is not text, and a file can change its name alone.
function Lines({ added, removed }: Pick<ChangedFile, "added" | "removed">) {
  if (added === 0 && removed === 0) return null;
  return (
    <span className="flex shrink-0 gap-2 font-mono text-xs font-bold">
      <span className="text-success-foreground">+{added}</span>
      <span className="text-error-foreground">−{removed}</span>
    </span>
  );
}

function File({ file, children }: { readonly file: ChangedFile; readonly children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronRightIcon
          aria-hidden
          className={`size-3.25 shrink-0 text-muted-foreground ${open ? "rotate-90" : ""}`}
        />
        <span className="min-w-0 flex-1 font-mono text-xs break-all whitespace-pre-wrap">
          {showSigns(file.path)}
        </span>
        <Lines {...file} />
      </button>
      {open ? (
        <div id={id} className="border-y">
          {children}
        </div>
      ) : null}
    </li>
  );
}

/**
 * The files that the last answer changed, above the card "Done". A click on one shows its change
 * right there, which `children` draws.
 */
export function FilesCard({
  changed: { count, files, ...lines },
  children,
}: {
  readonly changed: ChangedFiles;
  readonly children: (path: string) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // The button goes away, so the keyboard goes on to the first file that comes.
  const showAll = () => {
    flushSync(() => setAll(true));
    list.current?.children[inView]?.querySelector("button")?.focus();
  };
  if (count === 0) return null;
  const shown = all ? files : files.slice(0, inView);
  const unknown = count - files.length;
  return (
    <section
      aria-label="Changed files"
      className="mt-2 mb-4.5 overflow-hidden rounded-xl border bg-card text-sm"
    >
      <p className="flex items-center justify-between gap-2.5 px-3 py-2 text-[0.8125rem]">
        <b>{counted(count, "file")} changed</b>
        <Lines {...lines} />
      </p>
      <ul ref={list} className="border-t empty:hidden">
        {shown.map((file) => (
          <File key={file.path} file={file}>
            {children(file.path)}
          </File>
        ))}
      </ul>
      {shown.length < files.length ? (
        <div className="px-1.5 pb-1.5">
          <Button look="quiet" size="small" onClick={showAll}>
            Show {unknown > 0 ? "the first" : "all"} {files.length} files
          </Button>
        </div>
      ) : unknown > 0 ? (
        <p className="px-3 pt-1 pb-2 text-xs text-muted-foreground">
          {counted(unknown, "more file")} changed and cannot be listed here.
        </p>
      ) : null}
    </section>
  );
}
