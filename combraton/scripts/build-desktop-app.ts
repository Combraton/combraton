// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A plain script with no Effect runtime.
// Builds Combraton.app for a Mac with an Apple chip, unsigned, and says where it is:
// `node combraton/scripts/build-desktop-app.ts`. It drives the build script we took over.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { PRODUCT_VERSION } from "../brand/product.ts";

const root = NodePath.join(import.meta.dirname, "../..");
// git ignores `release/`.
const output = NodePath.join(root, "release/desktop");

// The build script makes an update feed from these, which GitHub sets for every job. Nothing is
// published for the app to update from, so it gets none.
const UPDATE_SOURCES = ["GITHUB_REPOSITORY", "COMBRATON_DESKTOP_UPDATE_REPOSITORY"];

/**
 * Writes a `pnpm` that any program can start. The packager starts `pnpm` itself, without a shell,
 * and macOS refuses that for a pnpm that is a script without a first line naming its shell.
 */
function writePnpmLauncher(folder: string): void {
  const found = NodeChildProcess.execFileSync("/bin/sh", ["-c", "command -v pnpm"], {
    encoding: "utf8",
  }).trim();
  const quoted = `'${found.replaceAll("'", `'\\''`)}'`;
  NodeFS.writeFileSync(NodePath.join(folder, "pnpm"), `#!/bin/sh\nexec ${quoted} "$@"\n`, {
    mode: 0o755,
  });
}

function buildEnvironment(tools: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: [tools, NodePath.join(root, "node_modules/.bin"), process.env.PATH].join(
      NodePath.delimiter,
    ),
    // The build script looks for the resource monitor here, wherever Cargo is set to build.
    CARGO_TARGET_DIR: NodePath.join(root, "native/resource-monitor/target"),
  };
  // The packager keeps its downloads in ~/Library/Caches and does not read XDG_CACHE_HOME itself.
  const cache = process.env.XDG_CACHE_HOME;
  if (cache && !env.ELECTRON_BUILDER_CACHE) {
    env.ELECTRON_BUILDER_CACHE = NodePath.join(cache, "electron-builder");
  }
  for (const name of UPDATE_SOURCES) delete env[name];
  return env;
}

function build(): number {
  const tools = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-desktop-build-"));
  try {
    writePnpmLauncher(tools);
    NodeFS.rmSync(output, { recursive: true, force: true });
    const flags = ["--platform", "mac", "--target", "dir", "--arch", "arm64"];
    flags.push("--build-version", PRODUCT_VERSION, "--output-dir", output);
    const result = NodeChildProcess.spawnSync(
      process.execPath,
      ["scripts/build-desktop-artifact.ts", ...flags],
      { cwd: root, env: buildEnvironment(tools), stdio: "inherit" },
    );
    return result.status ?? 1;
  } finally {
    NodeFS.rmSync(tools, { recursive: true, force: true });
  }
}

// oxlint-disable-next-line combraton/no-global-process-runtime -- The app is built for the machine that runs this.
if (process.platform !== "darwin" || process.arch !== "arm64") {
  console.error("This builds the desktop app on a Mac with an Apple chip only.");
  process.exitCode = 1;
} else {
  process.exitCode = build();
  if (process.exitCode === 0) {
    console.log(`\nCombraton.app is at ${NodePath.join(output, "mac-arm64/Combraton.app")}`);
  }
}
