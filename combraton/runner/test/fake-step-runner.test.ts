import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { type StartStep, StepRunner } from "../src/index.ts";
import { type FakeAgent, layerFakeStepRunner } from "../src/testing/index.ts";
import { describeQuestions, describeSlot, questionBrief, slotBriefs } from "./slot-suite.ts";

const writes = Effect.fnUntraced(function* ({ folder }: StartStep) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.writeFileString(path.join(folder, "started.txt"), "started\n", { flag: "a" });
  return { result: "Wrote the file" };
});

const asks: FakeAgent = Effect.fnUntraced(function* ({ folder }, chat) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const id = yield* chat.ask({ kind: "permission", title: "Make a file", detail: "permitted.txt" });
  if (!(yield* chat.allowed(id))) return { result: "Was refused" };
  yield* fs.writeFileString(path.join(folder, "permitted.txt"), "yes\n");
  return { result: "Made it" };
});

const wonders: FakeAgent = Effect.fnUntraced(function* (_step, chat) {
  const answers = [{ say: "At the front (Recommended)" }, { say: "At the end" }];
  const title = "Where should it stand?";
  const id = yield* chat.ask({ kind: "question", title, answers, canSay: true });
  return { result: `They said: ${yield* chat.answered(id)}` };
});

const obedient: FakeAgent = (step, chat) => {
  switch (step.brief) {
    case questionBrief:
      return wonders(step, chat);
    case slotBriefs.writes:
      return writes(step);
    case slotBriefs.asks:
      return asks(step, chat);
    case slotBriefs.crashes:
      return Effect.die("crashed");
    case slotBriefs.waits:
      return Effect.never;
    case slotBriefs.approves:
      return Effect.succeed({ result: "Looks good", verdict: "approved" });
    case slotBriefs.sendsBack:
      return Effect.succeed({
        result: "Found a problem",
        verdict: "sendBack",
        mustChange: "The file needs a title",
      });
    default:
      return Effect.succeed({});
  }
};

const suite = {
  name: "the fake runner",
  layer: layerFakeStepRunner(obedient),
  // The fake does not look at git, so a folder with a file is enough.
  makeRepository: Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
    yield* fs.writeFileString(path.join(folder, "README.md"), "# A project\n");
    return folder;
  }),
};

describeSlot(suite);
describeQuestions(suite);

const lookAround = (folder: string): StartStep => ({
  key: "run/look/1",
  projectId: "project",
  kind: "agent",
  folder,
  title: "Look",
  agent: "claude",
  brief: "Look around.",
  files: "reads",
});

/** Runs a test with a fresh folder that holds one file. */
const inFolder = <E>(
  test: (folder: string) => Effect.Effect<void, E, NodeServices.NodeServices | Scope.Scope>,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped();
    yield* fs.writeFileString(`${folder}/a.txt`, "a");
    yield* test(folder);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

it.live("gives the cost that the made up agent reports, and null when it reports none", () =>
  inFolder((folder) =>
    Effect.gen(function* () {
      const costOf = (cost?: number) =>
        Effect.gen(function* () {
          const runner = yield* StepRunner;
          return (yield* runner.waitForStep(yield* runner.startStep(lookAround(folder)))).cost;
        }).pipe(
          Effect.provide(
            layerFakeStepRunner(() =>
              Effect.succeed({ result: "Looked", ...(cost === undefined ? {} : { cost }) }),
            ),
          ),
        );
      expect(yield* costOf(0.42)).toBe(0.42);
      expect(yield* costOf()).toBeNull();
    }),
  ),
);

it.live("plays a question in words, and a permission that nobody needs to answer any more", () =>
  inFolder((folder) => {
    const agent: FakeAgent = Effect.fnUntraced(function* (_step, chat) {
      const permission = yield* chat.ask({ kind: "permission", title: "Run it", detail: "ls" });
      yield* chat.withdraw(permission);
      yield* chat.withdraw(yield* chat.ask({ kind: "question", title: "Which time zone?" }));
      return { result: "Looked" };
    });
    return Effect.gen(function* () {
      const runner = yield* StepRunner;
      const step = yield* runner.startStep(lookAround(folder));
      const seen = yield* runner.requests(step).pipe(Stream.runCollect);
      const permission = "run/look/1/request-1";
      const question = "run/look/1/request-2";
      expect(seen).toEqual([
        { kind: "permission", requestId: permission, title: "Run it", detail: "ls" },
        { kind: "gone", requestId: permission },
        { kind: "question", requestId: question, title: "Which time zone?" },
        { kind: "gone", requestId: question },
      ]);
      const answer = (requestId: string) =>
        Effect.flip(runner.answerRequest({ step, requestId, allowed: true }));
      expect(yield* answer(permission)).toMatchObject({ why: "notNow" });
      expect(yield* answer(question)).toMatchObject({ why: "notFound" });
    }).pipe(Effect.provide(layerFakeStepRunner(agent)));
  }),
);

it.live("saves a chat that was no step, and knows no other", () =>
  inFolder((folder) =>
    Effect.gen(function* () {
      const runner = yield* StepRunner;
      const point = yield* runner.savePoint({ chatId: "a normal chat" });
      expect(point).toEqual({ chatId: "a normal chat" });
      const copy = yield* runner.branchFrom(point, folder, "run-2/a/1");
      expect(yield* runner.waitForStep(copy)).toMatchObject({ outcome: "done" });
      const error = yield* Effect.flip(runner.savePoint({ chatId: "unknown" }));
      expect(error).toMatchObject({ why: "notFound", output: null });
    }).pipe(
      Effect.provide(layerFakeStepRunner(() => Effect.succeed({}), { "a normal chat": folder })),
    ),
  ),
);
