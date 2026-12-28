// A key that `auth session issue` makes is a program's: any shell of an agent could make one. With it a
// program starts work and reads, and what only the person decides is refused.
import { AuthOrchestrationOperateScope, CommandId, ProjectId } from "@combraton-base/contracts";
import { RunFolders } from "@combraton/runner";
import { FakeDrawingRuns } from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { connect, openPage } from "./projectTestSocket.ts";

const workflow = {
  format: "combraton.workflow/1",
  name: "Test it",
  summary: "The tests run.",
  useWhen: "Something changed.",
  blanks: [],
  steps: [{ kind: "check", id: "tests", name: "Tests", command: "npm test", after: [] }],
  loops: [],
};
const valueOf = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.decodeUnknownEffect(Schema.Struct({ value: Schema.Struct(fields) }));
const REFUSED =
  "Only a person can do this, and this key belongs to a program. Press this in the app.";

/** With a key only: a project, a drawing, and a run of it that ended and left a new file in its folder. */
const finishedRun = Effect.gen(function* () {
  const program = yield* openPage("key");
  const { context } = program;
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "a project é " });
  yield* fs.makeDirectory(`${folder}/.git`);
  const projectId = "project-1";
  yield* Context.get(context, ProjectService.ProjectService).create({
    commandId: CommandId.make("command-1"),
    projectId: ProjectId.make(projectId),
    title: "A project",
    workspaceRoot: folder,
  });
  const setup = { prepareCommand: null, copyFiles: [] };
  yield* program.call("saveProjectSetup", { projectId, setup });
  const from = { kind: "workflow", workflow };
  const created = yield* program.call("createWork", { projectId, goal: "Go", from, chatId: null });
  const { workId } = (yield* valueOf({ workId: Schema.String })(created)).value;
  const started = yield* program.call("startRun", { workId, seen: 1 });
  const { runId } = (yield* valueOf({ runId: Schema.String })(started)).value;
  yield* program.watch(workId);
  const { push, orders } = Context.get(context, FakeDrawingRuns);
  const start = { round: 1, chatId: null, brief: null, filesBefore: null } as const;
  yield* push(runId, { type: "stepStarted", stepId: "tests", ...start });
  yield* program.until(({ runs }) => runs[0]?.steps[0]?.state === "working");
  const order = (yield* orders).find((one) => one.order === "start");
  const runFolder = order?.input.folder ?? "";
  const folders = Context.get(context, RunFolders);
  const before = (yield* folders.changes(runFolder)).state;
  yield* fs.writeFileString(`${runFolder}/new.txt`, "from the run");
  const after = (yield* folders.changes(runFolder)).state;
  const none = { paths: [], count: 0 };
  const files = { before, after, changed: none, added: { paths: ["new.txt"], count: 1 } };
  const ended = { command: "npm test", exitCode: 0, output: "", files } as const;
  yield* push(runId, { type: "checkEnded", stepId: "tests", round: 1, ...ended });
  yield* push(runId, { type: "finished" });
  yield* program.until(({ state }) => state === "done");
  return { context, program, runId, merged: fs.exists(`${folder}/new.txt`) };
});

it.live("a key of `auth session issue` does the work of a run and cannot merge it", () =>
  Effect.gen(function* () {
    const { context, program, runId, merged } = yield* finishedRun;
    const looked = yield* program.call("toMerge", { runId });
    const seen = (yield* valueOf({ state: Schema.String })(looked)).value.state;

    const refused = yield* program.call("merge", { runId, seen });
    expect(yield* merged).toBe(false);
    expect(refused).toMatchObject({
      _tag: "Failure",
      cause: [{ error: { _tag: "EnvironmentAuthorizationError", message: REFUSED } }],
    });

    const page = yield* openPage("person", context);
    expect(yield* page.call("merge", { runId, seen })).toMatchObject({
      value: { result: "merged", files: ["new.txt"] },
    });
    expect(yield* merged).toBe(true);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

it.live("a key that pairs a device with itself stays a program's", () =>
  Effect.gen(function* () {
    const { context } = yield* connect([AuthOrchestrationOperateScope], "key");
    const auth = Context.get(context, EnvironmentAuth.EnvironmentAuth);
    const subjectAfter = Effect.fnUntraced(function* (askedBy: string) {
      const { credential } = yield* auth.issuePairingCredential({}, undefined, askedBy);
      const device = { deviceType: "desktop" } as const;
      yield* auth.exchangeBootstrapCredentialForAccessToken(credential, undefined, device);
      const sessions = yield* auth.listSessions();
      return sessions.map(({ subject }) => subject);
    });
    expect(yield* subjectAfter("cli-issued-session")).toContain("cli-issued-pairing");
    expect(yield* subjectAfter("cli-issued-pairing")).not.toContain("one-time-token");
    expect(yield* subjectAfter("desktop-bootstrap")).toContain("one-time-token");
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
