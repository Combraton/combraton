import { describe, expect, it } from "vite-plus/test";

import { checkDocs, findDocProblems } from "./check-docs.ts";
import { temporaryRepository } from "./testkit.ts";

const lines = (count: number) => "//\n".repeat(count);
const problemsIn = (path: string, ...code: ReadonlyArray<string>) =>
  findDocProblems([{ path, text: code.join("\n") }]);

describe("findDocProblems", () => {
  it("passes a package with a README, documented exports and short files", () => {
    const files = [
      { path: "combraton/drawing/package.json", text: "{}" },
      { path: "combraton/drawing/README.md", text: "# Drawing" },
      { path: "combraton/drawing/src/long.ts", text: lines(300) },
      { path: "AGENTS.md", text: "line\n".repeat(120) },
    ];

    expect(findDocProblems(files)).toEqual([]);
  });

  it.each([
    "/** Why. */\nexport function a() {}",
    "/** Why. */\n// a note for the linter\nexport const b = () => 1;",
    "/** Why. */\nexport const C = Schema.String;\nexport type C = typeof C.Type;",
    "/** Why. */\nexport function d(a: string): void;\nexport function d() {}",
    "function local() {}\ntype Local = string;\nconst e = () => 1;",
    "export const names = ['a'];\nexport const limit = 3;",
    'export { f } from "./f.ts";\nexport * from "./g.ts";',
    "export const layer = Layer.effect(Tag, Effect.gen(function* () {}));",
  ])("needs nothing more for %j", (code) => {
    expect(problemsIn("combraton/drawing/a.ts", code)).toEqual([]);
  });

  it("asks for no doc comments in tests", () => {
    expect(problemsIn("combraton/drawing/a.test.ts", "export function a() {}")).toEqual([]);
  });

  it("names the file, the line and what to write", () => {
    expect(problemsIn("combraton/drawing/a.ts", "", "export function draw() {}")).toEqual([
      'combraton/drawing/a.ts:2: exported function "draw" has no doc comment. Write /** what it is for and why */ right above it.',
    ]);
  });

  it.each([
    ["export async function a() {}", "function"],
    ["export default function a() {}", "function"],
    ["export default () => 1;", "function"],
    ["export const a = () => 1;", "function"],
    ["export const a = function () {};", "function"],
    ['export const a = Effect.fn("a")(function* () {});', "function"],
    ["export const a = memo(() => null);", "function"],
    ["const a = () => 1;\nexport { a };", "function"],
    ["function a() {}\nexport default a;", "function"],
    ["// not a doc comment\nexport function a() {}", "function"],
    ["/* not one either */\nexport function a() {}", "function"],
    ["export interface A {}", "type"],
    ["export type A = string;", "type"],
    ["export class A {}", "type"],
    ["export enum A {}", "type"],
    ["type A = string;\nexport type { A };", "type"],
  ])("fails %j", (code, kind) => {
    const problems = problemsIn("apps/web/src/combraton/a.tsx", code);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`exported ${kind}`);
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
      'combraton/runner/a.ts:1: exported type "A" has no doc comment. Write /** what it is for and why */ right above it.',
      'combraton/runner/a.ts:2: exported type "B" has no doc comment. Write /** what it is for and why */ right above it.',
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
    write("apps/server/src/ws.ts", "export type B = 2;\n" + lines(400));
    write("apps/server/AGENTS.md", "line\n".repeat(121));

    expect(checkDocs(root).map((problem) => problem.split(":")[0])).toEqual([
      "AGENTS.md",
      "apps/server/src/combraton/a.ts",
      "combraton/web",
    ]);
  });
});
