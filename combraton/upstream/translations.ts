import * as NodeCrypto from "node:crypto";

type Json =
  | string
  | number
  | boolean
  | null
  | ReadonlyArray<Json>
  | { readonly [key: string]: Json };

const isObject = (value: Json | undefined): value is { readonly [key: string]: Json } =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** JSON with the keys of every object in order, so the same text always gives the same key. */
function ordered(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(ordered).join(",")}]`;
  if (!isObject(value)) return JSON.stringify(value);
  const fields = Object.keys(value).sort();
  return `{${fields.map((key) => `${JSON.stringify(key)}:${ordered(value[key] ?? null)}`).join(",")}}`;
}

const keyFor = (source: Json, dataFormat: string, context: string) =>
  NodeCrypto.createHash("sha256")
    .update(ordered(context ? { source, dataFormat, context } : { source, dataFormat }))
    .digest("hex")
    .slice(0, 16);

/** An element of a screen as the tool sees it when it makes a key: only what a reader notices. */
function visible(part: Json): Json {
  if (Array.isArray(part)) return part.map(visible);
  if (!isObject(part)) return part;
  if (typeof part.v === "string") return part.k ? { k: part.k, v: part.v } : { v: part.v };
  const { c: children, d: details } = part;
  const { b: branches, t: kind } = isObject(details) ? details : {};
  return {
    ...(children ? { c: visible(children) } : {}),
    ...(isObject(branches)
      ? { b: Object.fromEntries(Object.entries(branches).map(([name, of]) => [name, visible(of)])) }
      : {}),
    ...(kind ? { t: kind } : {}),
  };
}

// A message and a piece of a screen get their key in two ways. A context, which tells translators
// what a word is for, is part of the key. "" stands for none.
const KEYS = [
  (english: Json, context: string) => keyFor(english, "MESSAGE_TREE", context),
  (english: Json, context: string) => keyFor(visible(english), "JSX", context),
];

/** The contexts that a source file gives to its messages. */
export const contextsIn = (code: string): string[] =>
  Array.from(code.matchAll(/\bcontext(?:=|: ?)"([^"\n]+)"/g), ([, context = ""]) => context);

// A catalog has one text per key at the top level, so each starts a line with two spaces and a quote.
const BETWEEN = /,\n(?= {2}")/;
const keyOf = (entry: string) => /^ {2}"([^"]+)"/.exec(entry)?.[1];

/**
 * The keys that change when `rename` changes an English text or its context, and what they become.
 * A key is a hash of both, so a translation is lost unless its key moves with them.
 */
export function movedKeys(
  english: string,
  contexts: ReadonlyArray<string>,
  rename: (text: string) => string,
): Map<string, string> {
  const texts: Record<string, Json> = JSON.parse(english);
  const every = ["", ...contexts];
  const renamedContexts = contexts.filter((context) => rename(context) !== context);
  const moved = new Map<string, string>();
  for (const [key, text] of Object.entries(texts)) {
    const written = JSON.stringify(text);
    const renamed = rename(written);
    // Trying every context on every text would take minutes, and an unchanged pair keeps its key.
    const tried = renamed === written ? renamedContexts : every;
    const found = tried.flatMap((context) =>
      KEYS.filter((make) => make(text, context) === key).map((make) => ({ make, context })),
    )[0];
    if (found) moved.set(key, found.make(JSON.parse(renamed), rename(found.context)));
    else if (renamed !== written) {
      throw new Error(`Cannot tell how the key ${key} was made for the text ${written}`);
    }
  }
  return moved;
}

/**
 * A catalog with its keys moved. Where a text now has the words of another one, as "Connect" may,
 * the first stays.
 */
export function moveKeys(catalog: string, moved: ReadonlyMap<string, string>): string {
  const start = catalog.indexOf("\n") + 1;
  const end = catalog.lastIndexOf("\n}");
  if (end < start) return catalog;
  const seen = new Set<string>();
  const entries = catalog.slice(start, end).split(BETWEEN);
  const kept = entries.flatMap((entry) => {
    const old = keyOf(entry);
    if (old === undefined) throw new Error(`Cannot read this part of a catalog: ${entry}`);
    const key = moved.get(old) ?? old;
    if (seen.has(key)) return [];
    seen.add(key);
    return [entry.replace(old, key)];
  });
  return catalog.slice(0, start) + kept.join(",\n") + catalog.slice(end);
}
