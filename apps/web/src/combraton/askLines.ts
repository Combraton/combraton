// The lines of a chat about a whole workflow, read from the app's own record of it.
import { getUserQueuedThreadRuns } from "@combraton-base/client-runtime/state/thread-workflows";
import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import type { AgentId } from "@combraton/drawing";
import { wordsOfLater, wordsOfPerson } from "@combraton/drawing/workflow-chat";
import type { AskLine, LookedAt } from "@combraton/web";
import * as DateTime from "effect/DateTime";

/** What is read of the record of a chat. */
export type ChatRecord = Pick<
  OrchestrationV2ThreadProjection,
  "messages" | "runs" | "visibleTurnItems"
>;

type Message = ChatRecord["messages"][number];
type Item<Type> = Extract<OrchestrationV2TurnItem, { type: Type }>;

const timeOf = ({ startedAt, updatedAt }: OrchestrationV2TurnItem) =>
  DateTime.formatIso(startedAt ?? updatedAt);

// The first message has more in it than the person wrote, and its id is that of the chat.
const personWords = (chatId: string, id: string, text: string) =>
  id === chatId ? wordsOfPerson(text) : wordsOfLater(text);

const fieldOf = (input: unknown, name: string): unknown =>
  typeof input === "object" && input !== null ? Reflect.get(input, name) : undefined;

// Agents write the same tool with a different beginning, and some put what it was given one level deeper.
function lookedAtBy({ toolName, input, status }: Item<"dynamic_tool">): LookedAt | null {
  const name = /workflow_(state|drawing|files|step|step_chat)$/.exec(toolName ?? "")?.[1];
  if (name === undefined || status !== "completed") return null;
  if (name === "state" || name === "drawing" || name === "files") return { what: name };
  const step = fieldOf(input, "step") ?? fieldOf(fieldOf(input, "arguments"), "step");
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

/**
 * The lines of the chat `chatId`, the oldest first. What the agent did besides talking is no line: its
 * last words of an answer say what it looked at.
 */
export function askLinesOf(
  { messages, runs, visibleTurnItems }: ChatRecord,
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
    return items.flatMap((one) => {
      const found = one.type === "dynamic_tool" && one.runId === run.id ? lookedAtBy(one) : null;
      return found ? [found] : [];
    });
  };
  const lineOf = (item: OrchestrationV2TurnItem): AskLine | null => {
    const line = { key: item.id, at: timeOf(item) };
    if (item.type === "user_message") {
      // What another agent or the app sent is not the person's.
      if (item.createdBy !== "user") return null;
      const text = personWords(chatId, item.messageId, textOf(item));
      return { ...line, key: item.messageId, who: "person", text, isWaiting: false };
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
