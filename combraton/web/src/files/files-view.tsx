// The list of changed files, the same for a run and for a normal chat.
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { FileRow, type ListedFile } from "./file-row.tsx";
import { linesLong, linesShort, many } from "./file-words.ts";
import { keptPlace } from "./keep-place.ts";
import { type KeptOpen, useOpen } from "./kept-open.ts";
import { idOf, type Order, orderOf, type Steady, steady } from "./steady.ts";
import { useIsFresh, useLasts } from "./use-lasts.ts";

const keys = ["ArrowDown", "ArrowUp", "Home", "End"];

// The arrow keys go from file to file while the keyboard is on the name of one.
function goAlong(event: KeyboardEvent<HTMLElement>) {
  if (!keys.includes(event.key)) return;
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-file]")];
  const at = all.findIndex((one) => one === document.activeElement);
  if (at === -1) return;
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0 }[event.key] ?? all.length - 1;
  event.preventDefault();
  all[Math.min(all.length - 1, Math.max(0, to))]?.focus();
}

// The files in the order in which they are shown. While somebody reads, none of them moves. `cameLast`
// are the new ones since then.
function useSteadyFiles<File extends ListedFile>(files: readonly File[], open: KeptOpen) {
  const [place] = useState(() => keptPlace(() => open.now().size > 0));
  const [{ shown, cameLast }, setShown] = useState<Steady<File>>({ shown: files, cameLast: [] });
  const last = useRef(files);
  useLayoutEffect(() => {
    if (last.current === files) return;
    last.current = files;
    const how = { isRead: place.isRead(), open: open.now() };
    setShown((before) => steady(before, files, how));
  }, [files, open, place]);
  const putNewestFirst = () => setShown({ shown: files, cameLast: [] });
  return { place, shown, order: orderOf({ shown, cameLast }, files), putNewestFirst };
}

/** What stands over the list. */
export interface FilesHead {
  /** All of them, also those that cannot be listed. */
  readonly count: number;
  readonly added: number;
  readonly removed: number;
  /** Whether nothing more will change. */
  readonly isOver: boolean;
  /** Where these files are. */
  readonly note: string;
  /** Opens the folder. */
  readonly button: ReactNode;
}

function Head({
  head: { count, added, removed, isOver, note, button },
  isLooking,
  onSort,
}: {
  readonly head: FilesHead;
  readonly isLooking: boolean;
  /** `null` while no new file stands at the end. In a long list nobody sees it there. */
  readonly onSort: (() => void) | null;
}) {
  const hasNews = !isLooking && onSort !== null;
  return (
    <div className="border-b pt-3.25 pb-1 ps-4.5 pe-3.5">
      <div className="relative flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <h3 className="text-[0.9375rem] font-semibold">
          {many(count, "file")}
          {isOver ? "" : " so far"}
        </h3>
        <span className="font-mono text-xs text-soft">
          <span aria-hidden>{linesShort({ added, removed })}</span>
          <span className="sr-only">{linesLong({ added, removed })}</span>
        </span>
        {button}
      </div>
      <p className="pt-1.5 text-[0.8125rem] text-muted-foreground">{note}</p>
      {/* It has its room from the start, so that nothing moves when it comes and goes. */}
      <div className="flex min-h-4 flex-wrap gap-x-2 text-xs text-soft">
        <p role="status">
          {isLooking ? "Looking at the changed files…" : hasNews ? "New files came last." : ""}
        </p>
        {hasNews ? (
          <button
            type="button"
            onClick={onSort}
            className="relative cursor-pointer rounded-sm underline decoration-input underline-offset-3 outline-none after:absolute after:-inset-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Put them first
          </button>
        ) : null}
      </div>
    </div>
  );
}

const orderWords = {
  newCameLast: "New files came last, so that nothing moved while you read.",
  olderFirst: "Files that changed again kept their place, so that nothing moved while you read.",
};

function Below({
  order,
  onSort,
  children,
}: {
  readonly order: Order;
  readonly onSort: () => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 px-4.5 py-3 text-xs text-muted-foreground">
      {order !== "newestFirst" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p>{orderWords[order]}</p>
          <Button size="small" onClick={onSort}>
            Put the newest first
          </Button>
        </div>
      ) : null}
      <p>{children}</p>
    </div>
  );
}

/** What the list of changed files is made of. */
export interface FilesViewProps<File extends ListedFile> {
  readonly head: FilesHead;
  readonly files: readonly File[];
  /** Else new ones belong at the end, and nothing is to be said about the order. */
  readonly isNewestFirst: boolean;
  /** Stands there while nothing is changed. */
  readonly empty: string;
  /** What the list leaves out. */
  readonly below: string;
  /** When `files` came. */
  readonly at: number;
  /** A newer list is on its way. */
  readonly isAsking: boolean;
  readonly open: KeptOpen;
  /** Who changed a file, or when. */
  readonly renderBy: (file: File) => ReactNode;
  /** The lines of an open file. `isGone` when it is not among the changed files any more. */
  readonly renderLines: (file: File, isGone: boolean) => ReactNode;
}

/** All changed files with their lines. The box around it scrolls. */
export function FilesView<File extends ListedFile>({
  head,
  files,
  isNewestFirst,
  empty,
  below,
  at,
  isAsking,
  open: kept,
  renderBy,
  renderLines,
}: FilesViewProps<File>) {
  const open = useOpen(kept);
  const { place, shown, order, putNewestFirst } = useSteadyFiles(files, kept);
  const isFresh = useIsFresh(at);
  const ids = new Set(files.map(idOf));
  const hasNewLast = isNewestFirst && order === "newCameLast";
  return (
    <div ref={place.ref} className="[overflow-anchor:none]">
      <Head
        head={head}
        isLooking={useLasts(isAsking, 1000)}
        onSort={hasNewLast ? putNewestFirst : null}
      />
      {shown.length === 0 ? <p className="px-4.5 pt-4 text-sm">{empty}</p> : null}
      <ul aria-label="Changed files" onKeyDown={goAlong} className="empty:hidden">
        {shown.map((file) => {
          const id = idOf(file);
          const isGone = !ids.has(id);
          return (
            <FileRow
              key={id}
              {...{ file, isGone }}
              by={renderBy(file)}
              isWrittenNow={file.isBeingWritten && isFresh && !head.isOver && !isGone}
              isOpen={open.has(id)}
              onTurn={() => kept.turn(id)}
            >
              {open.has(id) ? renderLines(file, isGone) : null}
            </FileRow>
          );
        })}
      </ul>
      <Below order={isNewestFirst ? order : "newestFirst"} onSort={putNewestFirst}>
        {below}
      </Below>
    </div>
  );
}
