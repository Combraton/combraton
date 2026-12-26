import { ThreadId, TurnItemId } from "@combraton-base/contracts";
import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import { describe, expect, it, vi } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { nameOf } from "./chatSearch";
import { createLineReader } from "./lineReader";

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

type Line = OrchestrationV2ProjectedTurnItem;
type Reader = ReturnType<typeof createLineReader>;

const printed = (line: Line, output: string): Line["item"] =>
  line.item.type === "command_execution" ? { ...line.item, output } : line.item;

const texts = (reader: Reader) => [...reader.now().read.values()].map(({ text }) => text);

const untilRead = (reader: Reader, lines: number) =>
  vi.waitFor(() => expect(reader.now().read.size + reader.now().failed.size).toBe(lines));

describe("reading the lines that the server holds back", () => {
  it("reads each line once, and says which ones could not be read", async () => {
    const asked: string[] = [];
    const reader = createLineReader(async (line) => {
      asked.push(line.sourceItemId);
      if (line.sourceItemId === "gone") return null;
      if (line.sourceItemId === "broken") throw new Error("No answer.");
      return printed(line, `\u001b[31mred\u001b[0m ${line.sourceItemId}`);
    });
    const lines = ["a", "gone", "broken"].map((id) => command(id));
    reader.ask(lines, "red");
    await untilRead(reader, 3);
    reader.ask([...lines], "red");
    await untilRead(reader, 3);
    expect(asked).toEqual(["a", "gone", "broken"]);
    expect(texts(reader)).toEqual(["npm test\nred a"]);
    expect([...reader.now().failed]).toEqual(lines.slice(1).map(nameOf));
  });

  it("tries what could not be read again with the next search, and only that", async () => {
    let isThere = false;
    const asked: string[] = [];
    const reader = createLineReader(async (line) => {
      asked.push(line.sourceItemId);
      return isThere || line.sourceItemId === "a" ? printed(line, "needle") : null;
    });
    const lines = ["a", "b", "c"].map((id) => command(id));
    reader.ask(lines, "need");
    await untilRead(reader, 3);
    expect(reader.now().failed.size).toBe(2);
    isThere = true;
    reader.ask(lines, "needle");
    await vi.waitFor(() => expect(reader.now().read.size).toBe(3));
    expect(reader.now().failed.size).toBe(0);
    expect(asked).toEqual(["a", "b", "c", "b", "c"]);
  });

  it("reads a line that still grows when it has ended", async () => {
    const reader = createLineReader(async (line) => printed(line, "end"));
    reader.ask([command("a", "running")], "end");
    expect(reader.now().read.size).toBe(0);
    reader.ask([command("a")], "end");
    await untilRead(reader, 1);
    expect(texts(reader)).toEqual(["npm test\nend"]);
  });

  it("goes on with what is left after it was stopped", async () => {
    const reader = createLineReader(async (line) => line.item);
    const lines = Array.from({ length: 20 }, (_, index) => command(`${index}`));
    reader.ask(lines, "a");
    reader.stop();
    // The lines that were on their way when it stopped are not lost.
    await untilRead(reader, 8);
    reader.ask(lines, "a");
    await untilRead(reader, 20);
  });
});
