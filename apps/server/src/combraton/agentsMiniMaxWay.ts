// The way from our MiniMax's Claude Code to MiniMax. A project can hold Claude settings with
// variables of its own, and some of those would send the key to somebody else. So the server
// decides all of them when MiniMax starts, in the settings that no project can change.
// Names: code.claude.com/docs/en/env-vars and the program itself (2.1.355), 24 December 2026.
import {
  type ClaudeSettings,
  isMiniMaxInstance,
  ProviderDriverKind,
  type ResolvedProviderInstanceEnvironment,
} from "@combraton-base/contracts";
import * as Effect from "effect/Effect";

import { ClaudeAgentSdkQueryRunner } from "../orchestration-v2/Adapters/ClaudeAdapterSupport.ts";

/** Who gets the requests, and with which login. Always empty: MiniMax is asked with its own key. */
const whoIsAsked = [
  // Another login beside the key.
  "ANTHROPIC_API_KEY",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_PROFILE",
  "ANTHROPIC_CONFIG_DIR",
  "ANTHROPIC_FEDERATION_RULE_ID",
  "ANTHROPIC_IDENTITY_TOKEN_FILE",
  // The switches to another service, and the addresses of those services.
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_MANTLE",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_USE_ANTHROPIC_AWS",
  "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
  "CLAUDE_CODE_USE_GATEWAY",
  "ANTHROPIC_BEDROCK_BASE_URL",
  "ANTHROPIC_BEDROCK_MANTLE_BASE_URL",
  "ANTHROPIC_VERTEX_BASE_URL",
  "ANTHROPIC_FOUNDRY_BASE_URL",
  "ANTHROPIC_FOUNDRY_RESOURCE",
  "ANTHROPIC_AWS_BASE_URL",
  "ANTHROPIC_GOOGLE_CLOUD_BASE_URL",
  // Other addresses of Claude Code's own service.
  "CLAUDE_CODE_API_BASE_URL",
  "CLAUDE_CODE_CUSTOM_OAUTH_URL",
  // A socket on this computer that gets every request in place of the address.
  "ANTHROPIC_UNIX_SOCKET",
  // Lines added to every request, such as another `Host` or `Authorization`.
  "ANTHROPIC_CUSTOM_HEADERS",
] as const;

/** How this computer reaches the network. A person may need a proxy, so the server's own counts. */
const howItIsReached = [
  // A proxy sees every address, and with a certificate of its own also the key.
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
  "CLAUDE_CODE_PROXY_RESOLVES_HOSTS",
  "NODE_USE_ENV_PROXY",
  // Which certificates are believed: a wrong one lets a stranger answer in MiniMax's name.
  "NODE_EXTRA_CA_CERTS",
  "NODE_TLS_REJECT_UNAUTHORIZED",
  "NODE_USE_SYSTEM_CA",
  "CLAUDE_CODE_CERT_STORE",
  "CLAUDE_CODE_CLIENT_CERT",
  "CLAUDE_CODE_CLIENT_KEY",
  // Reports about the work, which can hold what was asked and answered.
  "CLAUDE_CODE_ENABLE_TELEMETRY",
  "ENABLE_BETA_TRACING_DETAILED",
  "BETA_TRACING_ENDPOINT",
] as const;

/**
 * As above, but left out when the server has none: an empty value would harm ordinary commands.
 * Homebrew's Python believes no certificate at all with an empty `SSL_CERT_FILE`, and a `.env` file does not
 * replace an empty variable. Claude Code itself reads no `SSL_CERT_...`, and the others only
 * matter when the server has telemetry on.
 */
const onlyWithAValue = [
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "OTEL_METRICS_EXPORTER",
  "OTEL_LOGS_EXPORTER",
  "OTEL_TRACES_EXPORTER",
  "OTEL_EXPORTER_OTLP_ENDPOINT",
  "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT",
  "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
] as const;

type Variables = Readonly<Record<string, string | undefined>>;

// Programs differ in which spelling of a proxy they read, so both have the one value there is.
const valueOf = (name: string, { [name]: value, ...others }: Variables) =>
  value ?? others[name.toLowerCase()] ?? others[name.toUpperCase()] ?? "";

const wayToMiniMax = (address: string, ofTheServer: Variables): Record<string, string> => ({
  ANTHROPIC_BASE_URL: address,
  ...Object.fromEntries(whoIsAsked.map((name) => [name, ""])),
  ...Object.fromEntries(howItIsReached.map((name) => [name, valueOf(name, ofTheServer)])),
  ...Object.fromEntries(
    onlyWithAValue.flatMap((name) => {
      const value = ofTheServer[name];
      return value === undefined ? [] : [[name, value]];
    }),
  ),
  // Claude Code takes its logins out of what it starts: commands, hooks and MCP servers.
  CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
});

/** What the driver of Claude Code gets to know about one set-up agent. */
interface SetUpClaude {
  readonly instanceId: string;
  readonly environment: ResolvedProviderInstanceEnvironment;
  readonly config: ClaudeSettings;
}

/**
 * The variables and settings that our MiniMax starts with, or nothing for every other agent.
 * They take the place of a `--settings` that a person wrote into the launch arguments.
 */
export function onlyToMiniMax(
  { instanceId, environment, config }: SetUpClaude,
  ofTheServer: Variables,
): Pick<SetUpClaude, "environment" | "config"> | undefined {
  const driver = ProviderDriverKind.make("claudeAgent");
  if (!isMiniMaxInstance(instanceId, { driver, environment })) return undefined;
  const address = environment.find(({ name }) => name === "ANTHROPIC_BASE_URL")?.value ?? "";
  const env = wayToMiniMax(address, ofTheServer);
  // `apiKeyHelper` is a command whose output is sent as a second key.
  const settings = JSON.stringify({ env, apiKeyHelper: "" }).replaceAll("'", String.raw`\u0027`);
  return {
    environment: [
      ...environment.filter(({ name }) => env[name] === undefined),
      ...Object.entries(env).map(([name, value]) => ({ name, value, sensitive: false })),
    ],
    config: { ...config, launchArgs: `${config.launchArgs} --settings '${settings}'`.trim() },
  };
}

/**
 * With `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` Claude Code starts in its mode "default", which asks the
 * person about nearly every command. So each chat gets the mode the app chose once more.
 */
export const keepTheMode = Effect.updateService(ClaudeAgentSdkQueryRunner, (runner) =>
  ClaudeAgentSdkQueryRunner.of({
    ...runner,
    open: Effect.fnUntraced(function* (input) {
      const chat = yield* runner.open(input);
      // A program that does not run says so in the chat. Any other one goes on asking.
      yield* chat
        .setPermissionMode(input.options.permissionMode)
        .pipe(Effect.timeout("30 seconds"), Effect.ignore);
      return chat;
    }),
  }),
);
