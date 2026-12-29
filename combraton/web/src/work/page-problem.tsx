// oxlint-disable effecttsgo/global-date -- A clock on screen, with no Effect runtime.
// What went wrong with the page of a piece of work as a whole, in a line under its top line.
import type { CallError, WorkView } from "@combraton/drawing/views";
import { WifiOffIcon } from "lucide-react";
import { type ReactNode, useEffectEvent, useLayoutEffect, useState } from "react";

import { Button, ProblemNote } from "../parts/index.ts";
import { LostContext, useLost } from "../parts/lost.ts";
import { useNow } from "../parts/use-now.ts";
import { connectionLost } from "../problems.ts";
import { dayWords } from "../sidebar/time-words.ts";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Tells every part of the page when it lost its connection, and `null` while it has one. */
export function WhileLost({
  work,
  problem,
  children,
}: Pick<PageProblemProps, "work" | "problem"> & { readonly children: ReactNode }) {
  return <LostContext value={useLostAt(problem, work)}>{children}</LostContext>;
}

// Asked again in vain, it stays with the first time: `work` is still what the page saw then.
function useLostAt(problem: CallError | null, work: WorkView): string | null {
  const isLost = problem?.message === connectionLost().message;
  const now = useNow(isLost);
  const [seen, setSeen] = useState<{ readonly at: number; readonly work: WorkView } | null>(null);
  const remember = useEffectEvent(() => {
    if (seen?.work !== work) setSeen({ at: Date.now(), work });
  });
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- The time is read once, when it is lost.
    if (isLost) remember();
  }, [isLost]);
  return isLost && seen !== null ? atWords(seen.at, now) : null;
}

// "23:10", and the day behind it once that is not today any more.
function atWords(at: number, now: number): string {
  const day = dayWords(new Date(at).toISOString(), now);
  if (day === "Today") return clock.format(at);
  return `${clock.format(at)} ${day === "Yesterday" ? "yesterday" : `on ${day}`}`;
}

interface PageProblemProps {
  readonly work: WorkView;
  readonly problem: CallError | null;
  readonly onRetry: (() => void) | undefined;
}

/** Why the page may be out of date, with a button that asks the server again. */
export function PageProblem({ work, problem, onRetry }: PageProblemProps) {
  const lost = useLost();
  if (problem === null) return null;
  if (lost !== null) return <Lost {...{ work, onRetry }} at={lost} />;
  return (
    <div className="p-3">
      <ProblemNote problem={problem}>
        {onRetry ? (
          <Button size="small" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </ProblemNote>
    </div>
  );
}

// The page goes on trying, so this is a warning and no failure.
function Lost({ work, at, onRetry }: Omit<PageProblemProps, "problem"> & { readonly at: string }) {
  const isUnderWay = work.runs.some(({ endedAt }) => endedAt === null);
  return (
    // With very large letters it scrolls, and leaves the page and the line at its bottom their room.
    <div className="flex max-h-[20dvh] shrink-0 items-center-safe gap-3 overflow-auto border-b border-warning/50 bg-warning/8 py-1.5 ps-4.5 pe-3.5 text-sm">
      <WifiOffIcon aria-hidden className="size-4 shrink-0 text-warning" />
      <p role="alert" className="min-w-0 flex-1">
        <b className="font-bold">This page lost its connection at {at}.</b>{" "}
        <span className="text-soft">
          What you see is from then. {isUnderWay ? "The run may have gone on. " : ""}The page tries
          again by itself.
        </span>
      </p>
      {onRetry ? (
        <Button size="small" onClick={onRetry}>
          Try now
        </Button>
      ) : null}
    </div>
  );
}
