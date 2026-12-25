// Settings of Git LFS by which a run could get only small texts, download, or share a store.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the bytes themselves
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { asGit } from "./folderCopy.ts";
import {
  bytesOf,
  large,
  makeWithLfs,
  neverDownload,
  setVariable,
  withLfs,
} from "./folderLfs.testkit.ts";
import {
  git,
  layerFolders,
  makeProject,
  makeRun,
  mergeSeen,
  namesChanged,
  pins,
  read,
  runIn,
  sumsOf,
  tryGit,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 120_000 };

const configure = Effect.fn("configure")(function* (home: string, setting: string) {
  write(home, ".lfsconfig", `[lfs]\n\t${setting}\n`);
  yield* git(home, "add", ".lfsconfig");
  yield* git(home, "commit", "--quiet", "-m", "Settings of Git LFS");
});

/** The ways in which a project or a person can tell Git LFS to leave large files out. */
const leaveOut = {
  "a project that excludes them": (home: string) => configure(home, "fetchexclude = *.bin"),
  "a project that wants only others": (home: string) => configure(home, "fetchinclude = *.png"),
  "a variable of the server": () => setVariable("GIT_LFS_SKIP_SMUDGE", "1"),
};

for (const [how, set] of Object.entries(leaveOut)) {
  withLfs(
    `keeps large files whole that are left out by ${how}`,
    () =>
      Effect.gen(function* () {
        const folders = yield* RunFolders;
        const home = yield* makeWithLfs;
        yield* set(home);
        const { folder } = yield* makeRun(home);
        for (const name of ["same.bin", "edited.bin", "changed.bin", "new.bin"]) {
          expect(bytesOf(folder, name).equals(bytesOf(home, name))).toBe(true);
        }
        const [changed, added] = [large(), large()];
        write(folder, "changed.bin", changed);
        write(folder, "added.bin", added);
        const to = yield* folders.save(folder);
        const merge = yield* mergeSeen({ folder, projectFolder: home });
        const files = ["added.bin", "changed.bin"];
        expect(merge).toEqual({ merged: true, files, kept: null });
        expect(bytesOf(home, "changed.bin").equals(changed)).toBe(true);
        expect(bytesOf(home, "added.bin").equals(added)).toBe(true);
        write(folder, "added.bin", large());
        expect(yield* folders.restore({ folder, to })).toEqual(["added.bin"]);
        expect(bytesOf(folder, "added.bin").equals(added)).toBe(true);
      }).pipe(Effect.scoped, Effect.provide(layerFolders)),
    slow,
  );
}

/** A server for large files that has none and writes down whoever asks. */
const countingServer = Effect.acquireRelease(
  Effect.promise(async () => {
    const asked: string[] = [];
    const server = NodeHttp.createServer((request, response) => {
      asked.push(`${request.method} ${request.url}`);
      response.writeHead(404).end("{}");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    return { asked, server, url: `http://127.0.0.1:${address.port}/large` };
  }),
  ({ server }) =>
    Effect.promise(async () => {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }),
);

withLfs(
  "never asks a server for a large file that the person did not download",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const { asked, url } = yield* countingServer;
      const home = yield* makeWithLfs;
      yield* configure(home, `url = ${url}\n\tpushurl = ${url}\n\tfetchexclude = *.bin`);
      // A program of the person's own can bring the files too, whatever the address says.
      const program = NodePath.join(NodePath.dirname(home), "bring.sh");
      const started = `${program}.started`;
      NodeFS.writeFileSync(program, `#!/bin/sh\ntouch '${started}'\nexit 1\n`, { mode: 0o755 });
      const agentName = "lfs.standalonetransferagent";
      yield* neverDownload(home);
      const text = read(home, "same.bin");
      const nobody = { asked: [], isStarted: false };
      for (const agent of ["", "own"]) {
        if (agent !== "") {
          yield* git(home, "config", "lfs.customtransfer.own.path", program);
          yield* git(home, "config", agentName, agent);
        }
        const { folder } = yield* makeRun(home, { runId: `run${agent}` });
        expect(read(folder, "same.bin")).toBe(text);
        const to = yield* folders.save(folder);
        write(folder, "changed.bin", large());
        write(folder, "same.bin", large());
        yield* folders.mergeRisks({ folder, projectFolder: home });
        yield* folders.restore({ folder, to });
        expect(read(folder, "same.bin")).toBe(text);
        write(folder, "changed.bin", large());
        const { merged } = yield* mergeSeen({ folder, projectFolder: home });
        expect(merged).toBe(true);
        expect({ asked, isStarted: NodeFS.existsSync(started) }).toEqual(nobody);
        for (const what of [["pull"], ["fetch", "--all"], ["push", "--all", "."]]) {
          expect((yield* tryGit(folder, "lfs", ...what)).exitCode).not.toBe(0);
        }
        expect({ asked, isStarted: NodeFS.existsSync(started) }).toEqual(nobody);
        yield* folders.remove(folder);
        write(home, "changed.bin", yield* git(home, "show", ":changed.bin"));
      }
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "refuses a store of the person's own before a run starts, and never shares one",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeWithLfs;
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      const store = NodePath.join(NodePath.dirname(home), "store");
      const settings = NodePath.join(NodePath.dirname(home), "settings");
      const own = `[lfs]\n\tstorage = ${JSON.stringify(store)}\n[protocol "file"]\n\tallow = always\n`;
      NodeFS.writeFileSync(settings, own);
      yield* setVariable("GIT_CONFIG_GLOBAL", settings);
      NodeFS.cpSync(NodePath.join(home, ".git/lfs"), store, { recursive: true });
      // Of these bytes, git itself has only a small text, and no branch has them.
      write(home, "same.bin", large());
      yield* git(home, "stash", "--quiet");
      const stored = sumsOf(store);
      expect(Object.keys(stored).length).toBeGreaterThan(0);

      write(folder, "added.bin", large());
      yield* git(folder, "add", "--all");
      yield* folders.changes(folder);
      yield* folders.mergeRisks({ folder, projectFolder: home });
      yield* tryGit(folder, "lfs", "prune", "--force");
      expect(namesChanged(stored, sumsOf(store))).toEqual([]);
      yield* git(home, "stash", "pop", "--quiet");

      const sentence =
        "This project keeps the large files of Git LFS in a place of its own (the setting lfs.storage), and a run cannot work with that yet, so nothing was started or changed.";
      const now = sumsOf(home);
      expect((yield* Effect.flip(folders.inspect(home))).message).toBe(sentence);
      expect((yield* Effect.flip(makeRun(home, { runId: "run-2" }))).message).toBe(sentence);
      const merge = mergeSeen({ folder, projectFolder: home });
      expect((yield* Effect.flip(merge)).message).toBe(sentence);
      expect(namesChanged(now, sumsOf(home))).toEqual([]);
      expect(namesChanged(stored, sumsOf(store))).toEqual([]);
      expect(namesChanged(before, now)).toEqual(expect.arrayContaining(pins));
      NodeFS.writeFileSync(settings, "");
      yield* git(home, "config", "lfs.storage", store);
      expect((yield* Effect.flip(folders.inspect(home))).message).toBe(sentence);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

/** A project as it is some time after a commit, when git does not read its files once more. */
const makeSettled = Effect.gen(function* () {
  const home = yield* makeWithLfs;
  const names = ["same.bin", "changed.bin"];
  for (const name of names) {
    NodeFS.utimesSync(NodePath.join(home, name), 1_000_000_000, 1_000_000_000);
  }
  yield* git(home, "add", ...names);
  return home;
});

withLfs(
  "gives a run copies of the large files, and no hard links to those of the person",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeSettled;
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      expect(bytesOf(folder, "same.bin").equals(bytesOf(home, "same.bin"))).toBe(true);
      runIn(folder, "chmod -R 777 .");
      expect(namesChanged(before, sumsOf(home))).toEqual(pins);
      const from = yield* folders.save(folder);
      write(folder, "same.bin", large());
      yield* folders.restore({ folder, to: from });
      runIn(folder, "chmod -R 777 .");
      const second = yield* makeRun(home, { runId: "run-2", from });
      runIn(second.folder, "chmod -R 777 .");
      const after = namesChanged(before, sumsOf(home));
      expect(after).toEqual([...pins, ".git/refs/combraton/runs/run-2"]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "takes away the hard links that an agent's own checkout made when the run is saved",
  () =>
    Effect.gen(function* () {
      const folders = yield* RunFolders;
      const home = yield* makeSettled;
      const sum = /sha256:(\w+)/.exec(yield* git(home, "show", "HEAD:changed.bin"))?.[1] ?? "";
      const inStore = `.git/lfs/objects/${sum.slice(0, 2)}/${sum.slice(2, 4)}/${sum}`;
      const linksOf = (place: string) => NodeFS.statSync(NodePath.join(place, inStore)).nlink;
      write(home, "changed.bin", large());
      yield* git(home, "commit", "--quiet", "-m", "A newer one", "changed.bin");
      const { folder } = yield* makeRun(home);
      runIn(folder, "git checkout --quiet HEAD~1 -- changed.bin");
      expect(linksOf(folder)).toBe(2);
      // The links in a folder of the person are not ours.
      yield* folders.save(home);
      expect(linksOf(home)).toBe(2);
      const before = sumsOf(home);
      yield* folders.save(folder);
      expect([linksOf(folder), linksOf(home)]).toEqual([1, 1]);
      runIn(folder, "chmod -R 777 .");
      expect(namesChanged(before, sumsOf(home))).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

withLfs(
  "lets the commands of Git LFS work in a run",
  () =>
    Effect.gen(function* () {
      const home = yield* makeSettled;
      const { folder: plain } = yield* makeProject();
      const before = sumsOf(home);
      const { folder } = yield* makeRun(home);
      expect(runIn(folder, "git lfs ls-files --size").toString()).toContain("* same.bin (300 KB)");
      runIn(folder, "git lfs checkout && git lfs prune");
      expect(namesChanged(before, sumsOf(home))).toEqual(pins);

      // A run of an earlier version has this path in quotation marks.
      const { folder: older } = yield* makeRun(plain, { runId: "run-2" });
      const borrowed = NodePath.join(older, ".git/objects/info/alternates");
      const objects = NodeFS.readFileSync(borrowed, "utf8").trim();
      expect(objects).toBe(asGit(NodePath.join(plain, ".git/objects")));
      NodeFS.writeFileSync(borrowed, `${JSON.stringify(objects)}\n`);
      write(older, "new.txt", "new\n");
      expect((yield* mergeSeen({ folder: older, projectFolder: plain })).merged).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
