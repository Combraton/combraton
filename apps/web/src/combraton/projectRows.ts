// The order of the sidebar by project: chats and work in one list, and what waits for the person first.
import { scopedThreadKey, scopeThreadRef } from "@combraton-base/client-runtime/environment";
import type { EnvironmentThreadShell } from "@combraton-base/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@combraton-base/client-runtime/state/thread-sort";
import { resolveThreadListRowStatus } from "@combraton-base/client-runtime/state/thread-status";
import { isOver, type ListedRow, newestFirst, splitRows, waitsForPerson } from "@combraton/web";

import type { PlacedRow } from "./sidebarRows";

type Chat = EnvironmentThreadShell;

/** One row of the sidebar: a chat, or a piece of work with its server. */
export type SideRow = ListedRow & { readonly key: string } & (
    | { readonly kind: "chat"; readonly chat: Chat }
    | { readonly kind: "work"; readonly work: PlacedRow }
  );

/** What is on screen now, by the keys of its rows. */
export interface OnScreen {
  readonly chat: string | null;
  readonly work: string | null;
}

// Without a connection a chat keeps its last state. A failure that the person has seen is over.
const statusOf = (chat: Chat) =>
  resolveThreadListRowStatus({ ...chat, connectionPhase: "connected" });

/** Whether a chat stands still until the person answers, allows or does something. */
export function chatWaits(chat: Chat): boolean {
  const status = statusOf(chat);
  return status === "approval" || status === "input" || status === "action" || status === "request";
}

/** The name of a piece of work among all servers. */
export const workKey = ({ environmentId, row }: PlacedRow) => `${environmentId}:${row.workId}`;

const chatRow = (chat: Chat, open: OnScreen): SideRow => {
  const key = scopedThreadKey(scopeThreadRef(chat.environmentId, chat.id));
  return {
    kind: "chat",
    key,
    chat,
    at: resolveThreadActivityTimestamp(chat) ?? chat.createdAt,
    finished: statusOf(chat) === "ready",
    open: key === open.chat,
  };
};

const workRow = (work: PlacedRow, open: OnScreen): SideRow => ({
  kind: "work",
  key: workKey(work),
  work,
  at: work.row.updatedAt,
  finished: isOver(work.row),
  open:
    workKey(work) === open.work ||
    work.row.chats.some(({ chatId }) => `${work.environmentId}:${chatId}` === open.chat),
});

/** Every chat and piece of work that waits for the person, the newest on top. */
export const waitingRows = (
  chats: readonly Chat[],
  work: readonly PlacedRow[],
  open: OnScreen,
): readonly SideRow[] =>
  newestFirst([
    ...chats.filter(chatWaits).map((chat) => chatRow(chat, open)),
    ...work.filter(({ row }) => waitsForPerson(row)).map((one) => workRow(one, open)),
  ]);

/**
 * The work of some projects, named as `server:project`, that has its place in their lists: not
 * archived, and not under "Waiting for you". `null` means every project.
 */
export const calmWork = (work: readonly PlacedRow[], projectKeys: ReadonlySet<string> | null) =>
  work.filter(
    ({ environmentId, row }) =>
      !row.archived &&
      !waitsForPerson(row) &&
      (projectKeys === null || projectKeys.has(`${environmentId}:${row.projectId}`)),
  );

/** The rows of one project. A closed one shows only what is on screen now. */
export function projectRows(input: {
  readonly chats: readonly Chat[];
  readonly work: readonly PlacedRow[];
  readonly open: OnScreen;
  readonly closed: boolean;
  readonly showsEarlier: boolean;
}) {
  const { chats, work, open, closed, showsEarlier } = input;
  const rows = [
    ...chats.map((chat) => chatRow(chat, open)),
    ...work.map((one) => workRow(one, open)),
  ];
  const { recent, earlier } = closed
    ? { recent: rows.filter((row) => row.open), earlier: [] }
    : splitRows(rows);
  const shown = [...recent, ...(showsEarlier ? earlier : [])];
  return { recent, earlier, shown, hidden: rows.filter((row) => !shown.includes(row)) };
}

/** Only the chats among some rows. */
export const chatsIn = (rows: readonly SideRow[]): readonly Chat[] =>
  rows.flatMap((row) => (row.kind === "chat" ? [row.chat] : []));
