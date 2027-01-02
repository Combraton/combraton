// Gets one file of our release, and says in plain words why it could not.
import crypto from "node:crypto";
import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const isTransient = (status) => status === 408 || status === 429 || status >= 500;

/** `fetch` itself says only "fetch failed" or "terminated". What happened is in its cause. */
function notReached(url, error) {
  const cause = error?.cause?.message || error?.cause?.code || error?.message;
  return new Error(
    `could not download ${url}\nThe cause: ${cause}. Check your internet connection.\n` +
      // Without NO_PROXY the app that starts next would ask the proxy for its own address, and not reach itself.
      "Behind a proxy, set HTTPS_PROXY to its address, NODE_USE_ENV_PROXY=1, and NO_PROXY=localhost,127.0.0.1 so that the app reaches itself. Then try again. Node can do that since 22.21 and 24.0.",
    { cause: error },
  );
}

async function get(url, version, stop) {
  let response;
  for (let attempt = 1; ; attempt++) {
    try {
      response = await fetch(url, { signal: stop });
      if (attempt === 4 || !isTransient(response.status)) break;
      await response.body?.cancel();
    } catch (error) {
      if (attempt === 4 || stop.aborted) throw notReached(url, error);
    }
    await sleep(500 * 2 ** (attempt - 1), undefined, { signal: stop });
  }
  if (response.status === 404) {
    throw new Error(
      `${url} does not exist yet. If ${version} was just released, try again in a few minutes.`,
    );
  }
  if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`);
  return response;
}

/** Draws how far it is, once per percent (or per MB without a length), not per chunk. */
function progress(version, total) {
  let shown = -1;
  return (received) => {
    const step = total ? Math.floor((received * 100) / total) : Math.floor(received / 1048576);
    if (!process.stderr.isTTY || step === shown) return;
    shown = step;
    const percent = total ? ` ${step}%` : "";
    process.stderr.write(
      `\r\x1b[2KDownloading Combraton ${version}${percent} (${(received / 1048576).toFixed(1)} MB)`,
    );
  };
}

/** Writes what `url` holds to `file` and gives its SHA-256. `stop` ends it early. */
export async function download(url, file, version, stop) {
  const response = await get(url, version, stop);
  const show = progress(version, Number(response.headers.get("content-length")) || 0);
  const hash = crypto.createHash("sha256");
  const out = fs.openSync(file, "w");
  const reader = response.body.getReader();
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read().catch((error) => {
        throw notReached(url, error);
      });
      if (done) return hash.digest("hex");
      hash.update(value);
      fs.writeSync(out, value);
      received += value.byteLength;
      show(received);
    }
  } finally {
    fs.closeSync(out);
    if (process.stderr.isTTY) process.stderr.write("\r\x1b[2K");
  }
}
