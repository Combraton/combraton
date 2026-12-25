// The pieces of work in the sidebar, each with its chats, and what waits for the person above them.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { ThreadId } from "@combraton-base/contracts";
import { EarlierRows, NameTipContext, SideHeading, waitsForPerson, WorkItem } from "@combraton/web";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { type ReactNode, useState } from "react";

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
import { calmWork, projectRows, waitingRows, workKey } from "./projectRows";
import { SideTime, useComputerName } from "./sideRowParts";
import { type PlacedRow, withoutWorkChats } from "./sidebarRows";

/** The work the sidebar may show, without the servers that the person has hidden there. */
export function useSidebarWork(): readonly PlacedRow[] {
  const placed = usePlacedRows();
  const hidden = useUiStateStore((store) => store.sidebarExcludedEnvironmentIds);
  return placed.filter(({ environmentId }) => !hidden.includes(environmentId));
}

/** The piece of work on screen, by the key of its row. */
export function useOpenWorkKey(): string | null {
  const { environmentId, workId } = useParams({ strict: false });
  return workId === undefined ? null : `${environmentId}:${workId}`;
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

/** One piece of work, with what the app does when the person uses its row. */
export function SidebarWorkRow({
  placed,
  projectName,
  parentRow,
}: {
  readonly placed: PlacedRow;
  /** `null` where the heading above says it. */
  readonly projectName: string | null;
  readonly parentRow?: string;
}) {
  const { environmentId, row } = placed;
  const onArchive = useArchive(placed);
  const openWork = useOpenWork(environmentId);
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const params = useParams({ strict: false });
  const computer = useComputerName(environmentId);
  const here = params.environmentId === environmentId;
  const leaveSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };
  return (
    <NameTipContext value={nameTip}>
      <WorkItem
        row={row}
        time={<SideTime at={row.updatedAt} />}
        places={[projectName, computer].filter((place) => place !== null)}
        {...(parentRow === undefined ? {} : { parentRow })}
        open={here && params.workId === row.workId}
        openChatId={here ? (params.threadId ?? null) : null}
        onArchive={() => void onArchive()}
        onOpenWork={() => {
          leaveSidebar();
          openWork(row.workId, row.requests > 0 ? { page: "needsYou" } : {});
        }}
        onOpenChat={(chatId) => {
          leaveSidebar();
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(environmentId, ThreadId.make(chatId))),
          });
        }}
      />
    </NameTipContext>
  );
}

// The name of a work's project, as the person sees it where no project's heading is above.
function NamedWorkRow({ placed }: { readonly placed: PlacedRow }) {
  const project = useProjects().find(
    (one) => one.environmentId === placed.environmentId && one.id === placed.row.projectId,
  );
  return <SidebarWorkRow placed={placed} projectName={project?.title ?? null} />;
}

/** The work of the projects in view, over a chat list that is not by project. `null`: all of them. */
export function SidebarWork({ projectKeys }: { readonly projectKeys: ReadonlySet<string> | null }) {
  const work = calmWork(useSidebarWork(), projectKeys);
  const open = { chat: null, work: useOpenWorkKey() };
  const [showsEarlier, setShowsEarlier] = useState(false);
  const { recent, earlier } = projectRows({ chats: [], work, open, closed: false, showsEarlier });
  const items = (rows: typeof recent) =>
    rows.map((row) =>
      row.kind === "work" ? <NamedWorkRow key={row.key} placed={row.work} /> : null,
    );
  return (
    <>
      {items(recent)}
      <EarlierRows
        count={earlier.length}
        shown={showsEarlier}
        onToggle={() => setShowsEarlier(!showsEarlier)}
      />
      {showsEarlier ? items(earlier) : null}
    </>
  );
}

/** "Waiting for you" around its rows, with a line below. Nothing when nothing waits. */
export function WaitingPart({ children }: { readonly children: readonly ReactNode[] }) {
  const gt = useGT();
  if (children.length === 0) return null;
  return (
    <>
      <SideHeading waits>{gt`Waiting for you`}</SideHeading>
      {children}
      <li aria-hidden className="mt-2 list-none border-b" />
    </>
  );
}

/** The work that waits for the person, over a chat list that is not by project. */
export function SidebarWaiting() {
  const rows = waitingRows([], useSidebarWork(), { chat: null, work: null });
  return (
    <WaitingPart>
      {rows.map((row) =>
        row.kind === "work" ? <NamedWorkRow key={row.key} placed={row.work} /> : null,
      )}
    </WaitingPart>
  );
}

/** The work whose name or project has the words of a search in it. */
export function useFoundWork(query: string): readonly PlacedRow[] {
  const words = query.trim().toLowerCase();
  const projects = useProjects();
  const work = useSidebarWork();
  if (words === "") return [];
  return work.filter(({ environmentId, row }) => {
    const project = projects.find(
      (one) => one.environmentId === environmentId && one.id === row.projectId,
    );
    const said = `${row.title}\n${project?.title ?? ""}`.toLowerCase();
    return !row.archived && said.includes(words);
  });
}

/** What a search found among the pieces of work. */
export function FoundWork({ work }: { readonly work: readonly PlacedRow[] }) {
  const gt = useGT();
  if (work.length === 0) return null;
  return (
    <ul aria-label={gt`Workflows found`} className="flex flex-col gap-px">
      {work.map((placed) => (
        <NamedWorkRow key={workKey(placed)} placed={placed} />
      ))}
    </ul>
  );
}

/** Whether the sidebar lists work of these projects. It is then not empty, whatever the chats. */
export function useHasWork(projectKeys: ReadonlySet<string> | null): boolean {
  const work = useSidebarWork();
  return calmWork(work, projectKeys).length > 0 || work.some(({ row }) => waitsForPerson(row));
}
