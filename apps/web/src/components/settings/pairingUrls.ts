import { buildHostedPairingUrl, namedHostedAppUrl } from "../../hostedPairing";
import { setPairingTokenOnUrl } from "@combraton-base/shared/remote";

export function resolveDesktopPairingUrl(endpointUrl: string, credential: string): string {
  const url = new URL(endpointUrl);
  url.pathname = "/pair";
  return setPairingTokenOnUrl(url, credential).toString();
}

export function resolveHostedPairingUrl(endpointUrl: string, credential: string): string | null {
  const url = new URL(endpointUrl);
  // Without a hosted app the server's own pairing page is the link.
  if (url.protocol !== "https:" || !namedHostedAppUrl()) {
    return null;
  }

  return buildHostedPairingUrl({
    host: endpointUrl,
    token: credential,
  });
}
