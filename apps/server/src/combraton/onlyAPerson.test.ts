// A branch in the person's repository and a pull request come only from a click of the person. No agent,
// no tool of one, no message in Telegram and no step of a run can ask for them.
// oxlint-disable effecttsgo/node-builtin-import -- the test reads our own code
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { AuthOrchestrationReadScope } from "@combraton-base/contracts";
import { TelegramCalls } from "@combraton/telegram";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerNoServer } from "./noAgentsTestkit.ts";
import { connect } from "./projectTestSocket.ts";
import { layerTelegramCalls } from "./telegram.ts";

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
