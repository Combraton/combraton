// What names the person: their home folder, a disk, and the names in author lines.
import { hidden } from "./secrets-values.ts";

// A folder name may hold spaces when a separator follows it.
const folder = `(?:[^/\\\\\\s"':]+(?: [^/\\\\\\s"':]+){0,4}(?=[/\\\\])|[^/\\\\\\s"':]+)`;
// Where a path begins: not inside `src/pages/home`, and not the path of a request.
const begins = String.raw`(?<![\w.~-])(?<!\b(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS) )`;
// A home may be reached over a disk, or through the way another system shows the disks of Windows.
const through = String.raw`(?:(?:/System)?/Volumes/[^/\\\s"']{1,60}(?: [^/\\\s"']{1,60}){0,4})?`;
const homes = [
  new RegExp(
    `(?:\\b[A-Za-z]:(?:\\\\+|/)|${begins}(?:/mnt|/cygdrive)?/[a-z]/)[Uu]sers(?:\\\\+|/)(${folder})`,
    "g",
  ),
  new RegExp(`\\b[A-Za-z]:(?:\\\\+|/)USERS(?:\\\\+|/)(${folder})`, "g"),
  new RegExp(`${begins}${through}/(?:Users|home)/(${folder})`, "g"),
];
// A disk, and a home written as one word, as some agents name their folders.
const disk = new RegExp(`(/Volumes/)${folder}`, "g");
const oneWord = /((?<![-\w])-(?:Users|home|Volumes)-)([^-\s/\\"']+)/g;
const rootHome = new RegExp(`${begins}/root(?=/)`, "g");

// Where git writes who did something.
const authors = [
  /^[ \t]*(?:Author|Committer|Co-[Aa]uthored-[Bb]y|Signed-off-by)[ \t]*:([^<\n]+)/gm,
  /\buser\.name[ \t=]{1,8}["']?([^"'\n]+)/g,
  /^\^?[0-9a-f]{7,40}[^\n(]{0,200}\(([^()<>\n]{1,60}?)[ \t]{1,40}\d{4}-\d{2}-\d{2}/gm,
];

// The words in front of a mail address in `<…>`, which are a person's name.
function beforeMail(text: string): readonly string[] {
  return Array.from(text.matchAll(/<([^<>\s@]+)@[^<>\s]+>/g), (mail) => {
    if (mail[1]?.toLowerCase() === "git") return "";
    const before = text.slice(Math.max(0, mail.index - 100), mail.index).trimEnd();
    const name = before.split(/[\n:()<>="'\t|,]| {2}/).at(-1) ?? "";
    const words = name.trim().split(" ");
    // In a whole sentence only the words with a capital letter are taken for a name.
    return words.length > 4 ? words.filter((one) => /^\p{Lu}/u.test(one)).join(" ") : name.trim();
  });
}

// A line with an address that takes no answers names no person: agents sign commits so.
const unanswered = /^.*<no-?reply[\w.+-]*@.*$/gim;
// What git blame writes for lines that nobody has committed.
const nobody = "Not Committed Yet";

// What the paths and author lines of a text give as a name.
const foundIn = (text: string): readonly string[] => {
  const signed = text.replace(unanswered, "");
  return [
    ...[...homes, ...authors].flatMap((pattern) =>
      Array.from(signed.matchAll(pattern), (match) => match[1]?.trim() ?? ""),
    ),
    ...beforeMail(signed),
  ].filter((name) => name !== nobody);
};

// No name is longer. A line that gives a longer one is left out whole, so that nothing gets through.
const longest = 80;
const isOverlong = (line: string) =>
  line.length > longest && foundIn(line).some((one) => one.length > longest);

/** The names of the person, as `home` and the paths and author lines of the texts say them. */
export function namesIn(texts: readonly string[], home: string | null): readonly string[] {
  const found = [home?.split(/[/\\]/).findLast(Boolean) ?? "", ...texts.flatMap(foundIn)];
  const parts = found.flatMap((one) => [one, ...one.split(" ")]);
  return [...new Set(parts)]
    .filter((one) => one.length > 2 && one.length <= longest && one.toLowerCase() !== "root")
    .toSorted((left, right) => right.length - left.length);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A text with `~` for a home folder, and without disks' names and the person's `names`. */
export function hidePerson(text: string, names: readonly string[]): string {
  const lines = text.split("\n").map((line) => (isOverlong(line) ? hidden : line));
  const short = homes
    .reduce((so, pattern) => so.replace(pattern, "~"), lines.join("\n"))
    .replace(rootHome, "~")
    .replace(disk, `$1${hidden}`)
    .replace(oneWord, `$1${hidden}`);
  if (names.length === 0) return short;
  // Whole words only, so that a short name does not take "maximum" apart. An `s` may follow. One
  // pattern for all names, the longest first, so that the text is gone through once.
  const any = names.map(escaped).join("|");
  const word = `(?<![\\p{L}\\p{N}])(?:${any})(?=(?:'?s)?(?![\\p{L}\\p{N}]))`;
  return short.replace(new RegExp(word, "giu"), hidden);
}
