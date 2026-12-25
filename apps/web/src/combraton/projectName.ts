import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@combraton-base/client-runtime/state/project-grouping";
import type { EnvironmentId } from "@combraton-base/contracts";
import { useGT } from "gt-react";

import { useClientSettings } from "../hooks/useSettings";
import { useProjects } from "../state/entities";

/** Names a project of a server in the words of the app's own chat header. Empty for an unknown one. */
export function useProjectName(environmentId: EnvironmentId): (projectId: string) => string {
  const gt = useGT();
  const projects = useProjects();
  const grouping = useClientSettings(selectProjectGroupingSettings);
  return (projectId) => {
    const project = projects.find(
      (one) => one.id === projectId && one.environmentId === environmentId,
    );
    if (project === undefined) return "";
    if (project.isScratch) return gt`No project`;
    return resolveProjectDisplayTitle(project, projects, grouping);
  };
}
