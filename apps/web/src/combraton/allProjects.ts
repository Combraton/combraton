// The projects of every computer as our pages want them: each with its folder, its work and its chats.
import { filterVisibleThreadListThreads } from "@combraton-base/client-runtime/state/thread-list";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@combraton-base/client-runtime/state/thread-sort";
import type { EnvironmentId } from "@combraton-base/contracts";
import type { Host, OneProject, ProjectChat } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import type { ComponentProps } from "react";

import {
  useAllEnvironmentProjectSnapshotsReady,
  useDelegatedUnderParent,
  useProjects,
  useQuietThreadShells,
  useServerConfigs,
} from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { useEnvironmentIdentities } from "../state/environments";
import { useHeldChats, usePlacedRows } from "./allWork";
import { chatState } from "./chatState";
import { useNameOfProject } from "./projectName";
import { withoutWorkChats } from "./sidebarRows";

/** Where a project lies, as short as a person writes it: a folder below their own begins with `~`. */
export function shortFolder(folder: string, home: string | null | undefined): string {
  if (!home || !folder.startsWith(home)) return folder;
  const rest = folder.slice(home.length);
  return rest === "" || /^[\\/]/.test(rest) ? `~${rest}` : folder;
}

/** The normal chats of the sidebar, without those that work holds and those under another chat. */
function useOwnChats(): readonly EnvironmentThreadShell[] {
  const shells = useQuietThreadShells();
  const held = useHeldChats();
  const delegatedUnderParent = useDelegatedUnderParent();
  return filterVisibleThreadListThreads(withoutWorkChats(shells, held), { delegatedUnderParent });
}

const chatsOf = (
  chats: readonly EnvironmentThreadShell[],
  environmentId: EnvironmentId,
  projectId: string,
): readonly ProjectChat[] =>
  chats
    .filter((chat) => chat.environmentId === environmentId && chat.projectId === projectId)
    .map((chat) => ({
      chatId: chat.id,
      title: chat.title,
      state: chatState(chat).state,
      at: resolveThreadActivityTimestamp(chat) ?? chat.createdAt,
    }));

/** Hands the normal chats of one project to `children`. */
export function ProjectChatsOf({
  environmentId,
  projectId,
  children,
}: ComponentProps<Host["ProjectChats"]> & { readonly environmentId: EnvironmentId }) {
  return children(chatsOf(useOwnChats(), environmentId, projectId));
}

/** Where a project of one server lies. Empty for an unknown one. */
export function useProjectFolder(environmentId: EnvironmentId): Host["projectFolder"] {
  const projects = useProjects();
  const home = useServerConfigs().get(environmentId)?.homeDirectory;
  return (projectId) => {
    const found = projects.find(
      (one) => one.id === projectId && one.environmentId === environmentId,
    );
    return found === undefined ? "" : shortFolder(found.workspaceRoot, home);
  };
}

/** A project of the app with what our page of all projects says of it. */
export interface PlacedProject extends OneProject {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
}

/** Every project on every computer, and whether the app knows them all yet. */
export function useAllProjects(): {
  readonly projects: readonly PlacedProject[];
  readonly isHere: boolean;
} {
  const projects = useProjects().filter(({ isScratch }) => !isScratch);
  const isHere = useAllEnvironmentProjectSnapshotsReady();
  const nameOf = useNameOfProject();
  const configs = useServerConfigs();
  const computers = useEnvironmentIdentities();
  const servers = useAtomValue(environmentPresentations.presentationsAtom);
  const work = usePlacedRows();
  const chats = useOwnChats();
  const isOneOfMany = new Set(projects.map(({ environmentId }) => environmentId)).size > 1;
  return {
    isHere,
    projects: projects.map((project): PlacedProject => {
      const { environmentId, id: projectId, workspaceRoot } = project;
      const computer = computers.find((one) => one.environmentId === environmentId)?.label;
      return {
        key: `${environmentId}:${projectId}`,
        environmentId,
        projectId,
        name: nameOf(project),
        folder: shortFolder(workspaceRoot, configs.get(environmentId)?.homeDirectory),
        computer: isOneOfMany ? (computer ?? null) : null,
        connected: servers.get(environmentId)?.connection.phase === "connected",
        rows: work.flatMap((one) =>
          one.environmentId === environmentId && one.row.projectId === projectId ? [one.row] : [],
        ),
        chats: chatsOf(chats, environmentId, projectId),
      };
    }),
  };
}
