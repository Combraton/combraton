// oxlint-disable effecttsgo/node-builtin-import -- A plain script's helper, with no Effect runtime.
// Stands in for the page of a release on GitHub, so that the checks of a release can run before it is there.
import * as NodeAssert from "node:assert/strict";
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";

/** A server with the files of one release. */
export interface ReleaseServer {
  /** What `COMBRATON_RELEASE_BASE_URL` has to say. */
  readonly url: string;
  /** Every path that was asked for. */
  readonly asked: ReadonlyArray<string>;
  /** What it gives for SHA256SUMS: the true sums, wrong ones, or nothing, like a release without programs. */
  sums: "true" | "wrong" | "none";
  readonly close: () => void;
}

/** Serves the files in `folder` as GitHub serves those of the release `version`. */
export async function serveRelease(folder: string, version: string): Promise<ReleaseServer> {
  const asked: string[] = [];
  const server = NodeHttp.createServer((request, response) => {
    asked.push(request.url ?? "");
    const name = NodePath.posix.basename(request.url ?? "");
    const file = NodePath.join(folder, name);
    const known = request.url === `/v${version}/${name}` && NodeFS.existsSync(file);
    if (!known || (name === "SHA256SUMS" && release.sums === "none")) {
      response.writeHead(404).end();
    } else if (name === "SHA256SUMS" && release.sums === "wrong") {
      response.end(NodeFS.readFileSync(file, "utf8").replace(/^[0-9a-f]{64}/gm, "0".repeat(64)));
    } else {
      response.writeHead(200, { "content-length": NodeFS.statSync(file).size });
      NodeFS.createReadStream(file).pipe(response);
    }
  }).listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(server, "listening");
  const address = server.address();
  NodeAssert.ok(typeof address === "object" && address !== null);
  const url = `http://127.0.0.1:${address.port}`;
  const release: ReleaseServer = { url, asked, sums: "true", close: () => server.close() };
  return release;
}
