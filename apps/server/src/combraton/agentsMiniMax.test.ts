import {
  miniMaxInstance,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { FetchHttpClient } from "effect/http";

import { agentNow, nameOfInstance, readyAgents, signInFirst } from "./agents.ts";
import { startFakeMiniMax } from "./agentsFakeMiniMax.ts";
import { asMiniMax, checkMiniMax, endOfMiniMax, miniMaxTroubles } from "./agentsMiniMax.ts";

const key = "made-up-minimax-key-9f3c";

const claude = (change: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make("minimax"),
  driver: ProviderDriverKind.make("claudeAgent"),
  displayName: "MiniMax",
  enabled: true,
  installed: true,
  version: "2.1.355",
  status: "ready",
  auth: { status: "authenticated", type: "customEndpoint", label: "Custom API endpoint" },
  checkedAt: "2026-12-24T10:00:00.000Z",
  setup: { canAuthenticate: true, canInstall: true },
  models: [
    { slug: "claude-opus-5-5", name: "Opus", isCustom: false, isDefault: true, capabilities: null },
    { slug: "MiniMax-M4[1m]", name: "MiniMax M4", isCustom: true, capabilities: null },
    { slug: "DeepSeek-Flash", name: "DeepSeek Flash", isCustom: true, capabilities: null },
  ],
  slashCommands: [],
  skills: [],
  ...change,
});

const environmentFor = (address: string, value = key) => [
  { name: "ANTHROPIC_BASE_URL", value: address, sensitive: false },
  { name: "ANTHROPIC_AUTH_TOKEN", value, sensitive: true },
];

const check = (address: string, provider = claude(), value = key) =>
  checkMiniMax(provider, environmentFor(address, value)).pipe(
    Effect.provide(FetchHttpClient.layer),
  );

describe("the ready entry for MiniMax", () => {
  const instance = miniMaxInstance(key, "/data/minimax");
  const valueOf = (name: string) =>
    instance.environment?.find((variable) => variable.name === name)?.value;

  it("has the address and the values of MiniMax's own page about Claude Code", () => {
    expect(instance.driver).toBe("claudeAgent");
    expect(valueOf("ANTHROPIC_BASE_URL")).toBe("https://api.minimax.io/anthropic");
    expect(valueOf("ANTHROPIC_MODEL")).toBe("MiniMax-M4[1m]");
    expect(valueOf("ANTHROPIC_DEFAULT_HAIKU_MODEL")).toBe("MiniMax-M4[1m]");
    expect(valueOf("CLAUDE_CODE_AUTO_MODE_SERVER")).toBe("0");
    expect(instance.config).toMatchObject({
      homePath: "/data/minimax",
      autoCompactWindow: "524288",
    });
  });

  it("leaves no way to a Claude account, also not one of the server's own variables", () => {
    for (const name of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_VERTEX"]) {
      expect(valueOf(name)).toBe("");
    }
  });

  it("holds the key once, as a sensitive value", () => {
    expect(instance.environment?.filter(({ value }) => value === key)).toEqual([
      { name: "ANTHROPIC_AUTH_TOKEN", value: key, sensitive: true },
    ]);
    expect(JSON.stringify(instance).split(key)).toHaveLength(2);
  });
});

describe("what the settings say about MiniMax", () => {
  it.live("shows only MiniMax's models and no sign-in with Claude", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      const seen = yield* check(fake.address);
      expect(seen.models.map(({ slug, isDefault }) => [slug, isDefault])).toEqual([
        ["MiniMax-M4[1m]", true],
        ["DeepSeek-Flash", undefined],
      ]);
      expect(seen.setup).toEqual({ canAuthenticate: false, canInstall: true });
      expect(seen).toMatchObject({ status: "ready", auth: { status: "authenticated" } });
      expect(seen.message).toBeUndefined();
      expect(fake.requests.map(({ path }) => path)).toEqual([
        "/anthropic/v1/models",
        "/backend/account/token_plan/remains_percent",
      ]);
    }),
  );

  it("offers no Claude model before the key was checked", () => {
    expect(asMiniMax(claude()).models.map(({ slug }) => slug)).not.toContain("claude-opus-5-5");
  });

  it.live("says it when the key is wrong", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      fake.mode = "wrongKey";
      const seen = yield* check(fake.address);
      expect(seen).toMatchObject({
        status: "error",
        auth: { status: "unauthenticated" },
        message: miniMaxTroubles.wrongKey,
      });
      expect(JSON.stringify(seen)).not.toContain(key);
    }),
  );

  it.live("asks for the key without a request when there is none", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      expect((yield* check(fake.address, claude(), "")).message).toBe(miniMaxTroubles.wrongKey);
      expect(fake.requests).toEqual([]);
    }),
  );

  it.live("says it when the quota is used up", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      fake.mode = "noQuota";
      const seen = yield* check(fake.address);
      expect(seen).toMatchObject({ status: "warning", message: miniMaxTroubles.noQuota });
      expect(readyAgents([seen])).toEqual([]);
    }),
  );

  it.live("says it when nothing answers", () =>
    Effect.gen(function* () {
      const seen = yield* check("http://127.0.0.1:9/anthropic");
      expect(seen).toMatchObject({ status: "error", message: miniMaxTroubles.noNetwork });
      expect(readyAgents([seen])).toEqual([]);
    }),
  );

  it.live("leaves every other Claude alone and asks nothing for it", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      const main = claude({ instanceId: ProviderInstanceId.make("claudeAgent") });
      expect(yield* check(fake.address, main)).toBe(main);
      expect(fake.requests).toEqual([]);
    }),
  );
});

describe("how a step ends that MiniMax could not do", () => {
  // The left texts are what Claude Code 2.1.355 said when a server gave MiniMax's answers.
  it.each([
    ["Failed to authenticate. API Error: 401 API key missing or invalid.", "signedOut", "wrongKey"],
    [
      "API Error: Request rejected (429) · usage limit exceeded, 5-hour usage limit reached (2056)",
      "limitReached",
      "noQuota",
    ],
    ["API Error: 402 insufficient balance (1008)", "limitReached", "noQuota"],
    [
      "API Error: Connection refused — a firewall or proxy may be blocking it (ECONNREFUSED)",
      "agentFailed",
      "noNetwork",
    ],
    ["API Error: 529 overloaded_error", "agentFailed", "theirFault"],
  ] as const)("%s", (said, why, trouble) => {
    const failure = { class: "provider_error", message: said } as const;
    expect(endOfMiniMax("minimax", failure)).toEqual({ why, message: miniMaxTroubles[trouble] });
    expect(endOfMiniMax("claudeAgent", failure)).toBeUndefined();
  });

  it("says the same when the app itself saw the limit", () => {
    const failure = { class: "usage_limit", message: "Limit reached" } as const;
    expect(endOfMiniMax("minimax", failure)).toEqual({
      why: "limitReached",
      message: miniMaxTroubles.noQuota,
    });
  });

  it("leaves every other end alone", () => {
    const failure = { class: "provider_error", message: "The file does not exist." } as const;
    expect(endOfMiniMax("minimax", failure)).toBeUndefined();
  });
});

describe("the agents that can work now", () => {
  const as = (instanceId: string, change: Partial<ServerProvider> = {}) =>
    claude({ instanceId: ProviderInstanceId.make(instanceId), ...change });

  it("are found by their set-up agent, so a second Claude never takes a step of MiniMax", () => {
    const providers = [as("claudeAgent"), as("claude_work"), as("codex"), as("antigravity")];
    expect(readyAgents(providers)).toEqual(["claude", "codex", "gemini"]);
    expect(agentNow("minimax", providers)).toEqual({
      why: "agentFailed",
      message: "MiniMax is not set up in the settings.",
    });
    expect(agentNow("gemini", providers)).toMatchObject({ instanceId: "antigravity" });
  });

  it("leave out one that is switched off, signed out, missing or broken", () => {
    expect(
      readyAgents([
        as("claudeAgent", { enabled: false }),
        as("codex", { auth: { status: "unauthenticated" } }),
        as("minimax", { installed: false }),
        as("antigravity", { status: "error" }),
      ]),
    ).toEqual([]);
  });

  it("have one name, and MiniMax is asked for its key and not for a login", () => {
    expect(nameOfInstance("antigravity")).toBe("Gemini");
    expect(nameOfInstance("someone")).toBe("The agent");
    expect(signInFirst("codex")).toBe("Codex is signed out. Sign in, then continue.");
    expect(signInFirst("minimax")).toBe(miniMaxTroubles.wrongKey);
  });
});
