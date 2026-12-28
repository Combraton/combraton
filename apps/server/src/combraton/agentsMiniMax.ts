// What the app knows about MiniMax beyond an ordinary Claude: whether the key works, whether there
// is quota left, and which models it has.
import {
  instanceOfAgent,
  isMiniMaxInstance,
  type OrchestrationV2ProviderFailure,
  type ResolvedProviderInstanceEnvironment,
  type ServerProvider,
  type ServerProviderAuth,
  type ServerProviderModel,
} from "@combraton-base/contracts";
import { makeProviderFailure } from "@combraton-base/provider-core/server/failure";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

/** What a person reads when MiniMax cannot work: what is wrong, and what to do next. */
export const miniMaxTroubles = {
  wrongKey:
    "MiniMax did not accept the key. Enter it again in Settings, Providers, MiniMax, then continue.",
  noQuota:
    "Your MiniMax quota is used up. Wait until it is reset or add credits at MiniMax, then continue.",
  noNetwork: "MiniMax cannot be reached. Check your internet connection, then try again.",
  busy: "MiniMax is busy. Try again in a few minutes.",
  theirFault: "MiniMax has a problem at the moment. Try again in a few minutes.",
} as const;

/** One of the reasons why MiniMax cannot work. */
export type MiniMaxTrouble = keyof typeof miniMaxTroubles;

// MiniMax's own numbers: platform.minimax.io/docs/api-reference/errorcode, 24 December 2026.
const numbers: Readonly<Partial<Record<MiniMaxTrouble, readonly string[]>>> = {
  wrongKey: ["1004", "1016", "2049"],
  noQuota: ["1008", "2053", "2056", "2067"],
  busy: ["1002", "1039", "1041", "1045", "2045", "2046", "2047", "2062", "2064"],
};

// How Claude Code words what an address answered to it.
const signs: readonly (readonly [MiniMaxTrouble, RegExp])[] = [
  ["noQuota", /API Error: 402|insufficient (balance|credit)|usage limit/i],
  ["wrongKey", /API Error: 40[13]|authenticat|invalid api key/i],
  ["busy", /\(429\)|API Error: (429|529)|rate limit|overloaded/i],
  ["noNetwork", /connection (refused|error|closed)|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|timed out/i],
  ["theirFault", /API Error: 5\d\d/i],
];

// Another program can have such a number too, so one of MiniMax's words must stand before it.
const besideItsWords =
  /(?:(?:usage|rate|token) limit|balance|credit|api key|login|quota|token plan)[^()]{0,80}\((\d{4})\)/i;

const isRefusal = (text: string) => /^(API Error|Failed to authenticate)/.test(text.trim());

/** Nothing for a text that is not surely MiniMax's, such as one about a command or an MCP server. */
const miniMaxTroubleOf = (errorText: string): MiniMaxTrouble | undefined => {
  const inBrackets = isRefusal(errorText) ? /\((\d{4})\)/ : besideItsWords;
  const found = inBrackets.exec(errorText) ?? /"status_code": ?(\d{4})/.exec(errorText);
  const number = found?.[1] ?? "";
  const known = signs.find(([trouble]) => numbers[trouble]?.includes(number));
  if (known) return known[0];
  if (!isRefusal(errorText)) return undefined;
  return signs.find(([, sign]) => sign.test(errorText))?.[0];
};

const readModels = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ data: Schema.Array(Schema.Struct({ id: Schema.String })) }),
  ),
);
/**
 * 2 means used up. MiniMax has a quota for 5 hours and one for the week, and refuses every text model
 * when one of them is used up. "general" is for text; others, such as "video", say nothing about it.
 */
const Quota = Schema.Struct({
  model_remains: Schema.Array(
    // Only "general" and 2 count. An entry with anything else must not hide what the others say.
    Schema.NullOr(
      Schema.Struct({
        model_name: Schema.optionalKey(Schema.Unknown),
        current_interval_status: Schema.optionalKey(Schema.Unknown),
        current_weekly_status: Schema.optionalKey(Schema.Unknown),
      }),
    ),
  ),
});

// Both requests are free: no model works for them. No redirect is followed, so that the key
// goes to MiniMax only.
const ask = Effect.fnUntraced(
  function* (address: string, path: string, key: string) {
    const client = yield* HttpClient.HttpClient;
    const request = HttpClientRequest.get(new URL(path, address).href);
    return yield* client.execute(HttpClientRequest.bearerToken(request, key));
  },
  Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
);

const waitAtMost = Effect.timeout("10 seconds");

// platform.minimax.io/docs/api-reference/models/openai/list-models, 24 December 2026.
const checkKey = Effect.fnUntraced(function* (address: string, key: string) {
  const response = yield* ask(address, "/v1/models", key);
  if (response.status === 401 || response.status === 403) return "wrongKey" as const;
  if (response.status === 429) return "busy" as const;
  if (response.status !== 200) return "theirFault" as const;
  const text = yield* response.text;
  if (Option.isSome(readModels(text))) return undefined;
  return miniMaxTroubleOf(text) ?? ("theirFault" as const);
}, waitAtMost);

const checkQuota = Effect.fnUntraced(
  function* (address: string, key: string) {
    const response = yield* ask(address, "/backend/account/token_plan/remains_percent", key);
    const { model_remains: quotas } = yield* HttpClientResponse.schemaBodyJson(Quota)(response);
    const forText = quotas.find((one) => one?.model_name === "general");
    const usedUp = [forText?.current_interval_status, forText?.current_weekly_status].includes(2);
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

const loginAfter = (trouble: MiniMaxTrouble | undefined): ServerProviderAuth["status"] => {
  if (trouble === "wrongKey") return "unauthenticated";
  return trouble === undefined || trouble === "noQuota" ? "authenticated" : "unknown";
};

const valueIn = (environment: ResolvedProviderInstanceEnvironment, name: string) =>
  environment.find((variable) => variable.name === name)?.value.trim() ?? "";

const labels = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra High", max: "Max" };

// Without a choice the app sends no level, and Claude Code takes one by itself: 2.1.355 sent "high" to
// M4, where MiniMax alone would take "max". So none of them is called the usual one.
const withEfforts = (
  efforts: readonly (keyof typeof labels)[],
): ServerProviderModel["capabilities"] => ({
  optionDescriptors: [
    {
      id: "effort",
      label: "Reasoning",
      type: "select",
      options: [
        { id: "default", label: "Default", isDefault: true },
        ...efforts.map((id) => ({ id, label: labels[id] })),
      ],
    },
  ],
});

// platform.minimax.io/docs/api-reference/text-anthropic-api names these three and says that M3 has no
// levels. api-docs.deepseek.com/guides/thinking_mode has those of DeepSeek. Both on 29 December 2026.
const levelsOf = [
  {
    names: /^MiniMax-(?:M4|M4-Highspeed|M3\.1-Flash)(?:\[1m\])?$/i,
    capabilities: withEfforts(["low", "medium", "high", "xhigh", "max"]),
  },
  { names: /^DeepSeek-Flash$/i, capabilities: withEfforts(["low", "high", "max"]) },
];

// Added here and not when MiniMax is set up, so that it is there for who did that long ago.
const withLevels = (model: ServerProviderModel): ServerProviderModel => {
  const isKnown = (model.capabilities?.optionDescriptors ?? []).length > 0;
  const levels = levelsOf.find(({ names }) => names.test(model.slug));
  return levels && !isKnown ? { ...model, capabilities: levels.capabilities } : model;
};

/**
 * MiniMax with only its own models, the first as the usual one, and no sign-in with a Claude
 * account. Every other agent stays as it is.
 */
export const asMiniMax = (
  provider: ServerProvider,
  environment: ResolvedProviderInstanceEnvironment,
): ServerProvider => {
  if (!isMiniMaxInstance(provider.instanceId, { driver: provider.driver, environment })) {
    return provider;
  }
  const { usageLimits: _limitsOfClaude, modelsIncomplete: _incomplete, ...rest } = provider;
  const endpoint = new URL(valueIn(environment, "ANTHROPIC_BASE_URL")).origin;
  return {
    ...rest,
    // By the endpoint everybody else knows that this is MiniMax.
    auth: { status: provider.auth.status, type: "apiKey", label: "MiniMax key", endpoint },
    setup: { canInstall: provider.setup?.canInstall ?? false, canAuthenticate: false },
    models: provider.models
      .filter(({ isCustom }) => isCustom)
      .map(withLevels)
      .map((model, index) => (index === 0 ? { ...model, isDefault: true } : model)),
  };
};

/** `asMiniMax`, and whether its key works and has quota left. It asks nothing for other agents. */
export const checkMiniMax = Effect.fn("combraton.checkMiniMax")(function* (
  provider: ServerProvider,
  environment: ResolvedProviderInstanceEnvironment,
) {
  const found = asMiniMax(provider, environment);
  // Without a Claude Code that runs, the app already says what to do.
  const runs = provider.enabled && provider.installed && provider.status !== "error";
  if (found === provider || !runs) return found;
  const trouble = yield* findTrouble(
    valueIn(environment, "ANTHROPIC_BASE_URL"),
    valueIn(environment, "ANTHROPIC_AUTH_TOKEN"),
  ).pipe(Effect.orElseSucceed(() => "noNetwork" as const));
  return {
    ...found,
    status: trouble ? "error" : "ready",
    auth: { ...found.auth, status: loginAfter(trouble) },
    ...(trouble && { message: miniMaxTroubles[trouble] }),
  } satisfies ServerProvider;
});

const endings = {
  wrongKey: "signedOut",
  noQuota: "limitReached",
  busy: "limitReached",
  noNetwork: "agentFailed",
  theirFault: "agentFailed",
} as const satisfies Record<MiniMaxTrouble, string>;

const longestWords = 300;

// Words from outside: without what looks like a secret, on one line, and with no early end of the
// quote. The cut may go through the middle of an emoji, which would leave half a character.
const quoted = (words: string) => {
  const line = makeProviderFailure({ message: words })
    .message.replace(/\s+/g, " ")
    .replaceAll(/["“”]/g, "'");
  if (line.length <= longestWords) return line;
  return `${line.slice(0, longestWords - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
};

// Only a refusal has words of MiniMax. The other sentences are Claude Code's, about Claude.
const inItsWords = (text: string) => {
  const refused = /API Error: (?:Request rejected \(429\) · |4\d\d )([^{]+)$/.exec(text.trim());
  return refused?.[1] ? ` MiniMax says: “${quoted(refused[1])}”` : "";
};

/**
 * How a step ends that MiniMax could not do. Nothing when the reason is none of MiniMax's own.
 * What MiniMax itself answered is the last text in the chat, when the code says that it refused: the
 * app puts a sentence about Claude in the place of it.
 */
export function endOfMiniMax(
  instanceId: string,
  failure: Pick<OrchestrationV2ProviderFailure, "class" | "message" | "code">,
  lastText: string,
) {
  if (instanceId !== instanceOfAgent.minimax) return undefined;
  const refused = failure.code?.startsWith("api_error") && isRefusal(lastText);
  const text = refused ? lastText : failure.message;
  const trouble = miniMaxTroubleOf(text) ?? (failure.class === "usage_limit" ? "busy" : undefined);
  if (trouble === undefined) return undefined;
  return { why: endings[trouble], message: `${miniMaxTroubles[trouble]}${inItsWords(text)}` };
}
