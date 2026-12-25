// For tests: a chat that the app has from its server already.
import type { OrchestrationV2ProjectedTurnItem, ScopedThreadRef } from "@combraton-base/contracts";
import { RegistryProvider, useAtomMount } from "@effect/atom-react";
import type { Atom } from "effect/reactivity";
import type { ReactNode } from "react";

import { environmentThreadDetails } from "../state/threads";
import { makeThreadProjectionFixture } from "../test-fixtures";

// Keeps what the server said while the code of the timeline is still on its way.
function Keep({ atom, children }: { readonly atom: Atom.Atom<unknown>; children?: ReactNode }) {
  useAtomMount(atom);
  return children;
}

/** Gives the chat `threadRef` these lines, for all that stands in it. */
export function KnownChat({
  threadRef,
  items,
  more = false,
  children,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly items: readonly OrchestrationV2ProjectedTurnItem[];
  /** The server has older lines that are not loaded. */
  readonly more?: boolean;
  readonly children: ReactNode;
}) {
  const projection = { ...makeThreadProjectionFixture(), visibleTurnItems: [...items] };
  const thread = environmentThreadDetails.threadAtom(threadRef);
  const history = environmentThreadDetails.historyAtom(threadRef);
  const known = [
    [thread, { projection }],
    [history, { hasMoreHistory: more, loading: false, error: null }],
  ] as const;
  return (
    <RegistryProvider initialValues={known}>
      <Keep atom={thread}>
        <Keep atom={history}>{children}</Keep>
      </Keep>
    </RegistryProvider>
  );
}
