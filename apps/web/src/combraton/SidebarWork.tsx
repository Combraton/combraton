// Our rows in the sidebar: what waits for the person, and each piece of work with its chats.
import { useGT } from "gt-react";
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { type ScopedProjectRef, ThreadId } from "@combraton-base/contracts";
import { EarlierWork, NameTipContext, WaitingItem, waitingForYou, WorkItem } from "@combraton/web";
import { useNavigate, useParams } from "@tanstack/react-router";

import { useSidebar } from "../components/ui/sidebar";
import { useClientSettings } from "../hooks/useSettings";
import { readLocalApi } from "../localApi";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useProjects } from "../state/entities";
import { buildThreadRouteParams } from "../threadRoutes";
import { useUiStateStore } from "../uiStateStore";
import { placedRowsAtom, useHeldChats, usePlacedRows } from "./allWork";
import { archiveAfterAsking } from "./archiveWork";
import { callsFor } from "./calls";
import { useOpenWork } from "./host";
import { nameTip } from "./NameTip";
import { type PlacedRow, placedWork, withoutWorkChats } from "./sidebarRows";

// Without the servers the person has hidden in the sidebar.
function useSidebarRows(): readonly PlacedRow[] {
  const placed = usePlacedRows();
  const hidden = useUiStateStore((store) => store.sidebarExcludedEnvironmentIds);
  return placed.filter(({ environmentId }) => !hidden.includes(environmentId));
}

/** The chat list without the chats that are folded under a piece of work. A search finds them. */
export function useThreadsWithoutWork(
  threads: readonly EnvironmentThreadShell[],
  searching: boolean,
): readonly EnvironmentThreadShell[] {
  const held = useHeldChats();
  return searching ? threads : withoutWorkChats(threads, held);
}

// Asks first when the person wants to be asked before a chat is archived.
function useArchive({ environmentId, row }: PlacedRow): () => Promise<void> {
  const asks = useClientSettings((settings) => settings.confirmThreadArchive);
  const gt = useGT();
  return () =>
    archiveAfterAsking({
      key: `${environmentId}:${row.workId}`,
      workId: row.workId,
      archiveWork: callsFor(environmentId).archiveWork,
      ask: async () =>
        !asks ||
        Boolean(await readLocalApi()?.dialogs.confirm(gt`Archive "${{ title: row.title }}"?`)),
      stateNow: () =>
        appAtomRegistry
          .get(placedRowsAtom)
          .find((one) => one.environmentId === environmentId && one.row.workId === row.workId)?.row
          .state,
    });
}

function PlacedWorkItem({
  placed,
  named,
}: {
  readonly placed: PlacedRow;
  readonly named: boolean;
}) {
  const { environmentId, row } = placed;
  const onArchive = useArchive(placed);
  const openWork = useOpenWork(environmentId);
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const params = useParams({ strict: false });
  const here = params.environmentId === environmentId;
  const project = useProjects().find(
    (one) => one.environmentId === environmentId && one.id === row.projectId,
  );
  const leaveSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };
  return (
    <WorkItem
      onArchive={() => void onArchive()}
      row={row}
      projectName={named ? (project?.title ?? null) : null}
      open={here && params.workId === row.workId}
      openChatId={here ? (params.threadId ?? null) : null}
      onOpenWork={() => {
        leaveSidebar();
        openWork(row.workId);
      }}
      onOpenChat={(chatId) => {
        leaveSidebar();
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, ThreadId.make(chatId))),
        });
      }}
    />
  );
}

function WorkOfProjects({
  projectKeys,
  named,
}: {
  readonly projectKeys: ReadonlySet<string> | null;
  /** Whether a row says its project, because no heading above it does. */
  readonly named: boolean;
}) {
  const { workId } = useParams({ strict: false });
  const { recent, earlier } = placedWork(useSidebarRows(), projectKeys, workId ?? null);
  const item = (one: PlacedRow) => (
    <PlacedWorkItem key={`${one.environmentId}:${one.row.workId}`} placed={one} named={named} />
  );
  return (
    <NameTipContext value={nameTip}>
      {recent.map(item)}
      <EarlierWork count={earlier.length}>{earlier.map(item)}</EarlierWork>
    </NameTipContext>
  );
}

/** The work of the projects in view, named as `server:project`. `null` means every project. */
export const SidebarWork = ({
  projectKeys,
}: {
  readonly projectKeys: ReadonlySet<string> | null;
}) => <WorkOfProjects projectKeys={projectKeys} named />;

/** The work of one project, below its heading. */
export function SidebarFolderWork({
  projects,
}: {
  readonly projects: readonly ScopedProjectRef[];
}) {
  const keys = projects.map(({ environmentId, projectId }) => `${environmentId}:${projectId}`);
  return <WorkOfProjects projectKeys={new Set(keys)} named={false} />;
}

function WaitingOnServer({ count, first }: { readonly count: number; readonly first: PlacedRow }) {
  const openWork = useOpenWork(first.environmentId);
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <WaitingItem
      waiting={{ count, first: first.row }}
      onOpen={() => {
        if (isMobile) setOpenMobile(false);
        openWork(first.row.workId, { page: "needsYou" });
      }}
    />
  );
}

/** "Waiting for you" at the top of the sidebar, with the open requests of all work. */
export function SidebarWaiting() {
  const placed = useSidebarRows();
  const waiting = waitingForYou(placed.map(({ row }) => row));
  const first = placed.find(({ row }) => row === waiting?.first);
  if (waiting === null || first === undefined) return null;
  return <WaitingOnServer count={waiting.count} first={first} />;
}

/** Whether the sidebar lists work of these projects. It is then not empty, whatever the chats. */
export function useHasWork(projectKeys: ReadonlySet<string> | null): boolean {
  return placedWork(useSidebarRows(), projectKeys, null).recent.length > 0;
}
