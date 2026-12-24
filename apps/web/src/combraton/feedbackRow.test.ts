import type { OrchestrationV2ProjectedTurnItem } from "@combraton-base/contracts";
import * as DateTime from "effect/DateTime";
import { assert, it } from "vite-plus/test";

import { deriveTimelineEntriesFromVisibleTurnItemsWithState } from "../session-logic";

const at = DateTime.makeUnsafe("2026-01-01T00:00:00.000Z");

/** A report to the T3 team that an agent asked for, as the conversation holds it. */
const report = (feedbackStatus: "pending" | "submitted") =>
  ({
    position: 0,
    visibility: "local",
    sourceThreadId: "thread-1",
    sourceItemId: "report-1",
    item: {
      id: "report-1",
      type: "feedback_request",
      feedbackStatus,
      runId: "run-1",
      nodeId: null,
      ordinal: 0,
      startedAt: at,
      updatedAt: at,
    },
  }) as unknown as OrchestrationV2ProjectedTurnItem;

const entriesAfter = (
  item: OrchestrationV2ProjectedTurnItem,
  previous: Parameters<typeof deriveTimelineEntriesFromVisibleTurnItemsWithState>[1] = null,
) =>
  deriveTimelineEntriesFromVisibleTurnItemsWithState(
    { visibleTurnItems: [item], optimisticMessages: [] },
    previous,
  );

it("has no row for a feedback report that still waits, and one once it was sent", () => {
  const waiting = entriesAfter(report("pending"));
  assert.deepStrictEqual(waiting.entries, []);
  // The same report sent later, built on top of the earlier conversation.
  assert.deepStrictEqual(
    entriesAfter(report("submitted"), waiting).entries.map((entry) => entry.id),
    ["report-1"],
  );
});
