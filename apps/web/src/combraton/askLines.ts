// The lines of a chat about a whole workflow, read from the app's own record of it.
import { getUserQueuedThreadRuns } from "@combraton-base/client-runtime/state/thread-workflows";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import type { AgentId } from "@combraton/drawing";
import { beganChat, wordsOfLater, wordsOfPerson } from "@combraton/drawing/workflow-chat";
import type { AskLine, LookedAt } from "@combraton/web";
import * as DateTime from "effect/DateTime";

/** What is read of the record of a chat. */
export type ChatRecord = Pick<
  OrchestrationV2ThreadProjection,
  "messages" | "runs" | "visibleTurnItems" | "thread"
>;

type Message = ChatRecord["messages"][number];
type Item<Type> = Extract<OrchestrationV2TurnItem, { type: Type }>;

const timeOf = ({ startedAt, updatedAt }: OrchestrationV2TurnItem) =>
  DateTime.formatIso(startedAt ?? updatedAt);

// The first message has more in it than the person wrote.
const personWords = (chatId: string, id: string, text: string) =>
  beganChat(chatId, id) ? wordsOfPerson(text) : wordsOfLater(text);

const fieldOf = (input: unknown, name: string): unknown =>
  typeof input === "object" && input !== null ? Reflect.get(input, name) : undefined;

// Claude Code gives the whole path. Of one outside of its copy all is said, because it belongs elsewhere.
function pathInCopy(path: string, copy: string | null): string {
  if (copy === null || !path.startsWith(copy)) return path;
  const [start, ...names] = path.slice(copy.length).split(/[\\/]/);
  // With ".." in it, the path can lead out of the copy again.
  return start === "" && !names.includes("..") ? path.slice(copy.length + 1) : path;
}

function placeOf(input: unknown, file: unknown): LookedAt | null {
  // A long input comes cut, and without its fields. Then nobody knows what was asked for.
  if (fieldOf(input, "truncated") === true) return null;
  if (file === undefined) return { what: "place", path: null };
  if (typeof file !== "string") return null;
  const path = file.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
  return { what: "place", path: path === "" || path === "." ? null : path };
}

// Agents write the same tool with a different beginning, and some put what it was given one level deeper.
// A tool that is not known here is left out: its raw name says nothing to a person.
function lookedAtBy(
  { toolName, input, status }: Item<"dynamic_tool">,
  copy: string | null,
): LookedAt | null {
  if (status !== "completed") return null;
  if (toolName === "Read") {
    const path = fieldOf(input, "file_path");
    return typeof path === "string" ? { what: "file", path: pathInCopy(path, copy) } : null;
  }
  const name = /workflow_(state|drawing|files|file|step|step_chat)$/.exec(toolName ?? "")?.[1];
  if (name === undefined) return null;
  if (name === "state" || name === "drawing" || name === "files") return { what: name };
  const given = (field: string) =>
    fieldOf(input, field) ?? fieldOf(fieldOf(input, "arguments"), field);
  if (name === "file") return placeOf(input, given("file"));
  const step = given("step");
  const stepId = typeof step === "string" ? step : null;
  if (name === "step_chat") return { what: "chat", stepId };
  return stepId === null ? null : { what: "step", stepId };
}

const isOver = ({ status }: ChatRecord["runs"][number]) =>
  status !== "preparing" && status !== "starting" && status !== "running";

function problemIn(item: OrchestrationV2TurnItem): string | null {
  if (item.type === "error") return item.failure.message;
  // A notice without a level is a warning.
  return item.type === "system_notice" && item.level !== "info" ? item.message : null;
}

/** What the agent looked at in one of its turns, in the order of time. */
export const looksIn = (
  { visibleTurnItems, thread }: Pick<ChatRecord, "visibleTurnItems" | "thread">,
  runId: string,
): readonly LookedAt[] =>
  visibleTurnItems.flatMap(({ item }) => {
    if (item.type !== "dynamic_tool" || item.runId !== runId) return [];
    return lookedAtBy(item, thread.worktreePath) ?? [];
  });

/**
 * The lines of the chat `chatId`, the oldest first. What the agent did besides talking is no line: its
 * last words of an answer say what it looked at.
 */
export function askLinesOf(
  { messages, runs, visibleTurnItems, thread }: ChatRecord,
  chatId: string,
  agentOf: (instanceId: string) => AgentId | null,
): readonly AskLine[] {
  const textOf = (item: Item<"user_message"> | Item<"assistant_message">) =>
    (item.textOmitted && messages.find(({ id }) => id === item.messageId)?.text) || item.text;
  const runOf = (runId: string | null) => runs.find(({ id }) => id === runId);
  const items = visibleTurnItems.map(({ item }) => item);
  const lastWords = new Map(
    items.flatMap((item) => (item.type === "assistant_message" ? [[item.runId, item.id]] : [])),
  );
  const lookedAtIn = (item: Item<"assistant_message">): readonly LookedAt[] => {
    const run = runOf(item.runId);
    if (lastWords.get(item.runId) !== item.id || run === undefined || !isOver(run)) return [];
    return looksIn({ visibleTurnItems, thread }, run.id);
  };
  const lineOf = (item: OrchestrationV2TurnItem): AskLine | null => {
    const line = { key: item.id, at: timeOf(item) };
    if (item.type === "user_message") {
      // What another agent or the app sent is not the person's.
      if (item.createdBy !== "user") return null;
      const text = personWords(chatId, item.messageId, textOf(item));
      // Words that waited for an answer before them were sent earlier than this item began.
      const sentAt = messages.find(({ id }) => id === item.messageId)?.createdAt;
      const at = sentAt === undefined ? line.at : DateTime.formatIso(sentAt);
      return { key: item.messageId, at, who: "person", text, isWaiting: false };
    }
    if (item.type === "assistant_message") {
      const text = textOf(item);
      const agent = agentOf(runOf(item.runId)?.providerInstanceId ?? "") ?? "unknown";
      if (text.trim() === "") return null;
      return {
        ...line,
        who: "agent",
        agent,
        text,
        answers: item.runId,
        lookedAt: lookedAtIn(item),
      };
    }
    if (item.type === "run_interrupt_result") return { ...line, who: "stopped" };
    const problem = problemIn(item);
    return problem === null ? null : { ...line, who: "problem", text: problem };
  };
  const lines = items.map(lineOf).filter((line) => line !== null);
  return [...lines, ...waitingLines({ messages, runs }, chatId, lines)];
}

// Words that wait for the answer before them have no line of their own yet.
function waitingLines(
  chat: Pick<ChatRecord, "messages" | "runs">,
  chatId: string,
  lines: readonly AskLine[],
): readonly AskLine[] {
  const shown = new Set(lines.map(({ key }) => key));
  return getUserQueuedThreadRuns(chat).flatMap((run) => {
    const message: Message | undefined = chat.messages.find(({ id }) => id === run.userMessageId);
    if (message === undefined || shown.has(message.id)) return [];
    const text = personWords(chatId, message.id, message.text);
    const at = DateTime.formatIso(message.createdAt);
    return [{ key: message.id, at, who: "person", text, isWaiting: true }];
  });
}
