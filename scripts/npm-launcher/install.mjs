// Downloads the program of this version, checks it, and puts it where later starts find it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { download } from "./download.mjs";

const own = (file) => fileURLToPath(new URL(file, import.meta.url));

export const { version } = JSON.parse(fs.readFileSync(own("../package.json"), "utf8"));
export const BUILD_IT =
  "The README says how to build it from the source: https://github.com/Combraton/combraton#build-it-from-the-source";
// Long, because a virus scanner may read the whole new program before its first start.
const FIRST_START_MS = 120_000;

export const executable = (dir) =>
  path.join(dir, process.platform === "win32" ? "combraton.exe" : "combraton");

export function executableError(key, detail) {
  return new Error(
    `could not run Combraton ${version} for ${key}: ${detail}` +
      (process.platform === "linux"
        ? `\nIt needs a Linux with glibc, such as Ubuntu or Debian. Alpine has musl instead.\n${BUILD_IT}`
        : ""),
  );
}

/**
 * The sum that came with this package, never the one beside the release: whoever can swap a program
 * there can swap its sum there too.
 */
function packedSum(archive) {
  for (const line of fs.readFileSync(own("./SHA256SUMS"), "utf8").split(/\r?\n/)) {
    const [, sum, name] = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line.trim()) ?? [];
    if (name === archive) return sum;
  }
  throw new Error(`this package has no checksum for ${archive}, so it starts nothing.`);
}

/** Runs a command to its end. When `stop` ends it, its files are free again only after that. */
function run(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, options);
    let error;
    let words = "";
    child.stderr?.on("data", (chunk) => (words += String(chunk)));
    child.on("error", (reason) => {
      error = reason;
      if (child.pid === undefined) resolve({ status: null, error, words });
    });
    child.on("close", (status, signal) => resolve({ status, signal, error, words }));
  });
}

async function unpack(file, staging, archive, stop) {
  // Windows' own tar.exe reads zip; a Git-for-Windows tar on PATH cannot.
  const tar = process.platform === "win32" ? `${process.env.SystemRoot}\\System32\\tar.exe` : "tar";
  const extract = await run(tar, ["-xf", file, "-C", staging, "--strip-components=1"], {
    stdio: "inherit",
    signal: stop,
    killSignal: "SIGKILL",
  });
  if (extract.status !== 0) throw new Error(`could not extract ${archive}`);
  fs.rmSync(file);
}

const sayItStops = () =>
  process.stderr.write("combraton: stopping after the first check of the program…\n");

/**
 * Starts the program for the first time, and always lets it come to its end. macOS checks it meanwhile, and
 * ending and deleting it in the middle of that may leave a Mac unable to start any new program until a restart.
 */
function startFirst(program) {
  const stdio = ["ignore", "ignore", "pipe"];
  // Here Ctrl+C reaches the program too and may end it. Windows has no such fault, and a program in a group of
  // its own would open a window there.
  if (process.platform === "win32") return run(program, ["--version"], { stdio });
  // In a group of its own, where Ctrl+C in the terminal does not reach it. By way of a shell, because Node stands
  // still, deaf to signals and time, until the system lets a program start.
  const line = 'exec "$0" --version';
  return run("/bin/sh", ["-c", line, program], { stdio, detached: true });
}

async function tryOnce(staging, key, stop) {
  stop.addEventListener("abort", sayItStops);
  const late = pause(FIRST_START_MS, undefined, { ref: false });
  const first = await Promise.race([startFirst(executable(staging)), late]);
  stop.removeEventListener("abort", sayItStops);
  if (!first) {
    const words =
      `the first start of Combraton ${version} did not end in 2 minutes. The system may still be checking it, so ` +
      `nothing was deleted.\nAfter a restart of your computer you can delete this folder and try again: ${staging}`;
    throw Object.assign(new Error(words), { stillRuns: true });
  }
  if (first.status === 0) return;
  throw executableError(
    key,
    first.error?.message ||
      first.words.trim() ||
      `--version exited with ${first.signal || first.status}`,
  );
}

/** When `stop` ends it, it throws, and nothing of it is left, unless the program still runs. */
export async function install(dir, key, stop) {
  const archive = `combraton-${version}-${key}.${process.platform === "win32" ? "zip" : "tar.gz"}`;
  const sum = packedSum(archive);
  const base = (
    process.env.COMBRATON_RELEASE_BASE_URL ||
    "https://github.com/Combraton/combraton/releases/download"
  ).replace(/\/+$/, "");

  // Stage beside the destination and rename atomically to avoid half-installed versions.
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const staging = fs.mkdtempSync(`${dir}.staging-`);
  let stillRuns = false;
  try {
    const file = path.join(staging, archive);
    if ((await download(`${base}/v${version}/${archive}`, file, version, stop)) !== sum) {
      throw new Error(
        `checksum mismatch for ${archive}. It is not the file that we published.\n` +
          "A cause can be a network with a sign-in page, as in a hotel. Sign in there, or use another network, and try again.",
      );
    }
    await unpack(file, staging, archive, stop);
    stop.throwIfAborted();
    await tryOnce(staging, key, stop);
    stop.throwIfAborted();
    fs.writeFileSync(path.join(staging, ".install-complete"), `${version}\n`);
    publish(staging, dir);
  } catch (error) {
    stillRuns = error.stillRuns === true;
    throw error;
  } finally {
    // Windows lets go of the files of a program only a moment after its end.
    const patience = { maxRetries: 10, retryDelay: 200 };
    if (!stillRuns) fs.rmSync(staging, { recursive: true, force: true, ...patience });
  }
}

export const isComplete = (dir) => {
  try {
    return (
      fs.readFileSync(path.join(dir, ".install-complete"), "utf8").trim() === version &&
      fs.statSync(executable(dir)).isFile()
    );
  } catch {
    return false;
  }
};

/** Preserve concurrently published complete installs; replace only incomplete folders. */
function publish(staging, dir) {
  try {
    fs.renameSync(staging, dir);
    return;
  } catch (error) {
    if (isComplete(dir)) return;
    if (!fs.existsSync(dir)) throw error;
  }
  const lock = `${dir}.lock`;
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(
      `another combraton is installing ${version}. If none is running, delete ${lock} and try again.`,
      { cause: error },
    );
  }
  const stale = `${staging}.stale`;
  try {
    // A peer may have published between our marker check and taking the lock.
    if (isComplete(dir)) return;
    // Move it aside rather than deleting in place: once the folder is empty, a
    // peer's first rename can land in it.
    fs.renameSync(dir, stale);
    try {
      fs.renameSync(staging, dir);
    } catch (error) {
      if (!isComplete(dir)) throw error;
    }
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
    fs.rmSync(stale, { recursive: true, force: true });
  }
}
