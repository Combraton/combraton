import type { MemoryRow } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { Dialog } from "../parts/index.ts";
import { useDoing } from "../telegram/use-doing.ts";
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
  readonly onChanged: () => void;
  readonly onClose: () => void;
}) {
  const { changeMemory } = useCalls();
  const { doing, problem, run } = useDoing();
  const { memoryId } = memory;
  return (
    <Dialog title="Change this note" onClose={onClose}>
      <NoteForm
        first={memory}
        kindIsFixed
        sending={doing}
        problem={problem}
        onCancel={onClose}
        onSave={({ text, files }) =>
          run(
            () => changeMemory({ projectId, memoryId, text, files }),
            () => {
              onClose();
              onChanged();
            },
          )
        }
      />
    </Dialog>
  );
}
