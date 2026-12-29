// The list of changed files, the same for a run and for a normal chat.
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../parts/button.tsx";
import { FileRow, type ListedFile } from "./file-row.tsx";
import { linesLong, linesShort, many } from "./file-words.ts";
import { keepPlace, scrollerOf } from "./keep-place.ts";
import { type KeptOpen, useOpen } from "./kept-open.ts";
import { idOf, isSameOrder, steady } from "./steady.ts";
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

// Whether the person is busy in the list: a file is open, they scrolled, or they point into it.
function isReadNow(list: HTMLElement | null, open: ReadonlySet<string>): boolean {
  if (open.size > 0) return true;
  if (list === null) return false;
  const scrolled = scrollerOf(list)?.scrollTop ?? 0;
  return scrolled > 0 || list.matches(":hover") || list.contains(document.activeElement);
}

// The files in the order in which they are shown. While somebody reads, none of them moves.
function useSteadyFiles<File extends ListedFile>(files: readonly File[], open: KeptOpen) {
  const list = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(files);
  const last = useRef(files);
  useLayoutEffect(() => {
    if (last.current === files) return;
    last.current = files;
    const now = open.now();
    const isRead = isReadNow(list.current, now);
    setShown((before) => steady(before, files, { isRead, open: now }));
  }, [files, open]);
  return { list, shown, putNewestFirst: () => setShown(files) };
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
}: {
  readonly head: FilesHead;
  readonly isLooking: boolean;
}) {
  return (
    <div className="border-b py-3.25 ps-4.5 pe-3.5">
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
      <p role="status" className="text-xs text-soft">
        {isLooking ? "Looking at the changed files…" : ""}
      </p>
    </div>
  );
}

function Below({
  isMixed,
  onSort,
  children,
}: {
  /** New files stand last, not first. */
  readonly isMixed: boolean;
  readonly onSort: () => void;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 px-4.5 py-3 text-xs text-muted-foreground">
      {isMixed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p>New files came last, so that nothing moved while you read.</p>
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
  const { list, shown, putNewestFirst } = useSteadyFiles(files, kept);
  const isFresh = useIsFresh(at);
  const ids = new Set(files.map(idOf));
  return (
    <div ref={keepPlace} className="[overflow-anchor:none]">
      <Head head={head} isLooking={useLasts(isAsking, 1000)} />
      {shown.length === 0 ? <p className="px-4.5 pt-4 text-sm">{empty}</p> : null}
      <ul ref={list} aria-label="Changed files" onKeyDown={goAlong} className="empty:hidden">
        {shown.map((file) => (
          <FileRow
            key={idOf(file)}
            file={file}
            by={renderBy(file)}
            isWrittenNow={file.isBeingWritten && isFresh && !head.isOver}
            isOpen={open.has(idOf(file))}
            onTurn={() => kept.turn(idOf(file))}
          >
            {open.has(idOf(file)) ? renderLines(file, !ids.has(idOf(file))) : null}
          </FileRow>
        ))}
      </ul>
      <Below isMixed={isNewestFirst && !isSameOrder(shown, files)} onSort={putNewestFirst}>
        {below}
      </Below>
    </div>
  );
}
