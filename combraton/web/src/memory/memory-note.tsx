import type { MemoryRow, NoteKind, WorkRow } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, Dialog, ProblemNote } from "../parts/index.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { ChangeNote } from "./change-note.tsx";
import { filters, kindNames } from "./memory-words.ts";
import { NoteBody } from "./note-body.tsx";

const kindLooks: Readonly<Record<NoteKind, string>> = {
  decision: "border-primary/45 text-primary",
  finding: "border-line-strong text-soft",
  rejected: "border-dashed border-line-strong text-soft",
};

// What the note is, and whether the person has yet to say yes to it.
function Kind({ memory }: { readonly memory: MemoryRow }) {
  const pill = "rounded-full border px-2 text-xs leading-4.5 font-semibold whitespace-nowrap";
  return (
    <div className="flex flex-wrap content-start gap-1.5 self-start pt-0.5">
      <span className={`${pill} ${kindLooks[memory.kind]}`}>{kindNames[memory.kind]}</span>
      {filters.unconfirmed.has(memory) ? (
        <span className={`${pill} border-warning bg-warning/10 text-warning-foreground`}>
          Not confirmed
        </span>
      ) : null}
    </div>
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
  doing,
  run,
  onOpen,
}: {
  readonly memory: MemoryRow;
  readonly doing: boolean;
  readonly run: (call: () => Promise<unknown>) => void;
  readonly onOpen: (dialog: "change" | "drop") => void;
}) {
  const { decideMemory } = useCalls();
  const confirm = () => run(() => decideMemory({ memoryIds: [memory.memoryId], keep: true }));
  return (
    <div className="-me-1.5 flex flex-wrap justify-end gap-1 self-start @2xl/page:col-start-3 @2xl/page:row-start-1">
      {memory.maybeOutdated || memory.confirmed ? null : (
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

// The question before a note goes, or the form that changes it.
function Dialogs({
  open,
  memory,
  projectId,
  onChanged,
  onClose,
  onDrop,
}: {
  readonly open: "change" | "drop" | null;
  readonly memory: MemoryRow;
  readonly projectId: string;
  readonly onChanged: (memoryId: string) => void;
  readonly onClose: () => void;
  readonly onDrop: () => void;
}) {
  if (open === "drop") return <AskToDrop onClose={onClose} onDrop={onDrop} />;
  if (open === null) return null;
  return <ChangeNote {...{ memory, projectId, onChanged, onClose }} />;
}

// Saving the same note again takes its files as they are now.
const asItIsNow = (projectId: string, { kind, text, files, source }: MemoryRow) => ({
  projectId,
  kind,
  text,
  files,
  chatId: source.chatId,
});

interface MemoryNoteProps {
  readonly memory: MemoryRow;
  readonly projectId: string;
  readonly rows: readonly WorkRow[];
  /** The person has just added it. */
  readonly isNew: boolean;
  /** The note beside this one, or "". It takes the keyboard when this one is dropped. */
  readonly neighbour: string;
  /** Something was done, and the keyboard belongs to the note with this id now. */
  readonly onChanged: (memoryId: string) => void;
}

/** One note: what it says, who wrote it and where, whether it still holds, and who used it. */
export function MemoryNote({
  memory,
  projectId,
  rows,
  isNew,
  neighbour,
  onChanged,
}: MemoryNoteProps) {
  const { decideMemory, saveMemory } = useCalls();
  const { doing, problem, run: runOne } = useDoing();
  const [open, setOpen] = useState<"change" | "drop" | null>(null);
  const { memoryId } = memory;
  const run = (call: () => Promise<unknown>) => runOne(call, () => onChanged(memoryId));
  const stillTrue = () => run(() => saveMemory(asItIsNow(projectId, memory)));
  const drop = () => {
    setOpen(null);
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
      className={`flex flex-col gap-2 rounded-xl border bg-card px-4 py-3.25 text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring ${memory.maybeOutdated ? "border-warning" : ""}`}
    >
      <div className="flex flex-wrap justify-between gap-x-3.5 gap-y-1.5 @2xl/page:grid @2xl/page:grid-cols-[6.75rem_1fr_auto]">
        <Kind memory={memory} />
        <Buttons {...{ memory, doing, run }} onOpen={setOpen} />
        <NoteBody {...{ memory, rows, isNew, doing }} onStillTrue={stillTrue} />
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
      <Dialogs
        {...{ memory, projectId, onChanged, open }}
        onClose={() => setOpen(null)}
        onDrop={drop}
      />
    </li>
  );
}
