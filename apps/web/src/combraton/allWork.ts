// The rows of all work, for the sidebar and the chat header.
import type { EnvironmentId } from "@combraton-base/contracts";
import type { WorkRow } from "@combraton/drawing/views";
import { allWorkStore } from "@combraton/web";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";

import { useConnectedEnvironmentIds } from "../state/environments";
import { callsFor } from "./calls";
import type { PlacedRow } from "./sidebarRows";

// A server that cannot answer gives no rows: the sidebar then looks as it does without us.
const rowsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get): readonly WorkRow[] => {
    const store = allWorkStore(callsFor(environmentId));
    get.addFinalizer(store.subscribe(() => get.setSelf(store.read().state)));
    return store.read().state;
  }).pipe(Atom.withLabel("combraton:all-work")),
);

// Keyed by the ids as JSON, so that the same servers give the same atom.
const placedRowsAtom = Atom.family((environmentIds: string) =>
  Atom.make((get): readonly PlacedRow[] =>
    (JSON.parse(environmentIds) as EnvironmentId[]).flatMap((environmentId) =>
      get(rowsAtom(environmentId)).map((row) => ({ environmentId, row })),
    ),
  ).pipe(Atom.withLabel("combraton:placed-work")),
);

/** The work on every connected server. */
export const usePlacedRows = () =>
  useAtomValue(placedRowsAtom(JSON.stringify(useConnectedEnvironmentIds())));

/** The work on one server. */
export const useWorkRows = (environmentId: EnvironmentId) => useAtomValue(rowsAtom(environmentId));
