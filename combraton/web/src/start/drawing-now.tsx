// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- A clock on screen, with no Effect runtime.
import type { WorkView } from "@combraton/drawing/views";
import { SquareIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { useCalls } from "../calls.ts";
import { useHost } from "../host.ts";
import { agentNames } from "../parts/agent-mark.tsx";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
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
  const { stopDrawing } = useCalls();
  const sending = useSend();
  const now = useNow();
  const { workId, workflow, drawnBy, sentBack } = work;
  const name = drawnBy ? agentNames[drawnBy.agent] : "An agent";
  // The chat is not there yet for the first moment.
  const chatId = drawnBy?.chatId;
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-sm font-semibold">
          {name} {sentBack === 0 ? "is drawing." : "corrects its drawing."}
          {drawnBy ? (
            <span aria-hidden className="ms-1.5 font-normal text-muted-foreground">
              {howLong(now - Date.parse(drawnBy.startedAt))}
            </span>
          ) : null}
        </p>
        {chatId ? (
          <Button size="small" onClick={() => openChat(chatId)}>
            Open its chat
          </Button>
        ) : null}
        <Button
          size="small"
          disabled={sending.off}
          onClick={() => void sending.send(() => stopDrawing({ workId }))}
        >
          <SquareIcon aria-hidden />
          Stop
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {sentBack > 0
          ? `The checker found a problem, so the drawing went back ${sentBack === 1 ? "once" : "twice"}. `
          : null}
        {workflow
          ? "The drawing below stays until the new one is here. You can leave this page."
          : "This takes a minute or two. You can leave this page."}
      </p>
      {sending.problem ? <ProblemNote problem={sending.problem} /> : null}
    </div>
  );
}
