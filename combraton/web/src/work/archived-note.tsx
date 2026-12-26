import { ArchiveX } from "lucide-react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAllWork } from "../use-all-work.ts";
import { useSend } from "../use-send.ts";

function Archived({ workId }: { readonly workId: string }) {
  const { archiveWork } = useCalls();
  const { off, problem, send } = useSend();
  return (
    <div className="flex flex-col gap-2 border-b px-4 py-2">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="status">This work is archived.</p>
        <Button
          size="small"
          disabled={off}
          onClick={() => void send(() => archiveWork({ workId, archived: false }))}
        >
          <ArchiveX aria-hidden />
          Unarchive
        </Button>
      </div>
      {problem ? <ProblemNote problem={problem} /> : null}
    </div>
  );
}

/** Says on the page of a piece of work that it is archived, with the way to bring it back. */
export function ArchivedNote({ workId }: { readonly workId: string }) {
  // Only the row in the list says whether a work is archived.
  const rows = useAllWork().state;
  return rows.some((row) => row.workId === workId && row.archived) ? (
    <Archived workId={workId} />
  ) : null;
}
