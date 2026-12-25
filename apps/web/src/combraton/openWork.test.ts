import { RunId } from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  deriveMessagesTimelineRows,
  type MessagesTimelineRow,
} from "../components/chat/MessagesTimeline.logic";
import { deriveTimelineEntriesFromVisibleTurnItems } from "../session-logic";
import { isKeptOpen, keepOpen, toggled } from "./openWork";
import { item, runs, says, searches, told } from "./runLog/fixtures/logExamples";

type Item = ReturnType<typeof item>;

const turn = RunId.make("turn");
const inTurn = (one: Item): Item => ({ ...one, item: { ...one.item, runId: turn } });
const finished = [
  told("chat", 0, "Build the queue.", "app"),
  item("chat", 5, { type: "file_change", fileName: "queue.ts", additions: 58, deletions: 0 }),
  runs("chat", 10, "npm test", 1),
  runs("chat", 20, "npm run lint"),
  ...[30, 33, 36].map((at) => searches("chat", at)),
  says("chat", 40, "The queue sends each message once."),
].map(inTurn);

const nameOf = (row: MessagesTimelineRow): string => {
  if (row.kind === "turn-fold") return row.expanded ? "open" : "folded";
  if (row.kind === "message") return row.message.text;
  if (row.kind === "work-toggle") return `${row.hiddenCount} together`;
  if (row.kind === "work-live") return `now ${row.entry.command ?? ""}`;
  return row.kind === "work" ? (row.groupedEntries[0]?.command ?? "an edit") : row.kind;
};

function namesOf(
  items: readonly Item[],
  {
    isStep = true,
    open = new Set(),
    isWorking = false,
  }: {
    readonly isStep?: boolean;
    readonly open?: ReadonlySet<RunId>;
    readonly isWorking?: boolean;
  } = {},
) {
  return deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntriesFromVisibleTurnItems({
      visibleTurnItems: [...items],
      optimisticMessages: [],
    }),
    expandedRunIds: open,
    workStandsOpen: isStep,
    isWorking,
    latestRun: isWorking
      ? { runId: turn, status: "running", startedAt: "2026-12-24T10:00:00.000Z", completedAt: null }
      : null,
    runningRunId: isWorking ? turn : null,
    turnDiffSummaries: [],
    supportsConversationRollback: false,
  })
    .map(nameOf)
    .filter((name) => name !== "assistant-meta");
}

const [brief, answer] = ["Build the queue.", "The queue sends each message once."];

describe("the finished work of a step", () => {
  it("stands open, each command on its own line and three small actions on one", () => {
    const work = ["an edit", "npm test", "npm run lint", "3 together"];
    expect(namesOf(finished)).toEqual([brief, "open", ...work, answer]);
  });

  it("can be folded and opened again", () => {
    const folded = toggled(new Set(), turn, true);
    expect(namesOf(finished, { open: folded })).toEqual([brief, "folded", answer]);
    expect(namesOf(finished, { open: toggled(folded, turn, true) })).toContain("npm test");
  });

  it("stays folded in a chat that belongs to no step", () => {
    expect(namesOf(finished, { isStep: false })).toEqual([brief, "folded", answer]);
    const opened = toggled(new Set(), turn, false);
    expect(namesOf(finished, { isStep: false, open: opened })).toContain("open");
    expect(toggled(opened, turn, false)).toEqual(new Set());
  });
});

describe("a step at its work", () => {
  const now = item("chat", 50, { type: "command_execution", input: "sleep 9", status: "running" });

  it("shows what is over line by line, and only the newest as what happens now", () => {
    const names = namesOf([...finished.slice(0, 4), inTurn(now)], { isWorking: true });
    expect(names).toEqual(
      expect.arrayContaining(["an edit", "npm test", "npm run lint", "now sleep 9"]),
    );
  });

  it("does not hide a command that failed while the agent thinks about it", () => {
    expect(namesOf(finished.slice(0, 3), { isWorking: true })).toContain("npm test");
  });
});

describe("what the person closed", () => {
  it("is kept apart from what nobody touched", () => {
    const kept = new Set<string>();
    expect(isKeptOpen(kept, "one")).toBe(null);
    keepOpen(kept, "one", false);
    expect(isKeptOpen(kept, "one")).toBe(false);
    keepOpen(kept, "one", true);
    expect(isKeptOpen(kept, "one")).toBe(true);
  });
});
