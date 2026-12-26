import {
  resolveProjectDisplayTitle,
  selectProjectGroupingSettings,
} from "@combraton-base/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";
import type { EnvironmentId } from "@combraton-base/contracts";
import { useGT } from "gt-react";

import { useClientSettings } from "../hooks/useSettings";
import { useProjects } from "../state/entities";

/** Names a project in the words of the app's own chat header. */
export function useNameOfProject(): (project: EnvironmentProject) => string {
  const gt = useGT();
  const projects = useProjects();
  const grouping = useClientSettings(selectProjectGroupingSettings);
  return (project) =>
    project.isScratch ? gt`No project` : resolveProjectDisplayTitle(project, projects, grouping);
}

/** The same for a project of a server by its id. Empty for an unknown one. */
export function useProjectName(environmentId: EnvironmentId): (projectId: string) => string {
  const projects = useProjects();
  const nameOf = useNameOfProject();
  return (projectId) => {
    const project = projects.find(
      (one) => one.id === projectId && one.environmentId === environmentId,
    );
    return project === undefined ? "" : nameOf(project);
  };
}
