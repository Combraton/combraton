import type { CallError, OldFolders } from "@combraton/drawing/views";
import { useCallback, useState } from "react";

import { type Calls, useCalls } from "../calls.ts";
import { asCallError } from "../problems.ts";
import { notHereYet, useAllWork } from "../use-all-work.ts";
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
  { endRun }: Pick<Calls, "endRun">,
  works: readonly OldFolders[],
  onDone: (count: number) => void,
): Promise<Removed> {
  const runIds = new Set<string>();
  const failures = new Map<string, CallError>();
  let count = 0;
  for (const { workId, folders } of works) {
    for (const { runId, state } of folders) {
      try {
        await endRun({ runId, removeFolder: state });
        runIds.add(runId);
      } catch (error) {
        failures.set(workId, asCallError(error));
      }
      onDone(++count);
    }
  }
  return { runIds, failures };
}

/** The old folders of all projects of this server. Measuring them takes a while, so it asks once. */
export function useOldFolders() {
  const { getProject } = useCalls();
  const { state: rows, problem: noRows } = useAllWork();
  const [times, setTimes] = useState(0);
  const isHere = rows !== notHereYet;
  const projects = [...new Set(rows.map(({ projectId }) => projectId))].toSorted().join("\n");
  const ask = useCallback(async () => {
    if (!isHere) return null;
    const ids = projects.split("\n").filter((id) => id !== "");
    const all = await Promise.all(
      ids.map((projectId) => getProject({ projectId, withOldFolders: true })),
    );
    const works = all.flatMap(({ oldFolders }) => oldFolders ?? []);
    return works.toSorted((one, other) => (one.endedAt < other.endedAt ? 1 : -1));
  }, [getProject, isHere, projects]);
  const { value, problem } = useAnswer<readonly OldFolders[] | null>(ask, String(times));
  return { works: value, problem: problem ?? noRows, again: () => setTimes((now) => now + 1) };
}
