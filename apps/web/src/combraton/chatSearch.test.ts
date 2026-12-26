import { RunId, ThreadId, TurnItemId } from "@combraton-base/contracts";
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { linesWith, nameOf, notSearched, type ReadLines, searchedIn } from "./chatSearch";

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

const none: ReadLines = new Map();
const nothing = { read: none, failed: new Set<string>() };
const all = { waiting: 0, missed: 0, running: false, edits: false, cut: false, outputs: 0 };
const ids = (found: readonly OrchestrationV2ProjectedTurnItem[]) =>
  found.map(({ sourceItemId }) => String(sourceItemId));
const readAs = (one: OrchestrationV2ProjectedTurnItem, item: OrchestrationV2TurnItem) =>
  new Map([[nameOf(one), searchedIn(item)]]);

const thought: Kind<"reasoning"> = {
  ...base,
  id: TurnItemId.make("thought"),
  type: "reasoning",
  text: "First I look around…",
  streaming: false,
};
const tool: Kind<"dynamic_tool"> = {
  ...base,
  id: TurnItemId.make("tool"),
  type: "dynamic_tool",
  toolName: "Read",
  input: { path: "a.ts" },
};

describe("the search of a chat", () => {
  it("finds what was said, commands, what they printed and file names, in any case", () => {
    expect(ids(linesWith(chat, "queue", none))).toEqual(["plan"]);
    expect(ids(linesWith(chat, "TEST -- notify", none))).toEqual(["passes", "breaks", "held"]);
    expect(ids(linesWith(chat, "got 2", none))).toEqual(["breaks"]);
    expect(ids(linesWith(chat, "parcels/expiry", none))).toEqual(["edited"]);
    expect(linesWith(chat, "postgres", none)).toEqual([]);
  });

  it.each([
    [command("a", { outputOmitted: true }), command("a", { output: "a needle" })],
    [
      { ...thought, textOmitted: true },
      { ...thought, text: "First I look around for the needle." },
    ],
    [
      { ...tool, outputOmitted: true },
      { ...tool, output: { content: [{ type: "text", text: "a needle" }] } },
    ],
  ] satisfies readonly (readonly [OrchestrationV2TurnItem, OrchestrationV2TurnItem])[])(
    "finds words that the server held back, after they were read (%#)",
    (held, whole) => {
      const one = line(held, 0);
      expect(linesWith([one], "needle", none)).toEqual([]);
      expect(notSearched([one], nothing)).toEqual({ ...all, waiting: 1 });
      const failed = new Set([nameOf(one)]);
      expect(notSearched([one], { read: none, failed })).toEqual({ ...all, missed: 1 });
      const read = readAs(one, whole);
      expect(linesWith([one], "needle", read)).toEqual([one]);
      expect(notSearched([one], { read, failed: new Set() })).toEqual(all);
    },
  );

  it("says that it did not look at what still runs, at the text of edits and at what is cut", () => {
    const runs = line(command("runs", { status: "running", outputOmitted: true }), 0);
    expect(notSearched([runs], nothing)).toEqual({ ...all, running: true });
    expect(notSearched([line(edited, 0)], nothing)).toEqual({ ...all, edits: true });
    const long = line(command("long", { outputOmitted: true }), 0);
    const output = "a\n… output truncated for transport";
    const read = readAs(long, command("long", { output }));
    expect(notSearched([long], { read, failed: new Set() })).toEqual({ ...all, cut: true });
    expect(notSearched([line(said("a", "Done."), 0)], nothing)).toEqual(all);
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
