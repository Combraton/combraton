import { ThreadId, TurnItemId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";

import { historyControlsOf, isWhole } from "./chatHistory";

const threadId = ThreadId.make("thread-1");
const all = {
  historyCursor: null,
  hasMoreHistory: false,
  loading: false,
  error: null,
  expanded: false,
  latestLocalTurnOrdinal: null,
};
const newestPage = { ...all, historyCursor: "older", hasMoreHistory: true };
const gap = {
  cursor: "gap",
  seamItemId: TurnItemId.make("item-9"),
  ordinal: 9,
  afterOrdinal: 4,
};

describe("how much of a step's chat is there", () => {
  it("is all of it only when nothing is left to load", () => {
    expect(isWhole(all)).toBe(true);
    expect(isWhole(newestPage)).toBe(false);
    expect(isWhole({ ...all, gaps: [gap] })).toBe(false);
    expect(isWhole({ ...all, error: "No connection" })).toBe(false);
  });

  it("offers to load the rest, as the chat itself does", () => {
    const asked: unknown[] = [];
    const load = (input: unknown) => void asked.push(input);
    expect(historyControlsOf(all, threadId, load)).toBeUndefined();
    const controls = historyControlsOf(newestPage, threadId, load);
    expect(controls?.hasMoreHistory).toBe(true);
    controls?.onLoadEarlier();
    void controls?.onLoadGap?.(gap.seamItemId);
    expect(asked).toEqual([{ threadId }, { threadId, gapSeamItemId: gap.seamItemId }]);
  });
});
