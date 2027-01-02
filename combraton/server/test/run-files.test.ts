// Which files a run changed and which step did it, while it works and after it.
import type { RunFiles } from "@combraton/drawing/views";
import { expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { answers, asks, checked, ended, sentBack, started } from "./examples.ts";
import { stateOf, test, withChange, withPatch } from "./old-folders.ts";
import { runAtWork } from "./run-at-work.ts";
import { lastStart } from "./second-path.ts";
import { createWork, projectId, setup, watchUntil } from "./testkit.ts";

/** Each file with how it changed, its steps, and a star while somebody writes it. */
const inShort = ({ files }: RunFiles) =>
  files.map(({ path, how, steps, isBeingWritten }) =>
    [
      path,
      how,
      `by ${steps.join(" and ") || "nobody known"}`,
      ...(isBeingWritten ? ["*"] : []),
    ].join(" "),
  );

test(
  "says while a step works which files it writes, and which of two steps changed what",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    expect(yield* run.files()).toMatchObject({
      place: { kind: "copy", folder: run.folder },
      files: [],
      count: 0,
    });
    yield* run.write("login.ts", "new\n");
    yield* run.write("a folder ü/new.ts", "one\ntwo\n");
    yield* run.untilNews;
    const now = yield* run.files();
    expect(inShort(now)).toEqual([
      "a folder ü/new.ts added by build *",
      "login.ts changed by build *",
    ]);
    expect(now).toMatchObject({ count: 2, added: 3, removed: 1 });
    expect(now.files[0]).toMatchObject({ added: 2, removed: 0 });
    expect(Date.parse(now.files[0]?.changedAt ?? "")).toBeGreaterThan(0);

    yield* run.end("build", { changedFiles: ["a folder ü/new.ts", "login.ts"] });
    yield* run.begin("tests");
    yield* run.write("login.ts", "newer\n");
    yield* run.write("report.log", "fine\n");
    const later = yield* run.files();
    // The first two were written in the same moment.
    const [first = "", second = "", ...others] = inShort(later);
    expect([first, second].toSorted()).toEqual([
      "login.ts changed by build and tests *",
      "report.log added by tests *",
    ]);
    expect(others).toEqual(["a folder ü/new.ts added by build"]);
  }),
);

test(
  "each of two steps has only its own lines of the same file, and the run has all",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("login.ts", "by build\n");
    // The tab "Changes" of a step at work has what it wrote so far.
    expect(yield* run.changesTab("build")).toMatchObject([{ path: "login.ts", how: "changed" }]);
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.push(sentBack("review", 2));
    yield* run.begin("build", 2);
    yield* run.write("login.ts", "by build again\n");
    yield* run.end("build", { changedFiles: ["login.ts"] }, 2);
    yield* run.begin("tests");
    yield* run.write("login.ts", "by tests\n");
    yield* run.write("report.log", "fine\n");

    const whole = yield* run.lines("login.ts");
    expect(whole).toMatchObject({ stepId: null, how: "changed", noLines: null, isCut: false });
    expect(whole.patch).toContain("-old\n+by tests\n");
    expect(whole).toMatchObject({ firstLine: 1, bytesBefore: 3, bytesNow: 9 });
    const build = yield* run.lines("login.ts", "build");
    expect(build).toMatchObject({ stepId: "build", round: 2, rounds: [1, 2] });
    expect(build.patch).toContain("-by build\n+by build again\n");
    expect((yield* run.lines("login.ts", "build", 1)).patch).toContain("-old\n+by build\n");
    expect((yield* run.lines("login.ts", "tests")).patch).toContain("-by build again\n+by tests\n");
    expect(yield* run.lines("report.log", "build")).toMatchObject({
      patch: null,
      noLines: "notChanged",
      rounds: [],
    });
    const [change, ...others] = yield* run.changesTab("build");
    expect(change?.patch).toContain("by build again");
    expect(change?.patch).not.toContain("by tests");
    expect(others).toEqual([]);
  }),
);

test(
  "a step that only reads never stands beside a file, also not while it writes",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("login.ts", "new\n");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.begin("review");
    yield* run.write("notes of the review.md", "put back at its end\n");
    expect(inShort(yield* run.files())).toEqual(["login.ts changed by build"]);
    const hidden = yield* run.lines("notes of the review.md");
    expect(hidden).toMatchObject({ patch: null, noLines: "notChanged", how: null });
  }),
);

test(
  "a file that nobody told of has no step, and one that was moved or removed says so",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.remove("login.ts");
    yield* run.write("src/login.ts", "old");
    yield* run.remove("package-lock.json");
    yield* run.end("build", { changedFiles: ["login.ts", "package-lock.json", "src/login.ts"] });
    yield* run.write("by the person.txt", "hello\n");
    const { files } = yield* run.files();
    expect(files).toMatchObject([
      { path: "by the person.txt", steps: [], isBeingWritten: false },
      { path: "src/login.ts", movedFrom: "login.ts", how: "renamed", steps: ["build"] },
      { path: "package-lock.json", how: "removed", steps: ["build"], changedAt: null },
    ]);
    expect(yield* run.lines("src/login.ts")).toMatchObject({ noLines: "sameText" });
  }),
);

test(
  "a run from before the points were saved never guesses at a step",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.push(started("build"), ended("build", { changedFiles: ["login.ts"] }));
    yield* run.push(started("tests"), checked(0));
    yield* run.write("login.ts", "new\n");
    yield* run.write("other.ts", "other\n");
    yield* watchUntil(server, run.workId, ({ runs }) => runs[0]?.steps[2]?.state === "done");
    expect(inShort(yield* run.files()).toSorted()).toEqual([
      "login.ts changed by build",
      "other.ts added by nobody known",
    ]);
    expect(yield* run.lines("login.ts", "build")).toMatchObject({
      patch: null,
      noLines: "notKnown",
      rounds: [1],
    });
    // Nobody else changed it, so these are the lines of the run and of the step.
    expect(yield* run.changesTab("build")).toMatchObject([
      { path: "login.ts", patch: expect.stringContaining("+new") },
    ]);
  }),
);

test(
  "says where the files are: in the project after a merge, and nowhere after the removal",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* withChange(place, server);
    const { state } = yield* server.toMerge({ runId });
    yield* server.merge({ runId, seen: state });
    const merged = yield* server.runFiles({ runId });
    expect(merged.place).toEqual({ kind: "project", folder: place.project });
    expect(merged.files.map(({ path }) => path)).toEqual(["login.ts"]);
    withPatch(place, "--- a/login.ts\n+++ b/login.ts\n@@ -1 +1 @@\n-old\n+new\n");

    yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
    yield* watchUntil(server, workId, ({ runs }) => runs[0]?.folderRemoved === true);
    const gone = yield* server.runFiles({ runId });
    expect(gone.place).toEqual({ kind: "project", folder: place.project });
    expect(gone.files).toMatchObject([
      { path: "login.ts", how: "changed", steps: ["build"], changedAt: null },
    ]);
    const which = { runId, path: "login.ts", round: null };
    const lines = yield* server.runFileLines({ ...which, stepId: null });
    expect(lines).toMatchObject({ how: "changed", noLines: null, bytesNow: null });
    expect(lines.patch).toContain("+new");
    const byStep = yield* server.runFileLines({ ...which, stepId: "build" });
    expect(byStep).toMatchObject({ patch: null, noLines: "notKnown" });
  }),
);

test(
  "counts no lines of a file in Git LFS, also when the folder was removed",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* withChange(place, server);
    const [old, now] = ["a", "b"].map((letter) => `oid sha256:${letter.repeat(64)}`);
    const small = " version https://git-lfs.github.com/spec/v1";
    withPatch(place, `@@ -1,3 +1,3 @@\n${small}\n-${old}\n+${now}\n size 9\n`);
    yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
    yield* watchUntil(server, workId, ({ runs }) => runs[0]?.folderRemoved === true);
    expect(yield* server.runFiles({ runId })).toMatchObject({
      files: [{ path: "login.ts", added: null, removed: null, inLfs: true }],
      added: 0,
      removed: 0,
    });
  }),
);

test(
  "a folder that was removed without a merge is said to be removed",
  Effect.fnUntraced(function* (place, server) {
    const { runId, workId } = yield* withChange(place, server);
    yield* server.removeOldFolder({ runId, seen: yield* stateOf(server, runId) });
    yield* watchUntil(server, workId, ({ runs }) => runs[0]?.folderRemoved === true);
    const { place: where, files } = yield* server.runFiles({ runId });
    expect(where).toEqual({ kind: "removed", folder: null });
    expect(files).toHaveLength(1);
  }),
);

test(
  "a folder that somebody deleted by hand is an error with a sentence",
  Effect.fnUntraced(function* (place, server) {
    const { runId, folder } = yield* withChange(place, server);
    yield* (yield* FileSystem.FileSystem).remove(folder, { recursive: true });
    const refused = yield* Effect.flip(server.runFiles({ runId }));
    expect(refused.message).not.toBe("");
    expect((yield* Effect.flip(server.runFiles({ runId: "none" }))).reason).toBe("notFound");
  }),
);

test(
  "a second path says which files came from the first one, with the lines of the step there",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    yield* run.write("login.ts", "by build\n");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    yield* run.begin("review");
    yield* run.end("review", { verdict: "approved" });
    yield* run.begin("tests");
    yield* run.push(checked(0), started("decide"), asks, answers(0), { type: "finished" });
    yield* watchUntil(server, run.workId, ({ state }) => state === "done");
    const which = {
      runId: run.runId,
      stepId: "review",
      kind: "branch",
      note: "",
      by: null,
    } as const;
    const { runId } = yield* server.branchFrom(which);
    yield* lastStart(place, runId);
    expect(inShort(yield* server.runFiles({ runId }))).toEqual(["login.ts changed by build"]);
    const asked = { runId, path: "login.ts", stepId: "build", round: null };
    const lines = yield* server.runFileLines(asked);
    expect(lines).toMatchObject({ runId, stepId: "build", noLines: null });
    expect(lines.patch).toContain("-old\n+by build\n");
  }),
);

test(
  "looks at the folder once for many pages, and again after something happened",
  Effect.fnUntraced(function* (place, server) {
    const run = yield* runAtWork(place, server);
    yield* run.begin("build");
    const { compare } = place.folders;
    let looks = 0;
    Object.assign(place.folders, {
      compare: (between: Parameters<typeof compare>[0]) => {
        if (between.to === "now") looks += 1;
        return compare(between);
      },
    });
    yield* Effect.all(Array.from({ length: 10 }, run.files), { concurrency: "unbounded" });
    expect(looks).toBe(1);
    yield* run.write("login.ts", "new\n");
    yield* run.end("build", { changedFiles: ["login.ts"] });
    expect(inShort(yield* run.files())).toEqual(["login.ts changed by build"]);
    expect(looks).toBe(2);
  }),
);

test(
  "a run that has no folder yet has no files",
  Effect.fnUntraced(function* (place, server) {
    Object.assign(place.folders, { create: () => Effect.never });
    yield* server.saveProjectSetup({ projectId, setup });
    const { workId } = yield* createWork(server);
    const { runId } = yield* server.startRun({ workId, seen: 1 });
    expect(yield* server.runFiles({ runId })).toEqual({
      runId,
      place: { kind: "copy", folder: null },
      files: [],
      count: 0,
      added: 0,
      removed: 0,
    });
  }),
);
