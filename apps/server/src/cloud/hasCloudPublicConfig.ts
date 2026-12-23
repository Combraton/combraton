import { normalizeSecureRelayUrl } from "@combraton-base/shared/relayUrl";

declare const __COMBRATON_BUILD_RELAY_URL__: string | undefined;
declare const __COMBRATON_BUILD_CLERK_PUBLISHABLE_KEY__: string | undefined;
declare const __COMBRATON_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__: string | undefined;

export function readBuildTimeValue(value: string | undefined): string {
  return typeof value === "undefined" ? "" : value.trim();
}

export const buildTimeRelayUrl =
  typeof __COMBRATON_BUILD_RELAY_URL__ === "undefined"
    ? ""
    : (normalizeSecureRelayUrl(__COMBRATON_BUILD_RELAY_URL__) ?? "");

export const buildTimeClerkPublishableKey = readBuildTimeValue(
  typeof __COMBRATON_BUILD_CLERK_PUBLISHABLE_KEY__ === "undefined"
    ? undefined
    : __COMBRATON_BUILD_CLERK_PUBLISHABLE_KEY__,
);

export const buildTimeClerkCliOAuthClientId = readBuildTimeValue(
  typeof __COMBRATON_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__ === "undefined"
    ? undefined
    : __COMBRATON_BUILD_CLERK_CLI_OAUTH_CLIENT_ID__,
);

/** Always off: Connect is the Combraton team's service, so Combraton never offers it. */
export const hasCloudPublicConfig: boolean = false;
