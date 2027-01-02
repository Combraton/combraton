// What our pages get of the chat about a workflow, made from what the app knows of it now.
import type { EnvironmentThreadStatus } from "@combraton-base/client-runtime/state/threads";
import { resolveActiveThreadRun } from "@combraton-base/client-runtime/state/thread-workflows";
import type { ServerProvider } from "@combraton-base/contracts";
import { worksWithOf } from "@combraton-base/shared/stepModel";
import type { AskChat } from "@combraton/web";
import * as DateTime from "effect/DateTime";

import { agentIn } from "./agents";
import { askLinesOf, type ChatRecord, looksIn } from "./askLines";

/** What the app knows of such a chat, and what can be done with it. */
export interface KnownChat extends Pick<AskChat, "earlier" | "stop"> {
  readonly chatId: string;
  readonly status: EnvironmentThreadStatus;
  /** Whether the app could not read the chat the last time. */
  readonly hasFailed: boolean;
  /** `null` until the app has read it. */
  readonly record: ChatRecord | null;
  readonly providers: readonly ServerProvider[];
}

function answererOf(
  providers: readonly ServerProvider[],
  selection: Parameters<typeof worksWithOf>[1],
): AskChat["by"] {
  const agent = agentIn(providers, selection.instanceId);
  const provider = providers.find(({ instanceId }) => instanceId === selection.instanceId);
  if (agent === null || provider === undefined) return null;
  const { model, effort } = worksWithOf(provider, selection);
  return { agent, model: model ?? null, effort: effort ?? null };
}

const noAnswer = { answersSince: null, looksAt: [] };

// While its last work is only being put away, the agent has said all.
function answerNow(record: ChatRecord): Pick<AskChat, "answersSince" | "looksAt"> {
  const run = resolveActiveThreadRun(record);
  if (run === null || run.status === "waiting") return noAnswer;
  const answersSince = DateTime.formatIso(run.startedAt ?? run.requestedAt);
  return { answersSince, looksAt: looksIn(record, run.id) };
}

/** The chat as our pages draw it, or `null` when it was deleted. */
export function askChatOf(chat: KnownChat): AskChat | null {
  const { chatId, status, record, providers, earlier, stop } = chat;
  if (status === "deleted") return null;
  const hasFailed = chat.hasFailed && status !== "live";
  if (record === null) {
    const nothing = { lines: [], earlier: null, by: null, ...noAnswer };
    return { isLoaded: false, isUpToDate: false, hasFailed, ...nothing, stop };
  }
  return {
    isLoaded: true,
    // After a lost connection it is "live" only when the server has sent all that came meanwhile.
    isUpToDate: status === "live",
    hasFailed,
    lines: askLinesOf(record, chatId, (id) => agentIn(providers, id)),
    earlier,
    by: answererOf(providers, record.thread.modelSelection),
    ...answerNow(record),
    stop,
  };
}
