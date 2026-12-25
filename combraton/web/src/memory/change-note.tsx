import type { MemoryRow } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { Dialog } from "../parts/index.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { useKeptNote } from "./kept-notes.ts";
import { NoteForm } from "./note-form.tsx";

/** The person puts their own words in the place of a note. It is theirs then, and confirmed. */
export function ChangeNote({
  memory,
  projectId,
  onChanged,
  onClose,
}: {
  readonly memory: MemoryRow;
  readonly projectId: string;
  /** `memoryId` is that of the new words. */
  readonly onChanged: (memoryId: string) => void;
  readonly onClose: () => void;
}) {
  const { changeMemory } = useCalls();
  const { doing, problem, run } = useDoing();
  const { memoryId } = memory;
  const { typed, change, save, drop } = useKeptNote(projectId, `change ${memoryId}`, memory);
  return (
    <Dialog title="Change this note" onClose={onClose}>
      <NoteForm
        typed={typed}
        onChange={change}
        kindIsFixed
        sending={doing}
        problem={problem}
        onCancel={() => {
          drop();
          onClose();
        }}
        onSave={({ text, files }) =>
          run(async () => {
            const changed = await save(() => changeMemory({ projectId, memoryId, text, files }));
            onClose();
            onChanged(changed.memoryId);
          })
        }
      />
    </Dialog>
  );
}
