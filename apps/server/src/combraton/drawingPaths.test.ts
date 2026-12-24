// A second path from a finished step: where it begins, what it takes over, and that nothing else changes.
import type { Step } from "@combraton/drawing";
import type { FakeAgent } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import {
  agentStep,
  cards,
  checkStep,
  foldersOf,
  isOver,
  makePlace,
  onThisComputer,
  type OpenApp,
  questionStep,
  reviewStep,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { read, readFiles, readProject, write } from "./folderTestkit.ts";

const slow = 60_000;

const steps = [
  agentStep("plan"),
  agentStep("build", { after: ["plan"] }),
  checkStep("check", "built é.txt", ["build"]),
];
const agents = {
  "The plan": writes("plan of today.txt", (brief) => (brief.includes("smaller") ? "less" : "all")),
  "The build": writes("built é.txt", (brief) => (brief.includes("smaller") ? "small" : "large")),
};

const from = (runId: string, stepId: string, note = "Keep it smaller.") =>
  ({ runId, stepId, kind: "branch", note, by: null }) as const;
const again = (runId: string, stepId: string, note = "Keep it smaller.") =>
  ({ runId, stepId, kind: "redo", note, by: null }) as const;

/** Answers the question of a run with its first answer. */
const sayYes = Effect.fnUntraced(function* (
  { server, until }: OpenApp,
  workId: string,
  path: "first" | "second",
) {
  const run = yield* until(workId, path, ({ requests }) => requests.length > 0);
  const [{ requestId } = { requestId: "" }] = run.requests;
  yield* server.answer({ runId: run.runId, requestId, answer: { kind: "choose", index: 0 } });
});

describe("a second path", () => {
  it.live(
    "goes on from the end of a step, and leaves the first path and the person's files alone",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        write(project.folder, "not committed é.txt", "mine\n");
        const mine = yield* readProject(project.folder);
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until, eventsOf } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", isOver);
            const [first = ""] = foldersOf(told);
            const before = { files: readFiles(first), events: yield* eventsOf(runId) };
            const receipt = yield* server.receipt({ runId });

            yield* server.branchFrom(from(runId, "plan"));
            const second = yield* until(workId, "second", isOver);
            expect(cards(second)).toEqual([
              "plan taken done: Wrote all",
              "build done: Wrote small",
              "check done: The command passed.",
            ]);
            const folder = foldersOf(told)[1] ?? "";
            expect(read(folder, "built é.txt")).toBe("small");
            expect(read(folder, "plan of today.txt")).toBe("all");
            expect(read(folder, "not committed é.txt")).toBe("mine\n");
            expect(told.map(({ title }) => title)).toEqual(["The plan", "The build", "The build"]);
            // It goes on in a copy of the chat, so the first chat stays as it is.
            expect(told[2]?.chatId).toBeDefined();
            expect(told[2]?.chatId).not.toBe(second.steps[0]?.chatId);
            for (const { brief } of told) expect(brief).toContain('"not committed é.txt"');

            // What a taken over step was told, and what it changed, can still be read.
            const asked = { runId: second.runId, stepId: "plan", round: 0 };
            const details = yield* server.stepDetails(asked);
            expect(details.brief).toContain("Do the plan.");
            expect(details.changedFiles.map(({ path }) => path)).toEqual(["plan of today.txt"]);

            expect(readFiles(first)).toEqual(before.files);
            expect(yield* eventsOf(runId)).toEqual(before.events);
            expect(yield* server.receipt({ runId })).toEqual(receipt);
            expect(yield* readProject(project.folder)).toEqual(mine);

            const third = yield* Effect.flip(server.branchFrom(from(runId, "plan")));
            expect(third.message).toBe("There is a second path already.");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "does the first step again with the files from before it, by another agent",
    () =>
      Effect.gen(function* () {
        const { project, told, open } = yield* makePlace(agents);
        const start = readFiles(project.folder);
        let seen: Record<string, string> = {};
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", isOver);
            // What the person does since then is not part of this work.
            write(project.folder, "changed.txt", "typed after the start\n");
            const chosen = {
              ...again(runId, "plan"),
              by: { agent: "codex", model: null },
            } as const;
            yield* server.branchFrom(chosen);
            const second = yield* until(workId, "second", isOver);
            expect(cards(second)).toEqual([
              "plan done: Wrote less",
              // The note was for the step before it, but it counts for all that comes after.
              "build done: Wrote small",
              "check done: The command passed.",
            ]);
            expect(told.map(({ agent }) => agent)).toEqual(["claude", "claude", "codex", "claude"]);
            expect(told[2]?.chatId).toBeUndefined();
            seen = readFiles(foldersOf(told)[1] ?? "");
            const compared = yield* server.compare({ workId });
            expect(compared.sameUntil).toBeNull();
            const { steps: drawn } = second.workflow;
            expect(drawn.map((step) => "agent" in step && step.agent)).toEqual([
              "codex",
              "claude",
              false,
            ]);
          }),
        );
        const { "built é.txt": _built, "plan of today.txt": _plan, ...others } = seen;
        expect(others).toEqual(start);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "goes on after a check and after a question, and does not call the old check a proof",
    () =>
      Effect.gen(function* () {
        const { told, open } = yield* makePlace(agents);
        const drawn = [
          agentStep("plan"),
          checkStep("check", "plan of today.txt", ["plan"]),
          questionStep("question", ["check"]),
          agentStep("build", { after: ["question"] }),
          checkStep("last check", "built é.txt", ["build"]),
        ];
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const works = yield* Effect.all([startWork(app, drawn), startWork(app, drawn)]);
            for (const [index, stepId] of ["check", "question"].entries()) {
              const { workId = "", runId = "" } = works[index] ?? {};
              yield* sayYes(app, workId, "first");
              yield* until(workId, "first", isOver);
              const { runId: secondId } = yield* server.branchFrom(from(runId, stepId));
              if (stepId === "check") yield* sayYes(app, workId, "second");
              const second = yield* until(workId, "second", isOver);
              expect(cards(second).slice(0, 2)).toEqual([
                "plan taken done: Wrote all",
                "check taken done: Passed on the first path, not run here.",
              ]);
              expect(cards(second)[3]).toBe("build done: Wrote small");
              const { proved, notProved } = yield* server.receipt({ runId: secondId });
              expect(proved.map(({ name }) => name)).toEqual(["The last check"]);
              expect(notProved).toContain('"The check" ran only on the first path, not here.');
              expect(told.at(-1)?.brief).toContain('The person was asked "Go on?" and said: Yes');
            }
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "can begin while the first one is still at work",
    () =>
      Effect.gen(function* () {
        const go = yield* Deferred.make<void>();
        const waits: FakeAgent = (step, chat) =>
          step.brief.includes("smaller")
            ? agents["The build"](step, chat)
            : Deferred.await(go).pipe(Effect.andThen(agents["The build"](step, chat)));
        const { told, open } = yield* makePlace({ ...agents, "The build": waits });
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, steps);
            yield* until(workId, "first", (run) => run.steps[1]?.state === "working");
            const early = yield* Effect.flip(server.branchFrom(from(runId, "build")));
            expect(early.message).toBe("This step is still at work.");
            yield* server.branchFrom(from(runId, "plan"));
            yield* until(workId, "second", isOver);
            const compared = yield* server.compare({ workId });
            expect(compared.paths.map(({ approach }) => approach)).toEqual([
              "No agent has finished a step of its own here yet.",
              "Claude: Wrote small",
            ]);
            expect(compared.paths[0].notProved).toContain('"The build" is not finished yet.');
            const open_ = yield* Effect.flip(server.toMerge({ runId }));
            expect(open_.message).toBe("This path is still at work.");
            yield* Deferred.succeed(go, undefined);
            yield* until(workId, "first", isOver);
            const [first = "", second = ""] = foldersOf(told);
            expect(read(first, "built é.txt")).toBe("large");
            expect(read(second, "built é.txt")).toBe("small");
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "goes on after a restart of the app",
    () =>
      Effect.gen(function* () {
        const go = yield* Deferred.make<void>();
        const waits: FakeAgent = (step, chat) =>
          step.brief.includes("smaller")
            ? Deferred.await(go).pipe(Effect.andThen(agents["The build"](step, chat)))
            : agents["The build"](step, chat);
        const { told, open } = yield* makePlace({ ...agents, "The build": waits });
        const workId = yield* open((app) =>
          Effect.gen(function* () {
            const work = yield* startWork(app, steps);
            yield* app.until(work.workId, "first", isOver);
            yield* app.server.branchFrom(from(work.runId, "plan"));
            yield* app.until(work.workId, "second", (run) => run.steps[1]?.state === "working");
            return work.workId;
          }),
        );
        yield* Deferred.succeed(go, undefined);
        yield* open(({ server, until }) =>
          Effect.gen(function* () {
            const second = yield* until(workId, "second", isOver);
            expect(cards(second)).toEqual([
              "plan taken done: Wrote all",
              "build done: Wrote small",
              "check done: The command passed.",
            ]);
            expect((yield* server.compare({ workId })).paths).toHaveLength(2);
          }),
        );
        expect(told).toHaveLength(3);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "sends the work back to a step it took over, which then works in the new folder",
    () =>
      Effect.gen(function* () {
        const review: FakeAgent = ({ folder }) =>
          Effect.sync(() =>
            read(folder, "built é.txt") === "small"
              ? { result: "Good", verdict: "approved" as const }
              : { result: "Too large", verdict: "sendBack" as const, mustChange: "Be smaller" },
          );
        const { told, open } = yield* makePlace({ ...agents, "The review": review });
        const drawn: readonly Step[] = [agentStep("build"), reviewStep("review", ["build"])];
        const loops = [{ from: "review", backTo: "build", max: 1 }] as const;
        yield* open((app) =>
          Effect.gen(function* () {
            const { server, until } = app;
            const { workId, runId } = yield* startWork(app, drawn, loops);
            yield* until(workId, "first", isOver);
            const [first = ""] = foldersOf(told);
            const before = readFiles(first);
            write(first, "built é.txt", "large");
            const files = readFiles(first);
            yield* server.branchFrom(from(runId, "build", ""));
            yield* until(workId, "second", isOver);
            expect(read(foldersOf(told)[1] ?? "", "built é.txt")).toBe("small");
            expect(readFiles(first)).toEqual(files);
            expect(Object.keys(files)).toEqual(Object.keys(before));
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
