// Stands in for Claude Code: it speaks as much of its line by line JSON as the app needs, and does
// what the play of the project says. The frames are those of the recordings in
// apps/server/testkit/fixtures.
import * as NodeCrypto from "node:crypto";
import * as NodeReadline from "node:readline";

import { isSaved, saveChat } from "./chats.ts";
import type { McpServer } from "./mcp.ts";
import { movesFor, perform, type Voice } from "./play.ts";

const VERSION = "2.1.282";
const MODEL = "claude-sonnet-4-6";
const args = process.argv.slice(2);
// The app writes "--flag value" and "--flag=value".
const after = (flag: string) => {
  const joined = args.find((arg) => arg.startsWith(`${flag}=`));
  if (joined !== undefined) return joined.slice(flag.length + 1);
  return args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
};
const usage = {
  input_tokens: 1,
  output_tokens: 1,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
};
const resumed = after("--resume");
const session = resumed ?? after("--session-id") ?? NodeCrypto.randomUUID();

const write = (frame: object) => process.stdout.write(`${JSON.stringify(frame)}\n`);
const tell = (frame: object) =>
  write({ ...frame, session_id: session, uuid: NodeCrypto.randomUUID() });

const assistant = (content: object) =>
  tell({
    type: "assistant",
    message: {
      model: MODEL,
      id: `msg_${NodeCrypto.randomUUID()}`,
      type: "message",
      role: "assistant",
      content: [content],
      stop_reason: null,
      stop_sequence: null,
      usage,
    },
    parent_tool_use_id: null,
  });

// Shows that a tool is used, and gives back how to show what came out.
function useTool(name: string, input: object) {
  const id = `toolu_${NodeCrypto.randomUUID()}`;
  assistant({ type: "tool_use", id, name, input });
  return (content: string, isError = false, more: object = {}) =>
    tell({
      type: "user",
      message: {
        role: "user",
        content: [{ tool_use_id: id, type: "tool_result", content, is_error: isError }],
      },
      parent_tool_use_id: null,
      ...more,
    });
}

// What the program has asked the app and has no answer for yet.
const asked = new Map<string, (answer: Permission) => void>();

interface Permission {
  readonly updatedInput?: { readonly answers?: Readonly<Record<string, string>> };
}

/** Asks with the tool that Claude Code has for it. The app answers a request about that tool. */
async function askPerson(question: string, answers: readonly string[]): Promise<string> {
  const options = answers.map((label) => ({ label, description: "" }));
  const input = { questions: [{ question, header: "Question", options, multiSelect: false }] };
  const id = `toolu_${NodeCrypto.randomUUID()}`;
  assistant({ type: "tool_use", id, name: "AskUserQuestion", input });
  const request_id = NodeCrypto.randomUUID();
  const permission = new Promise<Permission>((resolve) => asked.set(request_id, resolve));
  const request = { subtype: "can_use_tool", tool_name: "AskUserQuestion", input, tool_use_id: id };
  write({ type: "control_request", request_id, request });
  return (await permission).updatedInput?.answers?.[question] ?? "nothing";
}

const voice: Voice = {
  say: (text) => assistant({ type: "text", text }),
  ask: askPerson,
  write: (file, content) =>
    useTool("Write", { file_path: file, content })(`File created successfully at: ${file}`),
  command: (command) => {
    const ended = useTool("Bash", { command });
    return (output, exitCode) =>
      ended(exitCode === 0 ? output : `Exit code ${exitCode}\n${output}`, exitCode !== 0, {
        tool_use_result: { stdout: output, stderr: "", interrupted: false, isImage: false },
      });
  },
  tool: (name, input) => useTool(`mcp__combraton__${name}`, input),
};

let server: McpServer | undefined;
let stop = new AbortController();
let turns = Promise.resolve();

interface ControlRequest {
  readonly subtype: string;
  readonly servers?: Readonly<Record<string, McpServer>>;
}

// What the app asks the program itself. Everything it only tells is answered with nothing.
function control({ subtype, servers }: ControlRequest): object {
  switch (subtype) {
    case "initialize":
      return {
        commands: [],
        agents: [],
        models: [],
        output_style: "default",
        available_output_styles: ["default"],
        account: { email: "person@example.invalid", subscriptionType: "max" },
      };
    case "mcp_set_servers":
      server = servers?.combraton;
      return { added: Object.keys(servers ?? {}), removed: [], errors: {} };
    case "mcp_status":
      return { mcpServers: [] };
    case "interrupt":
      stop.abort();
      return {};
    default:
      return {};
  }
}

type Content = string | readonly { readonly type: string; readonly text?: string }[];
const textOf = (content: Content) =>
  typeof content === "string" ? content : content.map(({ text = "" }) => text).join("\n");

async function turn(content: Content) {
  saveChat(session);
  stop = new AbortController();
  tell({
    type: "system",
    subtype: "init",
    agents: [],
    apiKeySource: "none",
    claude_code_version: VERSION,
    cwd: process.cwd(),
    tools: [],
    mcp_servers: [],
    model: after("--model") ?? MODEL,
    permissionMode: after("--permission-mode") ?? "default",
    slash_commands: [],
    output_style: "default",
    skills: [],
    plugins: [],
  });
  const folder = process.cwd();
  const moves = movesFor(textOf(content), folder);
  const finished = await perform({ moves, folder, voice, server, stopped: stop.signal });
  const words = moves.findLast((move) => move.do === "say");
  tell({
    type: "result",
    subtype: finished ? "success" : "error_during_execution",
    is_error: !finished,
    duration_ms: 1,
    duration_api_ms: 1,
    num_turns: 1,
    ...(finished ? { result: words?.text ?? "" } : { errors: [] }),
    stop_reason: finished ? "end_turn" : null,
    total_cost_usd: 0,
    usage,
    modelUsage: {},
    permission_denials: [],
    terminal_reason: finished ? "completed" : "aborted_tools",
  });
}

function read(line: string) {
  if (line.trim() === "") return;
  const frame = JSON.parse(line);
  if (frame.type === "control_request") {
    const { request_id, request } = frame;
    const response = { subtype: "success", request_id, response: control(request) };
    write({ type: "control_response", response });
  } else if (frame.type === "control_response") {
    asked.get(frame.response.request_id)?.(frame.response.response);
  } else if (frame.type === "user") {
    turns = turns.then(() => turn(frame.message.content));
  }
}

// What Claude Code answers when it does not find the chat to go on in: it says so and ends.
function refuse(id: string) {
  const missing = `No conversation found with session ID: ${id}`;
  tell({
    type: "result",
    subtype: "error_during_execution",
    is_error: true,
    duration_ms: 0,
    duration_api_ms: 0,
    num_turns: 0,
    total_cost_usd: 0,
    usage,
    modelUsage: {},
    permission_denials: [],
    errors: [missing],
  });
  process.stderr.write(`${missing}\n`);
  process.exitCode = 1;
}

if (args.includes("--version")) {
  process.stdout.write(`${VERSION} (Claude Code)\n`);
} else if (args[0] === "auth") {
  write({ loggedIn: true, authMethod: "claude.ai", email: "person@example.invalid" });
} else if (resumed !== undefined && !isSaved(resumed)) {
  refuse(resumed);
} else if (after("--input-format") === "stream-json") {
  NodeReadline.createInterface({ input: process.stdin }).on("line", read);
} else {
  // The app asks for the name of a chat this way.
  write({ type: "result", subtype: "success", structured_output: { title: "Named by Claude" } });
}
