// oxlint-disable effecttsgo/node-builtin-import -- reads and writes a small made up build on disk
import * as NodeChildProcess from "node:child_process";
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

it("says that the build failed, without a stack trace of its own", () => {
  const { root, write } = temporaryRepository("build-app-script");
  for (const file of ["build-app.ts", "repository.ts"]) {
    const source = NodeFS.readFileSync(NodePath.join(import.meta.dirname, file), "utf8");
    write(`combraton/scripts/${file}`, source);
  }
  // A stand-in for the build tool that says why and fails.
  write("stand-ins/vp", "#!/bin/sh\necho 'a type error' >&2\nexit 1\n");
  NodeFS.chmodSync(NodePath.join(root, "stand-ins/vp"), 0o755);
  write("stand-ins/vp.cmd", "@echo a type error>&2\r\n@exit /b 1\r\n");
  // On Windows, git is not in a folder that every computer has.
  const programs = NodePath.sep === "/" ? ["/usr/bin", "/bin"] : [process.env.PATH];

  const result = NodeChildProcess.spawnSync(process.execPath, ["combraton/scripts/build-app.ts"], {
    cwd: root,
    encoding: "utf8",
    env: { PATH: [NodePath.join(root, "stand-ins"), ...programs].join(NodePath.delimiter) },
  });

  expect(result.stderr.replaceAll("\r\n", "\n")).toBe(
    "a type error\nThe build failed. The reason is above.\n",
  );
  expect(result.status).toBe(1);
});
