// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-fetch -- A plain script that drives the built server from outside, with no Effect runtime.
// Starts the built server in a made up home folder and asks it for T3 Connect the way a client
// does: to link, and to install the tunnel program. Fails unless both are refused. Run it after
// `pnpm exec vp run --filter t3 build`.
import * as NodeAssert from "node:assert/strict";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { run, whileServing } from "./built-server.ts";

const REFUSED = /does not allow T3 Connect/;

/** Sends `body` to the server's `path` with the access token, and gives the answer. */
async function post(url: string, path: string, token: string, body?: object) {
  const response = await fetch(`${url}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, text: await response.text() };
}

/** Calls one method over the app's websocket and gives everything the server sent until the end. */
async function callOverSocket(url: string, token: string, method: string): Promise<string> {
  const { text } = await post(url, "/api/auth/websocket-ticket", token);
  const query = new URLSearchParams({
    orchestrationProtocol: "2",
    wsTicket: String(JSON.parse(text).ticket),
  });
  const socket = new WebSocket(`${url.replace("http", "ws")}/ws?${query}`);
  return await new Promise((resolve, reject) => {
    let received = "";
    socket.addEventListener("open", () => {
      const request = { _tag: "Request", id: "1", tag: method, payload: {}, headers: [] };
      socket.send(JSON.stringify(request));
    });
    socket.addEventListener("message", (event) => {
      received += `${String(event.data)}\n`;
      // A method that reports progress waits until each part is acknowledged.
      if (received.includes('"_tag":"Exit"')) socket.close();
      else socket.send(JSON.stringify({ _tag: "Ack", requestId: "1" }));
    });
    socket.addEventListener("close", () => resolve(received));
    socket.addEventListener("error", () => reject(new Error(`The socket to ${url} failed.`)));
  });
}

/** Asks a serving app for both, and gives a line for each that was not refused. */
async function askForConnect(env: NodeJS.ProcessEnv): Promise<string[]> {
  const problems: string[] = [];
  await whileServing(env, async (url) => {
    const scopes = ["--scope", "relay:configure", "--scope", "relay:write"];
    const issued = await run(["auth", "session", "issue", "--token-only", ...scopes], env);
    NodeAssert.equal(issued.code, 0, issued.output);
    const token = issued.output.trim();

    const port = Number(new URL(url).port);
    const link = await post(url, "/api/connect/link-proof", token, {
      challenge: "check",
      relayIssuer: "https://relay.example.invalid",
      endpoint: { httpBaseUrl: url, wsBaseUrl: url, providerKind: "manual" },
      origin: { localHttpHost: "127.0.0.1", localHttpPort: port },
    });
    if (link.status !== 403 || !REFUSED.test(link.text)) {
      problems.push(`linking was not refused: ${link.status} ${link.text.slice(0, 300)}`);
    }
    const install = await callOverSocket(url, token, "cloud.installRelayClient");
    if (!REFUSED.test(install)) {
      problems.push(`installing the tunnel program was not refused: ${install.slice(-300)}`);
    }
  });
  return problems;
}

const home = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "combraton-home-"));
try {
  // Stands in for the tunnel program, so that a server which did not refuse downloads nothing.
  const tunnelProgram = NodePath.join(home, "cloudflared");
  await NodeFSP.writeFile(tunnelProgram, "#!/bin/sh\necho 'cloudflared version 9999.1.1'\n", {
    mode: 0o755,
  });
  const problems = await askForConnect({
    HOME: home,
    USERPROFILE: home,
    TMPDIR: NodeOS.tmpdir(),
    SHELL: "/bin/sh",
    PATH: [NodePath.dirname(process.execPath), "/usr/bin", "/bin"].join(NodePath.delimiter),
    T3CODE_CLOUDFLARED_PATH: tunnelProgram,
    T3CODE_TELEMETRY_ENABLED: "false",
    DO_NOT_TRACK: "1",
  });
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  process.stderr.write(`check-no-connect: ${problems.length} problem(s)\n`);
  process.exitCode = problems.length === 0 ? 0 : 1;
} finally {
  await NodeFSP.rm(home, { recursive: true, force: true });
}
