import { ThreadId, TurnItemId } from "@combraton-base/contracts";
import { describe, expect, it } from "@effect/vitest";

import { heldBackIn, historyControlsOf, isWhole } from "./chatHistory";
import { runs } from "./runLog/fixtures/logExamples";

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
    expect(isWhole(all, [])).toBe(true);
    expect(isWhole(newestPage, [])).toBe(false);
    expect(isWhole({ ...all, gaps: [gap] }, [])).toBe(false);
    expect(isWhole({ ...all, error: "No connection" }, [])).toBe(false);
  });

  it("is not all of it while the server holds back what a long turn did", () => {
    const first = runs("chat", 5, "git status");
    const deferredWork = { cursor: "c", itemCount: 198, lastOrdinal: 200 };
    const items = [{ ...first, item: { ...first.item, deferredWork } }, runs("chat", 201, "ls")];
    expect(isWhole(all, items)).toBe(false);
    // The first of the 198 is there, and stands for the others.
    expect(heldBackIn(items)).toEqual([{ workAnchorId: first.sourceItemId, count: 197 }]);
    // They are offered at their own place, and not as an older part of the chat.
    expect(historyControlsOf(all, threadId, () => undefined)).toBeUndefined();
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
