// Reading what a command printed.

/** The end of an output, which is where programs say what failed. */
export const lastLines = (output: string, count: number): string =>
  output.trimEnd().split("\n").slice(-count).join("\n");

// The words with which common programs begin to say that something is wrong.
const wrong = /✗|✕|✘|×|^not ok\b|\b(?:fail|failed|failure|error|expected|assertion|panicked)\b/i;
const nothingWrong = /\b(?:0 (?:failed|failures|errors)|fail 0)\b/i;

/** The first line of an output that says what went wrong, or `null` when none does. */
export function failingLine(output: string): number | null {
  const at = output
    .split("\n")
    .findIndex((line) => wrong.test(line.trim()) && !nothingWrong.test(line));
  return at === -1 ? null : at;
}
