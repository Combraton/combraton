// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
// What the Plan says of the proposals that changed the drawing, between everything else that happened to it.
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { decided } from "../../examples/proposals.ts";
import type { DecidedProposal } from "../mending/use-decided.ts";
import { planEvents } from "./history.ts";

const { work: ran, proposals } = decided.find((one) => one.work.workId === "ask-applied")!;
const applied: DecidedProposal = { ...proposals[0]!, state: "applied" };
const dismissed: DecidedProposal = { ...proposals[1]!, state: "dismissed" };
const at = applied.decidedAt!;
const later = (minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();

// The sentence that the server keeps for the last change names the most important one first.
const work: WorkView = {
  ...ran,
  changedByHand: false,
  lastChange: `${applied!.changes[0]!.replace(/\.$/, "")}, and 2 more changes.`,
};
const events = (change: Partial<DecidedProposal> = {}, of: Partial<WorkView> = {}) =>
  planEvents({ ...work, ...of }, [{ ...applied!, ...change }, dismissed!]);
const whats = (...args: Parameters<typeof events>) => events(...args).map(({ what }) => what);

const youApplied = "You asked in the chat, Claude Code proposed, you applied";

describe("an applied proposal in the Plan", () => {
  it("says who asked with which words, and each step that is another one", () => {
    expect(events()[0]).toEqual({
      at,
      what: youApplied,
      more: [
        "You wrote: “Add a test for two sends, and skip the review.”",
        "New: Write a test for two sends",
        "Changed: Notification tests",
        "Removed: Review the change",
      ],
      details: { title: "What it changed", lines: applied!.changes },
    });
  });

  it("stands above the start of its run, and is not told a second time as a change", () => {
    expect(whats()).toEqual([youApplied, "The run began", "Claude Code drew it"]);
    expect(whats({}, { changedByHand: true })).toEqual([
      youApplied,
      "The run began",
      "Changed by hand",
      "Claude Code drew it",
    ]);
  });

  it("stands below a change that came after it", () => {
    const lastChange = "Codex now also reviews the change.";
    expect(whats({ runId: null }, { lastChange, runs: [], drawnBy: null }).slice(0, 2)).toEqual([
      "Changed",
      youApplied,
    ]);
  });

  it("says that nobody asked, where the words are not known", () => {
    const [event] = events({ asked: null });
    expect(event?.what).toBe("Claude Code proposed in the chat, you applied");
    expect(event?.more[0]).toBe("New: Write a test for two sends");
  });

  it("has only its sentences where an older app applied it", () => {
    const { steps: _steps, ...old } = applied!;
    const [event] = planEvents(work, [old]);
    expect(event?.more).toEqual(["You wrote: “Add a test for two sends, and skip the review.”"]);
    expect(event?.details?.lines).toEqual(applied!.changes);
  });
});

describe("the others", () => {
  it("say when one was taken back, which is no change by hand", () => {
    const back = { state: "takenBack", decidedAt: later(5) } as const;
    const now = { lastChange: "The review is back.", changedByHand: true };
    expect(whats(back, now)).toEqual([
      "You took back what Claude Code had proposed",
      "The run began",
      "Claude Code drew it",
    ]);
  });

  it("say that nobody knows, and never that it was applied", () => {
    const [event] = events({ state: "unknown", decidedAt: null });
    expect(event?.what).toBe("Nobody knows whether what Claude Code proposed was done");
    expect(event?.details?.title).toBe("What it may have changed");
  });

  it("are left out when they changed nothing", () => {
    expect(planEvents(work, [dismissed!])).toEqual(planEvents(work));
  });
});
