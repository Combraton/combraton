import type { ThreadListStatusInput } from "@combraton-base/client-runtime/state/thread-status";
import { describe, expect, it } from "@effect/vitest";

import { chatState } from "./chatState";

type Runtime = NonNullable<ThreadListStatusInput["runtime"]>;

const chat = (
  status: Runtime["status"] | null,
  connectionPhase: ThreadListStatusInput["connectionPhase"] = "connected",
): ThreadListStatusInput => ({
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pendingSubagentRequest: null,
  pendingGuestMessageCount: 0,
  // Only the status and the kind of error are read.
  runtime: status === null ? null : ({ status, lastErrorClass: null } as unknown as Runtime),
  blockedOnThreadWait: false,
  connectionPhase,
  remoteWorking: false,
});

describe("the state of a normal chat on its card", () => {
  it("is what the agent does", () => {
    expect(chatState(chat("running"))).toEqual({ state: "working", connectionLost: false });
    expect(chatState(chat("failed"))).toEqual({ state: "failed", connectionLost: false });
    expect(chatState(chat("interrupted")).state).toBe("stopped");
    expect(chatState(chat(null))).toEqual({ state: "done", connectionLost: false });
    expect(chatState({ ...chat("running"), hasPendingApprovals: true }).state).toBe("needsYou");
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
