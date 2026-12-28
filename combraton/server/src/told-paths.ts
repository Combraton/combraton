// The paths that agents told of files outside, taken out of the lines that others may read. A view is
// made anew at each event, so this only searches for words: a regular expression can take minutes.
import type { NumberedRunEvent } from "@combraton/runner";

import { toldIn } from "./run-past.ts";

/** One way to write the path of a told file, and what of that stands below a home folder. */
interface Hidden {
  readonly path: string;
  readonly name: string;
  readonly belowHome: string | null;
}

const home = /^(?:~|\/(?:Users|home)\/[^/]+|[A-Za-z]:[\\/]Users[\\/][^\\/]+)(?=[\\/])/;
// A name like "src/list.ts" lies in the project, whatever its agent says.
const isWhole = /^(?:~|\.\.|[\\/]|[A-Za-z]:)/;
const separators = /[\\/]+/;
const endsAWord = /[\s"'`“”‘’()<>]/;
// A word of this kind before a path makes it a part of another one, such as "src/tmp/a" of "/tmp/a".
const joins = /[A-Za-z0-9.]/;
const goesOn = /^[\p{L}\p{N}_-]/u;
const MOST_BEFORE = 200;

/** Small letters, as many as before: "İ" alone would become two. */
const inSmall = (text: string) => text.replaceAll("İ", "i").toLowerCase();

const decoded = (address: string) => {
  try {
    return decodeURI(address);
  } catch {
    // A "%" that stands for itself.
    return address;
  }
};

/** The path as a disk knows it: no address of a file, and no separator twice but at its beginning. */
const plainPath = (told: string) => {
  const isAddress = /^file:\//i.test(told);
  const path = isAddress
    ? decoded(told.replace(/^file:(?:\/\/(?=\/))?(?:\/(?=[A-Za-z]:))?/i, ""))
    : told;
  return path.slice(0, 1) + path.slice(1).replaceAll(/([\\/])[\\/]+/g, "$1");
};

function hiddenOf(told: string): readonly Hidden[] {
  const path = plainPath(told).replace(/[\\/]$/, "");
  const parts = path.split(separators).filter(Boolean);
  const name = parts.at(-1);
  // "/tmp" alone tells nothing, and is a part of many other words.
  if (name === undefined || parts.length < 2 || !isWhole.test(path)) return [];
  const before = home.exec(path)?.[0];
  const written = new Set([path, encodeURI(path.toWellFormed()), told.replace(/[\\/]$/, "")]);
  return [...written].map((one) => ({
    path: one,
    name,
    belowHome: before === undefined || !one.startsWith(before) ? null : one.slice(before.length),
  }));
}

const isJoined = (text: string, start: number, from: number) =>
  start > from && joins.test(text.charAt(start - 1));

// Where the path begins that goes on at `at`, or `null` when there is no home folder before it.
function homeBefore(text: string, at: number, from: number): number | null {
  let start: number | null = null;
  const first = Math.max(from, at - MOST_BEFORE);
  for (let index = at - 1; index >= first; index -= 1) {
    const sign = text.charAt(index);
    if (endsAWord.test(sign)) break;
    if (sign === "/" || sign === "\\" || sign === "~") start = index;
  }
  if (start === null) return null;
  const drive = /[A-Za-z]:$/.exec(text.slice(Math.max(from, start - 2), start));
  if (drive) return start - 2;
  return isJoined(text, start, from) ? null : start;
}

// Where the path itself begins. When it goes on, a word before it says that it is another one.
const wholePath = (text: string, at: number, from: number, end: number) =>
  isJoined(text, at, from) && goesOn.test(text.slice(end, end + 2)) ? null : at;

/**
 * Writes `name` in the place of each `path`, in small or capital letters. What goes on behind it
 * stays: nobody can tell where a name ends. `startOf` says where the found one really begins.
 */
function withName(
  text: string,
  path: string,
  name: string,
  startOf: (at: number, from: number, end: number) => number | null,
): string {
  const small = inSmall(text);
  const wanted = inSmall(path);
  const parts: string[] = [];
  let from = 0;
  for (let at = small.indexOf(wanted); at !== -1; at = small.indexOf(wanted, at + 1)) {
    if (at < from) continue;
    const end = at + path.length;
    const start = startOf(at, from, end);
    if (start === null) continue;
    const [address = ""] =
      /file:\/{2,3}$/i.exec(text.slice(Math.max(from, start - 8), start)) ?? [];
    parts.push(text.slice(from, start - address.length), name);
    from = end;
  }
  return from === 0 ? text : parts.join("") + text.slice(from);
}

/**
 * Writes only the name of a told file where a text has its whole path, also when one has "~" and the
 * other the home folder. `null` when no agent told of one.
 */
export function pathsHidden(
  events: readonly NumberedRunEvent[],
): ((text: string) => string) | null {
  const told = new Set(toldIn(events).map(({ path }) => path.trim()));
  if (told.size === 0) return null;
  // The longest first, because one can hold another.
  const all = [...told]
    .flatMap(hiddenOf)
    .toSorted((one, other) => other.path.length - one.path.length);
  return (text) =>
    all.reduce((so, { path, name, belowHome }) => {
      const without = withName(so, path, name, (at, from, end) => wholePath(so, at, from, end));
      if (belowHome === null) return without;
      return withName(without, belowHome, name, (at, from) => homeBefore(without, at, from));
    }, text);
}
