import type { EnvironmentConnectionPhase } from "@combraton-base/client-runtime/connection";
import type { Atom, AtomRegistry } from "effect/reactivity";

type Phase = EnvironmentConnectionPhase | undefined;

const isOpening = (phase: Phase) =>
  phase === undefined || phase === "available" || phase === "connecting";

/**
 * Waits while a page that was just opened connects for the first time, so that a screen does not ask
 * too early and then say that the connection is lost. It also ends when there is no connection.
 */
export function firstConnection(
  registry: AtomRegistry.AtomRegistry,
  phaseAtom: Atom.Atom<Phase>,
): Promise<void> {
  return new Promise((resolve) => {
    const stop = registry.subscribe(phaseAtom, (phase) => {
      if (isOpening(phase)) return;
      stop();
      resolve();
    });
    if (isOpening(registry.get(phaseAtom))) return;
    stop();
    resolve();
  });
}
