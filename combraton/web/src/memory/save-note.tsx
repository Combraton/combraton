import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, Dialog } from "../parts/index.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { useKeptNote } from "./kept-notes.ts";
import { saveToMemory } from "./memory-words.ts";
import { NoteForm } from "./note-form.tsx";

function Saved({
  projectId,
  onClose,
}: {
  readonly projectId: string;
  readonly onClose: () => void;
}) {
  const { openProject } = useHost();
  return (
    <Dialog title="Saved to memory" onClose={onClose}>
      <p className="text-sm">
        Agents that work on this project are given it when it fits what they do.
      </p>
      <div className="flex justify-end gap-2">
        <Button look="quiet" onClick={() => openProject(projectId, "memory")}>
          Open the memory
        </Button>
        <Button look="main" onClick={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}

/** The person saves something for every agent of the project. From a chat, `text` is its answer. */
export function SaveNote({
  projectId,
  chatId = null,
  text = "",
  onSaved,
  onClose,
}: {
  readonly projectId: string;
  readonly chatId?: string | null;
  readonly text?: string;
  /** Given the note as the server names it. */
  readonly onSaved?: (memoryId: string) => void;
  readonly onClose: () => void;
}) {
  const { saveMemory } = useCalls();
  const { doing, problem, run } = useDoing();
  const [saved, setSaved] = useState(false);
  const first = { kind: "decision", text, files: [] } as const;
  const key = `new ${projectId} ${chatId ?? ""} ${text}`;
  const { typed, change, save, drop } = useKeptNote(projectId, key, first);
  if (saved) return <Saved projectId={projectId} onClose={onClose} />;
  return (
    <Dialog title={saveToMemory} onClose={onClose}>
      <NoteForm
        typed={typed}
        onChange={change}
        sending={doing}
        problem={problem}
        onCancel={() => {
          drop();
          onClose();
        }}
        onSave={(note) =>
          run(
            () => save(() => saveMemory({ projectId, chatId, ...note })),
            ({ memoryId }) => (onSaved ? onSaved(memoryId) : setSaved(true)),
          )
        }
      />
    </Dialog>
  );
}
