// The part "Schedule" of the Plan: when the work starts by itself, and the way to make or change that.
import type { ScheduleView, WorkView } from "@combraton/drawing/views";
import { ClockIcon } from "lucide-react";

import type { WorkPlace } from "../host.ts";
import { Button } from "../parts/button.tsx";
import { useNow } from "../parts/use-now.ts";
import { PlanPart } from "../plan/plan-part.tsx";
import { isStuck, nextWords, stuckWords, timesWords } from "./schedule-words.ts";
import { useNextAt } from "./use-next-at.ts";

const aMinute = 60_000;

function State({ schedule }: { readonly schedule: ScheduleView }) {
  const { times, zone, paused } = schedule;
  const now = useNow(true, aMinute);
  const nextAt = useNextAt(schedule.nextAt, now);
  return (
    <>
      <span className="font-semibold text-foreground">{timesWords(times)}.</span>{" "}
      {paused === null ? null : `Paused, so nothing starts by itself. ${paused.text}`}
      {paused === null && nextAt !== null ? nextWords(nextAt, now, zone) : null}
      {isStuck(schedule) ? stuckWords : null}
    </>
  );
}

/** Of a work without a schedule it says that nothing starts by itself. */
export function PlanSchedule({
  work,
  onPlace,
}: {
  readonly work: WorkView;
  readonly onPlace: (place: Partial<WorkPlace>) => void;
}) {
  const { schedule, runs } = work;
  const isNone = schedule === undefined;
  return (
    <PlanPart
      name="schedule"
      title="Schedule"
      action={
        <Button
          size="small"
          aria-label={isNone ? undefined : "Change the schedule"}
          onClick={() => onPlace({ page: "schedule" })}
        >
          <ClockIcon aria-hidden />
          {isNone ? "Make a schedule" : "Change"}
        </Button>
      }
    >
      <p className="text-sm leading-5.25 wrap-anywhere text-soft">
        {schedule ? <State schedule={schedule} /> : null}
        {isNone && runs.length === 0 ? "None. This work runs only when you press Run." : null}
        {isNone && runs.length > 0 ? "None. This work runs only when you start it." : null}
      </p>
    </PlanPart>
  );
}
