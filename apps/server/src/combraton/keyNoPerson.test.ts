// A key that `auth session issue` makes is a program's: any shell of an agent could make one. With it a
// program starts work and reads, and what only the person decides is refused.
import {
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthOrchestrationOperateScope,
  AuthTokenExchangeGrantType,
  CommandId,
  ProjectId,
} from "@combraton-base/contracts";
import { RunFolders } from "@combraton/runner";
import { FakeDrawingRuns } from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpServer } from "effect/http";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { removeAtEnd } from "./folderTestkit.ts";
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
const valueIn = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.decodeUnknownEffect(Schema.Struct(fields));
const valueOf = <Fields extends Schema.Struct.Fields>(fields: Fields) =>
  valueIn({ value: Schema.Struct(fields) });
const REFUSED =
  "Only a person can do this, and this key belongs to a program. Press this in the app.";

/** With a key only: a project, a drawing, and a run of it that ended and left a new file in its folder. */
const finishedRun = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  // Before the server, so that it goes after it: Windows removes no folder that a program works in.
  const folder = yield* fs.makeTempDirectory({ prefix: "a project é " });
  yield* removeAtEnd(folder);
  const program = yield* openPage("key");
  const { context } = program;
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

it.live.each([
  { subject: "cli-issued-session", status: 403, says: "code that links computers" },
  { subject: "cli-issued-pairing", status: 403, says: "code that links computers" },
  { subject: "one-time-token", status: 200, says: "credential" },
])("a session of $subject that asks for a link code gets $status", ({ subject, status, says }) =>
  Effect.gen(function* () {
    const { context } = yield* connect([AuthOrchestrationOperateScope]);
    const { address } = Context.get(context, HttpServer.HttpServer);
    const auth = Context.get(context, EnvironmentAuth.EnvironmentAuth);
    const { token } = yield* auth.issueSession({ subject });
    const url = `${HttpServer.formatAddress(address)}/api/auth/pairing-token`;
    // With a link of these rights, whoever has it can pair a device that counts as a person.
    const wish = { purpose: "peer-link", access: "full-access" };
    const answer = yield* HttpClientRequest.post(url).pipe(
      HttpClientRequest.bearerToken(token),
      HttpClientRequest.bodyJsonUnsafe(wish),
      HttpClient.execute,
    );
    expect(answer.status).toBe(status);
    expect(yield* answer.text).toContain(says);
  }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, FetchHttpClient.layer))),
);

it.live.each([
  { subject: "cli-issued-session", whose: "a program's", answer: "Only a person can do this" },
  { subject: "one-time-token", whose: "a person's", answer: "This run is no longer here" },
])("a device that a session of $subject pairs over HTTP is $whose", ({ subject, answer }) =>
  Effect.gen(function* () {
    const { context } = yield* connect([AuthOrchestrationOperateScope]);
    const { address } = Context.get(context, HttpServer.HttpServer);
    const origin = HttpServer.formatAddress(address);
    const auth = Context.get(context, EnvironmentAuth.EnvironmentAuth);
    const asks = yield* auth.issueSession({ subject });
    const post = (path: string) =>
      HttpClientRequest.post(`${origin}${path}`).pipe(HttpClientRequest.bearerToken(asks.token));
    const send = (request: HttpClientRequest.HttpClientRequest) =>
      Effect.flatMap(HttpClient.execute(request), ({ json }) => json);
    const wish = HttpClientRequest.bodyJsonUnsafe(post("/api/auth/pairing-token"), {});
    const link = yield* send(wish);
    const { credential } = yield* valueIn({ credential: Schema.String })(link);
    const exchange = HttpClientRequest.bodyUrlParams(post("/oauth/token"), {
      grant_type: AuthTokenExchangeGrantType,
      subject_token: credential,
      subject_token_type: AuthEnvironmentBootstrapTokenType,
      requested_token_type: AuthAccessTokenType,
    });
    const paired = yield* send(exchange);
    const { access_token: token } = yield* valueIn({ access_token: Schema.String })(paired);
    const device = yield* openPage({ token }, context);
    const answered = yield* device.call("merge", { runId: "none", seen: "none" });
    expect(answered).toMatchObject({
      cause: [{ error: { message: expect.stringContaining(answer) } }],
    });
  }).pipe(Effect.scoped, Effect.provide(Layer.merge(NodeServices.layer, FetchHttpClient.layer))),
);
