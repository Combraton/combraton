// The tab "Schedule" of a workflow that has one: when it starts next or why it does not, the buttons for
// that, and what became of the last times.
import type { ScheduleView, WorkView } from "@combraton/drawing/views";
import { ClockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useAllRuns } from "../again/all-runs.ts";
import type { WholeTabProps } from "../frame/whole-tabs.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { StateWord } from "../parts/state-word.tsx";
import { useNow } from "../parts/use-now.ts";
import { counted } from "../receipt/words.ts";
import { shownRun } from "../work/reading.ts";
import { type TimeLine, lineOf, pathToShow } from "./last-times.ts";
import { PauseButton } from "./pause-button.tsx";
import { PausedButton, PausedWords } from "./paused-help.tsx";
import { RemoveSchedule } from "./remove-schedule.tsx";
import { hasOpenRun, RunNow } from "./run-now.tsx";
import {
  awakeWords,
  isStuck,
  momentWords,
  nextWords,
  oldLimitWords,
  stuckWords,
  timesWords,
  zoneWords,
} from "./schedule-words.ts";
import { useNextAt } from "./use-next-at.ts";

const aMinute = 60_000;
const small = "text-[0.8125rem] leading-4.75 text-muted-foreground";

// The next time, and what can hold it back: only one run of a work is open at a time.
function Next({ work, schedule }: { readonly work: WorkView; readonly schedule: ScheduleView }) {
  const { zone, skipped } = schedule;
  const now = useNow(true, aMinute);
  const nextAt = useNextAt(schedule.nextAt, now);
  const isOpen = work.runs.some(({ endedAt }) => endedAt === null);
  return (
    <>
      {isStuck(schedule) ? <p className="text-sm">{stuckWords}</p> : null}
      {nextAt === null ? null : (
        <p className="text-sm">
          {nextWords(nextAt, now, zone)}
          {isOpen ? " It starts only if the open run is over by then." : ""}
        </p>
      )}
      {skipped === 0 ? null : (
        <p className="text-sm">
          {counted(skipped, "time was", "times were")} skipped because of the run that is open now.
        </p>
      )}
    </>
  );
}

function Pill({ schedule }: { readonly schedule: ScheduleView }) {
  const word = schedule.paused !== null ? "Paused" : isStuck(schedule) ? "Starts nothing" : "On";
  const look = word === "On" ? "" : "border-warning text-warning-foreground";
  return (
    <span className={`rounded-full border px-2.25 text-xs leading-5 font-semibold ${look}`}>
      {word}
    </span>
  );
}

interface CardProps {
  readonly work: WorkView;
  readonly schedule: ScheduleView;
  readonly onChange: () => void;
  readonly onRunNow: (place: Partial<WorkPlace>) => void;
  readonly onRemoved: () => void;
}

function Card({ work, schedule, onChange, onRunNow, onRemoved }: CardProps) {
  const { runsIn } = useHost();
  const { times, minutes, openRunMinutes, paused, agreedAt } = schedule;
  return (
    <section
      aria-label="This schedule"
      className="flex flex-col gap-2.5 rounded-xl border bg-card px-3.75 py-3.25"
    >
      <div className="flex items-start gap-2.5">
        <ClockIcon aria-hidden className="mt-0.75 size-4 shrink-0" />
        <h3 className="min-w-0 flex-1 text-[0.9375rem] leading-5.5 font-semibold wrap-anywhere">
          {timesWords(times)}
        </h3>
        <Pill schedule={schedule} />
      </div>
      <div role="status" className="flex flex-col gap-0.5">
        {paused === null ? <Next {...{ work, schedule }} /> : <PausedWords paused={paused} />}
        <p className={small}>
          {isStuck(schedule) ? null : `It can start only ${awakeWords(runsIn)}. `}A run that it
          starts is ended after {counted(minutes, "minute")} of work.
          {openRunMinutes === undefined || openRunMinutes === minutes
            ? null
            : ` ${oldLimitWords(openRunMinutes)}`}
        </p>
      </div>
      <div className={`flex flex-wrap items-center gap-2 ${breakButtons}`}>
        {paused === null ? (
          <>
            {/* A yes from another window begins anew, and so does this button. */}
            <PauseButton key={agreedAt} workId={work.workId} />
            <Button onClick={onChange}>Change</Button>
          </>
        ) : (
          <PausedButton paused={paused} workId={work.workId} onRead={onChange} />
        )}
        <RunNow state={work.state} onGo={onRunNow} />
        <span className="ms-auto">
          <RemoveSchedule {...{ work, schedule, onRemoved }} />
        </span>
      </div>
      {hasOpenRun(work.state) ? null : (
        <p className={small}>
          “Run it now” shows you first what would run. That run is yours: it has no limit, and no
          time of the schedule is used up.
        </p>
      )}
    </section>
  );
}

function Line({ line, children }: { readonly line: TimeLine; readonly children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t py-2.75 text-[0.8125rem] leading-4.75">
      <span className="w-27 shrink-0 text-muted-foreground">{line.when}</span>
      <span className="flex min-w-0 flex-[1_1_12rem] flex-col gap-0.5">
        <StateWord {...line.look} />
        <span className="wrap-anywhere">{line.text}</span>
      </span>
      <span className="ms-auto empty:hidden">{children}</span>
    </li>
  );
}

function LastTimes({
  work,
  schedule,
  place,
  onPlace,
}: Pick<WholeTabProps, "work" | "place" | "onPlace"> & { readonly schedule: ScheduleView }) {
  const { lastTimes, zone } = schedule;
  const now = useNow(true, aMinute);
  const { page } = place;
  const inZone = zoneWords(zone, now);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[0.8125rem] font-semibold">The last times{inZone}</h3>
      {lastTimes.length === 0 ? <p className={small}>No time was due yet.</p> : null}
      <ul className="flex flex-col">
        {lastTimes.map((time) => {
          const live = pathToShow(work.runs, time.run?.runId ?? null);
          // One that is not on the page opens as an old run, as from the list "Runs".
          const runId = live?.runId ?? time.run?.runId ?? null;
          const line = lineOf(time, live, { now, zone });
          return (
            <Line key={time.dueAt} line={line}>
              {line.leadsTo === "answer" ? (
                <Button
                  look="main"
                  size="small"
                  onClick={() => onPlace({ page: "needsYou", runId })}
                >
                  Answer
                </Button>
              ) : null}
              {line.leadsTo === "result" ? (
                <Button size="small" onClick={() => onPlace({ page, runId, whole: "result" })}>
                  Open
                </Button>
              ) : null}
            </Line>
          );
        })}
      </ul>
    </section>
  );
}

/** Stands there only while the work has a schedule. */
export function ScheduleTab({ work: shown, place, onPlace, toPart }: WholeTabProps) {
  // Beside an old run the page has only that one, and a schedule waits for the newest.
  const work = useAllRuns().now ?? shown;
  const { schedule } = work;
  const now = useNow(true, aMinute);
  if (schedule === undefined) return null;
  const { agreedAt, zone } = schedule;
  const runId = shownRun(shown, place.runId)?.runId ?? null;
  const onRunNow = (to: Partial<WorkPlace>) => {
    // In the Plan the commands stand beside Run, and each has to be read before it.
    if (to.whole === "plan") toPart("commands");
    else onPlace(to.page === "again" ? { ...to, runId } : to);
  };
  return (
    <div className="flex flex-col gap-4.25 px-4.5 py-4">
      <Card
        {...{ work, schedule }}
        {...{ onRunNow }}
        onChange={() => onPlace({ page: "schedule", runId })}
        onRemoved={() => toPart("schedule")}
      />
      <LastTimes {...{ work, schedule, place, onPlace }} />
      <p className={small}>
        You last read what it runs and said yes to it: {momentWords(agreedAt, now, zone)}
        {zoneWords(zone, now)}. Only you can change this schedule. No agent can.
      </p>
    </div>
  );
}
