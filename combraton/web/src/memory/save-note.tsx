import { useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button, Dialog } from "../parts/index.ts";
import { useDoing } from "../telegram/use-doing.ts";
import { saveToMemory } from "./memory-words.ts";
import { NoteForm } from "./note-form.tsx";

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
  readonly onSaved?: () => void;
  readonly onClose: () => void;
}) {
  const { saveMemory } = useCalls();
  const { openProject } = useHost();
  const { doing, problem, run } = useDoing();
  const [saved, setSaved] = useState(false);
  if (saved) {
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
  return (
    <Dialog title={saveToMemory} onClose={onClose}>
      <NoteForm
        first={{ kind: "decision", text, files: [] }}
        sending={doing}
        problem={problem}
        onCancel={onClose}
        onSave={(note) =>
          run(() => saveMemory({ projectId, chatId, ...note }), onSaved ?? (() => setSaved(true)))
        }
      />
    </Dialog>
  );
}
