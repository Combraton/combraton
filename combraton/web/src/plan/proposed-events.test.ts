// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
// What the Plan says of the proposals that changed the drawing, between everything else that happened to it.
import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { decided } from "../../examples/proposals.ts";
import type { DecidedProposal } from "../mending/use-decided.ts";
import { planEvents } from "./history.ts";

const listOf = (name: string) =>
  decided.find(({ work }) => work.workId === name)!.proposals as readonly DecidedProposal[];

const { work: ran } = decided.find((one) => one.work.workId === "ask-applied")!;
const [applied, dismissed] = listOf("ask-applied") as [DecidedProposal, DecidedProposal];
const [partBack] = listOf("ask-part-back") as [DecidedProposal];
const at = applied.decidedAt!;
const later = (minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();
const { proposalId } = applied;

const byProposal = "“Review the change” is gone, and 2 more changes.";
const sentence = "Codex now also reviews the change.";
const work: WorkView = {
  ...ran,
  changedByHand: false,
  lastChange: byProposal,
  lastChanged: { at, proposalId },
};
const events = (change: Partial<DecidedProposal> = {}, of: Partial<WorkView> = {}) =>
  planEvents({ ...work, ...of }, [{ ...applied, ...change }, dismissed]);
const whats = (...args: Parameters<typeof events>) => events(...args).map(({ what }) => what);

const youApplied = "You asked in the chat, Claude Code proposed, you applied";
const tookBack = "You took back what Claude Code had proposed";
const [begun, drew] = ["The run began", "Claude Code drew it"];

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
      details: { title: "What it changed", lines: applied.changes },
    });
  });

  it("stands above the start of its run, and is not told a second time as a change", () => {
    expect(whats()).toEqual([youApplied, begun, drew]);
  });

  it("stands below an edit by hand after it, also one that writes the same step anew", () => {
    // The sentence can be word for word that of the proposal.
    for (const lastChange of [sentence, byProposal]) {
      const edit = { changedByHand: true, changedByHandAt: later(3), lastChange };
      expect(events({}, { ...edit, lastChanged: { at: later(3) } }).slice(0, 2)).toMatchObject([
        { at: later(3), what: "Changed by hand", more: [lastChange] },
        { at, what: youApplied },
      ]);
    }
  });

  it("stands below another goal that the person gave the copy after it", () => {
    const goal = { lastChange: "You changed the goal.", lastChanged: { at: later(3) } };
    expect(events({}, goal).slice(0, 2)).toMatchObject([
      { at: later(3), what: "You changed the goal", more: [] },
      { at, what: youApplied },
    ]);
  });

  it("stands below an edit of which there is no sentence, such as another name", () => {
    const edit = { changedByHand: true, changedByHandAt: later(3) };
    expect(events({}, edit).slice(0, 2)).toMatchObject([
      { at: later(3), what: "Changed by hand", more: [] },
      { at, what: youApplied },
    ]);
  });

  it("stands above an edit by hand before it, also when it only gave a step another name", () => {
    const before = later(-1);
    const edit = { changedByHand: true, changedByHandAt: before, lastChange: sentence };
    expect(events({}, { ...edit, lastChanged: { at: before } }).slice(0, 2)).toMatchObject([
      { at, what: youApplied },
      { at: before, what: "Changed by hand", more: [sentence] },
    ]);
  });

  it("says that nobody asked, where the words are not known", () => {
    const [event] = events({ asked: null });
    expect(event?.what).toBe("Claude Code proposed in the chat, you applied");
    expect(event?.more[0]).toBe("New: Write a test for two sends");
  });
});

describe("a proposal that was taken back", () => {
  const { asMade: _asMade, ...was } = applied;
  const takenBack = { at: later(5), changes: ["The review is back."], steps: [], left: [] };
  const back = { ...was, state: "takenBack", takenBack } as const;
  const of = { changedByHand: true, lastChanged: { at: later(5), proposalId } };

  it("has a line of its own, and the one of the Apply stays word for word", () => {
    const [own, apply, ...rest] = planEvents({ ...work, ...of }, [back]);
    expect(own).toEqual({
      at: later(5),
      what: tookBack,
      more: [],
      details: { title: "What that changed", lines: ["The review is back."] },
    });
    expect(apply).toEqual(events()[0]);
    expect(rest.map(({ what }) => what)).toEqual([begun, drew]);
  });

  it("stands below an edit by hand that came after it", () => {
    const edit = { ...of, lastChange: sentence, changedByHandAt: later(6) };
    const now = { ...work, ...edit, lastChanged: { at: later(6) } };
    expect(planEvents(now, [back]).map(({ what }) => what)).toEqual([
      "Changed by hand",
      tookBack,
      youApplied,
      begun,
      drew,
    ]);
  });

  it("says that it was only a part, and why the rest stayed", () => {
    const [own, apply] = planEvents({ ...work, ...of }, [partBack]);
    expect(own).toMatchObject({
      what: "You took back a part of what Claude Code had proposed",
      more: [
        "“Write a test for two sends” has begun already, so it stays as it is.",
        "New: Review the change",
        "Changed: Notification tests",
      ],
    });
    expect(apply?.what).toBe(youApplied);
  });
});

describe("a proposal of which nobody knows something", () => {
  it("is never called applied when that is what nobody knows", () => {
    const [event] = events({ state: "unknown", decidedAt: null });
    expect(event?.what).toBe("Nobody knows whether what Claude Code proposed was done");
    expect(event?.details?.title).toBe("What it may have changed");
  });

  it("keeps the line of the Apply when it is the taking back that nobody knows", () => {
    const [own, apply] = events({ state: "unknown" });
    expect(own).toMatchObject({
      at: null,
      what: "Nobody knows whether what Claude Code had proposed was taken back",
    });
    expect(apply).toMatchObject({ at, what: youApplied });
  });

  it("stands there too when the person discarded it then, and else a discarded one does not", () => {
    const [event] = planEvents(work, [{ ...dismissed, mayBeDone: true }]);
    expect(event?.what).toBe(
      "You discarded what Claude Code proposed, and nobody knows whether it was done before",
    );
    expect(event?.details?.title).toBe("What it may have changed");
    expect(planEvents(work, [dismissed])).toEqual(planEvents(work));
  });
});

describe("what an older app saved", () => {
  const { lastChanged: _lastChanged, ...old } = work;
  const { steps: _steps, asMade: _asMade, ...bare } = applied;

  it("says of an applied proposal only its sentences", () => {
    const [event, ...rest] = planEvents(old, [bare]);
    expect(event).toMatchObject({
      what: youApplied,
      more: ["You wrote: “Add a test for two sends, and skip the review.”"],
      details: { lines: applied.changes },
    });
    // The last sentence can be the one of the proposal, or of a change before or after it.
    expect(rest.map(({ what }) => what)).toEqual([begun, drew]);
  });

  it("does not say how much of one was taken back, nor that this was an edit", () => {
    const one = { ...bare, state: "takenBack", decidedAt: later(5) } as const;
    expect(planEvents({ ...old, changedByHand: true }, [one]).slice(0, 2)).toMatchObject([
      {
        at: later(5),
        what: "You applied what Claude Code proposed, and took it back later, or a part of it",
      },
      { what: begun },
    ]);
  });

  it("knows that something was changed by hand, and not when", () => {
    const events = planEvents({ ...old, changedByHand: true }, [bare]);
    expect(events.at(-2)).toEqual({ at: null, what: "Changed by hand", more: [] });
  });
});
