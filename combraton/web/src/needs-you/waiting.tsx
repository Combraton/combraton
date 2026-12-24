// What waits for the person, from this work and all other work, in an order that stays.
import type { OpenRequest, RunView, WorkView } from "@combraton/drawing/views";
import { useCallback, useEffect, useState } from "react";

import { useWork } from "../use-work.ts";

/** One open request, with the work and the run that asks it. */
export interface Waiting {
  readonly key: string;
  readonly work: WorkView;
  readonly run: RunView;
  readonly request: OpenRequest;
}

const waitingIn = (work: WorkView): readonly Waiting[] =>
  work.runs.flatMap((run) =>
    run.requests.map((request) => ({
      key: `${run.runId} ${request.requestId}`,
      work,
      run,
      request,
    })),
  );

type Keep = (workId: string, work: WorkView | null) => void;

/** Follows one piece of work for as long as the list is open, and tells `onWork` what it is. */
export function Follow({ workId, onWork }: { readonly workId: string; readonly onWork: Keep }) {
  const { state: work } = useWork(workId);
  useEffect(() => {
    if (work !== null) onWork(workId, work);
  }, [work, workId, onWork]);
  useEffect(() => () => onWork(workId, null), [workId, onWork]);
  return null;
}

// Nothing moves under the hand: a request keeps its place, and a new one comes last.
function useFirstSeen(waiting: readonly Waiting[]): readonly Waiting[] {
  const [seen, setSeen] = useState<readonly string[]>([]);
  const fresh = waiting.filter(({ key }) => !seen.includes(key));
  if (fresh.length > 0) setSeen([...seen, ...fresh.map(({ key }) => key)]);
  return waiting.toSorted((a, b) => seen.indexOf(a.key) - seen.indexOf(b.key));
}

/**
 * The requests of `own` and of the works in `others`, which each need a `Follow` with `onWork`.
 */
export function useWaiting(own: WorkView, others: readonly string[]) {
  const [followed, setFollowed] = useState<ReadonlyMap<string, WorkView>>(new Map());
  const onWork = useCallback<Keep>(
    (workId, work) =>
      setFollowed((before) => {
        const next = new Map(before);
        if (work === null) next.delete(workId);
        else next.set(workId, work);
        return next;
      }),
    [],
  );
  const waiting = [own, ...others.flatMap((workId) => followed.get(workId) ?? [])];
  return { waiting: useFirstSeen(waiting.flatMap(waitingIn)), onWork };
}
