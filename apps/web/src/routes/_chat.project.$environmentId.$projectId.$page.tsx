import { createFileRoute } from "@tanstack/react-router";

import { ProjectRoutePage } from "../combraton/pages";

const pages = ["memory", "templates", "rules", "setup"] as const;

function ProjectRoute() {
  const { environmentId, projectId, page } = Route.useParams();
  return (
    <ProjectRoutePage
      environmentId={environmentId}
      projectId={projectId}
      page={pages.find((one) => one === page) ?? "memory"}
    />
  );
}

export const Route = createFileRoute("/_chat/project/$environmentId/$projectId/$page")({
  component: ProjectRoute,
});
