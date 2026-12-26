import { describe, expect, it } from "@effect/vitest";

import { asOneLine, NOT_ONE_LINE, notKnown } from "../src/one-line.ts";

describe("several lines for cmd.exe", () => {
  it.each([
    ["one line stays as it is", "if exist a (b) & echo %A%", "if exist a (b) & echo %A%"],
    ["a line break at the end", "npm test\n", "npm test"],
    ["two lines", "npm ci\nnpm test", "npm ci&npm test"],
    ["line ends of Windows", "npm ci\r\n\r\n  npm test\r\n", "npm ci&npm test"],
    ["a comment", "# Install first (it's slow\nnpm ci\nnpm test", "npm ci&npm test"],
    ["a line that goes on", "a &&\nb ||\nc |\nd\ne", "a && b || c | d&e"],
    ["brackets and signs in quotes", "node -e \"f('(')\"\n(a && b)", "node -e \"f('(')\"&(a && b)"],
    ["a name that begins like a word", "do-it.cmd\nformat a", "do-it.cmd&format a"],
  ])("%s", (_what, command, line) => {
    expect(asOneLine(command)).toEqual({ line });
  });

  it.each([
    ["a block of sh", "if test -f a\nthen b\nfi"],
    ["a loop before the last line", "while a\ndo b\ndone\nnpm test"],
    ["a block of cmd.exe", "if exist a (\nb\n)"],
    ["an if that would take the next line", "if exist a (b)\nnpm test"],
    ["a loop that would take the next line", "for %x in (*.js) do a\nnpm test"],
    ["a remark that would hide the next line", "a & rem b\nnpm test"],
    ["a label that would hide the next line", ":: a\nnpm test"],
    ["a here document", "cat <<END\na\nEND"],
    ["a text over two lines", 'node -e "a\nb"'],
    ["a text over two lines in sh", "node -e 'a\nb'"],
    ["two turned commands", "! (a\n) && ! (b\n)"],
    ["brackets that close another", "a) && (b\n"],
    ["a line cut with a backslash", "npm test \\\n--all"],
    ["a line cut with a caret", "npm test ^\n--all"],
    ["a program in the background", "server &\nnpm test"],
    ["an end that goes on", "npm ci\nnpm test &&"],
    ["a line that begins with a sign", "npm ci\n&& npm test"],
    ["set -e, which cmd.exe reads as a name", "set -e\nnpm ci\nnpm test"],
    ["an exit code that is read too early", "npm test\nexit %errorlevel%"],
    ["only a comment", "# npm test\n"],
  ])("refuses %s", (_what, command) => {
    expect(asOneLine(command)).toEqual({ whyNot: NOT_ONE_LINE });
  });

  it.each([
    ["echo start; npm test", ";"],
    ["npm ci\necho start; npm test", ";"],
    ["mkdir out;\nnpm test", ";"],
    ["npm test\nexit $?", "$?"],
    ["npm test\nexit $code", "$code"],
    ["npm test # all", "#"],
    ["cd $DIR\nnpm test", "$DIR"],
    ["cd ${DIR} && npm test", "${"],
    ["cd $(git rev-parse --show-toplevel) && npm test", "$("],
    ["cd `git rev-parse --show-toplevel` && npm test", "`"],
    ['echo "a; b"; npm test', ";"],
    ["echo start;npm test", ";"],
    ["cd web;npm test", ";"],
    ["npm ci\nmkdir out;npm test", ";"],
    ["npm test --silent;npm run lint", ";"],
    ["npm test -- --ci;npm run lint", ";"],
    ["# npm test", "#"],
  ])("refuses what only sh knows: %s", (command, sign) => {
    expect(asOneLine(command)).toEqual({ whyNot: notKnown(sign) });
  });

  it.each([
    "msbuild /t:Clean;Build",
    "msbuild /p:Kinds=a;b;c -t:Clean;Build -DX=a;b",
    "set PATH=C:\\tools;C:\\bin&& npm test",
    'powershell -c "$x = 1; exit $x"',
    'node -e "a(); b()"',
    "npm install me/tool#v2",
    "dir \\\\server\\c$ && npm test",
    'findstr /r "end$" a.txt',
    'sh -c "npm ci; npm test # all"',
  ])("keeps %s", (command) => {
    expect(asOneLine(command)).toEqual({ line: command });
    expect(asOneLine(`npm ci\n${command}`)).toEqual({ line: `npm ci&${command}` });
  });

  // It took ten seconds once, and that is longer than a test may take.
  it.each(["-;", "a=;", "-a:;"])("reads a very long line at once: %s", (start) => {
    const line = start + "a;".repeat(50_000) + "a";
    const isOption = start.includes(":") || start.includes("=");
    expect(asOneLine(line)).toEqual(isOption ? { line } : { whyNot: notKnown(";") });
  });
});
