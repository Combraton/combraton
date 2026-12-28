// The paths that agents told of files outside, taken out of the lines that others may read. A view is
// made anew at each event, so this only searches for words: a regular expression can take minutes.
import type { NumberedRunEvent } from "@combraton/runner";

import { toldIn } from "./run-past.ts";

/** A told file: its path, and what of that stands below a home folder. */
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
const goesOn = /^[\p{L}\p{N}_-]/u;
const MOST_BEFORE = 200;

function hiddenOf(told: string): readonly Hidden[] {
  const path = told.replace(/[\\/]$/, "");
  const parts = path.split(separators).filter(Boolean);
  const name = parts.at(-1);
  // "/tmp" alone tells nothing, and is a part of many other words.
  if (name === undefined || parts.length < 2 || !isWhole.test(path)) return [];
  const before = home.exec(path)?.[0];
  return [{ path, name, belowHome: before === undefined ? null : path.slice(before.length) }];
}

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
  return drive ? start - 2 : start;
}

/** Writes `name` in the place of each `path`. `startOf` says where the found one really begins. */
function withName(
  text: string,
  path: string,
  name: string,
  startOf: (at: number, from: number) => number | null,
): string {
  const parts: string[] = [];
  let from = 0;
  for (let at = text.indexOf(path); at !== -1; at = text.indexOf(path, at + 1)) {
    if (at < from) continue;
    const end = at + path.length;
    // Its name ends here: "/a/plan" is not the beginning of "/a/planner".
    const start = goesOn.test(text.slice(end, end + 2)) ? null : startOf(at, from);
    if (start === null) continue;
    parts.push(text.slice(from, start), name);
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
      const without = withName(so, path, name, (at) => at);
      if (belowHome === null) return without;
      return withName(without, belowHome, name, (at, from) => homeBefore(without, at, from));
    }, text);
}
