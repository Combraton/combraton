import { ProjectsPage } from "@combraton/web/projects-page";
import { useNavigate } from "@tanstack/react-router";

import { openCommandPalette } from "../commandPaletteBus";
import { useAllProjects } from "./allProjects";

/** All projects on every computer, and which computers could not be asked. */
export function AllProjectsPage() {
  const navigate = useNavigate();
  const { projects, away, isHere } = useAllProjects();
  return (
    <ProjectsPage
      {...{ projects, away, isHere }}
      onOpen={(key) => {
        const project = projects.find((one) => one.key === key);
        if (project === undefined) return;
        const { environmentId, projectId } = project;
        void navigate({
          to: "/project/$environmentId/$projectId/$page",
          params: { environmentId, projectId, page: "work" },
        });
      }}
      onOpenFolder={() => openCommandPalette({ open: "add-project" })}
    />
  );
}
