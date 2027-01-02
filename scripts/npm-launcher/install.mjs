// Downloads the program of this version, checks it, and puts it where later starts find it.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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
    const child = spawn(command, args, { ...options, killSignal: "SIGKILL" });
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
  });
  if (extract.status !== 0) throw new Error(`could not extract ${archive}`);
  fs.rmSync(file);
}

async function tryOnce(staging, key, stop) {
  const first = await run(executable(staging), ["--version"], {
    stdio: ["ignore", "ignore", "pipe"],
    timeout: FIRST_START_MS,
    signal: stop,
  });
  if (first.status === 0) return;
  throw executableError(
    key,
    first.error?.message ||
      first.words.trim() ||
      `--version exited with ${first.signal || first.status}`,
  );
}

/** When `stop` ends it, it throws, and nothing of it is left. */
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
  try {
    const file = path.join(staging, archive);
    if ((await download(`${base}/v${version}/${archive}`, file, version, stop)) !== sum) {
      throw new Error(`checksum mismatch for ${archive}. It is not the file that we published.`);
    }
    await unpack(file, staging, archive, stop);
    await tryOnce(staging, key, stop);
    fs.writeFileSync(path.join(staging, ".install-complete"), `${version}\n`);
    publish(staging, dir);
  } finally {
    // Windows lets go of the files of a program only a moment after its end.
    fs.rmSync(staging, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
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
