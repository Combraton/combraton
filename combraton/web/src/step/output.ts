// Reading what a command printed.

/** The end of an output, which is where programs say what failed. */
export const lastLines = (output: string, count: number): string =>
  output.trimEnd().split("\n").slice(-count).join("\n");

// A line that begins so says that its test passed, whatever other words stand in it.
const passed = /^(?:✓|✔|ok\b|PASS\b)/;
// The marks with which common test runners say that something failed. A word like "error" is in
// the names of many tests that pass, so it marks nothing.
const failed = /^(?:×|not ok\b)|[✗✕✘✖]|\bFAIL(?:ED)?\b/;

/** The first line of an output that is marked as the one that failed, or `null` when none is. */
export function failingLine(output: string): number | null {
  const at = output.split("\n").findIndex((line) => {
    const text = line.trim();
    return !passed.test(text) && failed.test(text);
  });
  return at === -1 ? null : at;
}
