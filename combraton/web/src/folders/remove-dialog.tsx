import type { OldFolders } from "@combraton/drawing/views";
import { useState } from "react";

import { useCalls } from "../calls.ts";
import { Button, Dialog } from "../parts/index.ts";
import { counted } from "../receipt/words.ts";
import { type Removed, removeFolders } from "./use-old-folders.ts";
import { canLose, countIn, folderWords } from "./words.ts";

function Names({ works }: { readonly works: readonly OldFolders[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {works.map((work) => (
        <li key={work.workId}>
          <span className="block font-medium">{work.title}</span>
          <span className="text-muted-foreground">{folderWords(work)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The last question before folders are gone. It names each work, those that can lose something first. */
export function RemoveDialog({
  works,
  onRemoved,
  onClose,
}: {
  readonly works: readonly OldFolders[];
  readonly onRemoved: (removed: Removed) => void;
  readonly onClose: () => void;
}) {
  const calls = useCalls();
  const [done, setDone] = useState<number | null>(null);
  const count = countIn(works);
  const inDanger = works.filter(canLose);
  const safe = works.filter((work) => !canLose(work));
  const what = counted(count, "folder");
  const remove = async () => {
    setDone(0);
    onRemoved(await removeFolders(calls, works, setDone));
  };
  return (
    <Dialog title={`Remove ${what}?`} onClose={onClose} holds={done !== null} focusTitle={0}>
      <div className="flex min-h-0 flex-col gap-4 overflow-auto text-sm">
        {inDanger.length > 0 ? (
          <section className="flex flex-col gap-2 rounded-lg border border-error/40 bg-error-surface p-3">
            <h3 className="font-semibold">Changes that would be gone for good</h3>
            <Names works={inDanger} />
          </section>
        ) : null}
        {safe.length > 0 ? <Names works={safe} /> : null}
        <p>
          You can still read the drawings, chats, comparisons and receipts. But you cannot redo a
          step, branch, merge or go on in these runs any more. Files there that git ignores go too.
          This cannot be undone.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p role="status" className="mr-auto text-sm text-muted-foreground">
          {done === null ? "" : `Removing: ${done} of ${count} done.`}
        </p>
        <Button disabled={done !== null} onClick={onClose}>
          Cancel
        </Button>
        <Button look="danger" disabled={done !== null} onClick={() => void remove()}>
          Remove {what}
        </Button>
      </div>
    </Dialog>
  );
}
