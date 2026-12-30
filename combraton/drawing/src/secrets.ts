// What a name calls secret goes, however its value is attached, and what looks like a key. From a
// text that leaves the computer the person's name and all of an address goes too: there too much
// hidden is fine. Every pattern starts where a word starts, so time grows with the length.
import { hidePerson, namesIn } from "./secrets-person.ts";
import { hidden, hideNamedValues, type Hides } from "./secrets-values.ts";

// Secrets that show what they are by how they begin or look.
const shapes = [
  /-----BEGIN [A-Z ]{0,40}PRIVATE KEY[A-Z ]{0,40}-----[\s\S]*?(?:-----END [A-Z ]{0,40}PRIVATE KEY[A-Z ]{0,40}-----|$)/g,
  // The end of a key whose beginning was cut off: all before it may be the key.
  /^[\s\S]*-----END [A-Z ]{0,40}PRIVATE KEY[A-Z ]{0,40}-----/g,
  /(?<![\w-])(?:sk|rk|pk)[-_](?:live|test|proj|ant)?[-_]?[\w-]{16,}/g,
  /\b(?:gh[pousr]_|github_pat_|glpat-|npm_|xox[abprs]-|xapp-|hf_|whsec_|ya29\.)[\w.-]{16,}/g,
  /\bSG\.[\w-]{16,}\.[\w-]{16,}/g,
  /\b(?:A[KS]IA[0-9A-Z]{16}|AIza[\w-]{30,})/g,
  /(?<![\w-])eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g,
  /(?<!\d)\d{6,12}:[\w-]{30,}/g,
];

type Rest = readonly (readonly [RegExp, string])[];

// What is hidden, and what stays in front of it.
const logins: Rest = [
  [/((?:^|\s)(?:-u|--user)(?:[ \t]+|=)["']?)[^\s"':]*:[^\s"']+/g, `$1${hidden}`],
  [/(hooks\.slack\.com\/services\/|\/api\/webhooks\/)[^\s"'<>]+/g, `$1${hidden}`],
  [/(\/v\d\/)[0-9a-f]{32}\b/g, `$1${hidden}`],
];
const queriesAndMail: Rest = [
  [/\?(?=[\w.%-]+=)[^\s"'<>]+/g, `?${hidden}`],
  [/(?<![\w.%+-])[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g, hidden],
];

const hideAll = (text: string, patterns: Rest) =>
  patterns.reduce((so, [pattern, stays]) => so.replace(pattern, stays), text);

// "Basic authentication" is what somebody asks for, and no key: that has more than small letters.
const header = /\b(bearer|basic)([ \t]+)([\w.~+/=-]{12,})/gi;
const hideHeaders = (text: string, hides: Hides) =>
  text.replace(header, (all, kind: string, space: string, value: string) =>
    hides === "onlyKeys" && /^[a-z.-]+$/.test(value) ? all : `${kind}${space}${hidden}`,
  );

// The password in `://user:password@host`, up to the last `@` before the host. A port is none.
const login =
  /(:\/\/[^\s/?#:@"'<>]*:)(?!\d{1,5}[/?#])[^\s@"'<>]{1,1000}(?:@[^\s@/?#"'<>]{1,1000}){0,5}(?=@)/g;

// All before the last `@` of an address, and all after its first `?`.
function inAddress(word: string): string {
  const begins = word.indexOf("://");
  if (begins === -1) return word;
  const sign = word.lastIndexOf("@");
  const open = sign > begins ? word.slice(0, begins + 3) + hidden + word.slice(sign) : word;
  const query = open.indexOf("?", begins + 3);
  if (query === -1) return open;
  return open.slice(0, query + 1) + open.slice(query + 1).replace(/^[^"'<>]+/, hidden);
}

// The codes that colour a terminal, also as a log writes them out. They stand between a name and
// its value.
const colours = /(?:\u001b|\\u001b|\\x1b|\\033)\[[\d;?]*[A-Za-z]/g;
const plain = (text: string) => text.replace(colours, "");

// A long run of letters and digits together is likely a key. A git hash and a file's name are not.
const run = /(?<![A-Za-z0-9])[A-Za-z0-9]{20,}(?![A-Za-z0-9])(?!\.[A-Za-z]{1,5}\b)/g;
const isKeyLike = (found: string) =>
  /\d/.test(found) && /[A-Za-z]/.test(found) && !/^[0-9a-f]{7,64}$/.test(found);

const hideShapes = (text: string) =>
  shapes.reduce((so, pattern) => so.replace(pattern, hidden), text);
const hideRuns = (text: string) =>
  text.replace(run, (found) => (isKeyLike(found) ? hidden : found));

function clean(text: string, names: readonly string[]): string {
  const unnamed = hideNamedValues(hideShapes(text), "tooMuch").replace(/\S+/g, inAddress);
  const left = hideAll(hideHeaders(unnamed, "tooMuch"), [...logins, ...queriesAndMail]);
  return hideRuns(hidePerson(left, names));
}

/**
 * A text without keys and passwords, for one that has to say all the rest: other agents work from it.
 * Mail addresses, names and the plain values of an address stay.
 */
export function keysHidden(text: string): string {
  const shaped = hideShapes(plain(text)).replace(login, `$1${hidden}`);
  const unnamed = hideHeaders(hideNamedValues(shaped, "onlyKeys"), "onlyKeys");
  return hideRuns(hideAll(unnamed, logins));
}

/**
 * A text without what looks like a key itself. What stands behind a word such as "Token:" stays: for
 * a question and its answers, which nobody could choose from without it.
 */
export const keyShapesHidden = (text: string): string =>
  hideRuns(hideShapes(plain(text)).replace(login, `$1${hidden}`));

/**
 * A cleaner for the texts of one report. It takes the person's name from `home`, their home folder,
 * and from all the texts, so that one text's path or author line hides the name in another.
 */
export function cleanerOf(texts: readonly string[], home: string | null): (text: string) => string {
  const names = namesIn(texts.map(plain), home);
  return (text) => clean(plain(text), names);
}

/** Whether a text holds a key that shows what it is by how it looks. */
export const holdsKey = (text: string): boolean =>
  shapes.some((shape) => text.search(shape) !== -1);

/** A text without keys, passwords and what names the person. `home` is their home folder. */
export const withoutSecrets = (text: string, home: string | null = null): string =>
  cleanerOf([text], home)(text);
