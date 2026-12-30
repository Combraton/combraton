// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- Screen code with no Effect runtime.
import type { RunView, WorkView } from "@combraton/drawing/views";
import { HandIcon, SquareTerminalIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { AgentMark } from "../parts/agent-mark.tsx";
import { StateWord, type Tone } from "../parts/state-word.tsx";
import { ByItself } from "./allowed.tsx";
import { type Span, type TimeRow, timelineOf } from "./timeline.ts";
import { duration } from "./times.ts";

// The time of now, read again every few seconds while the run is not over.
function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [live]);
  return now;
}

const clock = (time: number) =>
  new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function Mark({ row }: { readonly row: TimeRow }) {
  if (row.agent !== null) return <AgentMark agent={row.agent} named />;
  const Icon = row.who === "You" ? HandIcon : SquareTerminalIcon;
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center text-muted-foreground">
      <Icon aria-hidden className="size-4" />
    </span>
  );
}

const barLooks: Readonly<Record<Tone, string>> = {
  needsYou: "bg-warning",
  failed: "bg-error",
  working: "bg-info",
  proved: "bg-success",
  quiet: "bg-muted-foreground/48",
  stopped: "bg-muted-foreground/48",
};

// Waiting for the person is striped, so that it is told apart without its colour.
const stripes =
  "bg-warning/32 bg-[repeating-linear-gradient(135deg,var(--color-warning)_0_2px,transparent_2px_7px)]";

function Bar({ row, whole }: { readonly row: TimeRow; readonly whole: Span }) {
  const length = Math.max(1, whole.to - whole.from);
  const share = (time: number) => `${(100 * time) / length}%`;
  const look = row.waits ? stripes : barLooks[row.state?.tone ?? "quiet"];
  return (
    <span aria-hidden className="relative h-3 min-w-24 flex-1 rounded-sm bg-foreground/8">
      {row.span ? (
        <span
          className={`absolute inset-y-0 min-w-1 rounded-sm ${look}`}
          style={{
            insetInlineStart: share(row.span.from - whole.from),
            width: share(row.span.to - row.span.from),
          }}
        />
      ) : null}
      {row.asks ? (
        <span className="absolute end-0 top-1/2 -translate-y-1/2 rounded-sm border border-warning bg-popover px-1 text-xs font-medium">
          {row.asks}
        </span>
      ) : null}
    </span>
  );
}

// A step that was taken over did not run here: it has no time, and yet it is not one that waits.
const noTime = (row: TimeRow) => (row.state ? "" : "Not started");

// What a screen reader says for a line: who, how long, from when, and whether it was the person's turn.
function spoken(row: TimeRow): string {
  const { name, who, state, span, waits } = row;
  const time = span ? `${duration(span.to - span.from)} from ${clock(span.from)}` : noTime(row);
  const asking = row.asks
    ? `Waiting for your ${row.asks === "Question" ? "answer" : "permission"}`
    : null;
  const turn = waits && span ? "Waited for you" : asking;
  return [name, who, state?.word, time, turn].filter(Boolean).join(". ");
}

function Inside({ row, whole }: { readonly row: TimeRow; readonly whole: Span }) {
  return (
    <>
      <span className="flex w-64 min-w-0 shrink items-center gap-2">
        <Mark row={row} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{row.name}</span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {row.who}
            {row.state ? <StateWord {...row.state} /> : null}
          </span>
        </span>
      </span>
      <Bar row={row} whole={whole} />
      <span className="w-20 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
        {row.span ? duration(row.span.to - row.span.from) : noTime(row)}
      </span>
    </>
  );
}

const lineLook = "flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start";

function Line({
  row,
  whole,
  open,
  below,
  onOpen,
}: {
  readonly row: TimeRow;
  readonly whole: Span;
  readonly below: ReactNode;
  readonly open: boolean;
  /** `null` for a line that stands at no step. */
  readonly onOpen: (() => void) | null;
}) {
  const inside = <Inside row={row} whole={whole} />;
  return (
    <li>
      {onOpen ? (
        <button
          type="button"
          aria-label={spoken(row)}
          aria-expanded={open}
          onClick={onOpen}
          className={`${lineLook} cursor-pointer outline-none hover:bg-accent/48 focus-visible:ring-2 focus-visible:ring-ring ${open ? "bg-accent/64" : ""}`}
        >
          {inside}
        </button>
      ) : (
        <div className={lineLook}>
          <span className="sr-only">{spoken(row)}</span>
          <span aria-hidden className="contents">
            {inside}
          </span>
        </div>
      )}
      {below}
    </li>
  );
}

/** Every step of a run beside each other in time: who, how long, and where it waited for you. */
export function AllSteps({
  work,
  run,
  openStepId,
  onOpen,
}: {
  readonly work: WorkView;
  readonly run: RunView;
  readonly openStepId: string | null;
  readonly onOpen: (stepId: string) => void;
}) {
  const now = useNow(run.endedAt === null);
  const { rows, whole, waited } = timelineOf(work, run, now);
  const again = run.steps.some((step) => step.round > 1);
  return (
    <section aria-labelledby="all-steps" className="mx-auto w-full max-w-4xl px-4 py-3">
      <h2 id="all-steps" className="text-base font-semibold">
        All steps
      </h2>
      <p className="text-sm text-muted-foreground">
        {`${duration(whole.to - whole.from)} since the start at ${clock(whole.from)}`}
        {waited > 0 ? `, ${duration(waited)} of it waiting for you` : ""}.
        {again ? " A step that ran more than once shows its latest round." : ""}
      </p>
      <ol className="mt-3 flex flex-col">
        {rows.map((row) => (
          <Line
            key={`${row.stepId} ${row.name}`}
            row={row}
            whole={whole}
            open={row.stepId !== null && row.stepId === openStepId}
            below={
              row.stepId === null || row.agent === null ? null : (
                <div className="ps-9 pe-2">
                  <ByItself run={run} stepId={row.stepId} />
                </div>
              )
            }
            onOpen={row.stepId === null ? null : () => onOpen(row.stepId ?? "")}
          />
        ))}
      </ol>
    </section>
  );
}
