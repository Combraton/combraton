import * as NodeEvents from "node:events";
import * as NodeNet from "node:net";

import { afterEach, assert, it, vi } from "vite-plus/test";

import { callOverSocket } from "./built-server.ts";

afterEach(() => {
  vi.useRealTimers();
});

it("gives up on a call that gets no answer in 30 seconds, and says which one", async () => {
  const connections: NodeNet.Socket[] = [];
  const silent = NodeNet.createServer((socket) => connections.push(socket)).listen(0, "127.0.0.1");
  await NodeEvents.EventEmitter.once(silent, "listening");
  const address = silent.address();
  assert.ok(typeof address === "object" && address !== null);

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const answer = callOverSocket(`ws://127.0.0.1:${address.port}/ws`, "cloud.installRelayClient");
  const failed = answer.then(
    () => "answered",
    (error: Error) => error.message,
  );
  await vi.advanceTimersByTimeAsync(30_000);

  assert.equal(await failed, "No answer to cloud.installRelayClient after 30 seconds.");
  for (const socket of connections) socket.destroy();
  silent.close();
});
