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

/**
 * The files to show, when `next` comes from the server after `shown`. Nobody loses the place where
 * they read: each file stays where it was, new ones come last, and one of `open` stays also when it
 * is not among the changed files any more. When nobody reads, it is the order of the server.
 */
export function steady<File extends Placed>(
  shown: readonly File[],
  next: readonly File[],
  { isRead, open }: { readonly isRead: boolean; readonly open: ReadonlySet<string> },
): readonly File[] {
  if (!isRead) return next;
  const now = new Map(next.map((file) => [idOf(file), file]));
  const known = new Set(shown.map(idOf));
  const stays = shown.flatMap((file) => {
    const id = idOf(file);
    return now.get(id) ?? (open.has(id) ? file : []);
  });
  return [...stays, ...next.filter((file) => !known.has(idOf(file)))];
}

/** Whether both lists have the same files in the same order. */
export const isSameOrder = (one: readonly Placed[], other: readonly Placed[]): boolean =>
  one.length === other.length &&
  one.every((file, index) => {
    const beside = other[index];
    return beside !== undefined && idOf(beside) === idOf(file);
  });
