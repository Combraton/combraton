// oxlint-disable effecttsgo/node-builtin-import -- also runs where there is no Effect: the service launcher.
/** Whether a path reaches T3 Code's data, which we never read or write. */

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** T3 Code's data folder in the home folder. */
const T3_DATA_FOLDER_NAME = ".t3";

// The databases a T3 Code writes to. A hard link reaches one by a path outside the folder.
const DATABASES = ["userdata", "dev"].flatMap((state) =>
  ["", "-wal", "-shm"].map((suffix) => NodePath.join(state, `statev2.sqlite${suffix}`)),
);
// As many links as systems follow before they give up, so a loop of links ends.
const MOST_LINKS = 40;

const linkTarget = (path: string): string | undefined => {
  try {
    return NodeFS.readlinkSync(path);
  } catch {
    return undefined;
  }
};

/** Where `file` really leads, one part at a time, also by links that point at nothing yet. */
function followLinks(file: string): string {
  let current = NodePath.parse(file).root;
  const parts = file.slice(current.length).split(/[/\\]/).reverse();
  let followed = 0;
  for (let part = parts.pop(); part !== undefined; part = parts.pop()) {
    // `current` holds no links, so going up from it is what the system does.
    if (part === "..") current = NodePath.dirname(current);
    if (part === "" || part === "." || part === "..") continue;
    const next = NodePath.join(current, part);
    const target = followed < MOST_LINKS ? linkTarget(next) : undefined;
    if (target === undefined) {
      current = next;
      continue;
    }
    followed += 1;
    const root = NodePath.isAbsolute(target) ? NodePath.parse(target).root : "";
    if (root !== "") current = root;
    parts.push(...target.slice(root.length).split(/[/\\]/).reverse());
  }
  return current;
}

const sameFile = (one: string, other: string): boolean => {
  try {
    const first = NodeFS.statSync(one, { bigint: true });
    const second = NodeFS.statSync(other, { bigint: true });
    return first.dev === second.dev && first.ino === second.ino;
  } catch {
    return false;
  }
};

/** Whether `written` reaches T3 Code's folder in `home`: by any spelling, link or hard link. */
export function isInT3DataFolder(written: string, home: string): boolean {
  const expanded = written.replace(/^~(?=$|[/\\])/, () => home);
  // Both as the system reads it and as `path.resolve` does, which drops `..` before any link.
  const asWritten = NodePath.isAbsolute(expanded)
    ? expanded
    : `${process.cwd()}${NodePath.sep}${expanded}`;
  const resolved = NodePath.resolve(expanded);
  const places = [resolved, followLinks(resolved), followLinks(asWritten)];
  const theirs = NodePath.join(home, T3_DATA_FOLDER_NAME);
  // Lower case: the usual macOS and Windows disks treat `.T3` as the same folder.
  const forbidden = [theirs, followLinks(theirs)].map((folder) =>
    `${folder}${NodePath.sep}`.toLowerCase(),
  );
  return places.some(
    (place) =>
      forbidden.some((folder) => `${place}${NodePath.sep}`.toLowerCase().startsWith(folder)) ||
      DATABASES.some((database) => sameFile(place, NodePath.join(theirs, database))),
  );
}

/** What we say when we refuse a path, in the same words everywhere. */
export const t3DataFolderRefusal = (path: string): string =>
  `${path} is inside the .t3 folder of another app, so Combraton leaves it alone. Choose another place.`;
