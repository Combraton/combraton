import { describe, expect, it } from "vite-plus/test";

import { checkName } from "./check-name.ts";
import { temporaryRepository } from "./testkit.ts";

// In two parts, because the check reads this file too.
const THEIR_PACKAGE = ["@", "t3tools/x"].join("");

/** What the check says about a repository that holds one file. */
function problemsWith(path: string, text: string) {
  const { root, write } = temporaryRepository(path.replaceAll("/", "-"));
  write(path, text);
  return checkName(root);
}

describe("T3's name in the source", () => {
  it.each([
    ["a text", "apps/web/src/a.ts", 'const a = 1;\nconst title = "T3 Code";\n', "a.ts:2: "],
    [
      "a package",
      "packages/x/package.json",
      `{\n  "name": "${THEIR_PACKAGE}"\n}\n`,
      "package.json:2: ",
    ],
    ["a path", "apps/server/src/t3Mcp.ts", "", "apps/server/src/t3Mcp.ts: "],
    ["a folder", "packages/t3-tools/a.ts", "", "packages/t3-tools/a.ts: "],
  ])("is found in %s", (_, path, text, where) => {
    const problems = problemsWith(path, text);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(where);
  });

  it("is found where a line break splits it", () => {
    expect(problemsWith("docs/a.md", "This is T3\nCode.\n")).toHaveLength(1);
  });

  it.each([
    ["our name", "apps/web/src/ours.ts", 'const title = "Combraton";'],
    ["the licence", "LICENSE", "Copyright T3 Tools Inc."],
    ["our own notes", "combraton/docs/design.md", "Built on T3 Code."],
    ["a picture", "docs/a.png", "\0T3 Code"],
  ])("is not reported for %s", (_, path, text) => {
    expect(problemsWith(path, text)).toEqual([]);
  });
});
