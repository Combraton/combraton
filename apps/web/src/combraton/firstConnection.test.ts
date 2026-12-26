import type { EnvironmentConnectionPhase } from "@combraton-base/client-runtime/connection";
import { Atom, AtomRegistry } from "effect/reactivity";
import { describe, expect, it } from "vite-plus/test";

import { firstConnection } from "./firstConnection";

function phases(first: EnvironmentConnectionPhase | undefined) {
  const phase = Atom.make(first);
  const noServer = Atom.make(false);
  const registry = AtomRegistry.make();
  let isOver = false;
  const waiting = firstConnection(registry, phase, noServer).then(() => {
    isOver = true;
  });
  return {
    waiting,
    isOver: () => Promise.resolve().then(() => isOver),
    hasNoServer: () => registry.set(noServer, true),
    next: (value: EnvironmentConnectionPhase) => registry.set(phase, value),
  };
}

describe("the first connection of a page", () => {
  it("is waited for while the page is being opened", async () => {
    const page = phases(undefined);
    page.next("available");
    page.next("connecting");
    expect(await page.isOver()).toBe(false);
    page.next("connected");
    await page.waiting;
  });

  it("is not waited for when this browser does not know the server", async () => {
    const page = phases(undefined);
    expect(await page.isOver()).toBe(false);
    page.hasNoServer();
    await page.waiting;
  });

  it("is not waited for when there is one, or when it cannot be had", async () => {
    for (const phase of ["connected", "offline", "error", "reconnecting"] as const) {
      await phases(phase).waiting;
    }
    const page = phases("connecting");
    page.next("error");
    await page.waiting;
  });
});
