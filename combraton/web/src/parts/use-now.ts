// oxlint-disable effecttsgo/global-date, effecttsgo/global-timers -- A clock on screen, with no Effect runtime.
import { useEffect, useState } from "react";

/** The time now, anew each second while `runs`, for as long as somebody looks. */
export function useNow(runs = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!runs) return undefined;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [runs]);
  return now;
}
