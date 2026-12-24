// oxlint-disable effecttsgo/global-fetch -- Part of a small program that stands in for an agent, with no Effect runtime.
// The few calls an agent needs to use one of the app's tools over HTTP.

/** Where the app offers its tools, and the header that lets this agent in. */
export interface McpServer {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

interface Answer {
  readonly result?: { readonly isError?: boolean; readonly content?: readonly { text?: string }[] };
  readonly error?: { readonly message: string };
}

// The answer is plain JSON, or a stream of events with the JSON in its "data" lines.
function readAnswer(body: string): Answer {
  if (body.trim() === "") return {};
  const data = body.split("\n").filter((line) => line.startsWith("data:"));
  return JSON.parse(data.at(-1)?.slice("data:".length) ?? body) as Answer;
}

/** Calls one tool and gives back what it says. It fails when the tool refuses. */
export async function callTool(server: McpServer, name: string, input: object): Promise<string> {
  let session: string | null = null;
  const post = async (message: object) => {
    const response = await fetch(server.url, {
      method: "POST",
      headers: {
        ...server.headers,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(session === null ? {} : { "mcp-session-id": session }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", ...message }),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`The tools answered ${response.status}: ${body}`);
    session = response.headers.get("mcp-session-id") ?? session;
    return readAnswer(body);
  };
  const clientInfo = { name: "made-up-agent", version: "1.0.0" };
  const params = { protocolVersion: "2025-06-18", capabilities: {}, clientInfo };
  await post({ id: 1, method: "initialize", params });
  await post({ method: "notifications/initialized" });
  const call = { id: 2, method: "tools/call", params: { name, arguments: input } };
  const { result, error } = await post(call);
  const said = (result?.content ?? []).map(({ text = "" }) => text).join("\n");
  if (error !== undefined || result?.isError === true) {
    throw new Error(`The tool ${name} refused: ${error?.message ?? said}`);
  }
  return said;
}
