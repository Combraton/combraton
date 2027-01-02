// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A plain script with no Effect runtime.
// Builds Combraton.app for a Mac with an Apple chip, not signed by Apple, and says where it is:
// `pnpm combraton:desktop`. With `--dmg` it makes the file that a release offers, and its checksum.
// It drives the build script we took over.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { PRODUCT_VERSION } from "../brand/product.ts";
import { buildersFolders, filesThatName, rustFlagsWithout } from "./private-paths.ts";

const root = NodePath.join(import.meta.dirname, "../..");
// git ignores `release/`.
const output = NodePath.join(root, "release/desktop");
const downloads = NodePath.join(root, "release/download");

// The build script makes an update feed from these, which GitHub sets for every job. The app does
// not update itself, so it gets none.
const UPDATE_SOURCES = ["GITHUB_REPOSITORY", "COMBRATON_DESKTOP_UPDATE_REPOSITORY"];

// `homedir` is what HOME says, which can be another folder than the real one.
const privateFolders = () => buildersFolders(root, [NodeOS.homedir(), NodeOS.userInfo().homedir]);

/** A running program: its command line, and a way to ask for the folder it was started in. */
export interface RunningProgram {
  readonly command: string;
  readonly folder: () => string | undefined;
}

/**
 * Whether one of `programs` runs Combraton from the checkout at `root`: the server it built, or the
 * app it built. A build replaces the files of both while they are being used.
 */
export function runsFromCheckout(programs: ReadonlyArray<RunningProgram>, root: string): boolean {
  const inside = (path: string) => path === root || path.startsWith(`${root}/`);
  return programs.some(({ command, folder }) => {
    if (command.startsWith(`${root}/release/desktop/`)) return true;
    if (!command.includes("dist/bin.mjs")) return false;
    if (command.includes(`${root}/apps/server/dist/bin.mjs`)) return true;
    const started = folder();
    return started !== undefined && inside(started);
  });
}

/** Builds into a folder beside `output` and puts it there only when the build succeeded. */
export function buildBeside(output: string, build: (folder: string) => number): number {
  const next = `${output}.next`;
  NodeFS.rmSync(next, { recursive: true, force: true });
  const status = build(next);
  if (status === 0) {
    NodeFS.rmSync(output, { recursive: true, force: true });
    NodeFS.renameSync(next, output);
  } else {
    NodeFS.rmSync(next, { recursive: true, force: true });
  }
  return status;
}

/** The folder a process was started in, when the system tells us. */
function startFolder(pid: string): string | undefined {
  const asked = NodeChildProcess.spawnSync("/usr/sbin/lsof", ["-a", "-p", pid, "-dcwd", "-Fn"], {
    encoding: "utf8",
  });
  return /^n(.+)$/m.exec(asked.stdout ?? "")?.[1];
}

function runningPrograms(): RunningProgram[] {
  const list = NodeChildProcess.execFileSync("/bin/ps", ["-axww", "-o", "pid=,command="], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return Array.from(list.matchAll(/^ *(\d+) (.+)$/gm), ([, pid = "", command = ""]) => ({
    command,
    folder: () => startFolder(pid),
  }));
}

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
    CARGO_ENCODED_RUSTFLAGS: rustFlagsWithout(privateFolders()),
  };
  // The packager keeps its downloads in ~/Library/Caches and does not read XDG_CACHE_HOME itself.
  const cache = process.env.XDG_CACHE_HOME;
  if (cache && !env.ELECTRON_BUILDER_CACHE) {
    env.ELECTRON_BUILDER_CACHE = NodePath.join(cache, "electron-builder");
  }
  for (const name of UPDATE_SOURCES) delete env[name];
  return env;
}

/**
 * Leaves in `folder` only what a release offers: the disk image under a name that says for which
 * computer it is, and a file with its SHA-256, as `shasum --check` reads it. Gives the image's name.
 * The checksum is never called `SHA256SUMS`: an app that sets up another computer would take it for
 * the list of archives that we do not publish.
 */
export function keepDownload(folder: string, version: string): string {
  const name = `Combraton-${version}-mac-arm64.dmg`;
  const image = NodeFS.readFileSync(NodePath.join(folder, `Combraton-${version}-arm64.dmg`));
  for (const made of NodeFS.readdirSync(folder)) {
    NodeFS.rmSync(NodePath.join(folder, made), { recursive: true });
  }
  NodeFS.writeFileSync(NodePath.join(folder, name), image);
  const sum = NodeCrypto.createHash("sha256").update(image).digest("hex");
  NodeFS.writeFileSync(NodePath.join(folder, `${name}.sha256`), `${sum}  ${name}\n`);
  return name;
}

/**
 * Whether the app in `folder` names no folder of the person who built it; says where it does. It
 * looks into the archive that is made beside the disk image, since both hold the same app.
 */
function namesNobody(folder: string, tools: string): boolean {
  const archive = NodePath.join(folder, `Combraton-${PRODUCT_VERSION}-arm64.zip`);
  const unpacked = NodePath.join(tools, "app");
  NodeChildProcess.execFileSync("/usr/bin/ditto", ["-x", "-k", archive, unpacked]);
  const found = filesThatName(unpacked, privateFolders());
  if (found.length === 0) return true;
  console.error(`These files name a folder of this computer:\n${found.slice(0, 10).join("\n")}`);
  console.error(`${found.length} in all. Set TMPDIR to a folder whose path names nobody.`);
  return false;
}

function build(folder: string, target: "dir" | "dmg"): number {
  const tools = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "combraton-desktop-build-"));
  try {
    writePnpmLauncher(tools);
    const flags = ["--platform", "mac", "--target", target, "--arch", "arm64"];
    flags.push("--build-version", PRODUCT_VERSION, "--output-dir", folder);
    const result = NodeChildProcess.spawnSync(
      process.execPath,
      ["scripts/build-desktop-artifact.ts", ...flags],
      { cwd: root, env: buildEnvironment(tools), stdio: "inherit" },
    );
    const status = result.status ?? 1;
    if (status !== 0 || target === "dir") return status;
    if (!namesNobody(folder, tools)) return 1;
    keepDownload(folder, PRODUCT_VERSION);
    return 0;
  } finally {
    NodeFS.rmSync(tools, { recursive: true, force: true });
  }
}

function main(): number {
  // oxlint-disable-next-line combraton/no-global-process-runtime -- The app is built for the machine that runs this.
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    console.error("This builds the desktop app on a Mac with an Apple chip only.");
    return 1;
  }
  if (runsFromCheckout(runningPrograms(), NodeFS.realpathSync(root))) {
    console.error("Combraton is running from this folder, so stop it and then build again.");
    return 1;
  }
  const forRelease = process.argv.includes("--dmg");
  const status = forRelease
    ? buildBeside(downloads, (folder) => build(folder, "dmg"))
    : buildBeside(output, (folder) => build(folder, "dir"));
  if (status === 0) {
    const place = forRelease
      ? `The files of the release are in ${downloads}`
      : `Combraton.app is at ${NodePath.join(output, "mac-arm64/Combraton.app")}`;
    console.log(`\n${place}`);
  }
  return status;
}

if (import.meta.main) process.exitCode = main();
