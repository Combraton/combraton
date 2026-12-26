// Values that are secret because of what stands before them: a name, a tag or a command.

/** What stands where something was taken out. */
export const hidden = "[hidden]";

// `pass` and `auth` count where a part of a name begins or ends with them: not in "passed: 38"
// or "bypass: true".
const passOrAuth = /(?:(?<!by)pass|auth)$|^(?:passphrase|passcode|authori[sz]|authtoken|authkey)/i;

// An error's name, such as `KeyError`, is no secret: what follows it is the reason.
const isSecretName = (name: string): boolean =>
  !/(?:Error|Exception)$/.test(name) &&
  (/key|cookie|credential|secret|token|pwd|passw/i.test(name) ||
    name.split(/[_.:-]|(?<=[a-z0-9])(?=[A-Z])/).some((part) => passOrAuth.test(part)));

/** How much is hidden: too much rather than too little, or only what is a key or a password. */
export type Hides = "tooMuch" | "onlyKeys";

// A word that holds "key" and has nothing to do with a secret.
const otherKeys = /key(?:words?|board|frame|down|up|press)|(?:hot|mon|tur)keys?/gi;
const secretNames = (hides: Hides) => (name: string) =>
  isSecretName(hides === "tooMuch" ? name : name.replace(otherKeys, ""));

// A name that ends its line: the value stands below. `|` and `>` begin a YAML block. No two runs of
// spaces stand side by side, here or below, since a long line would then take minutes.
const opens =
  /^([ \t]*(?:-[ \t]+)?)\\?["']?([\w.-]+)\\?["']?[ \t]*[:=][ \t]*(?:(?:[|>][-+\d]*|[[{])[ \t]*)?\r?$/;
// `name: DB_PASSWORD`, whose value follows as `value: …`.
const names =
  /^[ \t]*(?:-[ \t]+)?["']?(?:name|key)["']?[ \t]*[:=][ \t]*["']?([\w.-]+)["']?,?[ \t]*\r?$/i;
const valueLine = /^([ \t]*(?:-[ \t]+)?["']?value["']?[ \t]*[:=][ \t]*)([\s\S]*)$/i;
// One word or one string alone on its line.
const alone = /^[ \t]*(?:"[^"\n]*"|'[^'\n]*'|\S+),?[ \t]*\r?$/;

interface Below {
  readonly column: number;
  /** After `|` or `>`, where the value may have many words. */
  readonly isBlock?: boolean;
  isFirst: boolean;
}

// Whether this line still belongs to the value of the name above it.
function isUnder(line: string, column: number, below: Below): boolean {
  if (column > below.column) return true;
  if (column === below.column && line.startsWith("- ", column)) return true;
  return below.isFirst && alone.test(line);
}

// What a diff or a numbered listing puts in front of each line. `- ` begins a list in YAML.
const margin = /^(?:[ \t]*\d+(?:\t|[ \t]*[|→][ \t]?)|\d+[:-](?=[ \t]|[\w"'-]+:)|\+|-(?! [^ ]))?/;

// Hides the values that stand on the lines under their name.
function hideBelow(text: string, hides: Hides): string {
  const isSecret = secretNames(hides);
  // "Keys:" may stand over a list in plain words. A value is one word, or stands in a block.
  const isPlain = (line: string) =>
    hides === "onlyKeys" && !below?.isBlock && !alone.test(line.replace(/^[ \t]*-[ \t]+/, ""));
  let below: Below | null = null;
  // How many more lines may bring the value of a name that was given.
  let pair = 0;
  const hide = (line: string): string => {
    const column = line.search(/\S/);
    if (below) {
      if (column === -1) return line;
      if (isUnder(line, column, below) && !isPlain(line)) {
        below.isFirst = false;
        return `${line.slice(0, column)}${hidden}`;
      }
      below = null;
    }
    const value = pair > 0 ? valueLine.exec(line) : null;
    pair -= 1;
    if (value) {
      pair = 0;
      const after = value[2]?.trim() ?? "";
      if (!/^(?:[|>][-+\d]*)?$/.test(after)) return `${value[1]}${hidden}`;
      below = { column: value[1]?.search(/["'v]/i) ?? 0, isFirst: true, isBlock: true };
      return line;
    }
    const named = names.exec(line);
    if (named) pair = isSecret(named[1] ?? "") ? 3 : 0;
    const opened = opens.exec(line);
    if (opened && isSecret(opened[2] ?? "")) {
      const isBlock = /[|>][-+\d]*[ \t]*\r?$/.test(line);
      below = { column: opened[1]?.length ?? 0, isFirst: true, isBlock };
    }
    return line;
  };
  const behindMargin = (line: string) => {
    const front = margin.exec(line)?.[0] ?? "";
    return front + hide(line.slice(front.length));
  };
  return text.split("\n").map(behindMargin).join("\n");
}

// Spaces, also over a line that ends in `\`.
const space = String.raw`(?:[ \t]|\\\r?\n)*`;
// `name=value`, `name: value` and `"name": "value"`, also with the marks of Markdown around them.
const marked = String.raw`(?:[*_\x60]+(?=[ \t])${space})?`;
const attached = new RegExp(
  String.raw`(?:\\*["'])?[*\x60]*${space}(?:=>|:=|=|:(?!:))${space}${marked}`,
  "y",
);
// `--name value`, and `NAME value` as commands and settings write it.
const flagged = /(?:[ \t]|\\\r?\n)+(?![-|(])/y;
// After a space, these are the words of a sentence: "API_KEY is not set".
const sentence =
  /^(?:a|an|and|are|by|can|env|environment|for|from|has|have|in|is|may|missing|must|not|of|or|required|should|the|to|undefined|variable|was|were)$/i;

// After a sign, these too: "Password: at least 8 letters".
const afterSign = /^(?:at|it|no|only|that|they|this|we|when|with|you)$/i;
// What stands after a sign and is no secret: a type, or a place in code that holds the value.
const inCode = /^(?:(?:string|number|boolean|true|false|null)\W*|\$?\{[\w.$]+\}\W*)$/;

// Whether a space is enough between this name and its value: an option, a name with `_` or one in
// capitals. The name of a test is followed by its result, not by a value.
const takesSpace = (name: string): boolean =>
  name.startsWith("--") ||
  (!name.startsWith("test_") &&
    (name.includes("_") || (/[A-Z]/.test(name) && !/[a-z]/.test(name))));
// A header says what kind its value is, and the value comes after that word.
const kind = /(?:bearer|basic|token|bot|digest|apikey)[ \t]+/iy;
// In quotes, also escaped ones, up to the closing quote. A string may go on over lines, but not for
// ever: an apostrophe opens none. Else up to the end of the word.
const quoted = /(\\*["'\x60])(?:\\[\s\S]|[^\\\n])*?\1/y;
const overLines = /(\\*["'\x60])(?:\\[\s\S]|[^\\]){0,500}?\1/y;
const bare = /(?:\\\r?\n[ \t]*|[^\s\\]+|\\)+/y;
const restOfLine = /[^\n]+/y;

const at = (pattern: RegExp, text: string, index: number) => {
  pattern.lastIndex = index;
  return pattern.exec(text);
};

interface Span {
  readonly from: number;
  readonly to: number;
}

function valueFrom(text: string, start: number): Span | null {
  const inQuotes = at(quoted, text, start) ?? at(overLines, text, start);
  if (inQuotes) {
    const quote = inQuotes[1]?.length ?? 0;
    return { from: start + quote, to: start + inQuotes[0].length - quote };
  }
  const word = at(bare, text, start);
  return word ? { from: start, to: start + word[0].length } : null;
}

// The value behind the name that ends at `end`.
function valueAfter(text: string, name: string, end: number, hides: Hides): Span | null {
  const signed = at(attached, text, end);
  const link = signed ?? (takesSpace(name) ? at(flagged, text, end) : null);
  if (!link) return null;
  const start = end + link[0].length;
  if (/cookie/i.test(name) && link[0].includes(":")) {
    const line = at(restOfLine, text, start);
    if (hides === "onlyKeys" && !line?.[0].includes("=")) return null;
    return line && { from: start, to: start + line[0].length };
  }
  const said = at(kind, text, start);
  const found = (said && valueFrom(text, start + said[0].length)) ?? valueFrom(text, start);
  // A file that holds such a word, with a line number behind it, is no secret.
  const isPlace =
    found !== null &&
    link[0] === ":" &&
    /\.[a-z]{1,4}$/i.test(name) &&
    /^\d+(?::\d+)?\W*$/.test(text.slice(found.from, found.to));
  const value = found ? text.slice(found.from, found.to) : "";
  const isSentence = (!signed || hides === "onlyKeys") && sentence.test(value);
  const isCode = hides === "onlyKeys" && (afterSign.test(value) || inCode.test(value));
  return isPlace || isSentence || isCode ? null : found;
}

// In `?token=x&page=2` the value ends at the `&`. A name may hold others: `user[password]`.
const hideInQuery = (text: string): string =>
  text.replace(/([?&]([^\s?&#="'<>]+)=)[^\s&#"'<>]+/g, (all, name: string, words: string) =>
    words.split(/[^\w.-]+/).some(secretNames("onlyKeys")) ||
    /(?:^|[_-])sig(?:nature)?$/i.test(words)
      ? `${name}${hidden}`
      : all,
  );

// Whether a pattern for addresses has looked at the value already: of a query, or after a user.
const isInAddress = (text: string, from: number, end: number): boolean =>
  (/[?&]/.test(text.charAt(from - 1)) && text[end] === "=") || text.slice(from - 3, from) === "://";

function hideAttached(text: string, hides: Hides): string {
  const isSecret = secretNames(hides);
  let out = "";
  let done = 0;
  for (const { 0: name, index } of text.matchAll(/(?<![\w.-])[\w.-]+/g)) {
    if (index < done || !isSecret(name)) continue;
    const end = index + name.length;
    if (hides === "onlyKeys" && isInAddress(text, index, end)) continue;
    const value = valueAfter(text, name, end, hides);
    if (!value) continue;
    out += text.slice(done, value.from) + hidden;
    done = value.to;
  }
  return out + text.slice(done);
}

// The programs whose short options `-p` and `-a` take a password.
const client = /(?<![\w-])(?:docker[ \t]+login|mysql\w*|mariadb|sshpass|redis-cli)(?!\w)/;
const short = /(?<!\S)(-[pa](?:[ \t]|\\\r?\n)*)("[^"\n]*"|'[^'\n]*'|[^\s"']+)/g;
const netrc = /(?<![\w.-])(password|passwd)([ \t]+)\S+/g;
const isNetrc = (line: string) =>
  /(?<!\S)(?:machine|login)[ \t]/.test(line) || /^[ \t]*passw(?:ord|d)[ \t]+\S+[ \t]*$/.test(line);

function hideInCommand(line: string): string {
  const program = client.exec(line);
  if (!program) return line;
  const after = program.index + program[0].length;
  return line.slice(0, after) + line.slice(after).replace(short, `$1${hidden}`);
}

// `PASSWORD 'x'` and `IDENTIFIED BY 'x'`, as SQL writes it.
const sql =
  /\b((?:password|identified(?:[ \t]+with[ \t]+\w+)?[ \t]+by(?:[ \t]+password)?)[ \t]+(["']))(?:(?!\2)[^\n])*(?=\2)/gi;

// In a table, the cell after one that ends in a secret name.
function inTable(line: string, isSecret: (name: string) => boolean): string {
  if (!/^[ \t]*\|/.test(line)) return line;
  const cells = line.split("|");
  const isName = (cell: string) =>
    isSecret(cell.split(/[^\w.-]+/).findLast((word) => word !== "") ?? "");
  return cells
    .map((cell, at) => (cell.trim() && isName(cells[at - 1] ?? "") ? ` ${hidden} ` : cell))
    .join("|");
}

/** A text without the values that a name, a tag or a command marks as secret. */
export function hideNamedValues(text: string, hides: Hides): string {
  const isSecret = secretNames(hides);
  const asked = hides === "onlyKeys" ? hideInQuery(text) : text;
  const tagged = hideBelow(asked, hides).replace(
    /(<([\w.:-]+)(?:\s[^<>]*)?>)([^<]+)(?=<\/)/g,
    (all, tag: string, name: string) => (isSecret(name) ? `${tag}${hidden}` : all),
  );
  return (
    hideAttached(tagged.replace(sql, `$1${hidden}`), hides)
      // A command may go on over lines that end in `\`.
      .split(/(?<!\\\r?)\n/)
      .map(hideInCommand)
      .join("\n")
      .split("\n")
      .map((line) => (isNetrc(line) ? line.replace(netrc, `$1$2${hidden}`) : line))
      .map((line) => inTable(line, isSecret))
      .join("\n")
  );
}
