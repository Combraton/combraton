// A small server that answers like MiniMax does, for tests. It speaks the Anthropic Messages format.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- a real server, which the claude program can reach.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";

import * as Effect from "effect/Effect";

/** What the fake server does with the next requests. */
export type FakeMode =
  | "works"
  | "wrongKey"
  | "noQuota"
  | "noHours"
  | "noCredit"
  | "tooLong"
  | "tellsKey"
  | { readonly redirect: string };

/** What the made up model says next. `null` never answers. */
export type FakeReply =
  | { readonly text: string }
  | { readonly tool: string; readonly input: object }
  | null;

/** One request that reached the fake server. */
export interface FakeRequest {
  readonly path: string;
  readonly key: string;
  /** The header that the key came in. */
  readonly sign: "authorization" | "x-api-key" | undefined;
  readonly model: string | undefined;
  readonly body: string;
}

/** A running fake server. */
export interface FakeMiniMax {
  /** What stands in the place of `https://api.minimax.io/anthropic`. */
  readonly address: string;
  readonly requests: FakeRequest[];
  mode: FakeMode;
  /** The model: it gets the body of a request. */
  reply: (body: string) => FakeReply | Promise<FakeReply>;
}

// The texts are those of platform.minimax.io/docs/api-reference/text-chat-anthropic, 24 December 2026.
const refusals = {
  wrongKey: [401, "authentication_error", "API key missing or invalid."],
  noQuota: [429, "rate_limit_error", "usage limit exceeded, weekly usage limit reached (2056)"],
  noHours: [
    429,
    "rate_limit_error",
    "Token Plan usage limit reached: Upgrade your Token Plan or purchase Credits for more usage. (2056)",
  ],
  noCredit: [402, "billing_error", "insufficient balance (1008)"],
  tooLong: [400, "invalid_request_error", "context window exceeds limit (2013)"],
  // MiniMax does not do this. A proxy before it could.
  tellsKey: [401, "authentication_error", "invalid api key: "],
} as const;

const models = {
  data: [
    { id: "MiniMax-M4", display_name: "MiniMax-M4", type: "model" },
    { id: "MiniMax-M3.1-Flash", display_name: "MiniMax-M3.1-Flash", type: "model" },
  ],
  has_more: false,
};

// As the real MiniMax answered on 25 December 2026, when the 5 hours were used up and the week was
// not. "general" is for every text model. The status of "video" stays 3 in all of that.
const quota = (mode: FakeMode) => ({
  model_remains: [
    {
      model_name: "general",
      current_interval_status: mode === "noHours" ? 2 : 1,
      current_weekly_status: mode === "noQuota" ? 2 : 1,
    },
    { model_name: "video", current_interval_status: 3, current_weekly_status: 3 },
    // Made up: nobody has seen an entry without a status, or an empty one, so far.
    null,
    { model_name: "music", current_weekly_status: 3 },
    { model_name: null, current_interval_status: null, current_weekly_status: "3" },
  ],
});

const messageOf = (model: string | undefined, content: readonly object[], stop: string | null) => ({
  id: "msg_fake",
  type: "message",
  role: "assistant",
  model,
  content,
  stop_reason: stop,
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
});

let calls = 0;

const streamOf = (model: string | undefined, reply: NonNullable<FakeReply>) => {
  const says = "text" in reply;
  const start = says
    ? { type: "text", text: "" }
    : { type: "tool_use", id: `toolu_${(calls += 1)}`, name: reply.tool, input: {} };
  const delta = says
    ? { type: "text_delta", text: reply.text }
    : { type: "input_json_delta", partial_json: JSON.stringify(reply.input) };
  const stop = { stop_reason: says ? "end_turn" : "tool_use", stop_sequence: null };
  const events: readonly (readonly [string, object])[] = [
    ["message_start", { message: messageOf(model, [], null) }],
    ["content_block_start", { index: 0, content_block: start }],
    ["content_block_delta", { index: 0, delta }],
    ["content_block_stop", { index: 0 }],
    ["message_delta", { delta: stop, usage: { output_tokens: 5 } }],
    ["message_stop", {}],
  ];
  return events
    .map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    .join("");
};

const modelIn = (body: string): string | undefined => /"model":"([^"]+)"/.exec(body)?.[1];

// Before a command that could do harm, Claude Code asks the model for "yes" or "no" to blocking it.
const judges = (body: string) => body.includes("security monitor for autonomous AI coding agents");

const respond = async (
  fake: FakeMiniMax,
  request: FakeRequest,
  response: NodeHttp.ServerResponse,
) => {
  const { path, body, model } = request;
  const send = (status: number, type: string, text: string) =>
    void response.writeHead(status, { "content-type": type }).end(text);
  const json = (status: number, value: unknown) =>
    send(status, "application/json", JSON.stringify(value));
  if (typeof fake.mode === "object") {
    return void response.writeHead(302, { location: fake.mode.redirect }).end();
  }
  const asksModels = path.endsWith("/v1/models");
  if (path.startsWith("/backend/")) return json(200, quota(fake.mode));
  if (fake.mode !== "works" && (fake.mode === "wrongKey" || !asksModels)) {
    const [status, type, message] = refusals[fake.mode];
    const told = fake.mode === "tellsKey" ? message + request.key : message;
    return json(status, { type: "error", request_id: "fake", error: { type, message: told } });
  }
  if (asksModels) return json(200, models);
  if (path.includes("count_tokens")) return json(200, { input_tokens: 10 });
  if (judges(body)) {
    return json(200, messageOf(model, [{ type: "text", text: "<block>no" }], "stop_sequence"));
  }
  const reply = await fake.reply(body);
  if (reply !== null) send(200, "text/event-stream", streamOf(model, reply));
};

const signs = ["authorization", "x-api-key"] as const;
const keyIn = ({ authorization, "x-api-key": apiKey }: NodeHttp.IncomingHttpHeaders) =>
  authorization?.replace(/^Bearer /, "") ?? String(apiKey ?? "");

/** Starts the fake server on a free port of this computer. It stops when the scope closes. */
export const startFakeMiniMax = Effect.acquireRelease(
  Effect.callback<{ readonly fake: FakeMiniMax; readonly server: NodeHttp.Server }>((resume) => {
    const requests: FakeRequest[] = [];
    const server = NodeHttp.createServer((incoming, response) => {
      const parts: Buffer[] = [];
      incoming.on("data", (part: Buffer) => parts.push(part));
      incoming.on("end", () => {
        const body = Buffer.concat(parts).toString("utf8");
        const request = {
          path: incoming.url ?? "",
          key: keyIn(incoming.headers),
          sign: signs.find((name) => incoming.headers[name] !== undefined),
          model: modelIn(body),
          body,
        };
        requests.push(request);
        void respond(fake, request, response);
      });
    });
    // Somebody who takes it for a proxy asks it to open the way to another server.
    server.on("connect", ({ url: path = "", headers }, socket) => {
      requests.push({ path, key: keyIn(headers), sign: undefined, model: undefined, body: "" });
      socket.destroy();
    });
    const reply = () => ({ text: "Hello from the fake." });
    const fake: FakeMiniMax = { address: "", requests, mode: "works", reply };
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as NodeNet.AddressInfo;
      const running = Object.assign(fake, { address: `http://127.0.0.1:${port}/anthropic` });
      resume(Effect.succeed({ fake: running, server }));
    });
  }),
  ({ server }) =>
    Effect.callback<void>((resume) => {
      server.closeAllConnections();
      server.close(() => resume(Effect.void));
    }),
).pipe(Effect.map(({ fake }) => fake));
