import { assert, describe, it } from "vite-plus/test";

import { findHostProblems } from "./check-hosts.ts";

const file = (text: string) => [{ path: "server.mjs", text }];

describe("findHostProblems", () => {
  it("names every address of the T3 team with its file", () => {
    const text = [
      '"https://ingest.t3.codes"',
      'fetch("https://relay.t3.codes/v1")',
      "see (app.t3.codes) and https://t3.chat/settings",
      "https://t3-task-cache.pinglabs.workers.dev/projects/t3code",
      "https://github.com/pingdotgg/t3code/issues/new",
      'repository: "pingdotgg/t3code"',
      "https://github.com/apps/t3-code-for-github/installations/new",
      "https://apps.apple.com/us/app/t3-code-remote/id1",
      "https://play.google.com/store/apps/details?id=com.t3tools.t3code",
    ].join("\n");

    assert.deepStrictEqual(findHostProblems(file(text)), [
      "server.mjs: https://ingest.t3.codes",
      "server.mjs: https://relay.t3.codes/v1",
      "server.mjs: app.t3.codes",
      "server.mjs: https://t3.chat/settings",
      "server.mjs: https://t3-task-cache.pinglabs.workers.dev/projects/t3code",
      "server.mjs: github.com/pingdotgg/t3code/issues/new",
      "server.mjs: pingdotgg/t3code",
      "server.mjs: github.com/apps/t3-code-for-github/installations/new",
      "server.mjs: apps.apple.com/us/app/t3-code-remote/id1",
      "server.mjs: play.google.com/store/apps/details?id=com.t3tools.t3code",
    ]);
  });

  it("passes only the exact addresses on its short list", () => {
    const listed = '"https://app.t3.codes" "https://t3.codes/schema/t3.json" on t3.chat.';
    assert.deepStrictEqual(findHostProblems(file(listed)), []);
    assert.deepStrictEqual(findHostProblems(file('"https://app.t3.codes/pair"')), [
      "server.mjs: https://app.t3.codes/pair",
    ]);
    assert.deepStrictEqual(findHostProblems(file('"https://t3.chat"')), [
      "server.mjs: https://t3.chat",
    ]);
  });

  it("leaves our own and other makers' addresses alone", () => {
    const text =
      "https://github.com/Combraton/combraton https://github.com/pingdotgg/audio.cpp/releases about.codes";
    assert.deepStrictEqual(findHostProblems(file(text)), []);
  });

  it("fails when there is nothing to check", () => {
    assert.strictEqual(findHostProblems([]).length, 1);
  });
});
