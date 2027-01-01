import { describe, expect, it } from "vite-plus/test";

import { checkBoundaries, findBoundaryProblems } from "./check-boundaries.ts";
import { temporaryRepository } from "./testkit.ts";

const apps = { combraton: "apps/server", "@combraton-base/web": "apps/web" };
const problemsIn = (path: string, ...lines: ReadonlyArray<string>) =>
  findBoundaryProblems([{ path, text: lines.join("\n") }], apps);
const from = (module: string) => `import { thing } from "${module}";`;

describe("findBoundaryProblems", () => {
  it.each([
    ["combraton/runner/src/a.ts", "@combraton/drawing"],
    ["combraton/server/src/a.ts", "@combraton/drawing"],
    ["combraton/server/src/a.ts", "@combraton/runner"],
    ["combraton/server/src/a.ts", "@combraton/memory/store"],
    ["combraton/web/src/a.tsx", "@combraton/drawing"],
    ["combraton/drawing/src/deep/a.ts", "../../src/own"],
    ["combraton/drawing/src/a.ts", "@combraton-base/contracts"],
    ["apps/server/src/combraton/a.ts", "@combraton/drawing"],
    ["apps/server/src/combraton/a.ts", "@combraton/runner"],
    ["apps/server/src/combraton/a.ts", "@combraton/memory"],
    ["apps/server/src/combraton/a.ts", "@combraton/server"],
    ["apps/server/src/combraton/a.ts", "@combraton/telegram"],
    ["combraton/telegram/src/a.ts", "@combraton/drawing/views"],
    ["apps/server/src/combraton/a.ts", "../ws.ts"],
    ["apps/server/src/combraton/deep/a.ts", "../own.ts"],
    ["apps/web/src/combraton/a.ts", "@combraton/drawing"],
    ["apps/web/src/combraton/a.ts", "../../../../combraton/web/src/panel"],
    ["apps/web/src/combraton/a.ts", "~/combraton/other"],
    ["apps/server/src/combraton/a.ts", "combraton/src/combraton/own"],
    ["apps/server/src/a.ts", "@combraton-base/web/src/combraton/theirs"],
    ["apps/server/src/a.ts", "./combraton/bridge"],
    ["packages/contracts/src/a.ts", "@combraton/drawing"],
    ["apps/web/src/combraton/a.tsx", "../../../../combraton/brand/mark.svg?raw"],
    ["combraton/scripts/a.ts", "../brand/credit.ts"],
    ["combraton/scripts/a.ts", "../upstream/seams.ts"],
    ["apps/web/vite.config.ts", "../../combraton/brand/product"],
    ["apps/server/vite.config.ts", "../../combraton/brand/product.ts"],
    ["apps/server/src/provider/providerCompatibility.ts", "../../../../combraton/brand/product.ts"],
  ])("lets %s import %s", (path, module) => {
    expect(problemsIn(path, from(module))).toEqual([]);
  });

  it("names the file, the line and the rule in words", () => {
    const problems = problemsIn(
      "combraton/drawing/src/a.ts",
      'import { one } from "./one";',
      "",
      from("@combraton/runner"),
    );

    expect(problems).toEqual([
      'combraton/drawing/src/a.ts:3: imports "@combraton/runner", but combraton/drawing may import none of our packages.',
    ]);
  });

  it.each([
    ["combraton/memory/a.ts", "@combraton/drawing", "may import none of our packages"],
    ["combraton/runner/a.ts", "@combraton/memory", "may import only drawing"],
    ["combraton/web/a.ts", "@combraton/server", "may import only drawing"],
    ["combraton/telegram/a.ts", "@combraton/server", "may import only drawing"],
    ["combraton/server/a.ts", "@combraton/web", "may import only drawing, runner, memory"],
    ["combraton/drawing/src/a.ts", "../../runner/src/b", "may import none of our packages"],
    ["combraton/server/a.ts", "combraton", "never imports from apps/"],
    ["combraton/web/a.ts", "@combraton-base/web/thing", "never imports from apps/"],
    ["combraton/web/a.ts", "~/components/ui/button", "never imports from apps/"],
    ["combraton/server/src/a.ts", "../../../apps/server/src/ws", "never imports from apps/"],
    ["combraton/server/a.ts", "../../apps/server/src/combraton/a", "never imports from apps/"],
    ["apps/server/src/ws.ts", "@combraton/server", "T3's code may not import our packages"],
    ["apps/web/src/main.tsx", "../../../combraton/web/x", "T3's code may not import our packages"],
    ["packages/shared/src/a.ts", "@combraton/drawing", "T3's code may not import our packages"],
    ["packages/contracts/src/a.ts", "@combraton/runner", "may import only drawing"],
    ["combraton/loose.ts", "combraton", "never imports from apps/"],
    [
      "apps/server/src/combraton/a.ts",
      "@combraton/web",
      "apps/server/src/combraton may import only drawing, runner, memory, server, telegram.",
    ],
    ["apps/web/src/combraton/a.ts", "@combraton/server", "may import only drawing, web, brand."],
    ["apps/web/src/combraton/a.ts", "@combraton/runner", "may import only drawing, web, brand."],
    ["apps/web/src/combraton/a.ts", "@combraton/memory", "may import only drawing, web, brand."],
    ["apps/server/src/combraton/a.ts", "../../../web/src/combraton/b", "may import only"],
    ["apps/web/src/combraton/a.ts", "../../../server/src/combraton", "may import only"],
    ["apps/web/src/combraton/a.ts", "combraton/src/combraton/b", "may import only"],
    ["apps/server/src/combraton/a.ts", "@combraton-base/web/src/combraton/b", "may import only"],
    ["apps/server/src/combraton/a.ts", "@combraton-base/web/combraton/b", "may import only"],
    ["apps/server/src/combraton/a.ts", "../../../../combraton/web/x", "may import only"],
    ["apps/web/src/anything.ts", "../../../combraton/brand/product", "T3's code may not import"],
    ["combraton/drawing/a.ts", "../brand/product", "may import none of our packages"],
    ["apps/server/src/combraton/a.ts", "../../../../combraton/brand/product", "may import only"],
    ["combraton/brand/a.ts", "@combraton/drawing", "may import none of our packages"],
    ["combraton/scripts/a.ts", "@combraton/runner", "may import only brand, upstream."],
    ["apps/web/vite.config.ts", "@combraton/drawing", "may import only brand."],
    ["apps/server/vite.config.ts", "@combraton/server", "may import only brand."],
  ])("stops %s from importing %s", (path, module, rule) => {
    const problems = problemsIn(path, from(module));

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${path}:1: imports "${module}"`);
    expect(problems[0]).toContain(rule);
  });

  it("sees every way of importing and reports all of them", () => {
    const problems = problemsIn(
      "combraton/drawing/a.ts",
      'export * from "@combraton/runner";',
      'export { a } from "@combraton/runner";',
      'const b = await import("@combraton/runner");',
      'type C = import("@combraton/runner").C;',
      'const d = require("@combraton/runner");',
      'import "@combraton/runner";',
      'import type { E } from "@combraton/runner";',
      '// import "@combraton/memory";',
      'const text = "import @combraton/memory";',
    );

    expect(problems.map((problem) => problem.split(":")[1])).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
    ]);
  });
});

describe("paths and names that are not imports", () => {
  it.each([
    'vi.mock("@combraton/runner", () => ({}));',
    'vi.doMock("@combraton/runner");',
    'const worker = new URL("../runner/src/worker.ts", import.meta.url);',
    'const folder = new URL("../../apps", import.meta.url);',
  ])("are read in %j", (code) => {
    expect(problemsIn("combraton/drawing/a.ts", code)).toHaveLength(1);
  });

  it.each([
    'new URL("worker.ts", import.meta.url);',
    'new URL("apps/own-folder", import.meta.url);',
    'new URL("https://example.com/x", import.meta.url);',
    'new URL("../runner", "https://example.com");',
    'other.mock("@combraton/runner");',
  ])("leave %j alone", (code) => {
    expect(problemsIn("combraton/drawing/a.ts", code)).toEqual([]);
  });
});

describe("checkBoundaries on a repository", () => {
  it("reads our code and the T3 files that name us, committed or not", () => {
    const { root, git, write } = temporaryRepository("boundaries");
    write("apps/web/package.json", '{ "name": "@combraton-base/web" }');
    write("apps/web/src/main.ts", from("@combraton/web"));
    git("add", "-A");
    write("combraton/drawing/a.ts", from("@combraton-base/web"));
    write("combraton/drawing/notes.md", from("@combraton-base/web"));

    expect(checkBoundaries(root).map((problem) => problem.split(":")[0])).toEqual([
      "apps/web/src/main.ts",
      "combraton/drawing/a.ts",
    ]);
  });

  it.each(["color.ui", "color.grep"])("still reads T3 files when git has %s=always", (setting) => {
    const { root, git, write } = temporaryRepository(setting);
    git("config", setting, "always");
    write("apps/web/src/main.ts", from("@combraton/web"));

    expect(checkBoundaries(root)).toHaveLength(1);
  });

  it("passes when nothing names us", () => {
    const { root, write } = temporaryRepository("untouched");
    write("apps/web/src/main.ts", from("react"));

    expect(checkBoundaries(root)).toEqual([]);
  });
});
