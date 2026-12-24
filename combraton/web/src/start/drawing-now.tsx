// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- A clock on screen, with no Effect runtime.
import type { WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAllWork } from "../use-all-work.ts";
import { useSend } from "../use-send.ts";
import { howLong } from "./how-long.ts";

// The time now, anew each second, for as long as somebody looks.
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);
  return now;
}

/**
 * While an agent draws: who is at it, how long already, its chat and Stop. The agent goes on when the
 * person leaves the page.
 */
export function DrawingNow({ work }: { readonly work: WorkView }) {
  const { openChat } = useHost();
  const { archiveWork } = useCalls();
  const sending = useSend();
  const { state: rows } = useAllWork();
  const now = useNow();
  const row = rows.find((one) => one.workId === work.workId);
  // The drawing's chat belongs to no step.
  const chatId = row?.chats.find((chat) => chat.stepId === "")?.chatId;
  const { workId } = work;
  // Putting a work away stops the agent that draws it. It comes straight back.
  const stop = async () => {
    await archiveWork({ workId, archived: true });
    await archiveWork({ workId, archived: false });
  };
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-sm font-semibold">
          {row?.now ?? "An agent is drawing."}
          {row ? (
            <span aria-hidden className="ms-1.5 font-normal text-muted-foreground">
              {howLong(now - Date.parse(row.updatedAt))}
            </span>
          ) : null}
        </p>
        {chatId ? (
          <Button size="small" onClick={() => openChat(chatId)}>
            Open its chat
          </Button>
        ) : null}
        <Button size="small" disabled={sending.off} onClick={() => void sending.send(stop)}>
          <SquareIcon aria-hidden />
          Stop
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {work.workflow
          ? "The drawing below stays until the new one is here. You can leave this page."
          : "This takes a minute or two."}
      </p>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}
