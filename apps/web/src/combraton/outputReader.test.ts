import { ThreadId, TurnItemId } from "@combraton-base/contracts";
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { describe, expect, it, vi } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { createOutputReader } from "./outputReader";

const at = DateTime.makeUnsafe("2026-12-24T10:00:00.000Z");
const threadId = ThreadId.make("chat");

const command = (
  id: string,
  status: "completed" | "running" = "completed",
): OrchestrationV2ProjectedTurnItem => ({
  position: 0,
  visibility: "local",
  sourceThreadId: threadId,
  sourceItemId: TurnItemId.make(id),
  item: {
    id: TurnItemId.make(id),
    threadId,
    runId: null,
    nodeId: null,
    providerThreadId: null,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal: 0,
    status,
    title: null,
    startedAt: at,
    completedAt: null,
    updatedAt: at,
    type: "command_execution",
    input: "npm test",
    outputOmitted: true,
  },
});

const done = (reader: ReturnType<typeof createOutputReader>) =>
  new Promise<void>((resolve) => {
    const look = () => (reader.now().waiting === 0 ? resolve() : undefined);
    reader.subscribe(look);
  });

describe("reading what commands printed", () => {
  it("reads each output once, and says how many could not be read", async () => {
    const read: string[] = [];
    const reader = createOutputReader(async ({ sourceItemId }) => {
      read.push(sourceItemId);
      if (sourceItemId === "gone") return null;
      if (sourceItemId === "broken") throw new Error("No answer.");
      return `\u001b[31mred\u001b[0m ${sourceItemId}`;
    });
    const lines = ["a", "gone", "broken"].map((id) => command(id));
    reader.ask(lines);
    expect(reader.now().waiting).toBe(3);
    await done(reader);
    reader.ask([...lines]);
    expect(read).toEqual(["a", "gone", "broken"]);
    expect(reader.now()).toEqual({ outputs: new Map([["a", "red a"]]), waiting: 0, missed: 2 });
  });

  it("leaves a command that still runs for later", async () => {
    const reader = createOutputReader(async () => "end");
    reader.ask([command("a", "running")]);
    expect(reader.now().waiting).toBe(0);
    reader.ask([command("a")]);
    await done(reader);
    expect(reader.now().outputs.get("a")).toBe("end");
  });

  it("goes on with what is left after it was stopped", async () => {
    const reader = createOutputReader(async ({ sourceItemId }) => sourceItemId);
    const lines = Array.from({ length: 20 }, (_, index) => command(`${index}`));
    reader.ask(lines);
    reader.stop();
    // The lines that were on their way when it stopped are not lost.
    await vi.waitFor(() => expect(reader.now().outputs.size).toBe(8));
    reader.ask(lines);
    await done(reader);
    expect(reader.now().outputs.size).toBe(20);
  });
});
