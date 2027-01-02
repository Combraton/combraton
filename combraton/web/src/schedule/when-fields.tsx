// The fields of a schedule: when it starts, and how long a run may work.
import type { WorkView } from "@combraton/drawing/views";
import { type ReactNode, useId, useState } from "react";

import { useHost } from "../host.ts";
import { Choice, type ChoiceOption } from "../parts/choice.tsx";
import { fieldLook } from "../parts/field.tsx";
import { dayNames, daysInOrder, oldLimitWords } from "./schedule-words.ts";
import { minutesOf, timeOf, type When, wrongIn, wrongMinutes } from "./when.ts";

const kinds: readonly ChoiceOption<When["kind"]>[] = [
  { value: "weekdays", label: "Every weekday" },
  { value: "days", label: "Chosen days" },
  { value: "hours", label: "Every few hours" },
];

/** A part of the page of a schedule under its own heading. */
export const Part = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-[0.8125rem] font-semibold">{title}</h3>
    {children}
  </section>
);

const Wrong = ({ id, children }: { readonly id: string; readonly children: string }) => (
  <p id={id} className="text-[0.8125rem] text-error">
    {children}
  </p>
);

// A short field between two words. It says what is wrong once the person has left it.
function ShortField({
  name,
  before,
  after,
  value,
  onChange,
  tidy = null,
  wrong,
  width,
}: {
  /** What a screen reader says. The word before the field alone does not tell enough. */
  readonly name: string;
  readonly before: string;
  readonly after?: ReactNode;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The same value as it is written elsewhere on the page, once the person has left the field. */
  readonly tidy?: string | null;
  readonly wrong: string | undefined;
  readonly width: string;
}) {
  const id = useId();
  const [isBusy, setBusy] = useState(false);
  const isWrong = wrong !== undefined && !isBusy;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-2.25 gap-y-1 text-sm">
        <span aria-hidden>{before}</span>
        <input
          aria-label={name}
          aria-invalid={isWrong}
          aria-describedby={isWrong ? id : undefined}
          autoComplete="off"
          value={value}
          onChange={({ target }) => onChange(target.value)}
          onFocus={() => setBusy(true)}
          onBlur={() => {
            setBusy(false);
            if (tidy !== null && tidy !== value) onChange(tidy);
          }}
          className={`${fieldLook} ${width} aria-invalid:border-error`}
        />
        {after}
      </div>
      {isWrong ? <Wrong id={id}>{wrong}</Wrong> : null}
    </div>
  );
}

function Days({ when, change }: Pick<WhenProps, "when" | "change">) {
  const id = useId();
  const { weekdays } = when;
  const { weekdays: wrong } = wrongIn(when);
  const toggle = (day: number) =>
    change({
      weekdays: weekdays.includes(day) ? weekdays.filter((one) => one !== day) : [...weekdays, day],
    });
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="group"
        aria-label="Days"
        aria-describedby={wrong ? id : undefined}
        className="flex flex-wrap gap-1.5"
      >
        {daysInOrder.map((day) => (
          <button
            key={day}
            type="button"
            aria-label={dayNames[day]}
            aria-pressed={weekdays.includes(day)}
            onClick={() => toggle(day)}
            className="h-8.5 min-w-12 cursor-pointer rounded-lg border border-input bg-card px-2 text-[0.8125rem] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-card"
          >
            {dayNames[day].slice(0, 3)}
          </button>
        ))}
      </div>
      {wrong ? <Wrong id={id}>{wrong}</Wrong> : null}
    </div>
  );
}

interface WhenProps {
  readonly when: When;
  readonly change: (when: Partial<When>) => void;
  /** The zone of the times, where the reader's own clock shows another one. Else empty. */
  readonly zone: string;
}

function Hours({
  when,
  change,
  ofWhich,
}: Pick<WhenProps, "when" | "change"> & { readonly ofWhich: ReactNode }) {
  const { every, firstAt } = when;
  const wrong = wrongIn(when);
  return (
    <div className="flex flex-wrap gap-x-2.25 gap-y-2">
      <ShortField
        name="Every so many hours"
        before="every"
        after={<span>hours,</span>}
        value={every}
        onChange={(next) => change({ every: next })}
        wrong={wrong.every}
        width="w-14.5!"
      />
      <ShortField
        name="First at"
        before="first at"
        after={ofWhich}
        value={firstAt}
        onChange={(next) => change({ firstAt: next })}
        tidy={timeOf(firstAt)}
        wrong={wrong.firstAt}
        width="w-19.5!"
      />
    </div>
  );
}

/** On which days and at which time, or every how many hours. */
export function WhenFields({ when, change, zone }: WhenProps) {
  const { runsIn } = useHost();
  const { kind, at } = when;
  const whose =
    runsIn === "elsewhere"
      ? "The time of the computer that runs Combraton"
      : "The time of this computer";
  const ofWhich = (
    <span className="text-[0.8125rem] text-muted-foreground">
      {whose}
      {zone}
    </span>
  );
  return (
    <Part title="When">
      <div className="flex">
        <Choice
          label="When"
          options={kinds}
          value={kind}
          onChange={(next) => change({ kind: next })}
        />
      </div>
      {kind === "days" ? <Days {...{ when, change }} /> : null}
      {kind === "hours" ? (
        <Hours {...{ when, change, ofWhich }} />
      ) : (
        <ShortField
          name="Starts at"
          before="at"
          after={ofWhich}
          value={at}
          onChange={(next) => change({ at: next })}
          tidy={timeOf(at)}
          wrong={wrongIn(when).at}
          width="w-19.5!"
        />
      )}
    </Part>
  );
}

// Another limit does nothing to the run that is open. Who lowers it may want just that, so it says how.
function openRunNote(minutes: number | null, ofOpenRun: number | undefined): string | null {
  if (ofOpenRun === undefined || minutes === null || minutes === ofOpenRun) return null;
  const note = `This holds from the next run on. ${oldLimitWords(ofOpenRun)}`;
  return minutes < ofOpenRun
    ? `${note} To end it sooner, press “Stop” on it, and then “End the run”.`
    : note;
}

/** How many minutes a run that nobody watches may work. */
export function LongestTime({
  work: { schedule },
  minutes,
  change,
}: {
  readonly work: Pick<WorkView, "schedule">;
  readonly minutes: string;
  readonly change: (minutes: string) => void;
}) {
  return (
    <Part title="Longest time">
      <ShortField
        name="Stop after so many minutes"
        before="Stop after"
        after={<span>minutes</span>}
        value={minutes}
        onChange={change}
        wrong={minutesOf(minutes) === null ? wrongMinutes : undefined}
        width="w-16!"
      />
      <p className="text-[0.8125rem] text-muted-foreground">
        A run that works longer is ended. The time in which it waits for you does not count.
      </p>
      <div role="status" className="text-[0.8125rem] empty:hidden">
        {openRunNote(minutesOf(minutes), schedule?.openRunMinutes)}
      </div>
    </Part>
  );
}
