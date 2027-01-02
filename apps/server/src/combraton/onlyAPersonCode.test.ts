// What only a person may ask for is named in few places of our code, and each new one has to be added here.
// oxlint-disable effecttsgo/node-builtin-import -- the test reads our own code
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { expect, it } from "@effect/vitest";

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

it("a proposal of an agent is applied by the calls of a person, and by no other code", () => {
  const asked = [
    "apps/server/src/combraton/onlyAPerson.ts",
    "combraton/drawing/src/views/proposal.ts",
    "combraton/server/src/handlers.ts",
  ];
  for (const call of [/\bapplyProposal\b/, /\btakeBackProposal\b/, /\bdismissProposal\b/]) {
    const files = [...asked, "combraton/server/src/decide-proposal.ts"];
    expect(filesWith(call).toSorted()).toEqual(files.toSorted());
  }
  // Whoever could reach one of these would need no proposal.
  expect(filesWith(/\bchangeWorkflow\b/).toSorted()).toEqual([
    "apps/server/src/combraton/onlyAPerson.ts",
    "combraton/drawing/src/views/calls.ts",
    "combraton/server/src/handlers.ts",
    "combraton/server/src/works.ts",
  ]);
  expect(filesWith(/import \{[^}]*\b(?:changePlan|changePlanNow|saveEdit)\b/).toSorted()).toEqual([
    "combraton/runner/src/drawing-runs.ts",
    "combraton/server/src/decide-proposal.ts",
  ]);
  // The tool saves a proposal, and has nothing in its hands that decides about one.
  const tool = ["workflowTools.ts", "workflowChats.ts"].map((name) => `src/combraton/${name}`);
  const deciding = filesWith(/decide-proposal\.ts"|\bCombratonServer\b/);
  expect(deciding.filter((file) => tool.some((name) => file.endsWith(name)))).toEqual([]);
  expect(filesWith(/decide-proposal\.ts"/)).toEqual(["combraton/server/src/handlers.ts"]);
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
