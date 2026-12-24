// The build step of `pnpm combraton`: it builds the app only when a file changed since the last build.
// oxlint-disable effecttsgo/node-builtin-import -- a small script that reads files and starts the build with Node's own modules
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { listFiles } from "./repository.ts";

// Every file git has or would add, as it is on disk now.
function fingerprint(root: string): string {
  const hash = NodeCrypto.createHash("sha256");
  for (const path of listFiles(root).toSorted()) {
    const { mtimeMs, size } = NodeFS.lstatSync(NodePath.join(root, path));
    hash.update(`${path}\0${mtimeMs}\0${size}\0`);
  }
  return hash.digest("hex");
}

/** Runs `build` unless the built app is there and no file changed since it was made. */
export function buildWhenChanged(root: string, build: () => void): void {
  const app = NodePath.join(root, "apps/server/dist/bin.mjs");
  // Inside the build output, so a build by hand, which empties that folder, is not trusted.
  const stamp = NodePath.join(root, "apps/server/dist/.built-from");
  const current = fingerprint(root);
  const last = NodeFS.existsSync(stamp) ? NodeFS.readFileSync(stamp, "utf8") : "";
  if (NodeFS.existsSync(app) && last === current) return;
  NodeFS.rmSync(stamp, { force: true });
  build();
  NodeFS.writeFileSync(stamp, current);
}

if (import.meta.main) {
  buildWhenChanged(NodePath.resolve(import.meta.dirname, "../.."), () => {
    try {
      NodeChildProcess.execSync("vp run --filter combraton build", { stdio: "inherit" });
    } catch {
      // The build has said why. A stack trace of this script would only bury that.
      process.stderr.write("The build failed. The reason is above.\n");
      process.exit(1);
    }
  });
}
