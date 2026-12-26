// Work with its server, and the chats that belong to it.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";

/** A piece of work and the server it is on. */
export interface PlacedRow {
  readonly environmentId: EnvironmentId;
  readonly row: WorkRow;
}

/**
 * The chats that work holds, named as `server:chat`: all a workflow ever started, never the
 * person's own. Archived work holds them too. While they are the same it is `before`.
 */
export function heldChats(
  placed: readonly PlacedRow[],
  before: ReadonlySet<string> | null,
): ReadonlySet<string> {
  const held = new Set(
    placed.flatMap(({ environmentId, row }) =>
      row.heldChatIds.map((chatId) => `${environmentId}:${chatId}`),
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
