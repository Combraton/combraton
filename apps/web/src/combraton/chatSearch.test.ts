import { RunId, ThreadId, TurnItemId } from "@combraton-base/contracts";
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { heldOutputs, linesWith } from "./chatSearch";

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
  input: "npm test -- notify",
  ...more,
});

const said = (id: string, text: string): Kind<"assistant_message"> => ({
  ...base,
  id: TurnItemId.make(id),
  type: "assistant_message",
  messageId: `message ${id}` as Kind<"assistant_message">["messageId"],
  text,
  streaming: false,
});

const edited: Kind<"file_change"> = {
  ...base,
  id: TurnItemId.make("edited"),
  type: "file_change",
  fileName: "src/parcels/expiry.ts",
};

const chat = [
  said("plan", "I will add a Queue."),
  command("passes", { exitCode: 0, output: "38 passed" }),
  command("breaks", { exitCode: 1, output: "expected 1 text message, got 2" }),
  edited,
  command("held", { exitCode: 0, outputOmitted: true }),
].map(line);

const none = new Map<string, string>();
const ids = (found: readonly OrchestrationV2ProjectedTurnItem[]) =>
  found.map(({ sourceItemId }) => String(sourceItemId));

describe("the search of a chat", () => {
  it("finds what was said, commands, what they printed and file names, in any case", () => {
    expect(ids(linesWith(chat, "queue", none))).toEqual(["plan"]);
    expect(ids(linesWith(chat, "TEST -- notify", none))).toEqual(["passes", "breaks", "held"]);
    expect(ids(linesWith(chat, "got 2", none))).toEqual(["breaks"]);
    expect(ids(linesWith(chat, "parcels/expiry", none))).toEqual(["edited"]);
    expect(linesWith(chat, "postgres", none)).toEqual([]);
  });

  it("finds words of an output that was fetched because the server held it back", () => {
    expect(heldOutputs(chat).map(({ sourceItemId }) => String(sourceItemId))).toEqual(["held"]);
    expect(linesWith(chat, "one skipped", none)).toEqual([]);
    expect(ids(linesWith(chat, "one skipped", new Map([["held", "One skipped"]])))).toEqual([
      "held",
    ]);
  });

  it("finds words between which an output changes its colour", () => {
    const colours = line(command("red", { output: "\u001b[31mexpected\u001b[0m one" }), 0);
    expect(ids(linesWith([colours], "expected one", none))).toEqual(["red"]);
  });

  it("puts the text of a line together once, so that each letter is quick in a long chat", () => {
    let read = 0;
    const watched = {
      ...said("long", ""),
      get text() {
        read += 1;
        return "The queue keeps one row per parcel.";
      },
    };
    const long = Array.from({ length: 2000 }, (_, index) => line(watched, index));
    for (const query of ["q", "qu", "que"]) expect(linesWith(long, query, none)).toHaveLength(2000);
    expect(read).toBe(1);
  });
});
