import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkState } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import type { PlacedRow } from "./sidebarRows";
import { countReporter } from "./waitingNoticesCounts";

const placed = (state: WorkState, requests = 0, archived = false): PlacedRow => ({
  environmentId: EnvironmentId.make("here"),
  row: {
    workId: `${state}-${requests}-${String(archived)}`,
    projectId: "shop",
    title: "Build, then review",
    state,
    stepsDone: 0,
    steps: 2,
    requests,
    requestIds: Array.from({ length: requests }, (_, index) => `request-${index}`),
    pausedRunIds: [],
    now: "",
    updatedAt: "2026-12-24T10:00:00.000Z",
    archived,
    chats: [],
    heldChatIds: [],
  },
});

function app() {
  const told: unknown[] = [];
  return {
    told,
    setWorkCounts: (counts: unknown) => {
      told.push(counts);
      return Promise.resolve();
    },
  };
}

describe("what the desktop app is told", () => {
  it("counts the work at work and what waits, without archived work", () => {
    const desktop = app();

    countReporter(desktop)([
      placed("running"),
      placed("needsYou", 2),
      placed("paused"),
      placed("done"),
      placed("draft"),
      placed("drawing"),
      placed("needsYou", 5, true),
    ]);

    expect(desktop.told).toEqual([{ atWork: 2, waiting: 2 }]);
  });

  it("is told only when a count changes", () => {
    const desktop = app();
    const report = countReporter(desktop);

    report([placed("running")]);
    report([placed("running")]);
    report([placed("needsYou", 1)]);
    report([]);

    expect(desktop.told).toEqual([
      { atWork: 1, waiting: 0 },
      { atWork: 1, waiting: 1 },
      { atWork: 0, waiting: 0 },
    ]);
  });

  it("is nothing in a browser", () => {
    expect(() => countReporter(undefined)([placed("running")])).not.toThrow();
  });
});
