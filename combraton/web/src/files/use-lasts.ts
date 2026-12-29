// oxlint-disable effecttsgo/global-timers -- signs on screen that come and go, with no Effect runtime
// Two signs that depend on how long something is so.
import { useEffect, useState } from "react";

/** Whether something is so for a while already, so that a short wait does not flicker. */
export function useLasts(is: boolean, milliseconds: number): boolean {
  const [lasts, setLasts] = useState(false);
  useEffect(() => {
    if (!is) return undefined;
    const timer = setTimeout(() => setLasts(true), milliseconds);
    return () => {
      clearTimeout(timer);
      setLasts(false);
    };
  }, [is, milliseconds]);
  return is && lasts;
}

/** "Writing now" is of the moment of an answer. Without a new one, nobody knows it any more. */
const WRITTEN_NOW = 8000;

/** Whether an answer that came at this time still tells what goes on now. */
export function useIsFresh(at: number): boolean {
  const [old, setOld] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setOld(at), WRITTEN_NOW);
    return () => clearTimeout(timer);
  }, [at]);
  return old !== at;
}
