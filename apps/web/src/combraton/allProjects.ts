// The projects of every computer as our pages want them: each with its folder, its work and its chats.
import { filterVisibleThreadListThreads } from "@combraton-base/client-runtime/state/thread-list";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@combraton-base/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@combraton-base/client-runtime/state/thread-sort";
import type { EnvironmentId } from "@combraton-base/contracts";
import type { Host, OneProject, ProjectChat } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { type ComponentProps, useState } from "react";

import { environmentCatalog } from "../connection/catalog";
import {
  useAllEnvironmentShellsBootstrapped,
  useDelegatedUnderParent,
  useProjects,
  useQuietThreadShells,
  useServerConfigs,
} from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { useEnvironmentIdentities, usePrimaryEnvironmentId } from "../state/environments";
import { environmentShell } from "../state/shell";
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

/**
 * Whether a server does not have a project. It said so while it was connected, and as long as the
 * connection is lost after that, it stays as it was.
 */
export function useIsProjectGone(environmentId: EnvironmentId): Host["isProjectGone"] {
  const projects = useProjects();
  const { status } = useAtomValue(environmentShell.stateValueAtom(environmentId));
  const [said, setSaid] = useState<{
    readonly environmentId: EnvironmentId;
    readonly projects: typeof projects;
  } | null>(null);
  const isLive = status === "live";
  if (isLive && (said?.projects !== projects || said.environmentId !== environmentId)) {
    setSaid({ environmentId, projects });
  }
  const last = isLive ? projects : said?.environmentId === environmentId ? said.projects : null;
  return (projectId) => {
    const isIn = (all: typeof projects) =>
      all.some((one) => one.id === projectId && one.environmentId === environmentId);
    return last !== null && !isIn(last) && !isIn(projects);
  };
}

/**
 * Whether every computer has answered or cannot be reached. The app goes on trying to reach one that
 * is off, and with each try it would count as on its way. So once this is true, it stays.
 */
export function useAllHaveAnswered(): boolean {
  const now = useAllEnvironmentShellsBootstrapped();
  const [once, setOnce] = useState(now);
  if (now && !once) setOnce(true);
  return now || once;
}

/** The computer whose waiting things stand beside all projects: the person's own, or the first there is. */
export function useComputerBeside(): EnvironmentId | null {
  const own = usePrimaryEnvironmentId();
  const [withProject] = useProjects();
  const [first] = useEnvironmentIdentities();
  return own ?? withProject?.environmentId ?? first?.environmentId ?? null;
}

const noSnapshot = Atom.make((get) => {
  const { entries } = get(environmentCatalog.catalogValueAtom);
  return [...entries.keys()].filter((id) => !get(environmentShell.hasSnapshotAtom(id)));
});

/**
 * The computers that could not be asked for their projects and have none on the page, and whether
 * one is connected and has not answered yet. One that is turned off counts only for an empty page.
 */
function useSilentComputers(projects: readonly EnvironmentProject[]) {
  const servers = useAtomValue(environmentPresentations.presentationsAtom);
  const unread = useAtomValue(noSnapshot);
  const computers = [...servers].map(([environmentId, { connection, entry }]) => ({
    environmentId,
    label: entry.target.label,
    isOn: entry.enabled,
    isConnected: connection.phase === "connected",
  }));
  return {
    away: computers
      .filter(({ isOn }) => isOn || projects.length === 0)
      .filter(({ isConnected }) => !isConnected)
      .filter((one) => projects.every((project) => project.environmentId !== one.environmentId))
      .map(({ label }) => label),
    isReading: computers.some(
      ({ environmentId, isOn, isConnected }) =>
        isOn && isConnected && unread.includes(environmentId),
    ),
  };
}

/** A project of the app with what our page of all projects says of it. */
export interface PlacedProject extends OneProject {
  readonly environmentId: EnvironmentId;
  readonly projectId: string;
}

/** Every project on every computer, and whether each has answered or cannot be reached. */
export function useAllProjects(): {
  readonly projects: readonly PlacedProject[];
  /** The names of the computers that could not be asked, and of which no project stands here. */
  readonly away: readonly string[];
  readonly isHere: boolean;
} {
  const projects = useProjects().filter(({ isScratch }) => !isScratch);
  const allHaveAnswered = useAllHaveAnswered();
  const { away, isReading } = useSilentComputers(projects);
  const nameOf = useNameOfProject();
  const configs = useServerConfigs();
  const computers = useEnvironmentIdentities();
  const servers = useAtomValue(environmentPresentations.presentationsAtom);
  const work = usePlacedRows();
  const chats = useOwnChats();
  const isOneOfMany = new Set(projects.map(({ environmentId }) => environmentId)).size > 1;
  return {
    isHere: allHaveAnswered && !isReading,
    away,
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
