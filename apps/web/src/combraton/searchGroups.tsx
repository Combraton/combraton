// The app's search window in the order of the design: chats, the workflows of every project, the templates
// of the project that is on the screen, and then the app's own actions.
import { scopeProjectRef } from "@combraton-base/client-runtime/environment";
import { EnvironmentId, ProjectId, type ScopedProjectRef } from "@combraton-base/contracts";
import type { Template } from "@combraton/drawing";
import { foundWords, useAnswer } from "@combraton/web";
import { useNavigate, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type {
  CommandPaletteActionItem,
  CommandPaletteGroup,
} from "../components/CommandPalette.logic";
import { useProjects } from "../state/entities";
import { usePlacedRows } from "./allWork";
import { callsFor } from "./calls";
import { useTemplateInUse } from "./templateInUse";

// As many of each as a person sees at a glance, until they write what they look for.
const atFirst = 3;

const isChats = (value: string) => /^(recent-threads|threads-search)/.test(value);

// Where a group stands. Everything of the app that has no place here comes after ours, as it was.
const places: readonly ((value: string) => boolean)[] = [
  isChats,
  (value) => value.startsWith("workflows"),
  (value) => value.startsWith("templates"),
  (value) => value.startsWith("threads-message"),
];
function placeOf({ value }: CommandPaletteGroup): number {
  const place = places.findIndex((isHere) => isHere(value));
  return place === -1 ? places.length : place;
}

// Where a thing is or what it does, in small letters at the right end of its line.
const atRight = (words: ReactNode) => (
  <span className="ms-auto max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
    {words}
  </span>
);

// A chat in one line, with its project. One that was found by its messages also shows them, and one
// without a project says what the app says of it.
function chatLine(item: CommandPaletteGroup["items"][number]) {
  const { icon: _icon, titleLeadingContent: _mark, timestamp: _time, ...chat } = item;
  const project = item.threadSearch?.projectTitle;
  const isByProject = item.matchHint?.text === project;
  if (item.threadContentMatch || !project || !(item.matchHint === undefined || isByProject)) {
    return { ...chat, icon: undefined };
  }
  const { description: _description, matchHint: _hint, ...line } = chat;
  return { ...line, icon: undefined, titleTrailingContent: atRight(project) };
}

/** The groups that the window is about to show, in our order. Before a word is typed, three chats. */
export const inOurOrder = (
  groups: readonly CommandPaletteGroup[],
): readonly CommandPaletteGroup[] =>
  groups
    .map((group) => {
      if (!isChats(group.value)) return group;
      const items = group.value === "recent-threads" ? group.items.slice(0, atFirst) : group.items;
      return { ...group, label: foundWords.chats, items: items.map(chatLine) };
    })
    .toSorted((one, other) => placeOf(one) - placeOf(other));

// The project of our own page, or else the one that the app thinks of for a new chat.
function useProjectOnScreen(otherwise: ScopedProjectRef | null): ScopedProjectRef | null {
  const { environmentId, projectId, workId } = useParams({ strict: false });
  const ofWork = usePlacedRows().find(({ row }) => row.workId === workId)?.row.projectId;
  const own = projectId ?? ofWork;
  if (environmentId === undefined || own === undefined) return otherwise;
  return scopeProjectRef(EnvironmentId.make(environmentId), ProjectId.make(own));
}

function useTemplates(project: ScopedProjectRef | null) {
  const { environmentId = null, projectId = null } = project ?? {};
  const ask = async () =>
    environmentId === null || projectId === null
      ? []
      : (await callsFor(environmentId).listTemplates({ projectId })).templates;
  const { value, problem } = useAnswer<readonly Template[]>(ask);
  return { templates: value ?? [], isUnread: value === null && problem !== null };
}

// It is there for every word that is typed, because the template may be what the person looks for.
const unreadLine = (query: string): CommandPaletteActionItem => ({
  kind: "action",
  value: "template-unread",
  title: foundWords.templatesUnread,
  searchTerms: [query],
  icon: undefined,
  disabled: true,
  run: async () => undefined,
});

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
      icon: undefined,
      titleTrailingContent: atRight(project?.title),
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
  const { templates, isUnread } = useTemplates(project);
  const lines = templates.map((template): CommandPaletteActionItem => ({
    kind: "action",
    value: `template:${template.templateId}`,
    title: template.workflow.name,
    searchTerms: [template.workflow.name, template.workflow.summary, "template"],
    icon: undefined,
    titleTrailingContent: atRight(foundWords.useIt),
    run: async () => {
      if (project !== null) useTemplateInUse.setState({ chosen: { project, template } });
    },
  }));
  const some = <Item,>(items: readonly Item[]) => (query === "" ? items.slice(0, atFirst) : items);
  return [
    { value: "workflows", label: foundWords.workflows, items: some(workflows) },
    {
      value: "templates",
      label: foundWords.templates,
      items: isUnread ? [unreadLine(query)] : some(lines),
    },
  ].filter(({ items }) => items.length > 0);
}
