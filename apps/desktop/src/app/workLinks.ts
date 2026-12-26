// `combraton://work/<server>/<work>?run=<run>` opens the drawing of that run. A link only shows:
// it starts, answers and allows nothing.

const ID = /^[\w-]+(\.[\w-]+)*$/;

/** The page of the app that a link to a run leads to, or `null` for any other address. */
export function workLinkRoute(link: string): string | null {
  if (!URL.canParse(link)) return null;
  const { protocol, host, pathname, searchParams } = new URL(link);
  if ((protocol !== "combraton:" && protocol !== "combraton-dev:") || host !== "work") return null;
  const [, server = "", work = "", ...more] = pathname.replace(/\/$/, "").split("/");
  const run = searchParams.get("run");
  if (more.length > 0 || ![server, work].every((id) => ID.test(id))) return null;
  if (run !== null && !ID.test(run)) return null;
  return `/work/${server}/${work}${run === null ? "" : `?run=${run}`}`;
}
