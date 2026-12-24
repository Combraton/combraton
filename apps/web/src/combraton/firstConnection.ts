import type { EnvironmentConnectionPhase } from "@combraton-base/client-runtime/connection";
import { Atom, type AtomRegistry } from "effect/reactivity";

const opening = new Set<EnvironmentConnectionPhase | undefined>([
  undefined,
  "available",
  "connecting",
]);

/**
 * Waits while a page that was just opened connects for the first time, so that a screen does not ask
 * too early and then say that the connection is lost. It also ends when there is no connection, and
 * when `noServer` says that there can be none, because this browser does not know the server.
 */
export function firstConnection(
  registry: AtomRegistry.AtomRegistry,
  phase: Atom.Atom<EnvironmentConnectionPhase | undefined>,
  noServer: Atom.Atom<boolean>,
): Promise<void> {
  const isOpening = Atom.make((get) => !get(noServer) && opening.has(get(phase)));
  return new Promise((resolve) => {
    const stop = registry.subscribe(isOpening, (still) => {
      if (still) return;
      stop();
      resolve();
    });
    if (registry.get(isOpening)) return;
    stop();
    resolve();
  });
}
