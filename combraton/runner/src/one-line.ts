// `cmd.exe` on Windows runs only the first line of what it is given, and signs that only `sh` knows are
// plain words for it. A green check would then prove less than it says, so several lines become one
// here, or the command does not run at all.

/** How the output of a command begins that never ran. */
export const COULD_NOT_RUN = "The command could not run.";

/** What the person reads when their lines cannot run on Windows. */
export const NOT_ONE_LINE =
  "The command could not run. Windows cannot read these lines one after the other. Write it on one line, with && between the parts.";

/** What the person reads when Windows does not know a sign in their command. */
export const notKnown = (sign: string) =>
  `The command could not run. It is written for macOS or Linux: Windows does not know ${sign} here. Write && between the parts, and put plain text in double quotes.`;

// After `echo start;` the rest would only be printed, `#` begins no comment and `$NAME` is no value. A
// `;` is right on Windows in a word like `/t:Clean;Build` or `PATH=a;b`.
const ONLY_SH = /;(?=[\s&]|$)|(?<=(?:^|\s)(?![/-][^\s;]*[:=])[^\s=;]*);|(?<!\S)#|\$(?:\w+|[?{(])|`/;

// These hold several lines together, or `cmd.exe` would not see what comes after them on one line.
const HOLDING =
  /(?:^|[&|(])\s*@?(?:(?:if|for|while|until|select|do|done|then|else|elif|fi|case|esac|function|rem|goto|export|trap|source)(?![\w.-])|set\s+-|\.\s|[:{}!])/i;

/** A line without what stands in quotation marks, as `cmd.exe` pairs them. */
const outsideQuotes = (line: string) => line.replace(/"[^"]*"/g, '""');

/** Whether each bracket and quotation mark that a line opens is closed in it. */
const isWhole = (line: string) => {
  const text = outsideQuotes(line);
  if (text.replaceAll('""', "").includes('"') || text.split("'").length % 2 === 0) return false;
  let open = 0;
  for (const sign of text) {
    if (sign === "(") open += 1;
    if (sign === ")") open -= 1;
    if (open < 0) return false;
  }
  return open === 0;
};

const goesOn = (line: string) => /(?:&&|\|)$/.test(line);

/** Whether a line means the same with others on one line. `%NAME%` is read before the first one runs. */
const standsAlone = (line: string) => {
  const text = outsideQuotes(line);
  const endsOpen = /(?:[\\^]|(?:^|[^&])&)$/.test(text);
  return !(HOLDING.test(text) || endsOpen || /^[&|]|<</.test(text) || /%[^%\s]+%/.test(line));
};

/** The lines of a command as one, or `null` when `cmd.exe` could read them in another way. */
const joined = (command: string) => {
  if (!/[\r\n]/.test(command)) return command;
  const lines = command
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  const [first, ...others] = lines;
  if (first === undefined || !lines.every(isWhole) || goesOn(lines.at(-1) ?? "")) return null;
  if (others.length === 0) return first;
  if (!lines.every(standsAlone)) return null;
  // Without a space: `set CI=true & npm test` would put the space into the variable.
  return others.reduce((all, line) => `${all}${goesOn(all) ? " " : "&"}${line}`, first);
};

/**
 * A command as one line for `cmd.exe`, which runs its lines as `sh` does: one after the other, with
 * the exit code of the last. Or the sentence that says why it cannot run on Windows.
 */
export const asOneLine = (
  command: string,
): { readonly line: string } | { readonly whyNot: string } => {
  const line = joined(command);
  if (line === null) return { whyNot: NOT_ONE_LINE };
  const sign = ONLY_SH.exec(outsideQuotes(line))?.[0];
  return sign === undefined ? { line } : { whyNot: notKnown(sign) };
};
