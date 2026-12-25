// Test programs colour their output. The colours stand between the words and the numbers.
const colours = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
// The lines in which common test programs count: Vitest and Jest, Cargo, pytest, and Node's own.
const countingLine =
  /^(?:Tests:?\s|test result:|=*\s*\d+ (?:passed|failed)\b.* in [\d.]+m?s\b|[ℹ#] (?:pass|fail) \d+$)/;

const sumOf = (word: "pass" | "fail", lines: readonly string[]) => {
  const count = new RegExp(`(\\d+) ${word}ed\\b|^. ${word} (\\d+)$`);
  return lines.reduce((sum, line) => {
    const [, before, after] = count.exec(line) ?? [];
    return sum + Number(before ?? after ?? 0);
  }, 0);
};

const tests = (count: number) => (count === 1 ? "1 test" : `${count} tests`);

/**
 * The line on the card of a command that ended. It counts tests only when the output says so
 * itself, and only the exit code decides whether it passed.
 */
export function checkLine(exitCode: number | null, output: string): string {
  if (exitCode === null) return "Failed: the command did not run to its end.";
  const lines = output
    .replaceAll(colours, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => countingLine.test(line));
  const passed = sumOf("pass", lines);
  const failed = sumOf("fail", lines);
  if (exitCode !== 0) {
    if (failed > 0) return `Failed: ${failed} of ${passed + failed}`;
    return `Failed: the command ended with code ${exitCode}.`;
  }
  return passed > 0 && failed === 0 ? `${tests(passed)} passed.` : "The command passed.";
}
