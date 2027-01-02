// What a person can have shown in a program: what lies in the folder of a run or of a project, and the
// files that a result names. Every other path is refused, however it is written.
import type { CallError, OpenWhere } from "@combraton/drawing/views";
import { onWindows } from "@combraton/runner/testing";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import type { Handlers } from "../src/index.ts";
import { stateOf, test, withChange } from "./old-folders.ts";
import { runAtWork } from "./run-at-work.ts";
import { projectId, type TestPlace } from "./testkit.ts";

/** Asks for a file as the page does, and gives what the program was told or why it was refused. */
const opening = (place: TestPlace, server: Handlers, where: OpenWhere) =>
  Effect.fnUntraced(function* (path: string | null, line: number | null = null) {
    const before = place.shown.length;
    const refusal = yield* server.openInProgram({ where, path, editor: "vscode", line }).pipe(
      Effect.as(null),
      Effect.catch((error: CallError) => Effect.succeed(error)),
    );
    const shown = place.shown.slice(before);
    // Whatever is refused has not reached a program.
    expect(shown).toHaveLength(refusal === null ? 1 : 0);
    return refusal === null ? shown[0] : `${refusal.reason}: ${refusal.message}`;
  });

const outside = "wrongInput: This is not a file in this folder.";
const gone = "notFound: This file is no longer here.";

test(
  "shows a file of a run at its line, and the whole folder",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    yield* run.write("a folder ü/new file.ts", "one\n");
    const { folder } = run;
    const { join } = yield* Path.Path;
    const file = { folder, editor: "vscode", place: join(folder, "a folder ü", "new file.ts") };
    expect(yield* open("a folder ü/new file.ts", 7)).toEqual({ ...file, line: 7 });
    expect(yield* open("a folder ü/new file.ts")).toEqual({ ...file, line: null });
    // No program knows a line before the first one.
    expect(yield* open("a folder ü/new file.ts", 0)).toEqual({ ...file, line: null });
    const login = { place: join(folder, "login.ts") };
    expect(yield* open("a folder ü/../login.ts")).toMatchObject(login);
    expect(yield* open(null)).toEqual({ folder, editor: "vscode", place: folder, line: null });
  }),
);

test(
  "refuses each path that is not one of the folder",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    const path = yield* Path.Path;
    // A file that is there, on every computer: one that is not would be refused as gone.
    const toProject = path.relative(run.folder, path.join(place.project, "login.ts"));
    const wayOut = toProject.replaceAll("\\", "/");
    expect(wayOut).toMatch(/^\.\.\/.*login\.ts$/);
    const refused = [
      "",
      `${run.folder}/login.ts`,
      `${place.project}/login.ts`,
      "/etc/hosts",
      wayOut,
      `a/../${wayOut}`,
      "//server/share/file.ts",
      "\\\\server\\share\\file.ts",
      "C:\\Windows\\win.ini",
      "c:/Windows/win.ini",
      "login.ts\n/etc/hosts",
      "login.ts\0",
    ];
    for (const name of refused) expect(yield* open(name), JSON.stringify(name)).toBe(outside);
    expect(yield* open("not here.ts")).toBe(gone);
    // They are names in this folder and no way out of it: nobody makes a home folder of the first.
    for (const name of ["~/login.ts", "file:///etc/hosts", "%2e%2e/login.ts"]) {
      expect(yield* open(name), name).toBe(gone);
    }
  }),
);

test(
  "follows links before it looks where a file is",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    const { folder } = run;
    yield* fs.symlink(`${place.project}/login.ts`, `${folder}/out.ts`);
    yield* fs.symlink(place.project, `${folder}/out`);
    yield* fs.symlink(folder, `${folder}/around`);
    yield* fs.symlink(`${folder}/login.ts`, `${folder}/in.ts`);
    yield* fs.symlink(`${folder}/nothing`, `${folder}/nowhere.ts`);
    expect(yield* open("out.ts")).toBe(outside);
    expect(yield* open("out/login.ts")).toBe(outside);
    expect(yield* open("out")).toBe(outside);
    expect(yield* open("nowhere.ts")).toBe(gone);
    // The program gets the file itself, and not a link that could lead to another place by then.
    const login = { place: (yield* Path.Path).join(folder, "login.ts") };
    expect(yield* open("in.ts")).toMatchObject(login);
    expect(yield* open("around/around/login.ts")).toMatchObject(login);
  }),
);

test(
  "a folder whose name only begins like the one of the run is another folder",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    yield* fs.makeDirectory(`${run.folder}-2`);
    yield* fs.writeFileString(`${run.folder}-2/login.ts`, "another");
    yield* fs.symlink(`${run.folder}-2/login.ts`, `${run.folder}/near.ts`);
    expect(yield* open("near.ts")).toBe(outside);
  }),
);

test(
  "another spelling of the same folder is the same folder, where the disk says so",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    const { folder } = run;
    const { join } = yield* Path.Path;
    yield* run.write("Süd/Page.ts", "one\n");
    // A Mac keeps "ü" as one letter or as two, and finds the file by both. Linux does not.
    for (const other of [folder.toUpperCase(), folder.normalize("NFD")]) {
      if (other === folder || !(yield* fs.exists(other))) continue;
      const link = `${folder}/link ${other.length}`;
      yield* fs.symlink(`${other}/login.ts`, link);
      const shown = yield* open(`link ${other.length}`);
      expect(shown).toMatchObject({ place: join(folder, "login.ts") });
      yield* fs.remove(link);
    }
    for (const name of ["SÜD/PAGE.TS", "Süd/Page.ts".normalize("NFD")]) {
      const isThere = yield* fs.exists(`${folder}/${name}`);
      const shown = yield* open(name);
      // Windows gives the spelling that the disk has, a Mac the one that was asked for.
      const spelling = onWindows ? "Süd/Page.ts" : name;
      if (isThere) expect(shown).toMatchObject({ place: join(folder, spelling) });
      else expect(shown).toBe(gone);
    }
  }),
);

test(
  "shows a folder inside too",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "run", runId: run.runId });
    yield* run.write("deep/file.ts", "one\n");
    const { join } = yield* Path.Path;
    expect(yield* open("deep")).toMatchObject({ place: join(run.folder, "deep") });
  }),
);

const notNamed = "wrongInput: The result of this run does not name this file.";
const elsewhere = "notNow: This is a link to another place.";

test(
  "a file outside opens only when the result names it, and never through a link",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "told", runId: run.runId });
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "a home é " });
    yield* fs.writeFileString(`${home}/plan.md`, "Monday: write");
    yield* fs.writeFileString(`${home}/secret.md`, "nobody told of it");
    yield* fs.symlink(`${home}/secret.md`, `${home}/link.md`);
    const paths = ["~/plan.md", `${home}/plan.md`, "~/link.md", "~/gone.md", "//server/x.md"];
    const made = [...paths, "/dev/null"].map((path) => ({ path, what: "The plan" }));
    yield* run.begin("build");
    yield* run.end("build", { made });
    const { join } = yield* Path.Path;
    yield* Effect.gen(function* () {
      const plan = { folder: null, editor: "vscode", place: join(home, "plan.md"), line: null };
      expect(yield* open("~/plan.md")).toEqual(plan);
      expect(yield* open(`${home}/plan.md`)).toEqual(plan);
      expect(yield* open("~/secret.md")).toBe(notNamed);
      expect(yield* open("~/../secret.md")).toBe(notNamed);
      expect(yield* open(null)).toBe(notNamed);
      expect(yield* open("~/link.md")).toBe(elsewhere);
      expect(yield* open("~/gone.md")).toBe(gone);
      expect(yield* open("//server/x.md")).toBe("notNow: Nobody could look at this file.");
      const noFile = "notNow: This is neither a file nor a folder.";
      // Windows has no file of this name.
      expect(yield* open("/dev/null")).toBe(onWindows ? gone : noFile);
    }).pipe(Effect.provideService(HostProcess.HomeDirectory, home));
  }),
);

test(
  "a file that the result names does not open when a folder on the way to it is a link",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const { join } = yield* Path.Path;
    const run = yield* runAtWork(place, server);
    const open = opening(place, server, { kind: "told", runId: run.runId });
    const top = yield* fs.makeTempDirectoryScoped({ prefix: "a home é " });
    yield* fs.makeDirectory(join(top, "real", "keys"), { recursive: true });
    yield* fs.writeFileString(join(top, "real", "keys", "secret.md"), "nobody told of it");
    yield* fs.symlink(join(top, "real"), join(top, "home"));
    yield* fs.symlink(join(top, "real", "keys"), join(top, "real", "notes"));
    const paths = ["~/notes/secret.md", "~/keys/secret.md", join(top, "home", "keys")];
    yield* run.begin("build");
    yield* run.end("build", { made: paths.map((path) => ({ path, what: "Notes" })) });
    const openAll = Effect.forEach(paths, (path) => open(path));
    const at = (...names: readonly string[]) => ({ place: join(top, ...names) });
    // The person's own home folder may be a link: that is no agent's work.
    const [byLink, byName, whole] = yield* openAll.pipe(
      Effect.provideService(HostProcess.HomeDirectory, join(top, "home")),
    );
    expect(byLink).toBe(elsewhere);
    expect(byName).toMatchObject(at("home", "keys", "secret.md"));
    expect(whole).toMatchObject(at("home", "keys"));
    const others = yield* openAll.pipe(
      Effect.provideService(HostProcess.HomeDirectory, join(top, "real")),
    );
    expect(others[0]).toBe(elsewhere);
    expect(others[1]).toMatchObject(at("real", "keys", "secret.md"));
    expect(others[2]).toBe(elsewhere);
  }),
);

test(
  "shows the files of a project, and none of a project that is not there",
  Effect.fnUntraced(function* (place, server) {
    const open = opening(place, server, { kind: "project", projectId });
    const folder = place.project;
    const login = (yield* Path.Path).join(folder, "login.ts");
    const shown = { folder, editor: "vscode", place: login, line: 2 };
    expect(yield* open("login.ts", 2)).toEqual(shown);
    expect(yield* open("../combraton.sqlite")).toBe(
      "wrongInput: This file is outside of your project folder, so it does not open from here.",
    );
    const other = opening(place, server, { kind: "project", projectId: "another" });
    expect(yield* other(null)).toBe("notFound: This project is no longer here.");
  }),
);

test(
  "after the merge it is the file of the project, and after the removal there is none",
  Effect.fnUntraced(function* (place, server) {
    const { runId } = yield* withChange(place, server);
    const { state } = yield* server.toMerge({ runId });
    yield* server.merge({ runId, seen: state });
    const open = opening(place, server, { kind: "run", runId });
    const login = (yield* Path.Path).join(place.project, "login.ts");
    expect(yield* open("login.ts")).toMatchObject({ folder: place.project, place: login });
    expect(yield* open("../combraton.sqlite")).toBe(outside);
  }),
);

test(
  "says so when the folder of a run was removed",
  Effect.fnUntraced(function* (place, server) {
    const { runId } = yield* withChange(place, server);
    yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
    const open = opening(place, server, { kind: "run", runId });
    expect(yield* open("login.ts")).toBe("notNow: This run has no folder now.");
    expect(yield* open(null)).toBe("notNow: This run has no folder now.");
  }),
);
