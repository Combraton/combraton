// Links that lead out of the project. A command in a run must never reach the real files there.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make links and look at them themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import { asGit } from "./folderCopy.ts";
import {
  git,
  layerFolders,
  link,
  makeOutside,
  makeRun,
  mergeSeen,
  read,
  readFiles,
  runIn,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };

const leadsOut: Record<string, (folder: string, outside: string, run: string) => string> = {
  "with an absolute path": (folder, outside) => {
    link(folder, "data", `${outside}/real`);
    return `${outside}/real`;
  },
  "to one file": (folder, outside) => {
    link(folder, "src/settings.env", `${outside}/secrets.env`);
    return `${outside}/secrets.env`;
  },
  "over a second link": (folder, outside) => {
    link(outside, "again", "real");
    link(folder, "data", `${outside}/again`);
    return `${outside}/real`;
  },
  "into the person's own project": (folder) => {
    link(folder, "own", `${folder}/src`);
    return `${folder}/src`;
  },
  "with dots": (folder, outside, run) => {
    const fromRoot = outside.slice(NodePath.parse(outside).root.length);
    // Windows follows no link above the root of a disk.
    const up = onWindows ? NodePath.relative(run, outside) : `${"../".repeat(40)}${fromRoot}`;
    link(folder, "data", `${up}/real`);
    return `${outside}/real`;
  },
};

it.live.each(Object.entries(leadsOut))(
  "does not start with a link that leads out %s",
  ([, make]) =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      const { worktreesDir } = yield* ServerConfig.ServerConfig;
      const target = make(
        folder,
        outside,
        NodePath.join(worktreesDir, "combraton-runs/run-1/files"),
      );
      const before = [readFiles(outside), readFiles(folder)];
      const prepareCommand = "rm -rf data/* own/* src/*; echo > src/settings.env";
      for (const commit of [false, true]) {
        if (commit) {
          yield* git(folder, "add", "--all");
          yield* git(folder, "commit", "--quiet", "-m", "A link");
        }
        const { why, message } = yield* Effect.flip(makeRun(folder, { prepareCommand }));
        expect(why).toBe("failed");
        expect(message).toContain(`leads to ${NodePath.normalize(target)}, outside`);
        expect(message).toContain("could change the real files there");
        // For a link that git never had, this command only fails.
        expect(message.includes("git rm --cached")).toBe(commit);
        expect(message.includes("and commit that")).toBe(commit);
      }
      expect([readFiles(outside), readFiles(folder)]).toEqual(before);
      expect(yield* git(folder, "for-each-ref", "refs/combraton")).toBe("");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "starts with links that lead nowhere, stay inside, or lead to a device",
  () =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      link(folder, "dead", `${outside}/not there`);
      link(folder, "dead too", "not/there");
      link(folder, "circle", "circle");
      link(folder, "inside", "src/deep ü");
      link(folder, "src/up", "../kept.txt");
      link(folder, "nothing", "/dev/null");
      const fromRoot = outside.slice(NodePath.parse(outside).root.length);
      // Windows follows no link above the root of a disk. Elsewhere this one leads out.
      if (onWindows) link(folder, "dots", `${"../".repeat(40)}${fromRoot}/real`);
      const run = yield* makeRun(folder);
      expect(readFiles(run.folder)).toEqual(readFiles(folder));
      expect(read(run.folder, "src/up")).toBe("kept\nsecond line\n");
      expect(read(run.folder, "dots/a.txt")).toBe(null);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "starts every path and a chat with a link that leads nowhere from the copy, wherever it led before",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder, outside } = yield* makeOutside;
      link(folder, "data", "../outside/real");
      const before = readFiles(outside);
      const prepareCommand = `sh -c "rm -rf data/*; ls data/ 2>/dev/null; echo done"`;
      const first = yield* makeRun(folder, { prepareCommand });
      const from = yield* folders.save(first.folder);
      // The folder of a chat lies somewhere else, and its saved point is a commit of its own.
      const chat = NodePath.join(outside, "../chats/deep/down/chat");
      yield* git(folder, "worktree", "add", "--quiet", "--detach", chat);
      link(chat, "data", "../../../../outside/real");
      expect(read(chat, "data/a.txt")).toBe("real\n");
      yield* git(chat, "add", "--all");
      yield* git(chat, "commit", "--quiet", "-m", "A point");
      const point = { folder: chat, ref: "HEAD" };
      const second = yield* makeRun(folder, { prepareCommand, runId: "run-2", from });
      const third = yield* makeRun(folder, { prepareCommand, runId: "run-3", from: point });
      for (const run of [first, second, third]) {
        expect(readFiles(run.folder).data).toContain("outside/real");
        expect(run.prepareOutput).toBe("done\n");
      }
      expect(readFiles(outside)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "copies what a ticked link leads to, and never the link",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder, outside } = yield* makeOutside;
      write(folder, ".gitignore", ".env\n.env.own\n.program\nlinked\ncache/\n");
      write(outside, "real/other.txt", "other\n");
      link(outside, "real/beside", "a.txt");
      link(outside, "real/further", "../secrets.env");
      link(folder, ".env", `${outside}/secrets.env`);
      link(folder, ".env.own", "kept.txt");
      link(folder, "linked", `${outside}/real`);
      write(folder, "cache/tool/run.js", "run\n");
      link(folder, "cache/bin/run", "../tool/run.js");
      link(folder, "cache/real", `${outside}/real`);
      link(folder, "cache/own", `${folder}/src`);
      link(folder, "cache/dead", `${outside}/not there`);
      write(outside, "bin/python", "#!/bin/sh\n");
      NodeFS.chmodSync(NodePath.join(outside, "bin/python"), 0o755);
      // A program is copied too, as long as it does not belong to a Python environment.
      link(folder, "cache/bin/python", `${outside}/bin/python`);
      link(folder, "cache/bin/python3", "python");
      link(folder, "cache/programs", `${outside}/bin`);
      link(folder, ".program", `${outside}/bin/python`);
      const before = [readFiles(outside), readFiles(folder)];

      const copyFiles = [".env", ".env.own", ".program", "linked", "cache"];
      expect(yield* folders.ignoredFiles(folder)).toEqual(copyFiles.toSorted());
      const run = yield* makeRun(folder, { copyFiles });
      const files = readFiles(run.folder);
      const links = Object.entries(files).filter(([, what]) => what.startsWith("link to"));
      expect(Object.fromEntries(links)).toEqual({
        "cache/bin/python3": "link to python",
        "cache/bin/run": "link to ../tool/run.js",
        "cache/dead": `link to ${asGit(outside)}/not there`,
        "cache/real/beside": "link to a.txt",
        "linked/beside": "link to a.txt",
      });
      expect(read(run.folder, ".env")).toBe("SECRET=1\n");
      expect(read(run.folder, ".env.own")).toBe("kept\nsecond line\n");
      expect(read(run.folder, "linked/deep/b.txt")).toBe("deep\n");
      expect(read(run.folder, "cache/real/further")).toBe("SECRET=1\n");
      expect(read(run.folder, "cache/own/deep ü/inner.txt")).toBe(
        "src/deep ü/inner\nsecond line\n",
      );
      expect((yield* folders.changes(run.folder)).files).toEqual([]);

      runIn(
        run.folder,
        "echo gone > .env; echo gone > cache/bin/python; echo gone > cache/real/a.txt; rm -rf linked/* .program cache/*/*",
      );
      expect([readFiles(outside), readFiles(folder)]).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

// On Windows such an environment has programs of its own, and no links to those of the computer.
it.live.skipIf(onWindows)(
  "keeps the links to programs in a ticked Python environment, and no others there",
  () =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      write(folder, ".gitignore", ".venv/\n");
      write(outside, "bin/python", "#!/bin/sh\necho 1\n");
      write(outside, "deploy.sh", "deploy\n");
      for (const name of ["bin/python", "deploy.sh"])
        NodeFS.chmodSync(NodePath.join(outside, name), 0o755);
      write(folder, ".venv/pyvenv.cfg", "home = somewhere\n");
      // Some programs do not start from another place.
      link(folder, ".venv/bin/python", `${outside}/bin/python`);
      link(folder, ".venv/bin/python3", "python");
      link(folder, ".venv/bin/secrets", `${outside}/secrets.env`);
      link(folder, ".venv/lib/tools/deploy", `${outside}/deploy.sh`);
      const before = readFiles(outside);
      const run = yield* makeRun(folder, {
        copyFiles: [".venv"],
        prepareCommand:
          ".venv/bin/python3; echo gone | tee .venv/bin/secrets .venv/lib/tools/deploy",
      });
      expect(run.prepareOutput).toBe("1\ngone\n");
      const files = readFiles(run.folder);
      expect(files[".venv/bin/python"]).toBe(`link to ${outside}/bin/python`);
      expect(files[".venv/bin/python3"]).toBe("link to python");
      expect(readFiles(outside)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

const tooMuch: Record<string, (folder: string, outside: string) => void> = {
  "in a circle": (_, outside) => link(outside, "real/deep/back", `${outside}/real`),
  "to a folder that holds the run's folder": (folder) => {
    NodeFS.rmSync(NodePath.join(folder, ".env"));
    link(folder, ".env", NodePath.parse(folder).root);
  },
  "to far too much": (_, outside) => {
    write(outside, "real/large", "");
    // It takes no room on the disk.
    NodeFS.truncateSync(NodePath.join(outside, "real/large"), 6 * 1024 ** 3);
  },
};

it.live.each(Object.entries(tooMuch))(
  "says it when a ticked link leads %s",
  ([, make]) =>
    Effect.gen(function* () {
      const { folder, outside } = yield* makeOutside;
      link(folder, ".env", `${outside}/real`);
      make(folder, outside);
      const { message } = yield* Effect.flip(makeRun(folder, { copyFiles: [".env"] }));
      expect(message).toContain(".env leads to more than can be copied");
      expect(message).toContain("in a circle");
      expect(read(outside, "real/a.txt")).toBe("real\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "shows a link that an agent made, merges it as a link, and starts no second path with it",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { folder: projectFolder, outside } = yield* makeOutside;
      write(projectFolder, "src/x.log", "ignored\n");
      const before = readFiles(outside);
      const { folder } = yield* makeRun(projectFolder);
      link(folder, "data", `${outside}/real`);
      NodeFS.rmSync(NodePath.join(folder, "src"), { recursive: true });
      link(folder, "src", `${outside}/real`);
      const { files } = yield* folders.changes(folder);
      expect(files.map(({ path, how }) => `${how} ${path}`)).toEqual([
        "added data",
        "added src",
        "removed src/deep ü/inner.txt",
      ]);
      expect(files[0]?.patch).toContain(`+${asGit(outside)}/real`);

      const from = yield* folders.save(folder);
      const second = makeRun(projectFolder, { runId: "run-2", from, copyFiles: ["src/x.log"] });
      expect((yield* Effect.flip(second)).message).toContain("data leads to");

      NodeFS.rmSync(NodePath.join(folder, "src"));
      yield* git(folder, "checkout", "--", "src");
      expect(yield* mergeSeen({ folder, projectFolder })).toMatchObject({
        merged: true,
        files: ["data"],
      });
      expect(readFiles(projectFolder).data).toBe(`link to ${asGit(outside)}/real`);
      expect(readFiles(outside)).toEqual(before);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
