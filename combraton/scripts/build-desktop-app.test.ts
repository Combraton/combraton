// oxlint-disable effecttsgo/node-builtin-import -- makes real folders to build into
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { afterAll, assert, describe, it } from "vite-plus/test";

import { buildBeside, keepDownload, runsFromCheckout } from "./build-desktop-app.ts";

const scratch = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-build-test-"));
afterAll(() => NodeFS.rmSync(scratch, { recursive: true, force: true }));

describe("runsFromCheckout", () => {
  const root = "/work/combraton";
  const program = (command: string, folder?: string) => ({ command, folder: () => folder });

  // As `ps` shows them: the start command names the server from the checkout's own folder.
  it.each([
    program("node apps/server/dist/bin.mjs", root),
    program("node dist/bin.mjs serve --port 4801", `${root}/apps/server`),
    program(`node ${root}/apps/server/dist/bin.mjs serve`, "/elsewhere"),
    program(`${root}/release/desktop/mac-arm64/Combraton.app/Contents/MacOS/Combraton`, "/"),
  ])("sees Combraton running from this checkout: $command", (running) => {
    assert.isTrue(runsFromCheckout([program("/bin/zsh -il", root), running], root));
  });

  it.each([
    program("node apps/server/dist/bin.mjs", "/work/combraton-other"),
    program("node /work/other/apps/server/dist/bin.mjs serve", "/work/other"),
    program("/Applications/Combraton.app/Contents/MacOS/Combraton", "/"),
    program("node combraton/scripts/build-desktop-app.ts", root),
    program("node apps/server/dist/bin.mjs"),
  ])("leaves alone what runs from somewhere else: $command", (running) => {
    assert.isFalse(runsFromCheckout([running], root));
  });
});

describe("buildBeside", () => {
  /** An output folder that holds an app, and a build that writes `content` and ends with `status`. */
  function builtOnce(content: string, status: number) {
    const output = NodeFS.mkdtempSync(NodePath.join(scratch, "output-"));
    NodeFS.writeFileSync(NodePath.join(output, "app"), "first");
    const result = buildBeside(output, (folder) => {
      NodeFS.mkdirSync(folder);
      NodeFS.writeFileSync(NodePath.join(folder, "app"), content);
      return status;
    });
    const app = NodeFS.readFileSync(NodePath.join(output, "app"), "utf8");
    return { result, app, beside: NodeFS.existsSync(`${output}.next`) };
  }

  it("puts the new app in place when the build succeeds", () => {
    assert.deepStrictEqual(builtOnce("second", 0), { result: 0, app: "second", beside: false });
  });

  it("keeps the old app when the build fails", () => {
    assert.deepStrictEqual(builtOnce("half", 7), { result: 7, app: "first", beside: false });
  });
});

it("leaves the disk image and its checksum for a release, and nothing else", () => {
  const folder = NodeFS.mkdtempSync(NodePath.join(scratch, "download-"));
  // What the packager makes for version 1.2.3.
  const made = ["Combraton-1.2.3-arm64.dmg", "Combraton-1.2.3-arm64.zip", "builder-debug.yml"];
  for (const name of made) NodeFS.writeFileSync(NodePath.join(folder, name), "abc");

  const name = keepDownload(folder, "1.2.3");

  assert.equal(name, "Combraton-1.2.3-mac-arm64.dmg");
  assert.deepStrictEqual(NodeFS.readdirSync(folder).toSorted(), [name, `${name}.sha256`]);
  // The known SHA-256 of "abc".
  assert.equal(
    NodeFS.readFileSync(NodePath.join(folder, `${name}.sha256`), "utf8"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  Combraton-1.2.3-mac-arm64.dmg\n",
  );
});
