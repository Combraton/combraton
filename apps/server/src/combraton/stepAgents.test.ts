import type { ServerProvider } from "@combraton-base/contracts";
import { ProviderDriverKind, ProviderInstanceId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { checkReady } from "./stepAgents.ts";

const ready: ServerProvider = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: "2.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-24T10:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
};
/** What the app says of an agent right after its start, before it has looked for it. */
const notLookedYet: ServerProvider = {
  ...ready,
  installed: false,
  version: null,
  status: "warning",
  auth: { status: "unknown" },
  message: "Claude has not been checked in this session yet.",
};

/** Asks for Claude in an app that knows this now, and finds that when it looks. */
const ask = (
  known: ServerProvider | null,
  look: Effect.Effect<readonly ServerProvider[]>,
  looked: string[] = [],
) =>
  Effect.gen(function* () {
    const empty = yield* ProviderRegistry.ProviderRegistry;
    const registry = ProviderRegistry.ProviderRegistry.of({
      ...empty,
      getProviders: Effect.succeed(known === null ? [] : [known]),
      refreshInstance: (instanceId) => {
        looked.push(instanceId);
        return look;
      },
    });
    return yield* checkReady("claude").pipe(
      Effect.provideService(ProviderRegistry.ProviderRegistry, registry),
    );
  }).pipe(Effect.provide(ProviderRegistry.layerEmpty));

describe("an agent", () => {
  it.effect("that the app has not looked for yet is waited for", () =>
    Effect.gen(function* () {
      for (const known of [notLookedYet, null]) {
        const late = Effect.succeed([ready]).pipe(Effect.delay("8 seconds"));
        const asked = yield* Effect.forkChild(ask(known, late));
        yield* TestClock.adjust("7 seconds");
        expect(asked.pollUnsafe()).toBeUndefined();
        yield* TestClock.adjust("2 seconds");
        expect((yield* Fiber.join(asked)).installed).toBe(true);
      }
    }),
  );

  it.effect("that the app cannot find in time is named in a sentence", () =>
    Effect.gen(function* () {
      const asked = yield* Effect.forkChild(Effect.flip(ask(notLookedYet, Effect.never)));
      yield* TestClock.adjust("31 seconds");
      expect((yield* Fiber.join(asked)).message).toBe(
        "The app is still looking for Claude on this computer. Try again in a moment.",
      );
    }),
  );

  it.effect("that is really missing or signed out is still refused", () =>
    Effect.gen(function* () {
      const missing = yield* Effect.flip(ask(notLookedYet, Effect.succeed([notLookedYet])));
      expect(missing.message).toBe("Claude is not installed on this computer.");
      const out: ServerProvider = { ...ready, auth: { status: "unauthenticated" } };
      expect((yield* Effect.flip(ask(out, Effect.succeed([out])))).why).toBe("signedOut");
      expect((yield* ask(out, Effect.succeed([ready]))).auth.status).toBe("authenticated");
    }),
  );

  it.effect("that is ready or switched off is not looked for again", () =>
    Effect.gen(function* () {
      const looked: string[] = [];
      yield* ask(ready, Effect.never, looked);
      const off = yield* Effect.flip(ask({ ...ready, enabled: false }, Effect.never, looked));
      expect(off.message).toBe("Claude is switched off in the settings.");
      expect(looked).toEqual([]);
    }),
  );
});
