// All schedules of all projects: when each starts next, what became of the last time, and Pause.
import { listed } from "@combraton/drawing";
import { TriangleAlertIcon } from "lucide-react";

import { CallsContext } from "../calls.ts";
import { useHost, type WorkPlace } from "../host.ts";
import { breakButtons, Button } from "../parts/button.tsx";
import { DrawingIcon } from "../parts/drawing-icon.tsx";
import { PageColumn, PageGround, PageTop } from "../parts/page.tsx";
import { StateWord, workLook } from "../parts/state-word.tsx";
import { useNow } from "../parts/use-now.ts";
import { ProjectFrame } from "../project/project-frame.tsx";
import { lineOf } from "./last-times.ts";
import { nameIn, PauseButton } from "./pause-button.tsx";
import { PausedButton, PausedWords } from "./paused-help.tsx";
import { RunNow } from "./run-now.tsx";
import { inOrder, type OneSchedule } from "./schedule-rows.ts";
import {
  awakeWords,
  isStuck,
  nextWords,
  openWords,
  stillAhead,
  stuckWords,
  timesWords,
} from "./schedule-words.ts";

const small = "text-[0.8125rem] leading-4.75 text-muted-foreground";

type Open = (key: string, place: Partial<WorkPlace>) => void;

interface LineProps {
  readonly one: OneSchedule;
  readonly now: number;
  readonly onOpen: Open;
}

function Name({ one: { key, title, project, computer }, onOpen }: Omit<LineProps, "now">) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <DrawingIcon className="mt-0.75 size-4 shrink-0 text-soft" />
      <div className="min-w-0">
        <button
          type="button"
          onClick={() => onOpen(key, { whole: "schedule" })}
          className="line-clamp-3 cursor-pointer rounded-sm text-start text-[0.9375rem] font-semibold wrap-anywhere underline decoration-line-loud underline-offset-3 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
        </button>
        <p className={`${small} wrap-anywhere`}>
          {computer === null ? project : `${project}, on ${computer}`}
        </p>
      </div>
    </div>
  );
}

// Nobody here knows what a computer does that is not connected, so no next time is named for it.
function When({ one: { schedule, connected }, now }: Omit<LineProps, "onOpen">) {
  const { times, zone, paused } = schedule;
  const nextAt = stillAhead(schedule.nextAt, now);
  return (
    <div className="min-w-0 text-sm">
      <p className="wrap-anywhere">{timesWords(times)}</p>
      <p className={small}>
        {paused?.why === "you" ? paused.text : null}
        {paused !== null && paused.why !== "you" ? "No next time, it is paused." : null}
        {nextAt !== null && connected ? nextWords(nextAt, now, zone) : null}
        {isStuck(schedule) && connected ? stuckWords : null}
      </p>
    </div>
  );
}

function Last({ one: { schedule, needs }, now }: Omit<LineProps, "onOpen">) {
  const [last] = schedule.lastTimes;
  // A time that was skipped because of this run stands only in its tab.
  if (needs !== null) {
    return (
      <div className="flex min-w-0 flex-col items-start">
        <StateWord {...workLook("needsYou")} />
        <p className={`${small} wrap-anywhere`}>{needs}</p>
      </div>
    );
  }
  if (last === undefined) return <p className={small}>No time was due yet.</p>;
  const { look, when, text } = lineOf(last, undefined, { now, zone: schedule.zone });
  const startedNothing = last.state !== "started" && last.state !== "stoppedAtLimit";
  return (
    <div className="flex min-w-0 flex-col items-start">
      <StateWord {...look} />
      <p className={small}>{when}</p>
      {startedNothing ? <p className={`${small} wrap-anywhere`}>{text}</p> : null}
    </div>
  );
}

// Where nothing starts there is nothing to pause, and only a new yes helps.
function PauseOrChange({
  one: { workId, title, schedule },
  onRead,
}: Pick<LineProps, "one"> & { readonly onRead: () => void }) {
  if (!isStuck(schedule)) return <PauseButton key={schedule.agreedAt} {...{ workId, title }} />;
  return (
    <Button aria-label={nameIn("Change", title)} onClick={onRead}>
      Change
    </Button>
  );
}

function Line({ one, now, onOpen }: LineProps) {
  const { key, workId, title, calls, connected, state, schedule } = one;
  const { paused } = schedule;
  const isItsOwn = paused !== null && paused.why !== "you";
  const onRead = () => onOpen(key, { page: "schedule" });
  const runNow = connected ? (
    <RunNow {...{ state, title }} onGo={(place) => onOpen(key, place)} />
  ) : null;
  return (
    <CallsContext value={calls}>
      <li
        className={`overflow-hidden rounded-xl border bg-card shadow-card ${isItsOwn ? "border-warning" : ""}`}
      >
        {/* Its buttons stand right in the grid, so that the words of "Pause" get a line of their own.
            On a phone they are side by side. Else one is close under the other, however long the rest. */}
        <div
          className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-2.5 px-4.5 py-3.5 [&>:nth-child(-n+3)]:col-span-full @3xl/page:grid-cols-[minmax(0,1fr)_13rem_13rem_10rem] @3xl/page:grid-rows-[auto_1fr] @3xl/page:[&>:nth-child(-n+3)]:col-span-1 @3xl/page:[&>:nth-child(-n+3)]:row-span-2 [&>button]:justify-self-start @3xl/page:[&>button]:col-start-4 @3xl/page:[&>button]:justify-self-end ${breakButtons}`}
        >
          <Name {...{ one, onOpen }} />
          <When {...{ one, now }} />
          <Last {...{ one, now }} />
          {connected ? null : <p className={small}>Not connected</p>}
          {connected && paused === null ? <PauseOrChange {...{ one, onRead }} /> : null}
          {connected && paused?.why === "you" ? (
            <PausedButton {...{ paused, workId, title, onRead }} />
          ) : null}
          {isItsOwn ? null : runNow}
        </div>
        {isItsOwn ? (
          <div
            className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-warning bg-warning/8 px-4.5 py-2.5 ${breakButtons}`}
          >
            <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
            <div className="min-w-0 flex-[1_1_16rem]">
              <PausedWords paused={paused} />
            </div>
            {connected ? <PausedButton {...{ paused, workId, title, onRead }} /> : null}
            {runNow}
          </div>
        ) : null}
      </li>
    </CallsContext>
  );
}

// Upstream has tasks that start a chat at a time. Both are called by what starts, so nobody mixes them up.
function Foot({ away, onTasks }: Pick<SchedulesPageProps, "away" | "onTasks">) {
  return (
    <div className={`flex flex-col items-start gap-1 ${small}`}>
      {away.length === 0 ? null : (
        <p className="wrap-anywhere">
          {listed(away)} {away.length === 1 ? "is" : "are"} not connected. A schedule there is not
          in this list.
        </p>
      )}
      <p>A schedule is made in the Plan of its workflow.</p>
      <p>
        A single chat can start at a set time too:{" "}
        <button
          type="button"
          onClick={onTasks}
          className="cursor-pointer rounded-sm font-semibold text-soft underline decoration-line-strong underline-offset-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Scheduled tasks
        </button>
      </p>
    </div>
  );
}

interface SchedulesPageProps {
  readonly schedules: readonly OneSchedule[];
  /** The computers that could not be asked. */
  readonly away: readonly string[];
  /** `false` until every computer that is connected has said what it has. */
  readonly isHere: boolean;
  /** Opens the work of the schedule with this key. */
  readonly onOpen: Open;
  /** Opens the app's own list of chats that start at a set time. */
  readonly onTasks: () => void;
}

/** The page of all schedules, on every computer that the app knows. */
export function SchedulesPage({ schedules, away, isHere, onOpen, onTasks }: SchedulesPageProps) {
  const { runsIn } = useHost();
  const now = useNow(true, 60_000);
  const isElsewhere = schedules.some(({ computer }) => computer !== null);
  const sentence = isElsewhere
    ? "Each one starts only while its computer is awake and Combraton is running there."
    : `They start only ${awakeWords(runsIn)}. ${openWords(runsIn)}`;
  const nobody =
    away.length === 0
      ? "No workflow has a schedule."
      : "No workflow has a schedule, as far as the app knows.";
  const none = isHere ? nobody : "Loading…";
  return (
    <ProjectFrame projectId={null} name="Schedules">
      {() => (
        <PageGround>
          <PageColumn>
            <PageTop title="Schedules" sentence={schedules.length === 0 ? none : sentence} />
            {schedules.length === 0 ? null : (
              <ul aria-label="All schedules" className="flex flex-col gap-3.5">
                {inOrder(schedules).map((one) => (
                  <Line key={one.key} {...{ one, now, onOpen }} />
                ))}
              </ul>
            )}
            <Foot {...{ away, onTasks }} />
          </PageColumn>
        </PageGround>
      )}
    </ProjectFrame>
  );
}
