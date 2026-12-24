// What the app knows about MiniMax beyond an ordinary Claude: whether the key works, whether there
// is quota left, and which models it has.
import {
  instanceOfAgent,
  type OrchestrationV2ProviderFailure,
  type ResolvedProviderInstanceEnvironment,
  type ServerProvider,
} from "@combraton-base/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

/** What a person reads when MiniMax cannot work: what is wrong, and what to do next. */
export const miniMaxTroubles = {
  wrongKey:
    "MiniMax did not accept the key. Enter it again in Settings, Providers, MiniMax, then continue.",
  noQuota:
    "Your MiniMax quota is used up. Wait until it is reset or add credits at MiniMax, then continue.",
  noNetwork: "MiniMax cannot be reached. Check your internet connection, then try again.",
  theirFault: "MiniMax has a problem at the moment. Try again in a few minutes.",
} as const;

/** One of the reasons why MiniMax cannot work. */
export type MiniMaxTrouble = keyof typeof miniMaxTroubles;

// The numbers are MiniMax's own: platform.minimax.io/docs/api-reference/errorcode, 24 December 2026.
const signs: readonly (readonly [MiniMaxTrouble, RegExp])[] = [
  [
    "noQuota",
    /API Error: 402|\((1008|2053|2056|2062|2067)\)|insufficient (balance|credit)|usage limit/i,
  ],
  ["wrongKey", /API Error: 401|\((1004|1016|2049)\)|authenticat|invalid api key/i],
  ["noNetwork", /connection (refused|error|closed)|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|timed out/i],
  ["theirFault", /API Error: 5\d\d|overloaded/i],
];

/** What is wrong, read from the error text of a step that MiniMax did. */
export const miniMaxTroubleOf = (errorText: string): MiniMaxTrouble | undefined =>
  signs.find(([, sign]) => sign.test(errorText))?.[0];

const readModels = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ data: Schema.Array(Schema.Struct({ id: Schema.String })) }),
  ),
);
/** 2 means used up. The week counts for every model, the 5 hours only for some. */
const Quota = Schema.Struct({
  model_remains: Schema.Array(Schema.Struct({ current_weekly_status: Schema.Number })),
});

const waitAtMost = Effect.timeout("10 seconds");

// Both requests are free: no model works for them.
const checkKey = Effect.fnUntraced(function* (address: string, key: string) {
  const client = yield* HttpClient.HttpClient;
  const response = yield* client.execute(
    HttpClientRequest.get(`${address}/v1/models`).pipe(
      HttpClientRequest.setHeader("x-api-key", key),
    ),
  );
  if (response.status === 401 || response.status === 403) return "wrongKey" as const;
  if (response.status !== 200) return "theirFault" as const;
  const text = yield* response.text;
  if (Option.isSome(readModels(text))) return undefined;
  return miniMaxTroubleOf(text) ?? ("theirFault" as const);
}, waitAtMost);

const checkQuota = Effect.fnUntraced(
  function* (address: string, key: string) {
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.execute(
      HttpClientRequest.get(
        new URL("/backend/account/token_plan/remains_percent", address).href,
      ).pipe(HttpClientRequest.bearerToken(key)),
    );
    const { model_remains: quotas } = yield* HttpClientResponse.schemaBodyJson(Quota)(response);
    const usedUp = quotas.length > 0 && quotas.every((quota) => quota.current_weekly_status === 2);
    return usedUp ? ("noQuota" as const) : undefined;
  },
  waitAtMost,
  // A key that is paid by use has no quota to ask for.
  Effect.orElseSucceed(() => undefined),
);

const findTrouble = Effect.fnUntraced(function* (address: string, key: string) {
  if (key === "") return "wrongKey" as const;
  return (yield* checkKey(address, key)) ?? (yield* checkQuota(address, key));
});

const stateAfter = (trouble: MiniMaxTrouble | undefined): Partial<ServerProvider> => {
  const label = { type: "apiKey", label: "MiniMax key" };
  if (trouble === undefined) return { auth: { status: "authenticated", ...label } };
  const message = miniMaxTroubles[trouble];
  if (trouble === "wrongKey") {
    return { status: "error", auth: { status: "unauthenticated", ...label }, message };
  }
  // With credits MiniMax goes on after the quota, so this one does not switch it off.
  if (trouble === "noQuota") {
    return { status: "warning", auth: { status: "authenticated", ...label }, message };
  }
  return { status: "error", auth: { status: "unknown", ...label }, message };
};

/**
 * MiniMax with only its own models, the first as the usual one, and no sign-in with a Claude
 * account. Every other agent stays as it is.
 */
export const asMiniMax = (provider: ServerProvider): ServerProvider => {
  if (provider.instanceId !== instanceOfAgent.minimax) return provider;
  const { usageLimits: _limitsOfClaude, modelsIncomplete: _incomplete, ...rest } = provider;
  return {
    ...rest,
    setup: { canInstall: provider.setup?.canInstall ?? false, canAuthenticate: false },
    models: provider.models
      .filter(({ isCustom }) => isCustom)
      .map((model, index) => (index === 0 ? { ...model, isDefault: true } : model)),
  };
};

/** `asMiniMax`, and whether its key works and has quota left. It asks nothing for other agents. */
export const checkMiniMax = Effect.fn("combraton.checkMiniMax")(function* (
  provider: ServerProvider,
  environment: ResolvedProviderInstanceEnvironment,
) {
  if (provider.instanceId !== instanceOfAgent.minimax) return provider;
  const found = asMiniMax(provider);
  // Without a Claude Code that runs, the app already says what to do.
  if (!provider.enabled || !provider.installed || provider.status === "error") return found;
  const valueOf = (name: string) =>
    environment.find((variable) => variable.name === name)?.value.trim() ?? "";
  const trouble = yield* findTrouble(
    valueOf("ANTHROPIC_BASE_URL"),
    valueOf("ANTHROPIC_AUTH_TOKEN"),
  ).pipe(Effect.orElseSucceed(() => "noNetwork" as const));
  return { ...found, status: "ready" as const, ...stateAfter(trouble) };
});

const endings = {
  wrongKey: "signedOut",
  noQuota: "limitReached",
  noNetwork: "agentFailed",
  theirFault: "agentFailed",
} as const satisfies Record<MiniMaxTrouble, string>;

/** How a step ends that MiniMax could not do. Nothing when the reason is none of MiniMax's own. */
export function endOfMiniMax(
  instanceId: string,
  failure: Pick<OrchestrationV2ProviderFailure, "class" | "message">,
) {
  if (instanceId !== instanceOfAgent.minimax) return undefined;
  const trouble = failure.class === "usage_limit" ? "noQuota" : miniMaxTroubleOf(failure.message);
  return trouble && { why: endings[trouble], message: miniMaxTroubles[trouble] };
}
