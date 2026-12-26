// The paths of an edit as the log shows them: from the folder of its run on.
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";

type Item = OrchestrationV2ProjectedTurnItem;

// An item never changes, so each edit gets one copy with short paths.
const made = new WeakMap<Item, Item>();

// On Windows an agent writes the same folder with either slash, and its letters in any case.
const sameOnWindows = (path: string) => path.replaceAll("\\", "/").toLowerCase();

function isIn(path: string, folder: string): boolean {
  if (!/^([a-z]:|\\\\)/i.test(folder)) return path.startsWith(`${folder}/`);
  return sameOnWindows(path).startsWith(`${sameOnWindows(folder)}/`);
}

/** The same line, with the paths of an edit from the folder of the run on. */
export function withShortPaths(one: Item, folder: string | null): Item {
  const { item } = one;
  if (folder === null || item.type !== "file_change") return one;
  const known = made.get(one);
  if (known) return known;
  const short = (path: string) => (isIn(path, folder) ? path.slice(folder.length + 1) : path);
  const changes = item.changes?.map(({ oldPath, ...change }) => ({
    ...change,
    path: short(change.path),
    ...(oldPath === undefined ? {} : { oldPath: short(oldPath) }),
  }));
  const copy: Item = {
    ...one,
    item: { ...item, fileName: short(item.fileName), ...(changes ? { changes } : {}) },
  };
  made.set(one, copy);
  return copy;
}
