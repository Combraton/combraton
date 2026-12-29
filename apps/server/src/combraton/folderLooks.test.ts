// What looks at the files of a run leave on the disk: the newest one, and nothing of those before it.
// oxlint-disable effecttsgo/node-builtin-import -- the tests grow a file and count bytes themselves
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunFolders } from "@combraton/runner";
import { onWindows } from "@combraton/runner/testing";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { layerFolders, link, makeProject, makeRun, read, write } from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const megabyte = 1024 * 1024;

const begin = Effect.gen(function* () {
  const folders = yield* RunFolders;
  const { folder: home } = yield* makeProject();
  const { folder } = yield* makeRun(home);
  const git = NodePath.join(folder, ".git");
  const compare = (to: "now" | { readonly state: string }) =>
    folders.compare({ folder, from: "start", to });
  /** The folders that looks left. */
  const looks = () => NodeFS.readdirSync(git).filter((name) => name.startsWith("combraton-look"));
  return { folders, home, folder, git, compare, looks };
});

/** The bytes of all files below a folder. */
const bytesIn = (folder: string) =>
  NodeFS.readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((name) => NodeFS.lstatSync(NodePath.join(folder, name)))
    .reduce((sum, found) => sum + (found.isFile() ? found.size : 0), 0);

it.live(
  "a large file that grows before each look takes the room of one copy, and all looks can be read",
  () =>
    Effect.gen(function* () {
      const { folders, folder, git, compare, looks } = yield* begin;
      const before = bytesIn(git);
      write(folder, "steady.txt", "it stays as it is\n");
      // Nobody can make such bytes smaller.
      write(folder, "grows.bin", NodeCrypto.randomBytes(20 * megabyte));
      for (let more = 0; more < 5; more += 1) {
        const bytes = NodeCrypto.randomBytes(megabyte);
        NodeFS.appendFileSync(NodePath.join(folder, "grows.bin"), bytes);
        const { state, files } = yield* compare("now");
        expect(files.map(({ path }) => path)).toEqual(["grows.bin", "steady.txt"]);
        expect(yield* compare({ state })).toEqual({ state, files });
        const which = { folder, from: "start", to: { state } } as const;
        const steady = yield* folders.linesOf({ ...which, path: "steady.txt" });
        expect(steady?.patch).toContain("+it stays as it is\n");
        expect(yield* folders.patchesBetween(which)).toHaveLength(2);
      }
      expect((bytesIn(git) - before) / megabyte).toBeLessThan(26);
      expect(looks()).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "a point that a step saves is whole without any look",
  () =>
    Effect.gen(function* () {
      const { folders, folder, git, compare, looks } = yield* begin;
      write(folder, "new.txt", "new\n");
      yield* compare("now");
      const point = yield* folders.save(folder);
      for (const name of looks()) {
        NodeFS.rmSync(NodePath.join(git, name), { recursive: true });
      }
      const between = { folder, from: "start", to: point } as const;
      const lines = yield* folders.linesOf({ ...between, path: "new.txt" });
      expect(lines?.patch).toContain("+new\n");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "what an app that was ended left goes with the next look, and nothing that is not surely ours",
  () =>
    Effect.gen(function* () {
      const { folder, git, home, compare, looks } = yield* begin;
      write(git, "combraton-look-aB3dE9/12/tmp_obj_x", "half written");
      write(git, "combraton-look-of-somebody-else/file", "stays");
      write(folder, "new.txt", "new\n");
      const outside = NodePath.join(home, "outside");
      write(outside, "12/34567890123456789012345678901234567890", "stays");
      if (!onWindows) link(git, "combraton-look-Zz9Zz9", outside);
      const { files } = yield* compare("now");
      expect(files.map(({ path }) => path)).toEqual(["new.txt"]);
      expect(looks()).not.toContain("combraton-look-aB3dE9");
      expect(read(git, "combraton-look-of-somebody-else/file")).toBe("stays");
      expect(read(outside, "12/34567890123456789012345678901234567890")).toBe("stays");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live.skipIf(onWindows)(
  "never takes a file out of a folder that an agent put in the place of ours",
  () =>
    Effect.gen(function* () {
      const { folder, git, home, compare, looks } = yield* begin;
      write(folder, "new.txt", "new\n");
      yield* compare("now");
      const [name = ""] = looks();
      const outside = NodePath.join(home, "outside");
      write(outside, "12/34567890123456789012345678901234567890", "stays");
      const inside = NodePath.join(outside, "12");
      NodeFS.rmSync(NodePath.join(git, name, "12"), { recursive: true, force: true });
      link(NodePath.join(git, name), "12", inside);
      yield* compare("now");
      expect(read(outside, "12/34567890123456789012345678901234567890")).toBe("stays");
      NodeFS.rmSync(NodePath.join(git, name), { recursive: true, force: true });
      link(git, name, outside);
      yield* compare("now");
      expect(read(outside, "12/34567890123456789012345678901234567890")).toBe("stays");
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "looks that are asked for at once do not take each other's files away",
  () =>
    Effect.gen(function* () {
      const { folder, compare, looks } = yield* begin;
      write(folder, "new.txt", "new\n");
      const all = yield* Effect.all(
        Array.from({ length: 4 }, () => compare("now")),
        { concurrency: "unbounded" },
      );
      for (const { files } of all) expect(files.map(({ path }) => path)).toEqual(["new.txt"]);
      expect(looks()).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);

it.live(
  "a look at a folder that is gone fails, and makes no part of it again",
  () =>
    Effect.gen(function* () {
      const { folder, compare } = yield* begin;
      write(folder, "new.txt", "new\n");
      yield* compare("now");
      NodeFS.rmSync(folder, { recursive: true });
      expect((yield* Effect.flip(compare("now"))).why).toBe("folderMissing");
      expect(NodeFS.existsSync(folder)).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerFolders)),
  slow,
);
