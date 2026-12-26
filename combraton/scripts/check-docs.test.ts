import { describe, expect, it } from "vite-plus/test";

import { checkDocs, findDocProblems } from "./check-docs.ts";
import { temporaryRepository } from "./testkit.ts";

const lines = (count: number) => "//\n".repeat(count);
const readme = [
  "## What it is",
  "## How to use it",
  "## Rules",
  "## Where things are",
  "## How to test it",
];
const problemsIn = (path: string, ...code: ReadonlyArray<string>) =>
  findDocProblems([{ path, text: code.join("\n") }]);

describe("findDocProblems", () => {
  it("passes a package with a README, documented exports and short files", () => {
    const files = [
      { path: "combraton/drawing/package.json", text: "{}" },
      { path: "combraton/drawing/README.md", text: ["# Drawing", ...readme].join("\n\n") },
      { path: "combraton/drawing/src/long.ts", text: lines(300) },
      { path: "AGENTS.md", text: "line\n".repeat(120) },
    ];

    expect(findDocProblems(files)).toEqual([]);
  });

  it.each([
    "/** Why. */\nexport function a() {}",
    "/** Why. */\n// a note for the linter\nexport const b = () => 1;",
    "/**\n * Why.\n */\nexport const limit = 3;",
    "/** Why. */\nexport const C = Schema.String;\nexport type C = typeof C.Type;",
    "/** Why. */\nexport function d(a: string): void;\nexport function d() {}",
    "/** Why. */\nexport const { e, f } = make();",
    "/** What this file is. */\n\n/** Why. */\nexport const g = 1;",
    "function local() {}\ntype Local = string;\nconst h = () => 1;",
    'export { i } from "./i.ts";\nexport * from "./j.ts";\nexport * as k from "./k.ts";',
    'import { l } from "./l.ts";\nexport { l };\nexport default l;',
  ])("needs nothing more for %j", (code) => {
    expect(problemsIn("combraton/drawing/a.ts", code)).toEqual([]);
  });

  const withReadme = (text: string) =>
    findDocProblems([
      { path: "combraton/drawing/package.json", text: "{}" },
      { path: "combraton/drawing/README.md", text },
    ]);

  it("takes the five headings of a README in any order", () => {
    expect(withReadme(readme.toReversed().join("\r\n"))).toEqual([]);
  });

  it("names the headings a README lacks", () => {
    expect(withReadme("## Rules\n### What it is\nHow to use it\n## How to test it\n")).toEqual([
      "combraton/drawing/README.md: lacks these headings: ## What it is, ## How to use it, ## Where things are.",
    ]);
  });

  it("does not take an empty README", () => {
    expect(withReadme("")).toHaveLength(1);
  });

  it("asks for no doc comments in tests", () => {
    expect(problemsIn("combraton/drawing/a.test.ts", "export function a() {}")).toEqual([]);
  });

  it("names the file, the line and what to write", () => {
    expect(problemsIn("combraton/drawing/a.ts", "", "export function draw() {}")).toEqual([
      'combraton/drawing/a.ts:2: exported "draw" has no doc comment. Write /** what it is for and why */ right above it.',
    ]);
  });

  it.each([
    ["export async function a() {}", "a"],
    ["export default function a() {}", "a"],
    ["export default () => 1;", "default"],
    ["export default (() => 1) as Foo;", "default"],
    ["export const a = () => 1;", "a"],
    ["export const a = (() => 1) as Foo;", "a"],
    ["export const a = memo(forwardRef(() => null));", "a"],
    ["export const a = ['a'];", "a"],
    ["const a = () => 1;\nexport { a };", "a"],
    ["function a() {}\nexport default a;", "a"],
    ["function a() {}\nexport const b = a;", "b"],
    ["export interface A {}", "A"],
    ["export type A = string;", "A"],
    ["export class A {}", "A"],
    ["export enum A {}", "A"],
    ["export namespace A {}", "A"],
    ["type A = string;\nexport type { A };", "A"],
    ["// not a doc comment\nexport function a() {}", "a"],
    ["/* not one either */\nexport function a() {}", "a"],
    ["/** */\nexport const a = 1;", "a"],
    ["/**\n *\n */\nexport const a = 1;", "a"],
    ["/** What this file is. */\n\nexport const a = 1;", "a"],
    ["/** Why. */\n// a note\n\nexport const a = 1;", "a"],
    ["/** About something else. */\n/* the last comment counts */\nexport const a = 1;", "a"],
  ])("fails %j", (code, name) => {
    const problems = problemsIn("combraton/web/a.tsx", code);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`exported "${name}" has no doc comment`);
  });

  it("asks for a comment for every name taken apart from one value", () => {
    const problems = problemsIn("combraton/drawing/a.ts", "export const { a, b: [c] } = make();");

    expect(problems.map((problem) => problem.split('"')[1])).toEqual(["a", "c"]);
  });

  it("reports every problem, not only the first", () => {
    const files = [
      { path: "combraton/runner/package.json", text: "{}" },
      { path: "combraton/runner/a.ts", text: "export type A = 1;\nexport type B = 2;" },
      { path: "combraton/runner/run.sh", text: "true\n".repeat(301) },
      { path: "combraton/AGENTS.md", text: "line\n".repeat(121) },
    ];

    expect(findDocProblems(files)).toEqual([
      "combraton/runner: a package needs a README.md with these headings: What it is, How to use it, Rules, Where things are, How to test it.",
      'combraton/runner/a.ts:1: exported "A" has no doc comment. Write /** what it is for and why */ right above it.',
      'combraton/runner/a.ts:2: exported "B" has no doc comment. Write /** what it is for and why */ right above it.',
      "combraton/runner/run.sh: has 301 lines, and a code file of ours has at most 300. Split it.",
      "combraton/AGENTS.md: has 121 lines, and an AGENTS.md has at most 120. Move the details into docs.",
    ]);
  });

  it("does not limit the length of notes and data", () => {
    const files = [
      { path: "combraton/docs/decisions.md", text: lines(500) },
      { path: "combraton/docs/data.json", text: lines(500) },
    ];

    expect(findDocProblems(files)).toEqual([]);
  });
});

describe("checkDocs on a repository", () => {
  it("reads our folders and the root AGENTS.md, and leaves T3's code alone", () => {
    const { root, write } = temporaryRepository("docs");
    write("AGENTS.md", "line\n".repeat(121));
    write("combraton/web/package.json", "{}");
    write("apps/server/src/combraton/a.ts", "export type A = 1;");
    write("apps/web/src/combraton/b.ts", "");
    write("apps/server/src/ws.ts", "export type B = 2;\n" + lines(400));
    write("apps/server/AGENTS.md", "line\n".repeat(121));

    expect(checkDocs(root).map((problem) => problem.split(":")[0])).toEqual([
      "AGENTS.md",
      "apps/server/src/combraton/README.md",
      "apps/server/src/combraton/a.ts",
      "apps/web/src/combraton/README.md",
      "combraton/web",
    ]);
  });
});
