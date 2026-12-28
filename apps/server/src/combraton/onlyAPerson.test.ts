// A branch in the person's repository and a pull request come only from a click of the person. No agent,
// no tool of one, no message in Telegram and no step of a run can ask for them.
// oxlint-disable effecttsgo/node-builtin-import -- the test reads our own code
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import {
  AuthOrchestrationOperateScope,
  AuthOrchestrationReadScope,
} from "@combraton-base/contracts";
import { calls } from "@combraton/drawing/views";
import { CombratonServer } from "@combraton/server";
import { TelegramCalls } from "@combraton/telegram";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { RPC_REQUIRED_SCOPES } from "../auth/RpcAuthorization.ts";
import { layerNoServer } from "./noAgentsTestkit.ts";
import { callers, refusalOf } from "./onlyAPerson.ts";
import { connect } from "./projectTestSocket.ts";
import { isOurChat, namesOf } from "./stepChats.ts";
import { layerTelegramCalls } from "./telegram.ts";

const workflow = JSON.stringify({
  format: "combraton.workflow/1",
  name: "Test it",
  summary: "The tests run.",
  useWhen: "",
  blanks: [],
  steps: [{ kind: "check", id: "tests", name: "Tests", command: "npm test", after: [] }],
  loops: [],
});
const top = NodeURL.fileURLToPath(new URL("../../../..", import.meta.url));

/** All code of the server and of our packages without a screen, but no tests. */
const serverFiles = () => {
  const ours = NodeFS.readdirSync(NodePath.join(top, "combraton"))
    .filter((name) => name !== "web")
    .map((name) => `combraton/${name}/src`)
    .filter((folder) => NodeFS.existsSync(NodePath.join(top, folder)));
  return ["apps/server/src", ...ours].flatMap((folder) =>
    NodeFS.readdirSync(NodePath.join(top, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".ts") && !/\.(test|testkit)\.ts$|Testkit\.ts$/.test(name))
      .map((name) => NodePath.posix.join(folder, name.split(NodePath.sep).join("/"))),
  );
};

/** The files in which one of these words stands. */
const filesWith = (words: RegExp) =>
  serverFiles().filter((file) => words.test(NodeFS.readFileSync(NodePath.join(top, file), "utf8")));

it("no other code of the server names the two calls, or what they are made with", () => {
  // The list of calls, the functions that answer them, and the one place that puts them together. The
  // list goes to the page only: the tools of agents are made one by one, each with its own name.
  expect(filesWith(/\bkeepBranch\b/).toSorted()).toEqual([
    "apps/server/src/combraton/branchKeep.ts",
    "apps/server/src/combraton/onlyAPerson.ts",
    "apps/server/src/combraton/runBranches.ts",
    "combraton/drawing/src/views/calls.ts",
    "combraton/server/src/handlers.ts",
    "combraton/server/src/keep-branch.ts",
  ]);
  expect(filesWith(/\bRunBranches\b/).toSorted()).toEqual([
    "apps/server/src/combraton/runBranches.ts",
    "combraton/server/src/keep-branch.ts",
    "combraton/server/src/pull-request.ts",
    "combraton/server/src/run-branches.ts",
  ]);
  expect(filesWith(/pull-request\.ts"|pullRequestOpen\.ts"/).toSorted()).toEqual([
    "apps/server/src/combraton/runBranches.ts",
    "combraton/server/src/handlers.ts",
  ]);
});

it("no other code of the server names the call that opens a program, or what it is made with", () => {
  expect(filesWith(/\bopenInProgram\b/).toSorted()).toEqual([
    "apps/server/src/combraton/onlyAPerson.ts",
    "combraton/drawing/src/views/calls.ts",
    "combraton/server/src/handlers.ts",
    "combraton/server/src/open-in-program.ts",
  ]);
  expect(filesWith(/import \{[^}]*\bPrograms\b|class Programs\b/).toSorted()).toEqual([
    "apps/server/src/combraton/programs.ts",
    "combraton/server/src/open-in-program.ts",
    "combraton/server/src/programs.ts",
  ]);
  const ofOurs = filesWith(/externalLauncher/i).filter((file) => file.includes("combraton/"));
  expect(ofOurs).toEqual(["apps/server/src/combraton/programs.ts"]);
});

it("on the page only the two questions name them, and nothing sends them by itself", () => {
  // Upstream's own pages have an "openPullRequest" too, which shows one in the panel at the right. Its
  // list of a chat asks for one, and the log of a run gives it a function that does nothing.
  const pages = ["apps/web/src/combraton", "combraton/web/src"].flatMap((folder) =>
    NodeFS.readdirSync(NodePath.join(top, folder), { recursive: true, encoding: "utf8" })
      .filter((name) => /(?<!\.test)\.tsx?$/.test(name))
      .map((name) => NodePath.posix.join(folder, name.split(NodePath.sep).join("/"))),
  );
  const named = pages.filter((file) =>
    /\b(keepBranch|openPullRequest)\b/.test(NodeFS.readFileSync(NodePath.join(top, file), "utf8")),
  );
  expect(named.toSorted()).toEqual([
    "apps/web/src/combraton/calls.ts",
    "apps/web/src/combraton/runLog/ChatLine.tsx",
    "combraton/web/src/publish/keep-dialog.tsx",
    "combraton/web/src/publish/request-dialog.tsx",
  ]);
});

it.effect("Telegram has no way to them, and none to a merge", () =>
  Effect.gen(function* () {
    expect(Object.keys(yield* TelegramCalls).toSorted()).toEqual([
      "answer",
      "continueRun",
      "endRun",
      "receipt",
      "watchAllWork",
      "watchWork",
    ]);
  }).pipe(Effect.provide(layerTelegramCalls.pipe(Layer.provide(layerNoServer)))),
);

it.live(
  "an allowed Telegram account is the person: its answer and its Continue reach the server",
  () =>
    Effect.gen(function* () {
      const { context } = yield* connect([AuthOrchestrationReadScope]);
      const server = Layer.succeed(CombratonServer, Context.get(context, CombratonServer));
      const calls = layerTelegramCalls.pipe(Layer.provide(server));
      const telegram = yield* Effect.provide(TelegramCalls, calls);
      const run = { runId: "none" };
      const goOn = telegram.continueRun({ ...run, redo: false, note: "" });
      const answer = { kind: "choose", index: 0 } as const;
      const answered = telegram.answer({ ...run, requestId: "none", answer });
      // The server itself looks for the run. A program's key does not come this far.
      for (const call of [goOn, answered]) {
        expect((yield* Effect.flip(call)).message).toBe("This run is no longer here.");
      }
    }).pipe(Effect.scoped),
);

it.live.each([
  ["keepBranch", '{"runId":"r","seen":"s","branch":"b","message":"m"}'],
  ["openPullRequest", '{"runId":"r","seen":"s","title":"t","body":"b","uncommittedToo":true}'],
])("a session that may only read cannot call %s", ([name, payload]) =>
  Effect.gen(function* () {
    const wire = yield* connect([AuthOrchestrationReadScope]);
    yield* wire.send(
      `{"_tag":"Request","id":"1","tag":"combraton.${name}","payload":${payload},"headers":[]}`,
    );
    let answer = yield* wire.next;
    while (answer._tag !== "Exit") answer = yield* wire.next;
    expect(JSON.stringify(answer)).toContain("missing required scope: orchestration:operate");
  }).pipe(Effect.scoped),
);

it("the list names every call of ours, and these are for a person", () => {
  expect(Object.keys(callers).toSorted()).toEqual(Object.keys(calls).toSorted());
  const forAPerson = Object.entries(callers).flatMap(([name, who]) =>
    who === "person" ? [name] : [],
  );
  expect(forAPerson.toSorted()).toEqual([
    "allowTelegramAccount",
    "answer",
    "askForChange",
    "branchFrom",
    "changeMemory",
    "changeWorkflow",
    "connectTelegram",
    "continueRun",
    "decideMemory",
    "keepBranch",
    "merge",
    "openInProgram",
    "openPullRequest",
    "removeOldFolder",
    "saveDrawingRules",
    "saveMemory",
  ]);
});

it.live.each([
  ["answer", '{"runId":"r","requestId":"q","answer":{"kind":"choose","index":0}}'],
  ["continueRun", '{"runId":"r","redo":false,"note":"Go on."}'],
  ["branchFrom", '{"runId":"r","stepId":"s","kind":"branch","note":"Go on.","by":null}'],
  ["merge", '{"runId":"r","seen":"s"}'],
  ["keepBranch", '{"runId":"r","seen":"s","branch":"b","message":"m"}'],
  ["openPullRequest", '{"runId":"r","seen":"s","title":"t","body":"b","uncommittedToo":true}'],
  ["openInProgram", '{"where":{"kind":"run","runId":"r"},"path":null,"editor":"zed","line":null}'],
  ["removeOldFolder", '{"runId":"r","seen":"s"}'],
  ["saveMemory", '{"projectId":"p","kind":"decision","text":"t","files":[],"chatId":null}'],
  ["decideMemory", '{"memoryIds":["m"],"keep":true}'],
  ["changeMemory", '{"projectId":"p","memoryId":"m","text":"t","files":[]}'],
  ["saveDrawingRules", '{"projectId":"p","text":"t"}'],
  ["askForChange", '{"workId":"w","words":"t"}'],
  ["changeWorkflow", `{"workId":"w","basedOn":1,"workflow":${workflow},"values":{}}`],
  ["connectTelegram", '{"botKey":"none"}'],
  ["allowTelegramAccount", '{"accountId":"1","allowed":true}'],
])("a key of `auth session issue` cannot call %s", ([name, payload]) =>
  Effect.gen(function* () {
    const wire = yield* connect([AuthOrchestrationReadScope, AuthOrchestrationOperateScope], "key");
    yield* wire.send(
      `{"_tag":"Request","id":"1","tag":"combraton.${name}","payload":${payload},"headers":[]}`,
    );
    let answer = yield* wire.next;
    while (answer._tag !== "Exit") answer = yield* wire.next;
    expect(JSON.stringify(answer)).toContain("Only a person can do this");
  }).pipe(Effect.scoped),
);

const key = "cli-issued-session";
const dispatch = "orchestration.dispatchCommand";
/** A chat of a step, and the copy of one in which a second path goes on. */
const ourChats = ["drawing:1", "drawing-copy:1"];

it.effect("every chat that the step runner names is one of ours", () =>
  Effect.gen(function* () {
    const { chatId, copyId } = yield* namesOf("run-1/plan/1");
    expect([chatId, copyId].map(isOurChat)).toEqual([true, true]);
    expect(isOurChat("thread-1")).toBe(false);
  }).pipe(Effect.provide(NodeCrypto.layer)),
);

it.each([
  "runtime-request.respond",
  "thread.user-input.dismiss",
  "thread.runtime-mode.set",
  "thread.interaction-mode.set",
  "message.dispatch",
  "queued-run.edit",
  "thread.workspace.move",
  "a.command.that.nobody.thought.of",
])("the command %s is a person's in our chats, and in no other chat", (type) => {
  const command = (threadId: string) => ({ type, threadId, commandId: "c" });
  for (const chat of ourChats) {
    expect(refusalOf(dispatch, command(chat), key), chat).not.toBeNull();
    expect(refusalOf(dispatch, command(chat), "one-time-token"), chat).toBeNull();
  }
  expect(refusalOf(dispatch, command("thread-1"), key)).toBeNull();
});

it.each(["thread.stop", "run.interrupt", "subagent.stop", "thread.visit", "thread.mark-unread"])(
  "a program may send %s to our chats too",
  (type) => {
    for (const threadId of ourChats) {
      expect(refusalOf(dispatch, { type, threadId, commandId: "c" }, key), threadId).toBeNull();
    }
  },
);

it.each([
  { type: "thread.merge_back", sourceThreadId: "thread-1", targetThreadId: "drawing:1" },
  { type: "thread.fork", sourceThreadId: "thread-1", targetThreadId: "drawing-copy:1" },
  { type: "delegated_task.request", parentThreadId: "drawing:1", task: "t" },
])("$type names our chat in another field, and is a person's too", (command) => {
  expect(refusalOf(dispatch, command, key)).not.toBeNull();
});

it.each([
  "orchestration.launchThread",
  "threads.moveWorkspace",
  "threadHandoff.start",
  "threadHandoff.adopt",
  "secrets.answerRequest",
  "agentFeedback.answerRequest",
  "peerLinks.answerRequest",
  "guestShare.create",
  "scheduledTasks.upsert",
  "mcpApps.updateModelContext",
])("the call %s is a person's in our chats, and in no other chat", (method) => {
  // A name that the app does not know would make this test worth nothing.
  expect(Object.keys(RPC_REQUIRED_SCOPES)).toContain(method);
  for (const threadId of ourChats) {
    expect(refusalOf(method, { threadId }, key), threadId).not.toBeNull();
    expect(refusalOf(method, { threadId }, "one-time-token"), threadId).toBeNull();
  }
  expect(refusalOf(method, { threadId: "thread-1" }, key)).toBeNull();
  expect(refusalOf(method, {}, key)).toBeNull();
});

it("everybody who signs in as a person passes, and nobody else does", () => {
  const passes = (subject: string | undefined) =>
    refusalOf("combraton.merge", { runId: "r", seen: "s" }, subject) === null;
  const people = [
    "one-time-token",
    "administrative-bootstrap",
    "desktop-bootstrap",
    "cloud-connect",
    "reusable-dev-token",
    "reusable-dev-token-child",
  ];
  for (const subject of people) expect(passes(subject), subject).toBe(true);
  const programs = ["cli-issued-session", "cli-issued-pairing", "cli", "mcp-client", "", undefined];
  for (const subject of programs) expect(passes(subject), subject).toBe(false);
});
