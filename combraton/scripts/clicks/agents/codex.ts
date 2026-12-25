// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date -- A small program that stands in for an agent, with no Effect runtime.
// Stands in for Codex: it speaks as much of its "app-server" as the app needs, and does what the
// play of the project says. The messages are those of the recordings in apps/server/testkit/fixtures.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";

import { isSaved, saveChat } from "./chats.ts";
import type { McpServer } from "./mcp.ts";
import { movesFor, perform, type Voice } from "./play.ts";

const VERSION = "0.156.1";
const MODEL = "gpt-6-luna";
const home = process.env.CODEX_HOME ?? NodePath.join(process.env.HOME ?? "", ".codex");

const write = (message: object) => process.stdout.write(`${JSON.stringify(message)}\n`);
const tell = (method: string, params: object) => write({ method, params, emittedAtMs: Date.now() });

interface Thread {
  readonly id: string;
  readonly folder: string;
  readonly server: McpServer | undefined;
}

interface Params {
  readonly threadId?: string;
  readonly cwd?: string;
  readonly cwds?: readonly string[];
  readonly config?: Readonly<Record<string, unknown>>;
  readonly input?: readonly { readonly type: string; readonly text?: string }[];
}

const threads = new Map<string, Thread>();
let stop = new AbortController();

const threadView = ({ id, folder }: Thread) => ({
  id,
  sessionId: id,
  projectId: null,
  preview: "",
  ephemeral: false,
  historyMode: "paginated",
  modelProvider: "openai",
  createdAt: 1,
  updatedAt: 1,
  status: { type: "idle" },
  path: null,
  cwd: folder,
  cliVersion: VERSION,
  source: "vscode",
  gitInfo: null,
  name: null,
  turns: [],
});

// Starts a thread, or goes on in one that an earlier start of this program began.
function openThread(id: string, { cwd, config = {} }: Params) {
  const known = threads.get(id);
  const own = config["mcp_servers.combraton"] as
    | { readonly url: string; readonly http_headers: McpServer["headers"] }
    | undefined;
  const thread: Thread = {
    id,
    folder: cwd ?? known?.folder ?? process.cwd(),
    server: own === undefined ? known?.server : { url: own.url, headers: own.http_headers },
  };
  threads.set(id, thread);
  return {
    thread: threadView(thread),
    model: MODEL,
    modelProvider: "openai",
    serviceTier: null,
    cwd: thread.folder,
    instructionSources: [],
    approvalPolicy: "on-request",
    approvalsReviewer: "user",
    sandbox: {
      type: "workspaceWrite",
      writableRoots: [],
      networkAccess: false,
      excludeTmpdirEnvVar: false,
      excludeSlashTmp: false,
    },
    reasoningEffort: null,
  };
}

// Shows an item from its begin, and gives back how to show its end.
function showIn(threadId: string, turnId: string, begin: object) {
  const id = `item-${NodeCrypto.randomUUID()}`;
  const about = { threadId, turnId };
  tell("item/started", { ...about, startedAtMs: Date.now(), item: { id, ...begin } });
  return (end: object) =>
    tell("item/completed", {
      ...about,
      completedAtMs: Date.now(),
      item: { id, ...begin, ...end },
    });
}

function voiceIn(threadId: string, turnId: string, folder: string): Voice {
  const show = (begin: object) => showIn(threadId, turnId, begin);
  return {
    say: (text) => show({ type: "agentMessage", text: "" })({ text }),
    ask: () => Promise.reject(new Error("Only the made up Claude Code can ask so far.")),
    write: (path, diff) => {
      const changes = [{ path, kind: { type: "add" }, diff }];
      show({ type: "fileChange", changes, status: "inProgress" })({ status: "completed" });
    },
    command: (command) => {
      const ended = show({
        type: "commandExecution",
        command,
        cwd: folder,
        processId: null,
        source: "agent",
        status: "inProgress",
        commandActions: [{ type: "unknown", command }],
        aggregatedOutput: null,
        exitCode: null,
        durationMs: null,
      });
      return (aggregatedOutput, exitCode) =>
        ended({
          status: exitCode === 0 ? "completed" : "failed",
          aggregatedOutput,
          exitCode,
          durationMs: 1,
        });
    },
    tool: (tool, input) => {
      const begin = { type: "mcpToolCall", server: "combraton", tool, arguments: input };
      const ended = show({ ...begin, status: "inProgress", result: null, error: null });
      return (text) =>
        ended({
          status: "completed",
          durationMs: 1,
          result: { content: [{ type: "text", text }] },
        });
    },
  };
}

const turnView = (id: string, status: string) => ({
  id,
  items: [],
  itemsView: "notLoaded",
  status,
  error: null,
  startedAt: 1,
  completedAt: status === "inProgress" ? null : 2,
  durationMs: status === "inProgress" ? null : 1,
});

async function turn({ id: threadId, folder, server }: Thread, turnId: string, text: string) {
  stop = new AbortController();
  tell("turn/started", { threadId, turn: turnView(turnId, "inProgress") });
  const voice = voiceIn(threadId, turnId, folder);
  const moves = movesFor(text, folder);
  const finished = await perform({ moves, folder, voice, server, stopped: stop.signal });
  const status = finished ? "completed" : "interrupted";
  tell("turn/completed", { threadId, turn: turnView(turnId, status) });
}

// The model list that the app waits for on disk after the program has started.
function saveModels() {
  NodeFS.mkdirSync(home, { recursive: true });
  const fetched = { fetched_at: new Date().toISOString(), models: [] };
  NodeFS.writeFileSync(NodePath.join(home, "models_cache.json"), JSON.stringify(fetched));
}

const model = {
  id: MODEL,
  model: MODEL,
  displayName: "GPT-6 Luna",
  description: "Made up",
  hidden: false,
  isDefault: true,
  supportedReasoningEfforts: [{ reasoningEffort: "medium", description: "" }],
  defaultReasoningEffort: "medium",
};

function answer(method: string, params: Params): object {
  const { threadId = "" } = params;
  switch (method) {
    case "initialize":
      return {
        userAgent: `Combraton/${VERSION} (made up)`,
        codexHome: home,
        platformFamily: "unix",
        platformOs: "linux",
      };
    case "account/read":
      return {
        account: { type: "chatgpt", email: "person@example.invalid", planType: "pro" },
        requiresOpenaiAuth: true,
      };
    case "account/rateLimits/read":
      return { rateLimits: { primary: null, secondary: null } };
    case "model/list":
      return { data: [model], nextCursor: null };
    case "skills/list":
      return { data: (params.cwds ?? []).map((cwd) => ({ cwd, skills: [], errors: [] })) };
    case "config/read":
      return { config: {}, origins: {} };
    case "configRequirements/read":
      return { requirements: null };
    case "thread/start":
    case "thread/fork":
      return openThread(NodeCrypto.randomUUID(), params);
    case "thread/resume":
      return openThread(threadId, params);
    case "thread/read":
      return openThread(threadId, {});
    case "thread/turns/list":
    case "thread/backgroundTerminals/list":
    case "mcpServerStatus/list":
      return { data: [], nextCursor: null };
    case "thread/goal/get":
      return { goal: null };
    case "thread/unsubscribe":
      return { status: "unsubscribed" };
    default:
      return {};
  }
}

// What Codex says instead of an answer when it does not find the thread that the app names.
function refusal(method: string, { threadId = "" }: Params): string | undefined {
  if (threads.has(threadId)) return undefined;
  if (method === "turn/start") return `thread not found: ${threadId}`;
  const needsSaved = ["thread/resume", "thread/fork", "thread/read"].includes(method);
  return needsSaved && !isSaved(threadId)
    ? `no rollout found for thread id ${threadId}`
    : undefined;
}

function read(line: string) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined || method === undefined) return;
  const message = refusal(method, params ?? {});
  if (message !== undefined) {
    write({ id, error: { code: -32600, message } });
    return;
  }
  const thread = threads.get(params?.threadId);
  if (method === "turn/start" && thread !== undefined) {
    saveChat(thread.id);
    const turnId = NodeCrypto.randomUUID();
    write({ id, result: { turn: turnView(turnId, "inProgress") } });
    const texts = (params as Params).input?.map(({ text = "" }) => text) ?? [];
    void turn(thread, turnId, texts.join("\n"));
    return;
  }
  write({ id, result: answer(method, params ?? {}) });
  if (method === "turn/interrupt") stop.abort();
}

const args = process.argv.slice(2);
if (args.includes("--version")) {
  process.stdout.write(`codex-cli ${VERSION}\n`);
} else if (args.includes("mcp")) {
  write([]);
} else if (args[0] === "exec") {
  // The app asks for the name of a chat this way.
  const file = args[args.indexOf("--output-last-message") + 1] ?? "";
  NodeFS.writeFileSync(file, JSON.stringify({ title: "Named by Codex" }));
} else if (args[0] === "app-server" && !args.includes("--help")) {
  saveModels();
  NodeReadline.createInterface({ input: process.stdin }).on("line", read);
}
