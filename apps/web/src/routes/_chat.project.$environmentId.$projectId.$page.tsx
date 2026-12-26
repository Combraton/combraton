import { createFileRoute } from "@tanstack/react-router";

import { ProjectRoutePage } from "../combraton/pages";
import { readTemplateSearch, templateOf } from "../combraton/templateAddress";

const pages = ["work", "memory", "templates", "rules", "setup"] as const;

function ProjectRoute() {
  const { environmentId, projectId, page } = Route.useParams();
  return (
    <ProjectRoutePage
      environmentId={environmentId}
      projectId={projectId}
      page={pages.find((one) => one === page) ?? "memory"}
      template={templateOf({ ...Route.useSearch() })}
    />
  );
}

export const Route = createFileRoute("/_chat/project/$environmentId/$projectId/$page")({
  validateSearch: readTemplateSearch,
  component: ProjectRoute,
});
