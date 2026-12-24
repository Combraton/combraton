// Reads a shell text: its commands, its words, and where its paths lead. It knows no program.

/** One command, or a part of it, word by word. */
export type Words = readonly string[];

/** Whether one of these words is among them. */
export const has = (words: Words, ...wanted: Words): boolean =>
  words.some((word) => wanted.includes(word));

/** The words that are no flags. The value of a flag stays, unless the flag is named in `valued`. */
export const withoutFlags = (words: Words, ...valued: Words): Words =>
  words.filter((word, index) => !word.startsWith("-") && !valued.includes(words[index - 1] ?? ""));

/** The last part of a path. */
export const baseName = (path: string): string => path.split("/").at(-1) ?? "";

/** Stands in a word where a command starts between double quotes: `"$(git push)"`, or with backticks. */
export const COMMAND_IN_QUOTES = "$\uE001(";
/** Stands where such a command ends, when it was written with backticks. */
export const END_OF_BACKTICKS = "\uE002";

/** Cuts a shell text into its commands, and each command into words. Quotes are followed, comments left out. */
export function splitCommands(text: string): readonly Words[] {
  const commands: string[][] = [];
  let command: string[] = [];
  let word: string | null = null;
  let quote = "";
  let inBackticks = false;
  const endWord = () => {
    if (word !== null) command.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (command.length > 0) commands.push(command);
    command = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const sign = text.charAt(index);
    if (sign === "\\" && quote !== "'") {
      index += 1;
      if (text.charAt(index) !== "\n") word = (word ?? "") + text.charAt(index);
    } else if (quote !== "") {
      if (sign === quote) quote = "";
      else if (quote === '"' && sign === "`") {
        inBackticks = !inBackticks;
        word = (word ?? "") + (inBackticks ? COMMAND_IN_QUOTES : END_OF_BACKTICKS);
      } else if (quote === '"' && text.startsWith("$(", index)) {
        word = (word ?? "") + COMMAND_IN_QUOTES;
        index += 1;
      } else word = (word ?? "") + sign;
    } else if (sign === '"' || sign === "'") {
      quote = sign;
      inBackticks = false;
      word ??= "";
    } else if (sign === "&" && (word?.endsWith(">") || text.charAt(index + 1) === ">")) {
      word = (word ?? "") + sign;
    } else if (sign === "#" && word === null) {
      const end = text.indexOf("\n", index);
      index = end < 0 ? text.length : end - 1;
    } else if (/[;&|()`\n]/.test(sign)) endCommand();
    else if (/\s/.test(sign)) endWord();
    else word = (word ?? "") + sign;
  }
  endCommand();
  return commands;
}

/**
 * How many folders below the project folder a path ends, seen from `depth`. Below 0 it is outside,
 * and stays there. A path that starts with a variable or a blank can lead anywhere.
 */
export function depthAfter(path: string, depth: number): number {
  const inside = path.replace(/^\$\{?PWD\}?(?=\/|$)/, ".");
  if (/^([~/$\\]|\{\{|[a-z]:)/i.test(inside)) return -1;
  let now = depth;
  for (const part of inside.split("/")) {
    if (now < 0) return now;
    if (part === "..") now -= 1;
    else if (part !== "" && part !== ".") now += 1;
  }
  return now;
}
