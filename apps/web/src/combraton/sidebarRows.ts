// Which rows the sidebar shows, when work and chats of several servers stand in one list.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { shownRows } from "@combraton/web";

/** A piece of work and the server it is on. */
export interface PlacedRow {
  readonly environmentId: EnvironmentId;
  readonly row: WorkRow;
}

/** The work of some projects, named as `server:project`. `null` means every project. */
export function placedWork(
  placed: readonly PlacedRow[],
  projectKeys: ReadonlySet<string> | null,
): readonly PlacedRow[] {
  const inView = placed.filter(
    ({ environmentId, row }) =>
      projectKeys === null || projectKeys.has(`${environmentId}:${row.projectId}`),
  );
  const servers = new Map(inView.map(({ environmentId, row }) => [row, environmentId]));
  return shownRows([...servers.keys()]).flatMap((row) => {
    const environmentId = servers.get(row);
    return environmentId === undefined ? [] : [{ environmentId, row }];
  });
}

/** The chats that no work holds. Archived work holds its chats too, so they do not come back. */
export function withoutWorkChats<
  Chat extends { readonly environmentId: EnvironmentId; readonly id: string },
>(chats: readonly Chat[], placed: readonly PlacedRow[]): readonly Chat[] {
  if (placed.length === 0) return chats;
  const held = new Set(
    placed.flatMap(({ environmentId, row }) =>
      row.chats.map(({ chatId }) => `${environmentId}:${chatId}`),
    ),
  );
  return chats.filter(({ environmentId, id }) => !held.has(`${environmentId}:${id}`));
}
