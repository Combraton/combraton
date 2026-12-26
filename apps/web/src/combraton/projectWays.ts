// The ways to the pages of a project and back, in the browser's history.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { Host, ProjectPage, TemplatePlace } from "@combraton/web";
import { useNavigate, useRouter } from "@tanstack/react-router";

import { templateOf, templateSearchOf } from "./templateAddress";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The list of templates is the page behind this template. */
    openedFromTemplates?: boolean;
  }
}

const wayTo = (
  environmentId: EnvironmentId,
  projectId: string,
  page: ProjectPage,
  template: TemplatePlace | null = null,
) =>
  ({
    to: "/project/$environmentId/$projectId/$page",
    params: { environmentId, projectId, page },
    search: templateSearchOf(template),
  }) as const;

// The page of the templates has two more addresses, which open it at its last two parts.
const lists: readonly ProjectPage[] = ["templates", "setup", "rules"];

/** What `Host` says of these ways, on one server. */
export function useProjectWays(
  environmentId: EnvironmentId,
): Pick<Host, "openProject" | "leaveTemplate" | "back"> {
  const navigate = useNavigate();
  const router = useRouter();
  const openTemplate = (projectId: string, template: TemplatePlace) => {
    const way = wayTo(environmentId, projectId, "templates", template);
    const { pathname, search } = router.latestLocation;
    const isHere = lists.some(
      (page) => pathname === router.buildLocation(wayTo(environmentId, projectId, page)).pathname,
    );
    const now = isHere ? templateOf({ ...search }) : null;
    // A template is one page of the history, whichever of its steps is open.
    if (now?.id === template.id) void navigate({ ...way, replace: true, state: true });
    else void navigate({ ...way, state: { openedFromTemplates: isHere && now === null } });
  };
  return {
    openProject: (projectId, page, template) => {
      if (template) openTemplate(projectId, template);
      else void navigate(wayTo(environmentId, projectId, page));
    },
    leaveTemplate: (projectId) => {
      // The list would stand there twice, and the next way back would seem to do nothing.
      if (router.latestLocation.state.openedFromTemplates) router.history.back();
      else void navigate({ ...wayTo(environmentId, projectId, "templates"), replace: true });
    },
    // A page that was opened by its address has nothing behind it.
    back: () => {
      if (router.history.canGoBack()) router.history.back();
      else void navigate({ to: "/" });
    },
  };
}
