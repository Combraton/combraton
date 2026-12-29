// Taking a path over into the person's own folder: only what they saw, all of it or nothing.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make links, modes and bytes themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { type FakeAgent, onWindows } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  foldersOf,
  isOver,
  makePlace,
  onThisComputer,
  type OpenApp,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { git, instead, read, readFiles, readProject, write } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "built é.txt", ["build"]),
];

/** Leaves one change of every kind behind. */
const everyKind: FakeAgent = ({ folder, brief }) =>
  Effect.sync(() => {
    const at = (name: string) => NodePath.join(folder, name);
    write(folder, "changed.txt", brief.includes("smaller") ? "less\n" : "changed by the agent\n");
    write(folder, "built é.txt", "new\n");
    write(folder, "src/a picture é.bin", new Uint8Array([0, 1, 2, 255, 0]));
    NodeFS.rmSync(at("deleted.txt"));
    NodeFS.renameSync(at("staged.txt"), at("renamed é.txt"));
    NodeFS.chmodSync(at("kept.txt"), 0o755);
    NodeFS.symlinkSync("changed.txt", at("a link"));
    return { result: "Did all kinds" };
  });
const agents = {
  "The plan": writes("plan of today.txt", () => "the plan"),
  "The build": everyKind,
};

const branch = (runId: string) =>
  ({ runId, stepId: "plan", kind: "branch", note: "Keep it smaller.", by: null }) as const;

/** Two finished paths. */
const makeBoth = Effect.fnUntraced(function* (app: OpenApp) {
  const { workId, runId } = yield* startWork(app, steps);
  yield* app.until(workId, "first", isOver);
  const second = yield* app.server.branchFrom(branch(runId));
  yield* app.until(workId, "second", isOver);
  return { workId, first: runId, second: second.runId };
});

describe("a merge", () => {
  it.live(
    "brings every kind of change over, once, and says so also after a restart",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        write(project.folder, "not committed é.txt", "mine\n");
        const mine = yield* readProject(project.folder);
        const ids = yield* open((app) =>
          Effect.gen(function* () {
            const { server } = app;
            const both = yield* makeBoth(app);
            const compared = yield* server.compare({ workId: both.workId });
            const sides = compared.files.map(({ path, first, second }) => [
              path,
              first?.how,
              second?.how,
              first?.patch === second?.patch,
            ]);
            expect(sides).toContainEqual(["changed.txt", "changed", "changed", false]);
            expect(sides).toContainEqual(["deleted.txt", "removed", "removed", true]);
            expect(sides).toContainEqual(["a link", "added", "added", true]);
            const binary = compared.files.find(({ path }) => path === "src/a picture é.bin");
            expect(binary?.first).toEqual({ how: "added", patch: null });

            const { state, files } = yield* server.toMerge({ runId: both.second });
            expect(yield* readProject(project.folder)).toEqual(mine);
            const merge = server.merge({ runId: both.second, seen: state });
            const [one, other] = yield* Effect.all([merge, merge], { concurrency: 2 });
            expect(one).toMatchObject({ result: "merged", kept: null });
            expect(other).toEqual(one);
            // Exactly the files of the list are different now, and all of them.
            const now = readFiles(project.folder);
            const names = new Set([...Object.keys(now), ...Object.keys(mine.files)]);
            const different = [...names].filter((name) => now[name] !== mine.files[name]);
            expect(different.toSorted()).toEqual(files.map(({ path }) => path).toSorted());
            return both;
          }),
        );
        expect(readFiles(project.folder)).toEqual(readFiles(foldersOf(told)[1] ?? ""));
        const after = yield* readProject(project.folder);
        expect({ ...after, files: mine.files, status: mine.status }).toEqual(mine);

        yield* open(({ server }) =>
          Effect.gen(function* () {
            const receipt = yield* server.receipt({ runId: ids.second });
            expect(receipt.mergedAt).not.toBeNull();
            const compared = yield* server.compare({ workId: ids.workId });
            expect(compared.files.length).toBeGreaterThan(5);
            const list = yield* Effect.flip(server.toMerge({ runId: ids.first }));
            const other = yield* Effect.flip(server.merge({ runId: ids.first, seen: "" }));
            expect([list.message, other.message]).toEqual([
              "The new path is in your folder already, so this one cannot go there too.",
              "The new path is in your folder already, so this one cannot go there too.",
            ]);
            expect(list.nextAction).toContain("press “Keep as a branch” on its receipt");
            const third = yield* Effect.flip(server.branchFrom(branch(ids.first)));
            expect(third.message).toContain("so another one could never go there");
          }),
        );
        expect(yield* readProject(project.folder)).toEqual(after);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "touches nothing when the person changed one of the files too",
    () =>
      Effect.gen(function* () {
        const { project, open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server } = app;
            const { second } = yield* makeBoth(app);
            write(project.folder, "changed.txt", "typed by the person\n");
            write(project.folder, "staged by me.txt", "mine\n");
            yield* git(project.folder, "add", "staged by me.txt");
            const mine = yield* readProject(project.folder);
            const { state } = yield* server.toMerge({ runId: second });
            const clash = yield* server.merge({ runId: second, seen: state });
            expect(clash).toEqual({ result: "clash", files: ["changed.txt"] });
            expect(yield* readProject(project.folder)).toEqual(mine);
            expect((yield* server.receipt({ runId: second })).mergedAt).toBeNull();
            // The path is still there, and goes in when the person took their change back.
            write(project.folder, "changed.txt", "changed\nsecond line\n");
            const merged = yield* server.merge({ runId: second, seen: state });
            expect(merged.result).toBe("merged");
            expect(read(project.folder, "staged by me.txt")).toBe("mine\n");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "takes only what the person saw",
    () =>
      Effect.gen(function* () {
        const { project, told, chatsAtWork, open } = yield* makePlace(agents);
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, second } = yield* makeBoth(app);
            const folder = foldersOf(told)[1] ?? "";
            const { state, notProved } = yield* server.toMerge({ runId: second });
            expect(notProved).toEqual([]);

            write(folder, "built é.txt", "changed after the look\n");
            expect(yield* server.merge({ runId: second, seen: state })).toEqual({
              result: "notSeen",
            });
            expect(yield* readProject(project.folder)).toEqual(mine);
            // The check passed on other files, and everybody says so now.
            const line = "“The check” passed before the last change.";
            const list = yield* server.toMerge({ runId: second });
            expect(list.notProved).toContain(line);
            const compared = yield* server.compare({ workId });
            expect(compared.paths[1]).toMatchObject({ checksPassed: 0, notProved: list.notProved });
            expect((yield* server.receipt({ runId: second })).notProved).toEqual(list.notProved);
            const run = yield* until(workId, "second", ({ steps: all }) => !all[2]?.proved);
            expect(run.steps[2]?.line).toBe("Passed before the last change.");

            const { chatId } = run.steps[1] ?? {};
            chatsAtWork.add(chatId ?? "");
            const busy = yield* Effect.flip(server.merge({ runId: second, seen: list.state }));
            expect(busy.message).toBe("An agent is still at work in the folder of this path.");
            chatsAtWork.clear();
            const merged = yield* server.merge({ runId: second, seen: list.state });
            expect(merged.result).toBe("merged");
          }),
        );
        expect(read(project.folder, "built é.txt")).toBe("changed after the look\n");
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "is refused in plain words when an agent left a repository in the folder",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", isOver);
            const inner = NodePath.join(foldersOf(told)[0] ?? "", "a library é");
            NodeFS.mkdirSync(inner);
            yield* git(inner, "init", "--quiet");
            write(inner, "code.txt", "code\n");
            const list = yield* Effect.flip(server.toMerge({ runId }));
            const merge = yield* Effect.flip(server.merge({ runId, seen: "" }));
            for (const { message } of [list, merge]) expect(message).toContain("a library é");
            // A second path has the files of the end of the step, so it can still begin.
            yield* server.branchFrom({ ...branch(runId), stepId: "build", note: "" });
            yield* until(workId, "second", isOver);
            const compared = yield* Effect.flip(server.compare({ workId }));
            expect(compared.message).toContain("a library é");
          }),
        );
        expect(yield* readProject(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "is whole or not there when the disk fails in the middle",
    () =>
      Effect.gen(function* () {
        const { project, open } = yield* makePlace(agents);
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server } = app;
            const { second } = yield* makeBoth(app);
            const { state } = yield* server.toMerge({ runId: second });
            const merge = server.merge({ runId: second, seen: state });
            let written = 0;
            const failure = yield* Effect.scoped(
              Effect.gen(function* () {
                yield* instead("link", (real) => async (from, to) => {
                  const isOurs = `${to}`.startsWith(project.folder + NodePath.sep);
                  if (isOurs && !`${to}`.includes(`${NodePath.sep}.combraton`) && ++written === 3) {
                    throw Object.assign(new Error("no space left"), { code: "ENOSPC" });
                  }
                  return real(from, to);
                });
                return yield* Effect.flip(merge);
              }),
            );
            expect(written).toBeGreaterThanOrEqual(3);
            expect(failure.message).not.toBe("");
            expect(yield* readProject(project.folder)).toEqual(mine);
            expect((yield* server.receipt({ runId: second })).mergedAt).toBeNull();

            // Windows cannot lock a folder in this way.
            if (!onWindows) {
              const locked = NodePath.join(project.folder, "src");
              NodeFS.chmodSync(locked, 0o555);
              const refused = yield* Effect.flip(merge);
              NodeFS.chmodSync(locked, 0o755);
              expect(refused.message).not.toBe("");
              expect(yield* readProject(project.folder)).toEqual(mine);
            }

            expect((yield* merge).result).toBe("merged");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
