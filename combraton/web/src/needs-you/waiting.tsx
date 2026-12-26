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

type Followed = ReturnType<typeof useWork>;

type Keep = (workId: string, followed: Followed | null) => void;

/** Follows one piece of work for as long as the list is open, and tells `onWork` how it is. */
export function Follow({ workId, onWork }: { readonly workId: string; readonly onWork: Keep }) {
  const { state, problem, isAskedAgain, again } = useWork(workId);
  useEffect(
    () => onWork(workId, { state, problem, isAskedAgain, again }),
    [state, problem, isAskedAgain, again, workId, onWork],
  );
  useEffect(() => () => onWork(workId, null), [workId, onWork]);
  return null;
}

// Nothing moves under the hand: a request keeps its place, and a new one comes last. Only when the
// list opens, or the person turns to another run, do the requests of that run go to the front.
function useFirstSeen(waiting: readonly Waiting[], runId: string | null): readonly Waiting[] {
  const [seen, setSeen] = useState<{
    readonly of: string | null;
    readonly keys: readonly string[];
  }>({ of: runId, keys: [] });
  const fresh = waiting.map(({ key }) => key).filter((key) => !seen.keys.includes(key));
  const isTurned = seen.of !== runId || seen.keys.length === 0;
  if (fresh.length > 0 || seen.of !== runId) {
    const keys = [...seen.keys, ...fresh];
    const isOwn = (key: string) => key.startsWith(`${runId} `);
    const inFront = [...keys.filter(isOwn), ...keys.filter((key) => !isOwn(key))];
    setSeen({ of: runId, keys: isTurned ? inFront : keys });
  }
  return waiting.toSorted((a, b) => seen.keys.indexOf(a.key) - seen.keys.indexOf(b.key));
}

/**
 * The requests of `own`, if there is one, and of the works in `others`, which each need a `Follow`
 * with `onWork`. Those of `runId` stand first. `isWhole` says that all of the works are here, and
 * `broken` are those that cannot be read now.
 */
export function useWaiting(own: WorkView | null, others: readonly string[], runId: string | null) {
  const [followed, setFollowed] = useState<ReadonlyMap<string, Followed>>(new Map());
  const onWork = useCallback<Keep>(
    (workId, one) =>
      setFollowed((before) => {
        const next = new Map(before);
        if (one === null) next.delete(workId);
        else next.set(workId, one);
        return next;
      }),
    [],
  );
  const here = others.flatMap((workId) => followed.get(workId) ?? []);
  const works = [own, ...here.map(({ state }) => state)].filter((work) => work !== null);
  return {
    waiting: useFirstSeen(works.flatMap(waitingIn), runId),
    isWhole: others.every((workId) => {
      const one = followed.get(workId);
      return one !== undefined && one.state !== null && !one.isAskedAgain;
    }),
    broken: here.filter(({ problem }) => problem !== null),
    onWork,
  };
}
