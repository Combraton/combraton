import { RunId, ThreadId, TurnItemId } from "@combraton-base/contracts";
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { problemsOf, shownItems } from "./chatProblems";

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const base = {
  threadId: ThreadId.make("chat"),
  runId: RunId.make("run"),
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 0,
  status: "completed" as const,
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
};

type Kind<Type> = Extract<OrchestrationV2TurnItem, { type: Type }>;

const line = (item: OrchestrationV2TurnItem, position: number) =>
  ({
    position,
    visibility: "local",
    sourceThreadId: item.threadId,
    sourceItemId: item.id,
    item,
  }) satisfies OrchestrationV2ProjectedTurnItem;

const command = (id: string, more: Partial<Kind<"command_execution">>) => ({
  ...base,
  id: TurnItemId.make(id),
  type: "command_execution" as const,
  input: "npm test\n# again",
  ...more,
});

const notice = (id: string, level: "info" | "warning") => ({
  ...base,
  id: TurnItemId.make(id),
  type: "system_notice" as const,
  message: `A ${level}.`,
  level,
});

const limit: Kind<"error"> = {
  ...base,
  id: TurnItemId.make("limit"),
  type: "error",
  status: "failed",
  failure: {
    class: "usage_limit",
    message: "You have reached your limit.",
    code: null,
    retryable: null,
    resetAt: "2026-12-24T15:00:00.000Z",
  },
};

const request: Kind<"run_interrupt_result"> = {
  ...base,
  id: TurnItemId.make("stopped"),
  type: "run_interrupt_result",
  message: "Stopped by you.",
};

const chat = [
  command("fine", { exitCode: 0, output: "ok" }),
  command("broke", { exitCode: 1, output: "1 failed" }),
  notice("info", "info"),
  notice("warning", "warning"),
  limit,
  request,
].map(line);

describe("what went wrong in a chat", () => {
  it("is failed commands, warnings, errors and stops, in their order", () => {
    expect(problemsOf(chat).map(({ kind, subject }) => [kind, subject])).toEqual([
      ["command", "npm test"],
      ["told", "A warning."],
      ["told", "You have reached your limit."],
      ["told", "Stopped by you."],
    ]);
  });

  it("keeps how a command ended, what it printed and when a limit ends", () => {
    const [broke, , reached] = problemsOf(chat);
    expect([broke?.exitCode, broke?.output]).toEqual([1, "1 failed"]);
    expect(reached?.resetsAt).toBe("2026-12-24T15:00:00.000Z");
  });

  it("shows only those lines, outside of any turn that could be folded away", () => {
    const shown = shownItems(chat, "problems");
    expect(shown.map(({ sourceItemId }) => sourceItemId)).toEqual([
      "broke",
      "warning",
      "limit",
      "stopped",
    ]);
    expect(shown.every(({ item }) => item.runId === null)).toBe(true);
  });

  it("shows only what was said, the person's messages as they were", () => {
    const said = [
      {
        ...base,
        id: TurnItemId.make("answer"),
        type: "assistant_message" as const,
        messageId: "message-2" as Kind<"assistant_message">["messageId"],
        text: "Done.",
        streaming: false,
      },
      command("tool", { exitCode: 0 }),
    ].map(line);
    expect(shownItems(said, "messages").map(({ sourceItemId }) => sourceItemId)).toEqual([
      "answer",
    ]);
    expect(shownItems(said, "everything")).toHaveLength(said.length);
  });

  it("gives the same item each time, so that its text is put together only once", () => {
    const items = () => shownItems(chat, "everything").map(({ item }) => item);
    const first = items();
    expect(items().every((item, index) => item === first[index])).toBe(true);
  });
});
