import type { ServerProvider } from "@combraton-base/contracts";
import { ProviderDriverKind, ProviderInstanceId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import {
  agentNow,
  checkReady,
  nameOfInstance,
  isModelOfAnother,
  modelsOf,
  offersModel,
  readyAgents,
  signInFirst,
} from "./agents.ts";
import { miniMaxTroubles } from "./agentsMiniMax.ts";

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
  message: "Claude Code has not been checked in this session yet.",
};

type Look = Effect.Effect<readonly ServerProvider[]>;

/** An app that knows these agents now, and finds that when it looks for one. */
const inApp = (known: readonly ServerProvider[], look: (instanceId: string) => Look) =>
  Effect.provide(
    Layer.effect(
      ProviderRegistry.ProviderRegistry,
      Effect.map(ProviderRegistry.ProviderRegistry, (empty) =>
        ProviderRegistry.ProviderRegistry.of({
          ...empty,
          getProviders: Effect.succeed(known),
          refreshInstance: look,
        }),
      ),
    ).pipe(Layer.provide(ProviderRegistry.layerEmpty)),
  );

/** Asks for Claude in an app that knows this now, and finds that when it looks. */
const ask = (known: ServerProvider | null, look: Look, looked: string[] = []) =>
  checkReady("claude").pipe(
    inApp(known === null ? [] : [known], (instanceId) => {
      looked.push(instanceId);
      return look;
    }),
  );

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
        "The app is still looking for Claude Code on this computer. Try again in a moment.",
      );
    }),
  );

  it.effect("that is really missing or signed out is still refused", () =>
    Effect.gen(function* () {
      const missing = yield* Effect.flip(ask(notLookedYet, Effect.succeed([notLookedYet])));
      expect(missing.message).toBe("Claude Code is not installed on this computer.");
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
      expect(off.message).toBe("Claude Code is switched off in the settings.");
      expect(looked).toEqual([]);
    }),
  );
});

describe("a model", () => {
  it.effect(
    "is offered while it is in the list of its agent, or the list is not known or not whole",
    () =>
      Effect.gen(function* () {
        const listed = (...slugs: readonly string[]): ServerProvider => ({
          ...ready,
          models: slugs.map((slug) => ({ slug, name: slug, isCustom: false, capabilities: null })),
        });
        const offers = (known: readonly ServerProvider[]) =>
          offersModel("claude", "claude-haiku-5-5").pipe(inApp(known, () => Effect.succeed(known)));
        expect(yield* offers([listed("claude-opus-5-6", "claude-haiku-5-5")])).toBe(true);
        expect(yield* offers([listed("claude-opus-5-6")])).toBe(false);
        expect(yield* offers([{ ...listed("claude-opus-5-6"), modelsIncomplete: true }])).toBe(
          true,
        );
        expect(yield* offers([ready])).toBe(true);
        expect(yield* offers([])).toBe(true);
      }),
  );

  it.effect("is told to who draws, the person's own ones first", () =>
    Effect.gen(function* () {
      const model = (slug: string, name: string, isCustom: boolean) => ({
        slug,
        name,
        isCustom,
        capabilities: null,
      });
      const models = [
        model("claude-haiku-5-5", "Haiku 5.5", false),
        model("ep-2026-x7", "DeepSeek Fast", true),
        model("claude-opus-4-5@20251101", "claude-opus-4-5@20251101", true),
      ];
      const told = (agent: "claude" | "codex", change: Partial<ServerProvider> = {}) => {
        const known = [{ ...ready, models, ...change }];
        return modelsOf(agent).pipe(inApp(known, () => Effect.succeed(known)));
      };
      expect(yield* told("claude")).toEqual({
        models: [
          { model: "ep-2026-x7", name: "DeepSeek Fast" },
          { model: "claude-opus-4-5@20251101", name: null },
          { model: "claude-haiku-5-5", name: "Haiku 5.5" },
        ],
        isWhole: true,
      });
      expect((yield* told("claude", { modelsIncomplete: true })).isWhole).toBe(false);
      expect(yield* told("codex")).toEqual({ models: [], isWhole: false });
    }),
  );

  it.effect("is mixed up when only another agent has it, by its name or a short one", () =>
    Effect.gen(function* () {
      const has = (instanceId: string, slug: string, ...aliases: string[]): ServerProvider => ({
        ...ready,
        instanceId: ProviderInstanceId.make(instanceId),
        models: [{ slug, name: slug, isCustom: false, capabilities: null, aliases }],
      });
      const codex = has("codex", "gpt-6-luna", "luna");
      const usual = has("claudeAgent", "claude-haiku-5-5", "haiku");
      const isMixedUp = (model: string, claude: ServerProvider | null = usual) => {
        const known = claude === null ? [codex] : [claude, codex];
        return isModelOfAnother("claude", model).pipe(inApp(known, () => Effect.succeed(known)));
      };
      expect(yield* isMixedUp("gpt-6-luna")).toBe(true);
      expect(yield* isMixedUp("luna")).toBe(true);
      expect(yield* isMixedUp("haiku")).toBe(false);
      // Nobody has it in a list. It can be newer than the list, so the agent may try.
      expect(yield* isMixedUp("claude-haiku-9")).toBe(false);
      expect(yield* isMixedUp("gpt-6-luna", has("claudeAgent", "gpt-6-luna"))).toBe(false);
      // Nobody can say so without the whole list of the agent itself, and it may only need a login.
      expect(yield* isMixedUp("gpt-6-luna", { ...usual, models: [] })).toBe(false);
      expect(yield* isMixedUp("gpt-6-luna", { ...usual, modelsIncomplete: true })).toBe(false);
      expect(yield* isMixedUp("gpt-6-luna", { ...usual, enabled: false })).toBe(false);
      expect(yield* isMixedUp("gpt-6-luna", null)).toBe(false);
    }),
  );

  it.effect("is mixed up too when the list has only its long version", () =>
    Effect.gen(function* () {
      const has = (instanceId: string, slug: string): ServerProvider => ({
        ...ready,
        instanceId: ProviderInstanceId.make(instanceId),
        auth: { status: "authenticated", endpoint: "https://api.minimax.io/anthropic" },
        models: [{ slug, name: slug, isCustom: false, capabilities: null }],
      });
      const known = [has("claudeAgent", "claude-haiku-5-5"), has("minimax", "MiniMax-M4[1m]")];
      const isMixedUp = (agent: "claude" | "minimax") =>
        isModelOfAnother(agent, "MiniMax-M4").pipe(inApp(known, () => Effect.succeed(known)));
      expect(yield* isMixedUp("claude")).toBe(true);
      expect(yield* isMixedUp("minimax")).toBe(false);
    }),
  );
});

describe("the agents that can work now", () => {
  const as = (instanceId: string, change: Partial<ServerProvider> = {}): ServerProvider => ({
    ...ready,
    instanceId: ProviderInstanceId.make(instanceId),
    ...change,
  });
  const miniMax = (change: Partial<ServerProvider> = {}) =>
    as("minimax", {
      auth: { status: "authenticated", endpoint: "https://api.minimax.io" },
      ...change,
    });
  /** The ones in an app that knows these, and finds nothing new when it looks. */
  const among = (...known: readonly ServerProvider[]) =>
    readyAgents.pipe(inApp(known, () => Effect.succeed(known)));

  it.effect(
    "are found by their set-up agent, so a second Claude Code does no step of MiniMax",
    () =>
      Effect.gen(function* () {
        const providers = [as("claudeAgent"), as("claude_work"), as("codex"), as("antigravity")];
        expect(yield* among(...providers)).toEqual(["claude", "codex", "gemini"]);
        expect(agentNow("minimax", providers)).toEqual({
          why: "agentFailed",
          message: "MiniMax is not set up in the settings.",
        });
        expect(agentNow("gemini", providers)).toMatchObject({ instanceId: "antigravity" });
      }),
  );

  it.effect("leave out one that is switched off, signed out, missing or broken", () =>
    Effect.gen(function* () {
      const found = yield* among(
        as("claudeAgent", { enabled: false }),
        as("codex", { auth: { status: "unauthenticated" } }),
        miniMax({ installed: false }),
        as("antigravity", { status: "error" }),
      );
      expect(found).toEqual([]);
    }),
  );

  it.effect("count a warning beside a login that works, but not one without", () =>
    Effect.gen(function* () {
      const status = "warning";
      const codex = as("codex", { status, auth: { status: "unknown" } });
      expect(yield* among(as("claudeAgent", { status }), codex)).toEqual(["claude"]);
    }),
  );

  it.effect("are all looked for beside each other right after a start", () =>
    Effect.gen(function* () {
      const found = [as("claudeAgent"), as("codex"), miniMax(), as("antigravity")];
      const known = found.map((one): ServerProvider => ({
        ...one,
        installed: false,
        status: "warning",
        auth: { ...one.auth, status: "unknown" },
      }));
      const list = yield* Effect.forkChild(
        readyAgents.pipe(
          // Codex never answers, and nobody waits longer for the others because of it.
          inApp(known, (instanceId) =>
            instanceId === "codex"
              ? Effect.never
              : Effect.succeed(found).pipe(Effect.delay("20 seconds")),
          ),
        ),
      );
      yield* TestClock.adjust("31 seconds");
      expect(yield* Fiber.join(list)).toEqual(["claude", "minimax", "gemini"]);
    }),
  );

  it("have one name, and MiniMax is asked for its key and not for a login", () => {
    expect(nameOfInstance("antigravity")).toBe("Gemini");
    expect(nameOfInstance("someone")).toBe("The agent");
    expect(signInFirst("codex")).toBe("Codex is signed out. Sign in, then continue.");
    expect(signInFirst("minimax")).toBe(miniMaxTroubles.wrongKey);
  });
});
