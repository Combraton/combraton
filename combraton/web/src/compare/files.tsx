// The changed files, sorted by how the paths differ in them. A click shows both differences.
import type { Comparison, PathName } from "@combraton/drawing/views";
import { useId } from "react";

import { Difference, howWords, OpenFile } from "../receipt/file-changes.tsx";
import { counted, pathNames, thePath } from "../receipt/words.ts";
import { fileGroups } from "./facts.ts";

type File = Comparison["files"][number];

// So many files of one group can be read at a glance. A longer group opens when asked.
const openUpTo = 12;

type InOnePath = File["first"];

function Side({ path, file }: { readonly path: PathName; readonly file: InOnePath }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <h5 className="text-xs font-semibold">
        {pathNames[path]}
        {file ? <span className="font-normal">: {howWords[file.how].toLowerCase()}</span> : null}
      </h5>
      {file ? (
        <Difference patch={file.patch} />
      ) : (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          No difference to show: this path left the file alone.
        </p>
      )}
    </div>
  );
}

// What happened to the file. A removal on one path only is said of that path.
function howOf({ first, second }: File): string {
  if (first && second && first.how !== second.how) {
    const gone = first.how === "removed" ? "first" : "second";
    return first.how === "removed" || second.how === "removed"
      ? `Removed on ${thePath[gone]}`
      : howWords.changed;
  }
  const one = first ?? second;
  return one ? howWords[one.how] : howWords.changed;
}

function FileRow({ file, opened }: { readonly file: File; readonly opened: boolean }) {
  return (
    <OpenFile how={howOf(file)} path={file.path} opened={opened}>
      <div className="grid gap-3 py-2 @3xl/page:grid-cols-2">
        <Side path="first" file={file.first} />
        <Side path="second" file={file.second} />
      </div>
    </OpenFile>
  );
}

function Group({
  title,
  files,
  open = files.length <= openUpTo,
  showsFirst = false,
}: {
  readonly title: string;
  readonly files: readonly File[];
  readonly open?: boolean;
  /** Its first file is open too. */
  readonly showsFirst?: boolean;
}) {
  if (files.length === 0) return null;
  return (
    <details open={open} className="border-t py-1.5">
      <summary className="cursor-pointer rounded-md py-1 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {title} <span className="text-muted-foreground">({counted(files.length, "file")})</span>
      </summary>
      <ul>
        {files.map((file, place) => (
          <FileRow key={file.path} file={file} opened={showsFirst && place === 0} />
        ))}
      </ul>
    </details>
  );
}

/** Every file that either path changed. Those that differ stand first, the first of them open. */
export function Files({ files }: { readonly files: Comparison["files"] }) {
  const { different, onlyFirst, onlySecond, same, unknown } = fileGroups(files);
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-sm font-semibold text-muted-foreground">
        Files
      </h3>
      {files.length === 0 ? <p className="text-sm">Neither path changed a file.</p> : null}
      <div className="rounded-xl border bg-card px-3.5 text-card-foreground shadow-card empty:hidden *:first:border-t-0">
        <Group title="Changed by both, differently" files={different} open showsFirst />
        <Group title={`Changed only by ${thePath.first}`} files={onlyFirst} />
        <Group title={`Changed only by ${thePath.second}`} files={onlySecond} />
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
