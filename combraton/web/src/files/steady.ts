// The order of the changed files while somebody reads them.

/** What the order goes by. */
export interface Placed {
  readonly path: string;
  readonly movedFrom?: string;
  /** For a list in which the same file can stand twice. */
  readonly id?: string;
}

/** The name by which a file is known all through a run, also after it got another one. */
export const idOf = ({ id, path, movedFrom }: Placed): string => id ?? movedFrom ?? path;

/** The files as they are shown. */
export interface Steady<File> {
  readonly shown: readonly File[];
  /** Those that stand last only because somebody read when they came. */
  readonly cameLast: readonly string[];
}

/**
 * The files to show, when `next` comes from the server. Nobody loses the place where they read: each
 * file stays where it was, new ones come last, and one of `open` stays also when it is not among the
 * changed files any more. When nobody reads, it is the order of the server.
 */
export function steady<File extends Placed>(
  { shown, cameLast }: Steady<File>,
  next: readonly File[],
  { isRead, open }: { readonly isRead: boolean; readonly open: ReadonlySet<string> },
): Steady<File> {
  if (!isRead) return { shown: next, cameLast: [] };
  const now = new Map(next.map((file) => [idOf(file), file]));
  const known = new Set(shown.map(idOf));
  const stays = shown.flatMap((file) => {
    const id = idOf(file);
    return now.get(id) ?? (open.has(id) ? file : []);
  });
  const added = next.filter((file) => !known.has(idOf(file)));
  return {
    shown: [...stays, ...added],
    cameLast: [...cameLast.filter((id) => now.has(id)), ...added.map(idOf)],
  };
}

/** Whether the newest file stands first, and if not, why not. */
export type Order = "newestFirst" | "newCameLast" | "olderFirst";

/** How the shown files stand, when `files` is the order of the server. One that left it does not count. */
export function orderOf<File extends Placed>(
  { shown, cameLast }: Steady<File>,
  files: readonly File[],
): Order {
  const all = files.map(idOf);
  const listed = new Set(all);
  const stand = shown.map(idOf).filter((id) => listed.has(id));
  if (stand.every((id, at) => id === all[at])) return "newestFirst";
  return cameLast.some((id) => listed.has(id)) ? "newCameLast" : "olderFirst";
}
