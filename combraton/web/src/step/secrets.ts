// The rule: the value after any name that contains key, pass, auth, cookie, credential, secret or
// token is hidden, however it is attached, up to the closing quote or the end of the word. In an
// address all before `@` and after `?` is hidden. Nothing names the person. Too much hidden is
// fine, too little is not.

const hidden = "[hidden]";

const name = "[\\w.-]*(?:key|pass|auth|cookie|credential|secret|token)[\\w.-]*";
// In quotes, also escaped ones, up to the closing quote. Else up to the end of the word.
const value = `(?:(\\\\*["'])(?:\\\\.|[^\\\\\\n])*?\\QUOTE|\\S+)`;
// A header says what kind its value is, and the value comes after that word.
const kind = "(?:(?:bearer|basic|token|bot|digest|apikey)[ \\t]+)?";

// The value behind `before`, which is kept. The quote's group is counted after the two of `before`.
const after = (before: string) =>
  new RegExp(`${before}(${kind})${value.replace("QUOTE", "3")}`, "gi");

const named = [
  // `name=value`, `name: value` and `"name": "value"`.
  after(`(${name}(?:\\\\*["'])?[ \\t]*(?:=>|:=|[=:])[ \\t]*)`),
  // `--name value`.
  after(`(--${name}[ \\t]+(?!-))`),
];

// A file that holds such a word, with a line number behind it, is no secret.
const isPlace = (before: string, found: string): boolean =>
  /\.[a-z]{1,4}:$/i.test(before) && /^\d+(?::\d+)?\W*$/.test(found);

const hideNamed = (text: string, pattern: RegExp): string =>
  text.replace(pattern, (all: string, before: string, word: string, quote: string | undefined) => {
    if (isPlace(before, all.slice(before.length))) return all;
    return `${before}${word}${quote ?? ""}${hidden}${quote ?? ""}`;
  });

// Secrets that show what they are by how they begin or look.
const shapes = [
  /-----BEGIN [A-Z ]*PRIVATE KEY[A-Z ]*-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----|$)/g,
  // The end of a key whose beginning was cut off: all before it may be the key.
  /^[\s\S]*-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----/g,
  /\b(?:sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[\w-]{16,}/g,
  /\b(?:gh[pousr]_|github_pat_|glpat-|npm_|xox[abprs]-|xapp-|hf_|whsec_|ya29\.)[\w.-]{16,}/g,
  /\bSG\.[\w-]{16,}\.[\w-]{16,}/g,
  /\b(?:A[KS]IA[0-9A-Z]{16}|AIza[\w-]{30,})/g,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,
  /(?<!\d)\d{6,12}:[\w-]{30,}/g,
];

// What is hidden, and what stays in front of it.
const rest: readonly (readonly [RegExp, string])[] = [
  [/([\w-]*cookie[\w-]*(?:\\*["'])?[ \t]*:[ \t]*)[^\n]+/gi, `$1${hidden}`],
  [/((?:^|\s)(?:-u|--user)(?:[ \t]+|=)["']?)[^\s"':]*:[^\s"']+/g, `$1${hidden}`],
  [/\b(bearer|basic)([ \t]+)[\w.~+/=-]{12,}/gi, `$1$2${hidden}`],
  [/\b([a-z][\w+.-]*:\/\/)\S*@/gi, `$1${hidden}@`],
  [/(:\/\/[^\s?"']*\?)[^\s"'<>]+/g, `$1${hidden}`],
  [/\?(?=[\w.%-]+=)[^\s"'<>]+/g, `?${hidden}`],
  [/[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g, hidden],
];

// A folder name may hold spaces when a separator follows it.
const folder = `(?:[^/\\\\\\s"':]+(?: [^/\\\\\\s"':]+){0,4}(?=[/\\\\])|[^/\\\\\\s"':]+)`;
const homes = [
  new RegExp(`(?:\\b[A-Za-z]:(?:\\\\+|/)|/[a-z]/)[Uu]sers(?:\\\\+|/)(${folder})`, "g"),
  new RegExp(`\\b[A-Za-z]:(?:\\\\+|/)USERS(?:\\\\+|/)(${folder})`, "g"),
  new RegExp(`/(?:Users|home)/(${folder})`, "g"),
];
// A disk, and a home written as one word, as some agents name their folders.
const disk = new RegExp(`(/Volumes/)${folder}`, "g");
const oneWord = /((?<![-\w])-(?:Users|home|Volumes)-)([^-\s/\\"']+)/g;

// The names of the person: of their home folder, and of every home folder in the texts.
function namesIn(texts: readonly string[], home: string | null): readonly string[] {
  const found = [home?.split(/[/\\]/).findLast(Boolean) ?? ""];
  for (const text of texts) {
    for (const pattern of homes) {
      found.push(...Array.from(text.matchAll(pattern), (match) => match[1] ?? ""));
    }
  }
  const parts = found.flatMap((one) => [one, ...one.split(" ")]);
  return [...new Set(parts)]
    .filter((one) => one.length > 2 && one.toLowerCase() !== "root")
    .toSorted((left, right) => right.length - left.length);
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function clean(text: string, names: readonly string[]): string {
  let left = shapes.reduce((so, pattern) => so.replace(pattern, hidden), text);
  left = rest.reduce((so, [pattern, stays]) => so.replace(pattern, stays), left);
  left = named.reduce(hideNamed, left);
  left = homes.reduce((so, pattern) => so.replace(pattern, "~"), left);
  left = left.replace(/\/root(?=\/)/g, "~").replace(disk, `$1${hidden}`);
  left = left.replace(oneWord, `$1${hidden}`);
  return names.reduce((so, one) => so.replace(new RegExp(escaped(one), "gi"), hidden), left);
}

/**
 * A cleaner for the texts of one report. It takes the person's name from `home`, their home folder,
 * and from all the texts, so that one text's path hides the name in another.
 */
export function cleanerOf(texts: readonly string[], home: string | null): (text: string) => string {
  const names = namesIn(texts, home);
  return (text) => clean(text, names);
}

/** A text without keys, passwords and what names the person. `home` is their home folder. */
export const withoutSecrets = (text: string, home: string | null = null): string =>
  cleanerOf([text], home)(text);
