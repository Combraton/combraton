// Words that others will read, on a branch or in a pull request, tell nothing of this computer.
import type { ToBranch } from "@combraton/drawing/views";

import { cleanerOf, holdsKey } from "../step/secrets.ts";
import { hidden } from "../step/secrets-values.ts";

/** The folders of this computer and the names of chats, as the server knows them. */
export type Hide = ToBranch["hide"];

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const longestFirst = (texts: readonly string[]) =>
  [...new Set(texts.map((text) => text.trim()))]
    .filter((text) => text.length > 1)
    .toSorted((left, right) => right.length - left.length);

// Also as an address writes it, and as one word, as some programs name their folders.
const writtenAs = (folder: string) => [
  folder,
  encodeURI(folder),
  // One separator alone would make "-a" of "/a", which is an option of many commands.
  ...(folder.split(/[/\\]/).length > 2 ? [folder.replace(/[^A-Za-z0-9]/g, "-")] : []),
];

const anyOf = (texts: readonly string[], before: string, after: string, flags: string) =>
  texts.length === 0
    ? null
    : new RegExp(`${before}(?:${longestFirst(texts).map(escaped).join("|")})${after}`, flags);

// The name ends here, so that a folder does not match in the middle of a longer name.
const folderEnds = String.raw`(?:(?=[/\\])[^\s"'\u0060<>)\]]*|(?![\w-]))`;

// Where files lie on a computer. A path in a project, such as `/api/parcels`, is none of these.
const top =
  "Users|home|Volumes|private|tmp|var|opt|mnt|media|root|etc|usr|srv|Library|System|Applications|cygdrive";
// After a space a path goes on only when what follows holds a separator again.
const rest = String.raw`[^\s"'\u0060<>)\]]*(?: [^\s"'\u0060<>)\]/\\]*[/\\][^\s"'\u0060<>)\]]*)*`;
const localPaths = [
  new RegExp(String.raw`\bfile:/{1,3}${rest}`, "gi"),
  new RegExp(String.raw`(?<![\w.:~/-])/(?:${top})(?![\w-])${rest}`, "g"),
  new RegExp(String.raw`(?<![\w/])~[\w.-]*[/\\]${rest}`, "g"),
  new RegExp(String.raw`(?<!\w)[A-Za-z]:[/\\]${rest}`, "g"),
  new RegExp(String.raw`(?<!\\)\\\\[\w.-]+\\${rest}`, "g"),
];

const withoutPaths = (text: string, folders: readonly string[]) => {
  const known = anyOf(
    folders.filter((folder) => folder.length > 1).flatMap(writtenAs),
    "",
    folderEnds,
    "gi",
  );
  const short = known === null ? text : text.replace(known, hidden);
  return localPaths.reduce((so, pattern) => so.replace(pattern, hidden), short);
};

// Whole words only, so that a chat called "test" does not take "latest" apart.
const withoutChats = (text: string, chats: readonly string[]) => {
  const names = anyOf(chats, String.raw`(?<![\p{L}\p{N}])`, String.raw`(?![\p{L}\p{N}])`, "giu");
  return names === null ? text : text.replace(names, hidden);
};

/**
 * Takes out of a text what is nobody else's business: folders of this computer, names of chats, keys,
 * and what names the person. `texts` are all texts that go out together, since one may tell a name
 * that another one holds. `home` is the person's home folder.
 */
export function hiderOf(
  texts: readonly string[],
  hide: Hide,
  home: string | null,
): (text: string) => string {
  const clean = cleanerOf(texts, home);
  const short = (text: string) => withoutPaths(text, hide.folders);
  // The paths go first, while they are whole. What the cleaner shortens can be one again.
  return (text) => short(clean(withoutChats(short(text), hide.chats)));
}

/** What a text still seems to hold after the person changed it, in the words of a warning. */
export function leaksIn(text: string, hide: Hide): readonly string[] {
  return [
    ...(withoutPaths(text, hide.folders) === text ? [] : ["a path of this computer"]),
    ...(withoutChats(text, hide.chats) === text ? [] : ["the name of a chat"]),
    ...(holdsKey(text) ? ["a key or a password"] : []),
  ];
}

const added = (patch: string) =>
  patch
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .join("\n");

/** The files whose new lines hold a folder of this computer or what looks like a key. */
export function leakingFiles(files: ToBranch["files"], hide: Hide): readonly string[] {
  const known = anyOf(hide.folders.flatMap(writtenAs), "", String.raw`(?![\w-])`, "i");
  return files
    .filter(({ patch }) => {
      const lines = patch === null ? "" : added(patch);
      return holdsKey(lines) || (known?.test(lines) ?? false);
    })
    .map(({ path }) => path);
}
