import { showSentence, showSigns } from "@combraton/drawing";
import type { MemoryRow, WorkRow } from "@combraton/drawing/views";
import { TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { AgentMark, Badge, Button, Dialog, ProblemNote } from "../parts/index.ts";
import { shownLines } from "../receipt/shown.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { ChangeNote } from "./change-note.tsx";
import {
  filters,
  kindNames,
  type Place,
  placeName,
  usesByPlace,
  usesLine,
  writerInSentence,
} from "./memory-words.ts";
import { YouSaid } from "./you-said.tsx";

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });

/** The place where something happened, as a link when the person can go there. */
function PlaceLink({
  place,
  runId = null,
  rows,
}: {
  readonly place: Place;
  readonly runId?: string | null;
  readonly rows: readonly WorkRow[];
}) {
  const { openChat, openWork } = useHost();
  const said = placeName(place, rows);
  const name = said === null ? null : showSentence(said);
  const { workId, stepId, chatId } = place;
  if (name === null) return null;
  const open = rows.some((row) => row.workId === workId)
    ? () => openWork(workId ?? "", { runId, stepId })
    : chatId === null
      ? null
      : () => openChat(chatId);
  if (open === null) return name;
  return (
    <button
      type="button"
      onClick={open}
      className="cursor-pointer rounded-sm text-start underline decoration-foreground/24 underline-offset-2 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
    >
      {name}
    </button>
  );
}

function Uses({ memory, rows }: { readonly memory: MemoryRow; readonly rows: readonly WorkRow[] }) {
  if (memory.uses.length === 0) return <p>{usesLine(memory.uses)}.</p>;
  return (
    <details>
      <summary className="cursor-pointer rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {usesLine(memory.uses)}
      </summary>
      <ul className="mt-2 flex flex-col gap-1.5 border-s ps-3">
        {usesByPlace(memory.uses).map(({ key, use, says }) => (
          <li key={key} className="flex flex-wrap gap-x-1">
            <span>{says}</span>
            {placeName(use, rows) === null ? null : (
              <span>
                in <PlaceLink place={use} rows={rows} />
              </span>
            )}
            <span>on {day.format(Date.parse(use.at))}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const Files = ({ files }: { readonly files: readonly string[] }) => (
  <span className="font-mono text-xs break-all">{files.map(showSigns).join(", ")}</span>
);

function Outdated({ files }: { readonly files: readonly string[] }) {
  return (
    <p className="flex gap-2 rounded-lg bg-warning/8 px-2.5 py-1.5 text-warning-foreground dark:bg-warning/16">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        May be out of date. {files.length === 1 ? "This file" : "These files"} changed or went away
        since: <Files files={files} />
      </span>
    </p>
  );
}

function AskToDrop({
  onDrop,
  onClose,
}: {
  readonly onDrop: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Dialog title="Drop this note?" onClose={onClose}>
      <p className="text-sm">
        No agent is given it any more, and it leaves this page. What earlier steps were given stays
        in their record.
      </p>
      <div className="flex justify-end gap-2">
        <Button look="quiet" onClick={onClose}>
          Keep it
        </Button>
        <Button look="danger" onClick={onDrop}>
          Drop the note
        </Button>
      </div>
    </Dialog>
  );
}

/** What the person can do with a note. `run` sends one thing at a time and then asks for the notes. */
function Buttons({
  memory,
  projectId,
  doing,
  run,
  onOpen,
}: {
  readonly memory: MemoryRow;
  readonly projectId: string;
  readonly doing: boolean;
  readonly run: (call: () => Promise<unknown>) => void;
  readonly onOpen: (dialog: "change" | "drop") => void;
}) {
  const { decideMemory, saveMemory } = useCalls();
  const { memoryId, kind, text, files, source } = memory;
  const confirm = () => run(() => decideMemory({ memoryIds: [memoryId], keep: true }));
  // Saving the same note again takes its files as they are now.
  const stillTrue = () =>
    run(() => saveMemory({ projectId, kind, text, files, chatId: source.chatId }));
  return (
    <div className="ms-auto flex gap-1">
      {memory.maybeOutdated ? (
        <Button size="small" disabled={doing} onClick={stillTrue}>
          Still true
        </Button>
      ) : memory.confirmed ? null : (
        <Button size="small" disabled={doing} onClick={confirm}>
          Confirm
        </Button>
      )}
      <Button look="quiet" size="small" disabled={doing} onClick={() => onOpen("change")}>
        Change
      </Button>
      <Button look="quiet" size="small" disabled={doing} onClick={() => onOpen("drop")}>
        Drop
      </Button>
    </div>
  );
}

// Who wrote the note, when and where, and the files it is about.
function Facts({
  memory,
  rows,
}: {
  readonly memory: MemoryRow;
  readonly rows: readonly WorkRow[];
}) {
  const { by, files, source } = memory;
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-1 gap-y-1">
        {by === "person" ? null : <AgentMark agent={by} named />}
        <span>Written by {writerInSentence(by)}</span>
        <span>on {day.format(Date.parse(memory.savedAt))}</span>
        {placeName(source, rows) === null ? null : (
          <span>
            in <PlaceLink place={source} runId={source.runId} rows={rows} />
          </span>
        )}
      </p>
      {files.length === 0 ? null : (
        <p>
          About <Files files={files} />
        </p>
      )}
    </>
  );
}

// The text of the note, and below it whether it may be out of date, where it is from and its uses.
function Said({ memory, rows }: { readonly memory: MemoryRow; readonly rows: readonly WorkRow[] }) {
  return (
    <>
      <p className="max-w-[70ch] text-base leading-6 break-words whitespace-pre-wrap">
        {shownLines(memory.text)}
      </p>
      {memory.quote === undefined ? null : (
        <YouSaid quote={memory.quote} className="max-w-[70ch] text-sm" />
      )}
      {memory.maybeOutdated ? <Outdated files={memory.changedFiles} /> : null}
      <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        <Facts memory={memory} rows={rows} />
        <Uses memory={memory} rows={rows} />
      </div>
    </>
  );
}

/** One note: what it says, who wrote it and where, whether it still holds, and who used it. */
export function MemoryNote({
  memory,
  projectId,
  rows,
  neighbour,
  onChanged,
}: {
  readonly memory: MemoryRow;
  readonly projectId: string;
  readonly rows: readonly WorkRow[];
  /** The note beside this one, or "". It takes the keyboard when this one is dropped. */
  readonly neighbour: string;
  /** Something was done, and the keyboard belongs to the note with this id now. */
  readonly onChanged: (memoryId: string) => void;
}) {
  const { decideMemory } = useCalls();
  const { doing, problem, run: runOne } = useDoing();
  const [open, setOpen] = useState<"change" | "drop" | null>(null);
  const { memoryId } = memory;
  const run = (call: () => Promise<unknown>) => runOne(call, () => onChanged(memoryId));
  const close = () => setOpen(null);
  const drop = () => {
    close();
    const memoryIds = [memoryId];
    runOne(
      () => decideMemory({ memoryIds, keep: false }),
      () => onChanged(neighbour),
    );
  };
  return (
    <li
      data-note={memoryId}
      tabIndex={-1}
      className="flex flex-col gap-2.5 rounded-sm py-5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge>{kindNames[memory.kind]}</Badge>
        {filters.unconfirmed.has(memory) ? <Badge look="needsYou">Not confirmed</Badge> : null}
        <Buttons {...{ memory, projectId, doing, run }} onOpen={setOpen} />
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
      <Said memory={memory} rows={rows} />
      {open === "change" ? (
        <ChangeNote {...{ memory, projectId, onChanged }} onClose={close} />
      ) : null}
      {open === "drop" ? <AskToDrop onClose={close} onDrop={drop} /> : null}
    </li>
  );
}
