// One piece of work from its drawing to its end, as a page sees it through the app's real socket.
import { CommandId, ProjectId } from "@combraton-base/contracts";
import { type RunEvent, RunFolders } from "@combraton/runner";
import { FakeDrawingRuns } from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as ProjectService from "../project/ProjectService.ts";
import { openPage } from "./projectTestSocket.ts";

const steps = [
  { kind: "check", id: "tests", name: "Tests", command: "npm test", after: [] },
  {
    kind: "question",
    id: "decide",
    name: "Your decision",
    question: "Keep it?",
    answers: [
      { say: "Keep it", then: "continue" },
      { say: "Stop here", then: "end" },
    ],
    after: ["tests"],
  },
];
const workflow = {
  format: "combraton.workflow/1",
  name: "Test it",
  summary: "The tests run, then you decide.",
  useWhen: "Something changed.",
  blanks: [],
  steps,
  loops: [],
};
const decodeCreated = Schema.decodeUnknownEffect(
  Schema.Struct({ value: Schema.Struct({ workId: Schema.String }) }),
);
const decodeStarted = Schema.decodeUnknownEffect(
  Schema.Struct({ value: Schema.Struct({ runId: Schema.String }) }),
);

it.live("a page makes a work, runs it, answers its question and sees it done", () =>
  Effect.gen(function* () {
    const page = yield* openPage();
    const fs = yield* FileSystem.FileSystem;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
    yield* fs.makeDirectory(`${folder}/.git`);
    const projectId = "project-1";
    yield* Context.get(page.context, ProjectService.ProjectService).create({
      commandId: CommandId.make("command-1"),
      projectId: ProjectId.make(projectId),
      title: "A project",
      workspaceRoot: folder,
    });

    const setup = { prepareCommand: null, copyFiles: [] };
    yield* page.call("saveProjectSetup", { projectId, setup });
    const from = { kind: "workflow", workflow };
    const created = yield* page.call("createWork", { projectId, goal: "Go", from, chatId: null });
    const { workId } = (yield* decodeCreated(created)).value;
    yield* page.watch(workId);
    expect(yield* page.until(() => true)).toMatchObject({ state: "draft", goal: "Go", runs: [] });

    const isStarted = yield* page.call("startRun", { workId, seen: 1 });
    const { runId } = (yield* decodeStarted(isStarted)).value;
    const { push, orders } = Context.get(page.context, FakeDrawingRuns);
    const start = { round: 1, chatId: null, brief: null, filesBefore: null } as const;
    yield* push(runId, { type: "stepStarted", stepId: "tests", ...start });
    yield* page.until(({ runs }) => runs[0]?.steps[0]?.state === "working");
    const input = (yield* orders).flatMap((one) => (one.order === "start" ? [one.input] : []))[0];
    const { state } = yield* Context.get(page.context, RunFolders).changes(input?.folder ?? "");
    const none = { paths: [], count: 0 };
    const files = { before: state, after: state, changed: none, added: none };
    const command = { command: "npm test", exitCode: 0, output: "", files } as const;
    const asks: readonly RunEvent[] = [
      { type: "checkEnded", stepId: "tests", round: 1, ...command },
      { type: "stepStarted", stepId: "decide", ...start },
      { type: "asked", stepId: "decide", requestId: "request-1" },
    ];
    for (const event of asks) yield* push(runId, event);
    const asking = yield* page.until(({ state }) => state === "needsYou");
    expect(asking.runs[0]?.requests).toMatchObject([{ requestId: "request-1" }]);

    const answer = { kind: "choose", index: 0 } as const;
    const answered = yield* page.call("answer", { runId, requestId: "request-1", answer });
    expect(answered).toMatchObject({ _tag: "Success" });
    expect((yield* orders).at(-1)).toMatchObject({ order: "answer", input: { runId, answer } });
    yield* push(runId, { type: "answered", stepId: "decide", requestId: "request-1", answer });
    yield* push(runId, { type: "finished" });
    const done = yield* page.until(({ state }) => state === "done");
    expect(done.runs[0]).toMatchObject({ runId, state: "done", now: 'Finished. "Tests" passed.' });
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
