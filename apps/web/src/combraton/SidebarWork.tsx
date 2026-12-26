// The pieces of work in the sidebar, each with its chats, and what waits for the person above them.
import { scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { EnvironmentId, type ScopedThreadRef, ThreadId } from "@combraton-base/contracts";
import {
  EarlierRows,
  NameTipContext,
  SideHeading,
  waitsForPerson,
  WorkItem,
  WorkOption,
} from "@combraton/web";
import { useAtom } from "@effect/atom-react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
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
import { nameTip } from "./NameTip";
import { calmWork, foundWork, inProjects, projectRows, workKey } from "./projectRows";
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

/** The chat whose drawing is on screen. Its row is marked, as while the chat itself is open. */
export function useDrawnChat(): ScopedThreadRef | null {
  const { environmentId, chatId } = useParams({ strict: false });
  if (environmentId === undefined || chatId === undefined) return null;
  return scopeThreadRef(EnvironmentId.make(environmentId), ThreadId.make(chatId));
}

/** The chat list without the chats that are folded under a piece of work. A search finds them. */
export function useThreadsWithoutWork(
  threads: readonly EnvironmentThreadShell[],
  searching: boolean,
): readonly EnvironmentThreadShell[] {
  const held = useHeldChats();
  return searching ? threads : withoutWorkChats(threads, held);
}

// Which chats the person folded or unfolded, by the key of the work: its row is made anew when it
// moves to another part of the sidebar.
const unfoldedAtom = Atom.make<ReadonlyMap<string, boolean>>(new Map()).pipe(
  Atom.keepAlive,
  Atom.withLabel("combraton:unfolded-work"),
);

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
        Boolean(await readLocalApi()?.dialogs.confirm(gt`Archive “${{ title: row.title }}”?`)),
      stateNow: () =>
        appAtomRegistry
          .get(placedRowsAtom)
          .find((one) => one.environmentId === environmentId && one.row.workId === row.workId)?.row
          .state,
    });
}

// On a phone the sidebar lies over the page that a row opens.
function useLeaveSidebar(): () => void {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

/** Opens the drawing of a piece of work. */
export function useOpenSidebarWork(): (placed: PlacedRow) => void {
  const navigate = useNavigate();
  const leaveSidebar = useLeaveSidebar();
  return ({ environmentId, row }) => {
    leaveSidebar();
    void navigate({
      to: "/work/$environmentId/$workId",
      params: { environmentId, workId: row.workId },
    });
  };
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
  const openWork = useOpenSidebarWork();
  const [unfolded, setUnfolded] = useAtom(unfoldedAtom);
  const navigate = useNavigate();
  const leaveSidebar = useLeaveSidebar();
  const params = useParams({ strict: false });
  const computer = useComputerName(environmentId);
  const here = params.environmentId === environmentId;
  const key = workKey(placed);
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
        unfolded={unfolded.get(key) ?? null}
        onUnfold={(next) => setUnfolded(new Map(unfolded).set(key, next))}
        onOpenWork={() => openWork(placed)}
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
function useProjectName(): (placed: PlacedRow) => string | null {
  const projects = useProjects();
  return ({ environmentId, row }) =>
    projects.find((one) => one.environmentId === environmentId && one.id === row.projectId)
      ?.title ?? null;
}

/** The work of the projects in view, over a chat list that is not by project. `null`: all of them. */
export function SidebarWork({ projectKeys }: { readonly projectKeys: ReadonlySet<string> | null }) {
  const open = { chat: null, work: useOpenWorkKey() };
  const work = calmWork(useSidebarWork(), projectKeys, open);
  const [showsEarlier, setShowsEarlier] = useState(false);
  const projectName = useProjectName();
  const { recent, earlier } = projectRows({ chats: [], work, open, closed: false, showsEarlier });
  const items = (rows: typeof recent) =>
    rows.map((row) =>
      row.kind === "work" ? (
        <SidebarWorkRow key={row.key} placed={row.work} projectName={projectName(row.work)} />
      ) : null,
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

/** The work of the chosen projects whose name or project has the words of a search in it. */
export function useFoundWork(
  query: string,
  projectKeys: ReadonlySet<string> | null,
): readonly PlacedRow[] {
  const projectName = useProjectName();
  return foundWork(inProjects(useSidebarWork(), projectKeys), query, projectName);
}

/** What a search found among the pieces of work, at the top of the list of its results. */
export function FoundWork({
  work,
  active,
  byKeyboard,
  idOf,
  onHighlight,
  onSelect,
}: {
  readonly work: readonly PlacedRow[];
  /** The place of the chosen result among all of them. */
  readonly active: number;
  readonly byKeyboard: boolean;
  readonly idOf: (index: number) => string;
  readonly onHighlight: (index: number) => void;
  readonly onSelect: (placed: PlacedRow) => void;
}) {
  const projectName = useProjectName();
  return (
    <NameTipContext value={nameTip}>
      {work.map((placed, index) => (
        <WorkOption
          key={workKey(placed)}
          row={placed.row}
          time={<SideTime at={placed.row.updatedAt} />}
          places={[projectName(placed)].filter((name) => name !== null)}
          id={idOf(index)}
          selected={active === index}
          byKeyboard={active === index && byKeyboard}
          onHighlight={() => {
            if (active !== index) onHighlight(index);
          }}
          onSelect={() => onSelect(placed)}
        />
      ))}
    </NameTipContext>
  );
}

/** Whether the sidebar lists work of these projects. It is then not empty, whatever the chats. */
export function useHasWork(projectKeys: ReadonlySet<string> | null): boolean {
  const work = useSidebarWork();
  const open = { chat: null, work: useOpenWorkKey() };
  return (
    calmWork(work, projectKeys, open).length > 0 || work.some(({ row }) => waitsForPerson(row))
  );
}
