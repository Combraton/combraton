// Values that are secret because of what stands before them: a name, a tag or a command.

/** What stands where something was taken out. */
export const hidden = "[hidden]";

// `pass` and `auth` count where a part of a name begins or ends with them: not in "passed: 38".
const passOrAuth = /(?:pass|auth)$|^(?:passw|passphrase|passcode|authori[sz]|authtoken|authkey)/i;

const isSecretName = (name: string): boolean =>
  /key|cookie|credential|secret|token|pwd/i.test(name) ||
  name.split(/[_.:-]|(?<=[a-z0-9])(?=[A-Z])/).some((part) => passOrAuth.test(part));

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
  isFirst: boolean;
}

// Whether this line still belongs to the value of the name above it.
function isUnder(line: string, column: number, below: Below): boolean {
  if (column > below.column) return true;
  if (column === below.column && line.startsWith("- ", column)) return true;
  return below.isFirst && alone.test(line);
}

// Hides the values that stand on the lines under their name.
function hideBelow(text: string): string {
  let below: Below | null = null;
  // How many more lines may bring the value of a name that was given.
  let pair = 0;
  const hide = (line: string): string => {
    const column = line.search(/\S/);
    if (below) {
      if (column === -1) return line;
      if (isUnder(line, column, below)) {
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
      below = { column: value[1]?.search(/["'v]/i) ?? 0, isFirst: true };
      return line;
    }
    const named = names.exec(line);
    if (named) pair = isSecretName(named[1] ?? "") ? 3 : 0;
    const opened = opens.exec(line);
    if (opened && isSecretName(opened[2] ?? "")) {
      below = { column: opened[1]?.length ?? 0, isFirst: true };
    }
    return line;
  };
  return text.split("\n").map(hide).join("\n");
}

// Spaces, also over a line that ends in `\`.
const space = String.raw`(?:[ \t]|\\\r?\n)*`;
// `name=value`, `name: value` and `"name": "value"`.
const attached = new RegExp(String.raw`(?:\\*["'])?${space}(?:=>|:=|[=:])${space}`, "y");
// `--name value`.
const flagged = /(?:[ \t]|\\\r?\n)+(?!-)/y;
// A header says what kind its value is, and the value comes after that word.
const kind = /(?:bearer|basic|token|bot|digest|apikey)[ \t]+/iy;
// In quotes, also escaped ones, up to the closing quote. Else up to the end of the word.
const quoted = /(\\*["'])(?:\\[\s\S]|[^\\\n])*?\1/y;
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
  const inQuotes = at(quoted, text, start);
  if (inQuotes) {
    const quote = inQuotes[1]?.length ?? 0;
    return { from: start + quote, to: start + inQuotes[0].length - quote };
  }
  const word = at(bare, text, start);
  return word ? { from: start, to: start + word[0].length } : null;
}

// The value behind the name that ends at `end`.
function valueAfter(text: string, name: string, end: number): Span | null {
  const link = at(attached, text, end) ?? (name.startsWith("--") ? at(flagged, text, end) : null);
  if (!link) return null;
  const start = end + link[0].length;
  if (/cookie/i.test(name) && link[0].includes(":")) {
    const line = at(restOfLine, text, start);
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
  return isPlace ? null : found;
}

function hideAttached(text: string): string {
  let out = "";
  let done = 0;
  for (const { 0: name, index } of text.matchAll(/(?<![\w.-])[\w.-]+/g)) {
    if (index < done || !isSecretName(name)) continue;
    const value = valueAfter(text, name, index + name.length);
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

/** A text without the values that a name, a tag or a command marks as secret. */
export function hideNamedValues(text: string): string {
  const tagged = hideBelow(text).replace(
    /(<([\w.:-]+)(?:\s[^<>]*)?>)([^<]+)(?=<\/)/g,
    (all, tag: string, name: string) => (isSecretName(name) ? `${tag}${hidden}` : all),
  );
  return (
    hideAttached(tagged)
      // A command may go on over lines that end in `\`.
      .split(/(?<!\\\r?)\n/)
      .map(hideInCommand)
      .join("\n")
      .split("\n")
      .map((line) => (isNetrc(line) ? line.replace(netrc, `$1$2${hidden}`) : line))
      .join("\n")
  );
}
