// "Remove", which asks once and says what stays.
import type { ScheduleView, WorkView } from "@combraton/drawing/views";
import { useRef, useState } from "react";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { Dialog } from "../parts/dialog.tsx";
import { useLost } from "../parts/lost.ts";
import { ProblemNote } from "../parts/problem-note.tsx";
import { counted } from "../receipt/words.ts";
import { useSend } from "../use-send.ts";

interface RemoveProps {
  readonly work: WorkView;
  readonly schedule: ScheduleView;
  /** The server said yes, and the person still looks at the question. */
  readonly onRemoved: () => void;
}

// What becomes of a run that is open now. Only one that the schedule started has a limit: the one that it
// began with, which need not be that of the schedule.
function openRunWords({ runs }: WorkView, { lastTimes, openRunMinutes }: ScheduleView): string {
  const open = runs.find(({ endedAt }) => endedAt === null);
  if (open === undefined) return "";
  const goesOn = " The run that is open now goes on";
  if (openRunMinutes !== undefined) {
    return `${goesOn}, and still ends after ${counted(openRunMinutes, "minute")} of work.`;
  }
  // An older server does not say which limit that is.
  const hasLimit = lastTimes.some(
    ({ state, run }) => state === "started" && run?.runId === open.runId,
  );
  return hasLimit ? `${goesOn}, and still ends at its limit.` : `${goesOn}.`;
}

function Question({
  words,
  sending: { off, problem },
  onYes,
  onClose,
}: {
  readonly words: string;
  readonly sending: Pick<ReturnType<typeof useSend>, "off" | "problem">;
  readonly onYes: () => void;
  readonly onClose: () => void;
}) {
  const isLost = useLost() !== null;
  const isOnItsWay = off && !isLost;
  return (
    <Dialog title="Remove this schedule?" onClose={onClose} narrow>
      <p className="text-sm">
        This work then starts only when you start it. All its runs and their results stay.{words}
      </p>
      {problem ? <ProblemNote problem={problem} /> : null}
      <div role="status" className="text-[0.8125rem] text-muted-foreground empty:hidden">
        {isOnItsWay ? "It is on its way. Until Combraton has it, a run can still start." : null}
        {isLost ? "This is off until the page is connected again." : null}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onClose}>{isOnItsWay ? "Close" : "Keep it"}</Button>
        <Button look="danger" disabled={off} onClick={onYes}>
          {isOnItsWay ? "Removing…" : "Remove the schedule"}
        </Button>
      </div>
    </Dialog>
  );
}

/** The button, and its question once it was pressed. */
export function RemoveSchedule({ work, schedule, onRemoved }: RemoveProps) {
  const { removeSchedule } = useCalls();
  const sending = useSend();
  const [isAsking, setAsking] = useState(false);
  // It can take long. Who closed the question meanwhile is not led away from where they are by then.
  const isClosed = useRef(false);
  const isLost = useLost() !== null;
  const ask = (isOpen: boolean) => {
    isClosed.current = !isOpen;
    setAsking(isOpen);
  };
  const remove = async () => {
    const isRemoved = await sending.send(() => removeSchedule({ workId: work.workId }));
    // A "no" has to be seen, so the question comes back with it.
    if (!isRemoved) ask(true);
    else if (!isClosed.current) onRemoved();
  };
  return (
    <>
      <Button look="danger" onClick={() => ask(true)}>
        {sending.off && !isLost ? "Removing…" : "Remove"}
      </Button>
      {isAsking ? (
        <Question
          words={openRunWords(work, schedule)}
          sending={sending}
          onYes={() => void remove()}
          onClose={() => ask(false)}
        />
      ) : null}
    </>
  );
}
