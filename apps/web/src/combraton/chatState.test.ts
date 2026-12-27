import { describe, expect, it } from "@effect/vitest";

import { type ChatStateInput, chatState } from "./chatState";

type Runtime = NonNullable<ChatStateInput["runtime"]>;

const chat = (
  status: Runtime["status"] | null,
  connectionPhase: ChatStateInput["connectionPhase"] = "connected",
): ChatStateInput => ({
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingSubagentRequest: null,
  pendingGuestMessageCount: 0,
  // Only the status and the kind of error are read.
  runtime: status === null ? null : ({ status, lastErrorClass: null } as unknown as Runtime),
  blockedOnThreadWait: false,
  connectionPhase,
  remoteWorking: false,
  latestRun: null,
  latestUserMessageAt: null,
  visibleItemCount: 2,
});

describe("the state of a normal chat on its card", () => {
  it("is what the agent does", () => {
    expect(chatState(chat("running"))).toEqual({ state: "working", connectionLost: false });
    expect(chatState(chat("failed"))).toEqual({ state: "failed", connectionLost: false });
    expect(chatState(chat("interrupted")).state).toBe("stopped");
    expect(chatState(chat(null))).toEqual({ state: "done", connectionLost: false });
    expect(chatState({ ...chat("running"), hasPendingApprovals: true }).state).toBe("needsYou");
  });

  it("is not finished while nothing was ever asked", () => {
    const empty = { ...chat(null), visibleItemCount: 0 };
    expect(chatState(empty)).toEqual({ state: "waiting", connectionLost: false });
    expect(chatState({ ...empty, connectionPhase: "offline" }).state).toBe("waiting");
    // The first message is on its way, or its agent could not start.
    expect(chatState({ ...chat("preparing"), visibleItemCount: 0 }).state).toBe("working");
    expect(chatState({ ...chat("failed"), visibleItemCount: 0 }).state).toBe("failed");
  });

  it("is stopped when the first message has no answer and no agent works on it", () => {
    const at = "2026-12-24T10:00:00.000Z";
    const held = { ...chat(null), visibleItemCount: 0, latestUserMessageAt: at };
    expect(chatState(held).state).toBe("stopped");
    // The person took the first message back. Only that there was a run is read.
    const latestRun = { status: "rolled_back" } as unknown as ChatStateInput["latestRun"];
    const takenBack = { ...chat("rolled_back"), visibleItemCount: 0, latestRun };
    expect(chatState(takenBack).state).toBe("stopped");
  });

  it("is the last one we know when the connection is lost, and not a new one", () => {
    expect(chatState(chat("failed", "offline")).state).toBe("failed");
    expect(chatState(chat("completed", "reconnecting")).state).toBe("done");
    expect(chatState(chat("running", "offline"))).toEqual({
      state: "working",
      connectionLost: true,
    });
  });
});
