import { EnvironmentId } from "@combraton-base/contracts";
import type { WorkState } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import type { PlacedRow } from "./sidebarRows";
import { countReporter, type Servers, unsavedReporter, workCounts } from "./waitingNoticesCounts";

const here = EnvironmentId.make("here");
const far = EnvironmentId.make("far");
const gone = EnvironmentId.make("gone");
// This computer's server and one on another computer answer; a third has no connection.
const servers: Servers = { own: here, connected: new Set([here, far]) };

const placed = (
  state: WorkState,
  requests = 0,
  archived = false,
  environmentId = here,
): PlacedRow => ({
  environmentId,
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
    startedFromChat: null,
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
    setUnsaved: (places: readonly string[]) => {
      told.push(places);
      return Promise.resolve();
    },
  };
}

describe("what the desktop app is told", () => {
  it("counts the work at work and what waits, without archived work", () => {
    const rows = [
      placed("running"),
      placed("needsYou", 2),
      placed("paused"),
      placed("done"),
      placed("draft"),
      placed("drawing"),
      placed("needsYou", 5, true),
    ];

    expect(workCounts(rows, servers)).toEqual({ atWork: 2, waiting: 2 });
  });

  // A quit here neither stops nor continues the work of another computer.
  it("counts as at work only what runs on this computer", () => {
    const rows = [placed("running", 0, false, far), placed("running", 0, false, gone)];

    expect(workCounts(rows, servers).atWork).toBe(0);
    expect(workCounts([placed("running")], { ...servers, own: null }).atWork).toBe(0);
  });

  // Nobody can answer what a server without a connection asked last.
  it("counts what waits only on servers with a connection", () => {
    const rows = [placed("needsYou", 2, false, far), placed("needsYou", 3, false, gone)];

    expect(workCounts(rows, servers).waiting).toBe(2);
  });

  it("is told only when a count changes", () => {
    const desktop = app();
    const report = countReporter(desktop);

    report({ atWork: 1, waiting: 0 });
    report({ atWork: 1, waiting: 0 });
    report({ atWork: 1, waiting: 1 });
    report({ atWork: 0, waiting: 0 });

    expect(desktop.told).toEqual([
      { atWork: 1, waiting: 0 },
      { atWork: 1, waiting: 1 },
      { atWork: 0, waiting: 0 },
    ]);
  });

  it("is told where something is unsaved, in one short line each", () => {
    const desktop = app();
    const report = unsavedReporter(desktop);
    report(["Before a run in Fernpost", ""]);
    report(["Before a run in Fern\npost\u202e\u0007  2"]);
    report([`The drawing of ${"😀".repeat(200)}`]);
    report(Array.from({ length: 60 }, (_, index) => `Place ${index}`));

    expect(desktop.told.slice(0, 2)).toEqual([
      ["Before a run in Fernpost", ""],
      ["Before a run in Fern post 2"],
    ]);
    expect(desktop.told[2]).toEqual([`The drawing of ${"😀".repeat(84)}…`]);
    expect(desktop.told[3]).toHaveLength(50);
  });

  it("is nothing in a browser", () => {
    expect(() => unsavedReporter(undefined)(["Here"])).not.toThrow();
    expect(() => countReporter(undefined)({ atWork: 1, waiting: 0 })).not.toThrow();
  });
});
