// The changed files, sorted by how the paths differ in them. A click shows both differences.
import type { Comparison, PathName } from "@combraton/drawing/views";
import { ChevronRightIcon } from "lucide-react";
import { useId, useState } from "react";

import { useHost } from "../host.ts";
import { counted, pathNames } from "../receipt/words.ts";
import { fileGroups } from "./facts.ts";

type File = Comparison["files"][number];

// So many files of one group can be read at a glance. A longer group opens when asked.
const openUpTo = 12;

function Side({ path, patch }: { readonly path: PathName; readonly patch: string | null }) {
  const { Patch } = useHost();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h5 className="text-xs font-semibold">{pathNames[path]}</h5>
      {patch === null ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          No difference to show: this path left the file alone.
        </p>
      ) : (
        <Patch patch={patch} />
      )}
    </div>
  );
}

function FileRow({ file }: { readonly file: File }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const isText = file.first !== null || file.second !== null;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 text-left font-mono text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronRightIcon aria-hidden className={`size-3.5 shrink-0 ${open ? "rotate-90" : ""}`} />
        <span className="min-w-0 break-all">{file.path}</span>
      </button>
      {open ? (
        <div id={id} className="grid gap-3 py-2 @3xl:grid-cols-2">
          {isText ? (
            <>
              <Side path="first" patch={file.first?.patch ?? null} />
              <Side path="second" patch={file.second?.patch ?? null} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              This file is not text, or too large to show.
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

function Group({
  title,
  files,
  open = files.length <= openUpTo,
}: {
  readonly title: string;
  readonly files: readonly File[];
  readonly open?: boolean;
}) {
  if (files.length === 0) return null;
  return (
    <details open={open} className="border-t py-1">
      <summary className="cursor-pointer rounded-md py-1 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {title} <span className="text-muted-foreground">({counted(files.length, "file")})</span>
      </summary>
      <ul>
        {files.map((file) => (
          <FileRow key={file.path} file={file} />
        ))}
      </ul>
    </details>
  );
}

/** Every file that either path changed. Those that differ stand first. */
export function Files({ files }: { readonly files: Comparison["files"] }) {
  const { different, onlyFirst, onlySecond, same, unknown } = fileGroups(files);
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-base font-semibold">
        Files
      </h3>
      {files.length === 0 ? <p className="text-sm">Neither path changed a file.</p> : null}
      <div>
        <Group title="Changed by both, differently" files={different} open />
        <Group title="Changed only by the first path" files={onlyFirst} />
        <Group title="Changed only by the second path" files={onlySecond} />
        <Group title="Changed, but cannot be compared" files={unknown} />
        <Group
          title="Changed by both in the same way"
          files={same}
          open={same.length === files.length && same.length <= openUpTo}
        />
      </div>
    </section>
  );
}
