// The person removes the folders of runs that are over. What was said about them stays readable.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at the disk and make it fail
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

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
import { git, instead, readFiles, readProject } from "./folderTestkit.ts";

const slow = 60_000;
const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "built é.txt", ["build"]),
];
const agents = {
  "The plan": writes("the plan.txt", () => "the plan"),
  "The build": writes("built é.txt", (brief) => (brief.includes("smaller") ? "less" : "more")),
};
const branch = (runId: string) =>
  ({ runId, stepId: "plan", kind: "branch", note: "Keep it smaller.", by: null }) as const;
const build = (runId: string) => ({ runId, stepId: "build", round: null });

/** Two finished paths. */
const makeBoth = Effect.fnUntraced(function* (app: OpenApp) {
  const { workId, runId } = yield* startWork(app, steps);
  yield* app.until(workId, "first", isOver);
  const second = yield* app.server.branchFrom(branch(runId));
  yield* app.until(workId, "second", isOver);
  return { workId, first: runId, second: second.runId };
});

const listOf = ({ server }: OpenApp) => Effect.map(server.listOldFolders({}), ({ works }) => works);

const removeAll = Effect.fnUntraced(function* (app: OpenApp) {
  for (const { folders } of yield* listOf(app)) {
    for (const { runId, state } of folders) {
      yield* app.server.removeOldFolder({ runId, seen: state });
    }
  }
});

/** All that a person can read of a work with two paths. */
const readAll = Effect.fnUntraced(function* (
  { server }: OpenApp,
  { workId, first, second }: Effect.Success<ReturnType<typeof makeBoth>>,
) {
  return {
    compared: yield* server.compare({ workId }),
    receipts: [yield* server.receipt({ runId: first }), yield* server.receipt({ runId: second })],
    details: [yield* server.stepDetails(build(first)), yield* server.stepDetails(build(second))],
  };
});

describe("the folders of old runs", () => {
  it.live(
    "leave the drawing, comparison, receipts and steps as they were, also after a restart",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        const mine = yield* readProject(project.folder);
        const { both, before } = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* makeBoth(app);
            const read = yield* readAll(app, ids);
            expect(read.details[1]?.changedFiles[0]?.patch).toContain("+less");
            const [work] = yield* listOf(app);
            expect(work?.folders.map(({ path, holds }) => [path, holds])).toEqual([
              ["first", "changes"],
              ["second", "changes"],
            ]);
            yield* removeAll(app);
            expect(yield* listOf(app)).toEqual([]);
            expect(yield* readAll(app, ids)).toEqual(read);
            return { both: ids, before: read };
          }),
        );
        for (const folder of foldersOf(told)) {
          expect(NodeFS.existsSync(NodePath.dirname(folder))).toBe(false);
        }
        expect(yield* git(project.folder, "for-each-ref", "refs/combraton")).toBe("");

        yield* open((app) =>
          Effect.gen(function* () {
            expect(yield* readAll(app, both)).toEqual(before);
            const { server, until } = app;
            const run = yield* until(both.workId, "second", isOver);
            expect(run.folderRemoved).toBe(true);
            expect(run.steps.map(({ line }) => line)).toContain("Wrote less");

            const gone =
              "You removed the folder of this path, so its changes cannot go into yours any more.";
            const { workId, first, second } = both;
            const list = yield* Effect.flip(server.toMerge({ runId: second }));
            const merge = yield* Effect.flip(server.merge({ runId: second, seen: "" }));
            expect([list.message, merge.message]).toEqual([gone, gone]);
            expect((yield* Effect.flip(server.branchFrom(branch(first)))).message).toBe(
              "There is a new path already.",
            );
            const goOn = { runId: second, redo: false, note: "" };
            expect((yield* Effect.flip(server.continueRun(goOn))).message).toBe(
              "This run has ended.",
            );
            // A new run starts from the person's own files, as always.
            const again = yield* server.runAgain({ workId, seen: 1, number: 2 });
            yield* until(workId, "first", (one) => one.runId === again.runId && isOver(one));
          }),
        );
        expect(yield* readProject(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "cannot be branched from any more, for a run with one path",
    () =>
      Effect.gen(function* () {
        const { open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isOver);
            yield* removeAll(app);
            for (const kind of ["branch", "redo"] as const) {
              const refused = yield* Effect.flip(app.server.branchFrom({ ...branch(runId), kind }));
              expect(refused).toMatchObject({
                message: "The folder of this run is gone, so nothing can start from it.",
                nextAction: expect.stringContaining("Press “Run it again”"),
              });
            }
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "are not called safe when an agent left work there that is in no file",
    () =>
      Effect.gen(function* () {
        const { told, open } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isOver);
            const { state } = yield* app.server.toMerge({ runId });
            yield* app.server.merge({ runId, seen: state });
            const first = Effect.map(listOf(app), ([work]) => work?.folders[0]);
            const merged = yield* first;
            expect(merged?.holds).toBe("merged");

            const [folder = ""] = foldersOf(told);
            const there = yield* git(folder, "branch", "--show-current");
            yield* git(folder, "checkout", "--quiet", "-b", "another-try");
            NodeFS.writeFileSync(NodePath.join(folder, "only here.txt"), "work");
            yield* git(folder, "add", "only here.txt");
            yield* git(folder, "commit", "--quiet", "-m", "Another try");
            yield* git(folder, "checkout", "--quiet", there.trim());
            expect((yield* first)?.holds).toBe("unknown");
            const old = { runId, seen: merged?.state ?? "" };
            const refused = yield* Effect.flip(app.server.removeOldFolder(old));
            expect(refused.message).toContain("are others than you saw in the list");
            expect(NodeFS.existsSync(folder)).toBe(true);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "say which one could not go, and the others still go",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        const mine = readFiles(project.folder);
        const both = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* makeBoth(app);
            const { server } = app;
            const [first = "", second = ""] = foldersOf(told);
            const states = (yield* listOf(app)).flatMap(({ folders }) => folders);
            const click = (runId: string) =>
              server.removeOldFolder({
                runId,
                seen: states.find((one) => one.runId === runId)?.state ?? "",
              });
            // The first cannot even be moved: it stays whole, and can be merged.
            yield* Effect.scoped(
              Effect.gen(function* () {
                yield* instead("rename", (real) => (from, to) => {
                  if (`${from}` !== first) return real(from, to);
                  return Promise.reject(Object.assign(new Error("no"), { code: "EACCES" }));
                });
                const failed = yield* Effect.flip(click(ids.first));
                expect(failed.message).toBe("The folder could not be removed.");
                yield* click(ids.second);
              }),
            );
            expect(NodeFS.existsSync(NodePath.dirname(second))).toBe(false);
            expect((yield* server.toMerge({ runId: ids.first })).files).toHaveLength(2);

            // Then it goes only in part: nothing can be merged from that, and it stays in the list.
            yield* Effect.scoped(
              Effect.gen(function* () {
                yield* instead("rm", (real) => (path, options) => {
                  if (!`${path}`.startsWith(NodePath.dirname(first))) return real(path, options);
                  return Promise.reject(Object.assign(new Error("no"), { code: "EIO" }));
                });
                yield* Effect.flip(click(ids.first));
              }),
            );
            expect(NodeFS.existsSync(first)).toBe(false);
            const merge = yield* Effect.flip(server.toMerge({ runId: ids.first }));
            expect(merge.message).toContain("You removed the folder of this path");
            return ids;
          }),
        );
        yield* open((app) =>
          Effect.gen(function* () {
            const [work] = yield* listOf(app);
            expect(work?.folders.map(({ runId, holds }) => [runId, holds])).toEqual([
              [both.first, "rest"],
            ]);
            yield* removeAll(app);
            expect(yield* listOf(app)).toEqual([]);
            expect((yield* app.server.compare({ workId: both.workId })).files).toHaveLength(2);
          }),
        );
        expect(NodeFS.existsSync(NodePath.dirname(foldersOf(told)[0] ?? ""))).toBe(false);
        expect(readFiles(project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "can still go when a program wrote there again after a removal that was cut off",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        const { workId, runId } = yield* open((app) =>
          Effect.gen(function* () {
            const ids = yield* startWork(app, steps);
            yield* app.until(ids.workId, "first", isOver);
            return ids;
          }),
        );
        const [folder = ""] = foldersOf(told);
        const home = NodePath.dirname(folder);
        const isRest = Effect.fnUntraced(function* (app: OpenApp) {
          const [work] = yield* listOf(app);
          expect(work?.folders.map(({ holds }) => holds)).toEqual(["rest"]);
          const details = yield* app.server.stepDetails(build(runId));
          expect(details.changedFiles[0]?.patch).toContain("+more");
        });
        const failingClick = (app: OpenApp) =>
          Effect.scoped(
            Effect.gen(function* () {
              yield* instead("rm", (real) => (path, options) => {
                if (!`${path}`.startsWith(home)) return real(path, options);
                return Promise.reject(Object.assign(new Error("no"), { code: "EIO" }));
              });
              yield* Effect.flip(removeAll(app));
            }),
          );
        yield* open((app) =>
          Effect.gen(function* () {
            yield* failingClick(app);
            NodeFS.mkdirSync(NodePath.join(folder, "logs"), { recursive: true });
            NodeFS.writeFileSync(NodePath.join(folder, "logs/dev.log"), "still running");
            yield* isRest(app);
            yield* failingClick(app);
            yield* isRest(app);
          }),
        );
        yield* open((app) =>
          Effect.gen(function* () {
            yield* isRest(app);
            yield* removeAll(app);
            expect(yield* listOf(app)).toEqual([]);
            expect((yield* app.until(workId, "first", isOver)).folderRemoved).toBe(true);
          }),
        );
        expect(NodeFS.existsSync(home)).toBe(false);
        expect(yield* git(project.folder, "for-each-ref", "refs/combraton")).toBe("");
      }).pipe(onThisComputer),
    slow,
  );
});
