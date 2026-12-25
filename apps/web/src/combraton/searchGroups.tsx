// What the app's command window finds of ours, beside its chats: the workflows of every project, and
// the templates of the project that is on the screen.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ProjectId, type ScopedProjectRef } from "@combraton-base/contracts";
import type { Template } from "@combraton/drawing";
import { DrawingIcon, foundWords, useAnswer } from "@combraton/web";
import { useNavigate, useParams } from "@tanstack/react-router";
import { LayoutTemplateIcon } from "lucide-react";

import type {
  CommandPaletteActionItem,
  CommandPaletteGroup,
} from "../components/CommandPalette.logic";
import { useProjects } from "../state/entities";
import { usePlacedRows } from "./allWork";
import { callsFor } from "./calls";
import { useTemplateInUse } from "./templateInUse";

const icon = "size-4 text-muted-foreground/80";
// As many of each as a person sees at a glance, until they write what they look for.
const atFirst = 3;

// The project of our own page, or else the one that the app thinks of for a new chat.
function useProjectOnScreen(otherwise: ScopedProjectRef | null): ScopedProjectRef | null {
  const { environmentId, projectId, workId } = useParams({ strict: false });
  const ofWork = usePlacedRows().find(({ row }) => row.workId === workId)?.row.projectId;
  const own = projectId ?? ofWork;
  if (environmentId === undefined || own === undefined) return otherwise;
  return scopeProjectRef(EnvironmentId.make(environmentId), ProjectId.make(own));
}

function useTemplates(project: ScopedProjectRef | null): readonly Template[] {
  const { environmentId = null, projectId = null } = project ?? {};
  const ask = async () =>
    environmentId === null || projectId === null
      ? []
      : (await callsFor(environmentId).listTemplates({ projectId })).templates;
  return useAnswer(ask).value ?? [];
}

function useWorkflowItems(): readonly CommandPaletteActionItem[] {
  const navigate = useNavigate();
  const projects = useProjects();
  const placed = usePlacedRows().filter(({ row }) => !row.archived);
  const newest = placed.toSorted(
    (one, other) => Date.parse(other.row.updatedAt) - Date.parse(one.row.updatedAt),
  );
  return newest.map(({ environmentId, row: { workId, projectId, title } }) => {
    const project = projects.find(
      (one) => one.environmentId === environmentId && one.id === projectId,
    );
    return {
      kind: "action",
      value: `workflow:${environmentId}:${workId}`,
      title,
      searchTerms: [title, project?.title ?? ""],
      description: project?.title,
      icon: <DrawingIcon className={icon} />,
      run: () =>
        navigate({ to: "/work/$environmentId/$workId", params: { environmentId, workId } }),
    };
  });
}

/** Our groups for the command window. Without a `query` they show only the newest few. */
export function useSearchGroups(
  query: string,
  otherwise: ScopedProjectRef | null,
): readonly CommandPaletteGroup[] {
  const project = useProjectOnScreen(otherwise);
  const workflows = useWorkflowItems();
  const templates = useTemplates(project).map((template): CommandPaletteActionItem => ({
    kind: "action",
    value: `template:${template.templateId}`,
    title: template.workflow.name,
    searchTerms: [template.workflow.name, template.workflow.summary, "template"],
    description: foundWords.useIt,
    icon: <LayoutTemplateIcon className={icon} />,
    run: async () => {
      if (project !== null) useTemplateInUse.setState({ chosen: { project, template } });
    },
  }));
  const some = <Item,>(items: readonly Item[]) => (query === "" ? items.slice(0, atFirst) : items);
  return [
    { value: "workflows", label: foundWords.workflows, items: some(workflows) },
    { value: "templates", label: foundWords.templates, items: some(templates) },
  ].filter(({ items }) => items.length > 0);
}
