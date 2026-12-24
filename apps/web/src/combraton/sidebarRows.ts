// Which rows the sidebar shows, when work and chats of several servers stand in one list.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { splitRows } from "@combraton/web";

/** A piece of work and the server it is on. */
export interface PlacedRow {
  readonly environmentId: EnvironmentId;
  readonly row: WorkRow;
}

/**
 * The work of some projects, named as `server:project`, split into what is shown at once and the
 * earlier work. `null` means every project.
 */
export function placedWork(
  placed: readonly PlacedRow[],
  projectKeys: ReadonlySet<string> | null,
  openWorkId: string | null,
) {
  const inView = placed.filter(
    ({ environmentId, row }) =>
      projectKeys === null || projectKeys.has(`${environmentId}:${row.projectId}`),
  );
  const servers = new Map(inView.map(({ environmentId, row }) => [row, environmentId]));
  const { recent, earlier } = splitRows([...servers.keys()], openWorkId);
  const place = (rows: readonly WorkRow[]): readonly PlacedRow[] =>
    rows.flatMap((row) => {
      const environmentId = servers.get(row);
      return environmentId === undefined ? [] : [{ environmentId, row }];
    });
  return { recent: place(recent), earlier: place(earlier) };
}

/**
 * The chats that work holds, named as `server:chat`: those a workflow started, not the person's
 * own. Archived work holds them too. While they are the same it is `before`, so no list is remade.
 */
export function heldChats(
  placed: readonly PlacedRow[],
  before: ReadonlySet<string> | null,
): ReadonlySet<string> {
  const held = new Set(
    placed.flatMap(({ environmentId, row }) =>
      row.chats.filter((one) => !one.beganHere).map(({ chatId }) => `${environmentId}:${chatId}`),
    ),
  );
  const same = before?.size === held.size && [...held].every((chat) => before.has(chat));
  return same ? before : held;
}

/** The chats that no work holds. */
export function withoutWorkChats<
  Chat extends { readonly environmentId: EnvironmentId; readonly id: string },
>(chats: readonly Chat[], held: ReadonlySet<string>): readonly Chat[] {
  if (held.size === 0) return chats;
  return chats.filter(({ environmentId, id }) => !held.has(`${environmentId}:${id}`));
}
