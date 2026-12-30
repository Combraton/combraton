// Why a schedule starts nothing now, and the one button that helps. To switch it on is a yes to commands,
// so no button here does it: each leads to the page where they are read.
import type { ScheduleView, WhyPaused } from "@combraton/drawing/views";

import { useCalls } from "../calls.ts";
import { Button } from "../parts/button.tsx";
import { ProblemNote } from "../parts/problem-note.tsx";
import { useAllWork } from "../use-all-work.ts";
import { useSend } from "../use-send.ts";
import { nameIn } from "./pause-button.tsx";

type Paused = NonNullable<ScheduleView["paused"]>;

/** The reason in the words of the server. */
export const PausedWords = ({ paused: { why, text } }: { readonly paused: Paused }) => (
  <p className="text-sm wrap-anywhere">
    {why === "you" ? null : <strong className="font-semibold">It paused itself. </strong>}
    {text} Nothing starts by itself until you switch it on again.
  </p>
);

const words: Readonly<Record<WhyPaused, string>> = {
  you: "Switch it on again",
  drawingChanged: "Read it and switch it on",
  folderSetupChanged: "Read it and switch it on",
  archived: "Read it and switch it on",
  // The page there asks the server anew, and shows what is missing with its own button.
  cannotStart: "See what it needs",
};

interface OfWork {
  readonly workId: string;
  /** Of the work, in a list of several. */
  readonly title?: string | undefined;
}

function Unarchive({ workId, title }: OfWork) {
  const { archiveWork } = useCalls();
  const { off, problem, send } = useSend();
  const says = "Unarchive this work";
  return (
    <>
      <Button
        look="main"
        aria-label={nameIn(says, title)}
        disabled={off}
        onClick={() => void send(() => archiveWork({ workId, archived: false }))}
      >
        {says}
      </Button>
      {problem ? (
        <div className="order-last col-span-full w-full">
          <ProblemNote problem={problem} />
        </div>
      ) : null}
    </>
  );
}

/** The button for this reason. In the archive a work cannot run, so it has to come out first. */
export function PausedButton({
  paused: { why },
  workId,
  title,
  onRead,
}: OfWork & {
  readonly paused: Paused;
  /** Leads to the page on which the schedule is switched on. */
  readonly onRead: () => void;
}) {
  // Only the row in the list says whether a work is archived.
  const rows = useAllWork().state;
  if (rows.some((row) => row.workId === workId && row.archived)) {
    return <Unarchive {...{ workId, title }} />;
  }
  return (
    <Button
      aria-label={nameIn(words[why], title)}
      look={why === "you" ? "normal" : "main"}
      // It comes in the place of "Pause", under the second click of a double click.
      onClick={({ detail }) => (detail > 1 ? undefined : onRead())}
    >
      {words[why]}
    </Button>
  );
}
