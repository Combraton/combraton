import { DEFAULT_HOSTED_APP_URL } from "./connectAuth.ts";

// Combraton's reader knows thread links to its hosted app only, so a link to us is shown to it in that
// form. The mark is a tab, which reading an id trims away. It tells our links from real ones.
const KNOWN_FORM = `${DEFAULT_HOSTED_APP_URL}/threads/%09`;

/**
 * For reading thread links to `address`, a server's own, with Combraton's reader: `known` writes them
 * in the form it knows, and `written` turns those it left alone back into what a person wrote.
 */
export function ownThreadLinks(address: string | undefined) {
  // A setting or a page's origin can hold what is no address, such as "null".
  const ours =
    address !== undefined && URL.canParse("/threads/", address)
      ? new URL("/threads/", address).toString()
      : undefined;
  return {
    known: (text: string) => (ours === undefined ? text : text.replaceAll(ours, KNOWN_FORM)),
    written: (text: string) => (ours === undefined ? text : text.replaceAll(KNOWN_FORM, ours)),
  };
}
