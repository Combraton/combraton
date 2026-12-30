// The rows of all work, for the sidebar and the chat header.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { allWorkStore, notHereYet } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import { environmentPresentations } from "../state/presentation";
import { callsFor } from "./calls";
import { heldChats, type PlacedRow } from "./sidebarRows";
import { drawingWaits, isClosedChat } from "./stepChats";

/** The rows of one server. One that cannot answer gives none: the sidebar then looks as without us. */
export const rowsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): readonly WorkRow[] => {
    const store = allWorkStore(callsFor(environmentId));
    get.addFinalizer(store.subscribe(() => get.setSelf(store.read().state)));
    return store.read().state;
  }).pipe(Atom.withLabel("combraton:all-work")),
);

// All servers the app knows, also those without a connection: their last rows stay, as their chats
// do. Otherwise the chats of all steps would jump into the chat list when the connection drops.
/** The rows of all work of all servers, for a place that is not a component. */
export const placedRowsAtom = Atom.make((get): readonly PlacedRow[] =>
  [...get(environmentPresentations.presentationsAtom).keys()].flatMap((environmentId) =>
    get(rowsAtom(environmentId)).map((row) => ({ environmentId, row })),
  ),
).pipe(Atom.withLabel("combraton:placed-work"));

const unheardAtom = Atom.make((get) =>
  [...get(environmentPresentations.presentationsAtom)]
    .filter(([id, { entry }]) => entry.enabled && get(rowsAtom(id)) === notHereYet)
    .map(([, { connection, entry }]) => ({
      name: entry.target.label,
      isConnected: connection.phase === "connected",
    })),
).pipe(Atom.withLabel("combraton:unheard-computers"));

/** The computers whose work nobody here knows. Of one that is connected it is on its way. */
export const useUnheardComputers = () => useAtomValue(unheardAtom);

/** The chats that stand under a piece of work, as `server:chat`. */
export const heldChatsAtom = Atom.make((get): ReadonlySet<string> =>
  heldChats(get(placedRowsAtom), Option.getOrNull(get.self<ReadonlySet<string>>())),
).pipe(Atom.withLabel("combraton:held-chats"));

/** The work on every server the app knows. */
export const usePlacedRows = () => useAtomValue(placedRowsAtom);

/** The chats that stand under a piece of work. It changes only when one comes or goes. */
export const useHeldChats = () => useAtomValue(heldChatsAtom);

const noRowsAtom = Atom.make((): readonly WorkRow[] => []).pipe(
  Atom.withLabel("combraton:no-work"),
);

/** The work on one server. `null` for a draft that has no server yet. */
export const useWorkRows = (environmentId: EnvironmentId | null) =>
  useAtomValue(environmentId === null ? noRowsAtom : rowsAtom(environmentId));

const drawingWaitsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((chatId: string) =>
    Atom.make((get) => drawingWaits(get(placedRowsAtom), environmentId, chatId)).pipe(
      Atom.withLabel("combraton:drawing-waits"),
    ),
  ),
);

/** Whether something waits on the drawing of this chat. A new chat, with no id yet, has none. */
export const useDrawingWaits = (environmentId: EnvironmentId, chatId = "") =>
  useAtomValue(drawingWaitsAtom(environmentId)(chatId));

const closedChatAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((chatId: string) =>
    Atom.make((get) => isClosedChat(get(placedRowsAtom), environmentId, chatId)).pipe(
      Atom.withLabel("combraton:closed-chat"),
    ),
  ),
);

/** Whether this chat cannot go on, because the person removed the folder it worked in. */
export const useIsClosedChat = (environmentId: EnvironmentId, chatId: string | null) =>
  useAtomValue(closedChatAtom(environmentId)(chatId ?? ""));
