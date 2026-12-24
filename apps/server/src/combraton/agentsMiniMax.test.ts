import {
  miniMaxInstance,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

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
  auth: { status: "authenticated", type: "apiKey", endpoint: "https://api.minimax.io" },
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

const environmentOf = (value = key, address = "https://api.minimax.io/anthropic") => [
  { name: "ANTHROPIC_BASE_URL", value: address, sensitive: false },
  { name: "ANTHROPIC_AUTH_TOKEN", value, sensitive: true },
];

/** The network of these tests: the fake server stands where MiniMax is, and nothing else exists. */
const layerNetwork = (fake: string) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.map(
      HttpClient.HttpClient,
      HttpClient.mapRequest((request) =>
        HttpClientRequest.setUrl(
          request,
          request.url.replace(/^https?:\/\/[^/]+/, new URL(fake).origin),
        ),
      ),
    ),
  ).pipe(Layer.provide(FetchHttpClient.layer));

const check = (fake: string, provider = claude(), environment = environmentOf()) =>
  checkMiniMax(provider, environment).pipe(Effect.provide(layerNetwork(fake)));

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
        "/v1/models",
        "/backend/account/token_plan/remains_percent",
      ]);
    }),
  );

  it("offers no Claude model before the key was checked", () => {
    expect(asMiniMax(claude(), environmentOf()).models.map(({ slug }) => slug)).not.toContain(
      "claude-opus-5-5",
    );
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
      expect((yield* check(fake.address, claude(), environmentOf(""))).message).toBe(
        miniMaxTroubles.wrongKey,
      );
      expect(fake.requests).toEqual([]);
    }),
  );

  it.live("says it when the quota is used up", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      fake.mode = "noQuota";
      const seen = yield* check(fake.address);
      expect(seen).toMatchObject({ status: "error", message: miniMaxTroubles.noQuota });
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

  it.live("sends the key nowhere else, also when it is told to", () =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      const stranger = yield* startFakeMiniMax;
      fake.mode = { redirect: stranger.address };
      expect(yield* check(fake.address)).toMatchObject({ status: "error" });
      expect(fake.requests.map((request) => request.sign)).toEqual(["authorization"]);
      expect(stranger.requests).toEqual([]);
    }),
  );
});

describe("an agent of the person that has the name of MiniMax", () => {
  const codex = claude({ driver: ProviderDriverKind.make("codex") });
  const elsewhere = claude({ auth: { status: "authenticated", type: "subscription" } });
  const others = [
    ["the main Claude", claude({ instanceId: ProviderInstanceId.make("claudeAgent") }), undefined],
    ["a second Claude account", elsewhere, "https://api.anthropic.com"],
    ["a Claude with another service", elsewhere, "https://api.minimax.io.stranger.example/v1"],
    ["a Codex", codex, undefined],
  ] as const;

  it.live.each(others)("stays exactly as it is: %s", ([, provider, address]) =>
    Effect.gen(function* () {
      const fake = yield* startFakeMiniMax;
      const environment = environmentOf(key, address);
      const own = address === undefined && provider !== codex ? environment.slice(1) : environment;
      expect(yield* check(fake.address, provider, own)).toBe(provider);
      expect(asMiniMax(provider, own)).toBe(provider);
      expect(fake.requests).toEqual([]);
    }),
  );

  it("does no step of MiniMax", () => {
    for (const provider of [codex, elsewhere]) {
      expect(agentNow("minimax", [provider])).toEqual({
        why: "agentFailed",
        message: "MiniMax is not set up in the settings.",
      });
      expect(readyAgents([provider])).toEqual([]);
    }
  });
});

describe("how a step ends that MiniMax could not do", () => {
  // The left texts are what Claude Code 2.1.355 said when a server gave MiniMax's answers.
  it.each([
    ["Failed to authenticate. API Error: 401 ", "API key missing or invalid.", "wrongKey"],
    [
      "API Error: Request rejected (429) · ",
      "usage limit exceeded, 5-hour usage limit reached (2056)",
      "noQuota",
    ],
    ["API Error: 402 ", "insufficient balance (1008)", "noQuota"],
    ["API Error: Request rejected (429) · ", "rate limit exceeded (1002)", "busy"],
    ["API Error: Request rejected (429) · ", "M Plan rate limit (2062)", "busy"],
  ] as const)("%s%s", (before, words, trouble) => {
    const why = trouble === "wrongKey" ? "signedOut" : "limitReached";
    const message = `${miniMaxTroubles[trouble]} MiniMax says: "${words}"`;
    const sentenceOfTheApp = { class: "provider_error", message: "About Claude." } as const;
    expect(endOfMiniMax("minimax", sentenceOfTheApp, before + words)).toEqual({ why, message });
    const failure = { class: "provider_error", message: before + words } as const;
    expect(endOfMiniMax("minimax", failure, "I made the file.")).toEqual({ why, message });
    expect(endOfMiniMax("claudeAgent", failure, "")).toBeUndefined();
  });

  it.each([
    [
      "API Error: Connection refused — a firewall or proxy may be blocking it (ECONNREFUSED)",
      "agentFailed",
      "noNetwork",
    ],
    ["API Error: 529 overloaded_error", "limitReached", "busy"],
    ["API Error: 500 internal error (1024)", "agentFailed", "theirFault"],
  ] as const)("is told in our words alone when it is no refusal: %s", (said, why, trouble) => {
    const failure = { class: "provider_error", message: said } as const;
    const message = miniMaxTroubles[trouble];
    expect(endOfMiniMax("minimax", failure, said)).toEqual({ why, message });
  });

  it.each([
    ["Request rejected (429) rate limit exceeded (1002)", "busy"],
    ["Claude API rate limit reached. Try again later.", "busy"],
    ["usage limit exceeded, weekly usage limit reached (2056)", "noQuota"],
  ] as const)("speaks of the quota only when MiniMax did: %s", (said, trouble) => {
    expect(endOfMiniMax("minimax", { class: "usage_limit", message: said }, "")).toEqual({
      why: "limitReached",
      message: miniMaxTroubles[trouble],
    });
  });

  it.each([
    "The file does not exist.",
    "MCP server github requires authentication",
    "Command timed out after 120s",
    "fetch failed: connection refused by localhost:5432",
  ])("leaves an end alone that is not MiniMax's: %s", (said) => {
    const failure = { class: "provider_error", message: said } as const;
    expect(endOfMiniMax("minimax", failure, said)).toBeUndefined();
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

  it("count a warning beside a login that works, but not one without", () => {
    const status = "warning";
    expect(readyAgents([as("claudeAgent", { status })])).toEqual(["claude"]);
    expect(readyAgents([as("codex", { status, auth: { status: "unknown" } })])).toEqual([]);
  });

  it("have one name, and MiniMax is asked for its key and not for a login", () => {
    expect(nameOfInstance("antigravity")).toBe("Gemini");
    expect(nameOfInstance("someone")).toBe("The agent");
    expect(signInFirst("codex")).toBe("Codex is signed out. Sign in, then continue.");
    expect(signInFirst("minimax")).toBe(miniMaxTroubles.wrongKey);
  });
});
