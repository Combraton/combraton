// One changed file in the list: its name and folder, who changed it, how many lines, and its lines.
import { showSigns } from "@combraton/drawing";
import type { RunFile } from "@combraton/drawing/views";
import { ChevronRightIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useId } from "react";

import { WholeName } from "../parts/whole-name.tsx";
import { linesLong, linesShort, nameAndFolder, noNumbers } from "./file-words.ts";
import { readable } from "./keep-place.ts";
import { idOf } from "./steady.ts";

/** What the list needs to know of a file. */
export type ListedFile = Pick<
  RunFile,
  "path" | "movedFrom" | "how" | "added" | "removed" | "isBeingWritten"
>;

interface FileOfRow {
  readonly file: ListedFile;
  /** It is not among the changed files any more, so what is known of its change is not true now. */
  readonly isGone: boolean;
}

const marks = { added: "New", removed: "Deleted", renamed: "Renamed", changed: null } as const;

// Of a long folder the middle goes, because its end says the most.
function Folder({ folder }: { readonly folder: string }) {
  const end = folder.lastIndexOf("/");
  return (
    <span className="flex max-w-full min-w-0 text-xs text-muted-foreground">
      {end > 0 ? <span className="truncate">{folder.slice(0, end)}</span> : null}
      <span className="max-w-full shrink-0 truncate">{end > 0 ? folder.slice(end) : folder}</span>
    </span>
  );
}

function Numbers({ file, isGone }: FileOfRow) {
  if (isGone) return null;
  const none = noNumbers(file);
  if (none !== null) return <span className="shrink-0 text-xs text-soft">{none}</span>;
  return (
    <span className="shrink-0 font-mono text-xs text-soft">
      <span aria-hidden>{linesShort(file)}</span>
      <span className="sr-only">{linesLong(file)}</span>
    </span>
  );
}

// The name, its folder and what happened to it. A folder without room goes on a line of its own.
function Name({ file, isGone }: FileOfRow) {
  const { name, folder } = nameAndFolder(file.path);
  const mark = isGone ? null : marks[file.how];
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.75 gap-y-0.5">
      <span data-file-name="" className="max-w-full truncate text-sm font-semibold">
        {name}
      </span>{" "}
      {folder === "" ? null : <Folder folder={folder} />}{" "}
      {mark === null ? null : (
        <span className="shrink-0 rounded-md border border-line-strong px-1.25 text-xs text-soft">
          {mark}
        </span>
      )}
    </span>
  );
}

const WrittenNow = () => (
  <span className="flex items-center gap-1.25 text-info-foreground">
    <span aria-hidden className="size-1.5 rounded-full bg-info" />
    writing now
  </span>
);

// Only a path of some length can be cut in the row.
const withWholePath = (path: string, row: ReactElement) =>
  path.length < 40 ? row : <WholeName name={showSigns(path)}>{row}</WholeName>;

/** `children` are the lines, once the file is open. */
export function FileRow({
  file,
  isGone,
  by,
  isWrittenNow,
  isOpen,
  onTurn,
  children,
}: FileOfRow & {
  /** Who changed it, or when. */
  readonly by: ReactNode;
  readonly isWrittenNow: boolean;
  readonly isOpen: boolean;
  readonly onTurn: () => void;
  readonly children: ReactNode;
}) {
  const id = useId();
  const row = (
    <button
      {...readable}
      type="button"
      data-file={idOf(file)}
      aria-expanded={isOpen}
      aria-controls={isOpen ? id : undefined}
      onClick={onTurn}
      className="flex w-full cursor-pointer items-start gap-2 py-1.75 ps-3 pe-3.5 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <ChevronRightIcon
        aria-hidden
        className={`mt-0.75 size-3.5 shrink-0 text-muted-foreground ${isOpen ? "rotate-90" : ""}`}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.75">
        <span className="flex items-baseline gap-2">
          <Name {...{ file, isGone }} /> <Numbers {...{ file, isGone }} />
        </span>{" "}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-soft">
          {by} {isWrittenNow ? <WrittenNow /> : null}
        </span>
      </span>
    </button>
  );
  return (
    <li className="border-b bg-card">
      {withWholePath(file.path, row)}
      {isOpen ? <div id={id}>{children}</div> : null}
    </li>
  );
}
