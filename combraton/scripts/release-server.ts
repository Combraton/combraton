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
  /** Where its files are. Another folder is a release that somebody changed. */
  folder: string;
  /** Without sums it is like a release without programs. */
  sums: "true" | "none";
  /** How a program arrives: to its end, never to its end, or with a connection that breaks off. */
  flow: "whole" | "stalled" | "cut";
  readonly close: () => void;
}

/** Gives only the first half of a file, and then nothing more or a broken connection. */
function sendHalf(file: string, flow: "stalled" | "cut", response: NodeHttp.ServerResponse): void {
  const { size } = NodeFS.statSync(file);
  response.writeHead(200, { "content-length": size });
  const half = NodeFS.createReadStream(file, { end: Math.floor(size / 2) });
  // Breaks off only when the half has gone out.
  if (flow === "cut") half.on("end", () => response.write(" ", () => response.destroy()));
  half.pipe(response, { end: false });
}

/** Serves the files in `folder` as GitHub serves those of the release `version`. */
export async function serveRelease(folder: string, version: string): Promise<ReleaseServer> {
  const asked: string[] = [];
  const server = NodeHttp.createServer((request, response) => {
    asked.push(request.url ?? "");
    const name = NodePath.posix.basename(request.url ?? "");
    const file = NodePath.join(release.folder, name);
    const known = request.url === `/v${version}/${name}` && NodeFS.existsSync(file);
    if (!known || (name === "SHA256SUMS" && release.sums === "none")) {
      response.writeHead(404).end();
    } else if (release.flow !== "whole" && name !== "SHA256SUMS") {
      sendHalf(file, release.flow, response);
    } else {
      response.writeHead(200, { "content-length": NodeFS.statSync(file).size });
      NodeFS.createReadStream(file).pipe(response);
    }
  }).listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(server, "listening");
  const address = server.address();
  NodeAssert.ok(typeof address === "object" && address !== null);
  const url = `http://127.0.0.1:${address.port}`;
  const close = () => {
    server.close();
    server.closeAllConnections();
  };
  const release: ReleaseServer = { url, asked, folder, sums: "true", flow: "whole", close };
  return release;
}
