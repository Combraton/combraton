// Folders in which "git init" would be the wrong advice, and those that cannot be looked at.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make folders and a program themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as HostProcess from "@combraton-base/shared/HostProcess";
import { onWindows } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { vi } from "vite-plus/test";

import { git } from "./folderTestkit.ts";
import { isTopOfDrive, makePlaceOf } from "./projectFolders.ts";
import { commit, layerGit, makeHome, short } from "./projectFoldersTestkit.ts";

const slow = { timeout: 60_000 };
const openAnother = "Open the folder of your project instead.";

describe("a folder that is never to become a repository", () => {
  it.live(
    "is one with repositories in it, unless it is a repository itself",
    () =>
      Effect.gen(function* () {
        const { home, refused, folder } = yield* makeHome;
        const work = folder("work");
        for (const name of ["one", "two"]) {
          yield* git(folder(`work/${name}`), "init", "--quiet");
          NodeFS.writeFileSync(NodePath.join(work, name, "a.txt"), "a");
        }
        const holds = {
          reason: "notGit",
          says: `${short("work")} is not a git repository, but “one” in it is. So it is not one project, and a run cannot work in it. ${openAnother}`,
          offer: "openFolder",
        };
        expect(yield* refused(work)).toEqual(holds);
        // The same when the home folder is a repository, where "git init" was the advice too.
        yield* git(home, "init", "--quiet");
        expect(yield* refused(work)).toEqual({ ...holds, reason: "noCommit" });
        yield* git(work, "init", "--quiet");
        NodeFS.writeFileSync(NodePath.join(work, "b.txt"), "b");
        yield* commit(work, "b.txt");
        expect((yield* refused(work)).reason).toBe("setupNeeded");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "is one where the programs of this computer keep their files",
    () =>
      Effect.gen(function* () {
        const { refused, folder } = yield* makeHome;
        for (const name of ["Library", "AppData"]) {
          expect(yield* refused(folder(name))).toEqual({
            reason: "notGit",
            says: `${short(name)} is a place for many things and not one project, so a run cannot work in it. ${openAnother}`,
            offer: "openFolder",
          });
        }
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "is one that belongs to git itself",
    () =>
      Effect.gen(function* () {
        const { shop, refused, folder } = yield* makeHome;
        const bare = folder("remote.git");
        yield* git(bare, "init", "--quiet", "--bare");
        expect(yield* refused(bare)).toEqual({
          reason: "notGit",
          says: `${short("remote.git")} belongs to a bare git repository, which has no files that a run could change. Clone it, and open the folder of the clone instead.`,
          offer: "openFolder",
        });
        for (const name of [".git", ".git/hooks"]) {
          NodeFS.mkdirSync(NodePath.join(shop, name), { recursive: true });
          expect(yield* refused(NodePath.join(shop, name))).toEqual({
            reason: "notGit",
            says: `${short(`home/${name}`)} is where git keeps its own files and not your project, so a run cannot work in it. ${openAnother}`,
            offer: "openFolder",
          });
        }
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.each([
    ["D:\\", NodePath.win32, true],
    ["D:\\code", NodePath.win32, false],
    ["/", NodePath.posix, true],
    ["/Volumes/Photos", NodePath.posix, true],
    ["/Volumes/Photos/shop", NodePath.posix, false],
    ["/mnt/d", NodePath.posix, true],
    ["/media/me/Photos", NodePath.posix, true],
    ["/media/me/Photos/shop", NodePath.posix, false],
    ["/home/me/shop", NodePath.posix, false],
  ])("is the top of a drive: %s", (folder, path, isTop) => {
    expect(isTopOfDrive(path, folder)).toBe(isTop);
  });
});

describe("a look into a folder", () => {
  const unsure = `${short("many")} is not a git repository, so a run cannot get a folder of its own. If it is one project, run “git init” in it and commit your files, then press Run. If it holds several, open the folder of one of them.`;

  it.live(
    "ends after some of thousands, and then says no more than it knows",
    () =>
      Effect.gen(function* () {
        const { refused, folder } = yield* makeHome;
        const many = folder("many");
        for (let at = 0; at < 1500; at++) NodeFS.mkdirSync(NodePath.join(many, `${10_000 + at}`));
        expect(yield* refused(many)).toEqual({
          reason: "notGit",
          says: unsure,
          offer: undefined,
        });
        NodeFS.mkdirSync(NodePath.join(many, "10000", ".git"));
        expect((yield* refused(many)).says).toContain("but “10000” in it is.");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "ends also on a drive that does not answer",
    () =>
      Effect.gen(function* () {
        const { home, folder } = yield* makeHome;
        const fs = yield* FileSystem.FileSystem;
        const placeOf = yield* makePlaceOf.pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            readDirectory: () => Effect.never,
          }),
        );
        expect(yield* placeOf(folder("many"))).toMatchObject({ kind: "own", isUnsure: true });
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );
});

describe("a folder that cannot be looked at", () => {
  /** What stands under the button that makes a work, and what the page hears before that. */
  const said = Effect.fnUntraced(function* (
    { make, server }: Effect.Success<typeof makeHome>,
    projectId: string,
  ) {
    const calls = [Effect.asVoid(make(projectId)), Effect.asVoid(server.getProject({ projectId }))];
    return yield* Effect.forEach(calls, (call) =>
      Effect.map(Effect.flip(call), ({ message, nextAction }) => `${message} ${nextAction}`),
    );
  });

  it.live(
    "is gone, and is named so before anything is made",
    () =>
      Effect.gen(function* () {
        const place = yield* makeHome;
        const gone = NodePath.join(place.home, "code/gone");
        const says = `This folder is gone: ${gone}. Put it back, or open another folder.`;
        expect(yield* said(place, gone)).toEqual([says, says]);
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "stands on a computer without git",
    () =>
      Effect.gen(function* () {
        const place = yield* makeHome;
        const says =
          "Git is missing on this computer, and no run can work without it. Install it first. Try again. If it fails again, start Combraton again.";
        yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllEnvs()));
        const programs = place.folder("programs");
        vi.stubEnv("PATH", programs);
        expect(yield* said(place, place.shop)).toEqual([says, says]);
        if (onWindows) return;
        // A Mac has a program of this name that only says that the real one is not there.
        const stub =
          "#!/bin/sh\necho 'xcode-select: note: No developer tools were found.' >&2\nexit 1\n";
        NodeFS.writeFileSync(NodePath.join(programs, "git"), stub, { mode: 0o755 });
        expect(yield* said(place, place.shop)).toEqual([says, says]);
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );
});
