// oxlint-disable effecttsgo/node-builtin-import -- reads and writes a small made up build on disk
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";

import { buildWhenChanged } from "./build-app.ts";
import { temporaryRepository } from "./testkit.ts";

it("builds again only when the code changed or the built app is gone", () => {
  const { root, git, write } = temporaryRepository("build-app");
  write(".gitignore", "dist\n");
  write("app.ts", "one");
  git("add", ".");
  git("commit", "--quiet", "--message", "start");
  let builds = 0;
  const build = () => {
    builds += 1;
    write("apps/server/dist/bin.mjs", "built");
  };
  const buildsAfter = (change: () => void) => {
    change();
    buildWhenChanged(root, build);
    return builds;
  };

  expect(buildsAfter(() => {})).toBe(1);
  expect(buildsAfter(() => {})).toBe(1);
  expect(buildsAfter(() => write("app.ts", "two"))).toBe(2);
  expect(buildsAfter(() => write("new.ts", "one"))).toBe(3);
  expect(buildsAfter(() => write("new.ts", "two"))).toBe(4);
  // Git's own bookkeeping changes no file.
  expect(buildsAfter(() => git("add", "."))).toBe(4);
  expect(buildsAfter(() => git("commit", "--quiet", "--message", "more"))).toBe(4);
  expect(buildsAfter(() => NodeFS.rmSync(NodePath.join(root, "app.ts")))).toBe(5);
  expect(buildsAfter(() => NodeFS.rmSync(NodePath.join(root, "apps/server/dist/bin.mjs")))).toBe(6);
  expect(buildsAfter(() => {})).toBe(6);
});

it("builds again after a build that failed", () => {
  const { root, git, write } = temporaryRepository("build-app-failed");
  write("app.ts", "one");
  git("add", ".");
  git("commit", "--quiet", "--message", "start");
  const fail = () => {
    write("apps/server/dist/bin.mjs", "half built");
    throw new Error("the build failed");
  };
  let built = false;

  expect(() => buildWhenChanged(root, fail)).toThrow("the build failed");
  buildWhenChanged(root, () => {
    built = true;
  });
  expect(built).toBe(true);
});
