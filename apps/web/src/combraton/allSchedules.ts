// The schedules of every computer: for their page, and for the line of the sidebar that leads there.
import { needsOf, type OneSchedule } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";

import { useProjects } from "../state/entities";
import { useEnvironmentIdentities } from "../state/environments";
import { environmentPresentations } from "../state/presentation";
import { useAllHaveAnswered, useComputerBeside } from "./allProjects";
import { usePlacedRows, useUnheardComputers } from "./allWork";
import { callsFor } from "./calls";
import { useNameOfProject } from "./projectName";
import { workKey } from "./projectRows";
import type { PlacedRow } from "./sidebarRows";

const hasSchedule = ({ row }: PlacedRow) => row.schedule !== undefined;

/** How many pieces of work have a schedule, also a paused one. */
export const useScheduleCount = (): number => usePlacedRows().filter(hasSchedule).length;

/** Every schedule, and whether each computer has answered or cannot be reached. */
export function useAllSchedules(): {
  readonly schedules: readonly OneSchedule[];
  /** The names of the computers that could not be asked. */
  readonly away: readonly string[];
  readonly isHere: boolean;
} {
  const allHaveAnswered = useAllHaveAnswered();
  const unheard = useUnheardComputers();
  const placed = usePlacedRows().filter(hasSchedule);
  const projects = useProjects();
  const nameOf = useNameOfProject();
  const computers = useEnvironmentIdentities();
  const servers = useAtomValue(environmentPresentations.presentationsAtom);
  // The page can say "this computer" only while every schedule is on the one that it belongs to.
  const beside = useComputerBeside();
  const isElsewhere = placed.some(({ environmentId }) => environmentId !== beside);
  const scheduleOf = (one: PlacedRow): readonly OneSchedule[] => {
    const { environmentId, row } = one;
    const { workId, title, projectId, state, schedule } = row;
    if (schedule === undefined) return [];
    const project = projects.find(
      (each) => each.environmentId === environmentId && each.id === projectId,
    );
    const computer = computers.find((each) => each.environmentId === environmentId)?.label;
    return [
      {
        key: workKey(one),
        workId,
        title,
        project: project ? nameOf(project) : "",
        computer: isElsewhere ? (computer ?? null) : null,
        connected: servers.get(environmentId)?.connection.phase === "connected",
        state,
        needs: needsOf(row),
        schedule,
        calls: callsFor(environmentId),
      },
    ];
  };
  return {
    away: unheard.filter(({ isConnected }) => !isConnected).map(({ name }) => name),
    isHere: allHaveAnswered && unheard.every(({ isConnected }) => !isConnected),
    schedules: placed.flatMap(scheduleOf),
  };
}
