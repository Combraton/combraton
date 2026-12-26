import type { EnvironmentProject } from "@combraton-base/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";

/** Goes to the page of a project. `null` for the chats without a project, which have none. */
export function useProjectPage(project: EnvironmentProject | null): (() => void) | null {
  const navigate = useNavigate();
  if (project === null || project.isScratch) return null;
  const { environmentId, id: projectId } = project;
  return () =>
    void navigate({
      to: "/project/$environmentId/$projectId/$page",
      params: { environmentId, projectId, page: "work" },
    });
}
