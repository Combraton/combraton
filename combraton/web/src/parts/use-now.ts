// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- A clock on screen, with no Effect runtime.
import { useEffect, useState } from "react";

import { useLost } from "./lost.ts";

/**
 * The time now, anew each second or each `every` while `runs`, for as long as somebody looks. On a
 * page that lost its connection it stands still: nobody knows what still goes on.
 */
export function useNow(runs = true, every = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  const goesOn = useLost() === null && runs;
  useEffect(() => {
    if (!goesOn) return undefined;
    const clock = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(clock);
  }, [goesOn, every]);
  return now;
}
