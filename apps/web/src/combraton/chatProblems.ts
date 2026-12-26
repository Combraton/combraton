// What went wrong in a chat, and which of its lines a step's panel shows.
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import type { ChatProblem, ChatShow } from "@combraton/web";

const cutOff = ["failed", "cancelled", "interrupted"];

/** Whether a command went wrong: by its exit code, or because its output or the agent says so. */
export function commandFailed(
  item: Extract<OrchestrationV2TurnItem, { type: "command_execution" }>,
): boolean {
  const { exitCode, outputIndicatesFailure, status } = item;
  if (exitCode !== undefined && exitCode !== 0) return true;
  return outputIndicatesFailure === true || status === "failed";
}

type Found = Pick<ChatProblem, "kind" | "subject">;

function told(item: OrchestrationV2TurnItem): Found | null {
  if (item.type === "error") return { kind: "told", subject: item.failure.message };
  if (item.type === "run_interrupt_result") return { kind: "told", subject: item.message };
  // A notice without a level is a warning.
  if (item.type !== "system_notice" || item.level === "info") return null;
  return { kind: "told", subject: item.message };
}

function foundIn(item: OrchestrationV2TurnItem): Found | null {
  if (item.type === "command_execution") {
    const subject = item.input.split("\n", 1)[0] ?? "";
    return commandFailed(item) ? { kind: "command", subject } : null;
  }
  if (item.type === "error" || item.type === "run_interrupt_result") return told(item);
  if (item.type === "system_notice") return told(item);
  if (!cutOff.includes(item.status)) return null;
  if (item.type === "file_change") return { kind: "change", subject: item.fileName };
  return { kind: "unfinished", subject: item.title ?? "" };
}

/** One problem of a chat, with the item it was read from. */
export interface FoundProblem extends ChatProblem {
  readonly from: OrchestrationV2ProjectedTurnItem;
}

/** What went wrong in a chat, oldest first. */
export function problemsOf(
  items: readonly OrchestrationV2ProjectedTurnItem[],
): readonly FoundProblem[] {
  return items.flatMap((from) => {
    const { item } = from;
    const found = foundIn(item);
    if (found === null) return [];
    const command = item.type === "command_execution" ? item : null;
    const resetsAt = item.type === "error" ? item.failure.resetAt : null;
    const exitCode = command?.exitCode ?? null;
    const output = command?.output ?? null;
    return [{ ...found, exitCode, output, resetsAt: resetsAt ?? null, from }];
  });
}

const said = ["user_message", "assistant_message"];

// The same copy each time, because what is known of an item, such as its text, is kept with it.
const copies = new WeakMap<OrchestrationV2TurnItem, OrchestrationV2TurnItem>();

function withoutTurn(item: OrchestrationV2TurnItem): OrchestrationV2TurnItem {
  const copy = copies.get(item) ?? { ...item, runId: null };
  copies.set(item, copy);
  return copy;
}

/**
 * The lines of a chat that are asked for. Only a message of the person keeps the turn it belongs
 * to, so the chat cannot fold the others away with a finished turn.
 */
export function shownItems(
  items: readonly OrchestrationV2ProjectedTurnItem[],
  show: ChatShow,
): OrchestrationV2ProjectedTurnItem[] {
  const wrong = new Set(problemsOf(items).map(({ from }) => from));
  return items
    .filter((one) => {
      if (show === "everything") return true;
      return show === "problems" ? wrong.has(one) : said.includes(one.item.type);
    })
    .map((one) =>
      one.item.type === "user_message" ? one : { ...one, item: withoutTurn(one.item) },
    );
}
