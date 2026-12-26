import type { CallError, OldFolders } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { asCallError } from "../problems.ts";
import { useAnswer } from "../use-answer.ts";

/** What became of a click on "Remove". */
export interface Removed {
  /** The ids of the runs whose folder is gone. */
  readonly runIds: ReadonlySet<string>;
  /** Why the folders of a work are still there, by the id of the work. */
  readonly failures: ReadonlyMap<string, CallError>;
}

/** Removes the folders of these works one after the other. One that cannot go stops no other. */
export async function removeFolders(
  { removeOldFolder }: Pick<Calls, "removeOldFolder">,
  works: readonly OldFolders[],
  onDone: (count: number) => void,
): Promise<Removed> {
  const runIds = new Set<string>();
  const failures = new Map<string, CallError>();
  let count = 0;
  for (const { workId, folders } of works) {
    for (const { runId, state } of folders) {
      try {
        await removeOldFolder({ runId, seen: state });
        runIds.add(runId);
      } catch (error) {
        failures.set(workId, asCallError(error));
      }
      onDone(++count);
    }
  }
  return { runIds, failures };
}

/** The old folders of this server. Measuring them takes a while, so it asks once. */
export function useOldFolders() {
  const { listOldFolders } = useCalls();
  const [times, setTimes] = useState(0);
  const ask = useCallback(() => listOldFolders({}), [listOldFolders]);
  const { value, problem } = useAnswer(ask, String(times));
  return { works: value?.works ?? null, problem, again: () => setTimes((now) => now + 1) };
}
