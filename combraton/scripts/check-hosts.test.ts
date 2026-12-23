import { assert, describe, it } from "vite-plus/test";

import { findHostProblems, findNewHostedAppUses } from "./check-hosts.ts";
import { temporaryRepository } from "./testkit.ts";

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
      'const key = "pk_live_Y2xlcmsudDMuY29kZXMk";',
      "https://t3code.com/download and hello@t3tools.com",
      "https://github.com/pingdotgg/uploadthing",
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
      "server.mjs: pk_live_Y2xlcmsudDMuY29kZXMk",
      "server.mjs: https://t3code.com/download",
      "server.mjs: t3tools.com",
      "server.mjs: github.com/pingdotgg/uploadthing",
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

  it("lists the speech libraries it downloads, and no other page of theirs", () => {
    const download =
      "`https://github.com/pingdotgg/audio.cpp/releases/download/${version}/${name}`";
    assert.deepStrictEqual(findHostProblems(file(`"pingdotgg/audio.cpp" ${download}`)), []);
    assert.deepStrictEqual(
      findHostProblems(file("https://github.com/pingdotgg/audio.cpp/issues")),
      ["server.mjs: github.com/pingdotgg/audio.cpp/issues"],
    );
  });

  it("finds their page without a repository, and the speech libraries on another host", () => {
    assert.deepStrictEqual(findHostProblems(file('"https://github.com/pingdotgg"')), [
      "server.mjs: github.com/pingdotgg",
    ]);
    assert.deepStrictEqual(
      findHostProblems(file('"https://api.github.com/repos/pingdotgg/audio.cpp"')),
      ["server.mjs: api.github.com/repos/pingdotgg/audio.cpp"],
    );
  });

  it("leaves our own and other makers' addresses alone", () => {
    const text =
      "https://github.com/Combraton/combraton com.t3tools.t3code t3code.command about.codes";
    assert.deepStrictEqual(findHostProblems(file(text)), []);
  });

  it("fails when there is nothing to check", () => {
    assert.strictEqual(findHostProblems([]).length, 1);
  });
});

describe("findNewHostedAppUses", () => {
  it("names a source file that newly uses the address of T3's hosted app", () => {
    const { root, write } = temporaryRepository("hosted-app");
    const use = 'import { DEFAULT_HOSTED_APP_URL } from "@combraton-base/shared/connectAuth";';
    write("apps/web/src/hostedPairing.ts", use);
    write("apps/web/src/hostedPairing.test.ts", use);
    write("apps/web/src/share.ts", use);
    write("packages/shared/src/invite.ts", 'export const invite = "https://app.t3.codes/invite";');
    write("packages/shared/src/about.ts", "// app.t3.codes is theirs");
    write("apps/desktop/src/App.tsx", use);

    assert.deepStrictEqual(
      findNewHostedAppUses(root).map((problem) => problem.split(":")[0]),
      ["apps/web/src/share.ts", "packages/shared/src/invite.ts"],
    );
  });
});
