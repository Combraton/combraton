// What a schedule with these times would run, and when it would start next, as the server says it. The
// page shows this answer and sends the same one back, so nobody says yes to something they did not see.
import type {
  AgreedTo,
  CallError,
  ScheduleTimes,
  SinceLastYes,
  WorkView,
} from "@combraton/drawing/views";
import { useCallback, useMemo, useState } from "react";

import { useCalls } from "../calls.ts";
import { useNow } from "../parts/use-now.ts";
import { useAnswer } from "../use-answer.ts";
import { type News, newsOf } from "./agreement.ts";

/** What the page knows about that. */
export interface ToAgree {
  /** What stands on the page, and the times it is for. It stays while a newer answer is on its way. */
  readonly shown: {
    readonly agree: AgreedTo;
    readonly zone: string;
    readonly nextAt: string;
    readonly since?: SinceLastYes | null;
    readonly times: ScheduleTimes;
  } | null;
  /** What was agreed to the last time, or else what stood there first, to say what is different now. */
  readonly before: AgreedTo | null;
  /** What is different, in lines that are to be read. */
  readonly news: News | null;
  /** `shown` is the answer to the last question: for the times in the fields and the drawing of now. */
  readonly isNow: boolean;
  readonly problem: CallError | null;
  readonly now: number;
  /** Asks again, after the server refused what was shown. */
  readonly askAgain: () => void;
}

// How often the page looks whether the next time is over.
const everyFewSeconds = 5000;

/**
 * Asks when the page opens, for each other `times`, after a change of the drawing, and when the next
 * time is over. `times` is `null` while a field is wrong, and nothing new is asked then.
 */
export function useToAgree(work: WorkView, times: ScheduleTimes | null): ToAgree {
  const { workId, version, goal } = work;
  const { toSchedule } = useCalls();
  const now = useNow(true, everyFewSeconds);
  const [asks, setAsks] = useState(0);
  const [of, setOf] = useState(times);
  if (times !== null && times !== of) setOf(times);
  const [shown, setShown] = useState<(NonNullable<ToAgree["shown"]> & { why: object }) | null>(
    null,
  );
  const [opened, setOpened] = useState<AgreedTo | null>(null);
  // The same time again is no news, so a page whose clock is ahead does not ask without end.
  const over = shown !== null && Date.parse(shown.nextAt) <= now ? shown.nextAt : null;
  const question = useMemo(
    () => ({ times: of, version, goal, asks, over }),
    [of, version, goal, asks, over],
  );
  const ask = useCallback(async () => {
    const { times: asked } = question;
    if (asked === null) return null;
    return { ...(await toSchedule({ workId, times: asked })), times: asked, why: question };
  }, [toSchedule, workId, question]);
  const { value, problem } = useAnswer(ask);
  if (value !== null && value !== shown) {
    setShown(value);
    if (opened === null) setOpened(value.agree);
  }
  const hasSchedule = work.schedule !== undefined;
  return {
    shown,
    before: shown?.since?.agreed ?? opened,
    news: shown && opened && newsOf(shown, { opened, hasSchedule }),
    isNow: times !== null && times === of && shown?.why === question,
    problem,
    now,
    askAgain: () => setAsks((count) => count + 1),
  };
}
