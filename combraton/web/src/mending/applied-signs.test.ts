// oxlint-disable effecttsgo/global-date -- Plain dates with no Effect runtime.
// "Added 10:39" on the cards: only what a press really did, on the drawing where it did it.
import { describe, expect, it } from "vite-plus/test";

import { decided } from "../../examples/proposals.ts";
import { timeOf } from "../ask/time.ts";
import { appliedSigns } from "./applied-signs.ts";
import { countWords } from "./change-sign.tsx";
import type { DecidedProposal } from "./use-decided.ts";

const { work, proposals } = decided.find((one) => one.work.workId === "ask-applied")!;
const [run] = work.runs;
const applied: DecidedProposal = { ...proposals[0]!, state: "applied" };
const now = Date.parse(applied.decidedAt!);
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();

const signs = (change: Partial<DecidedProposal> = {}, of: typeof run | null = run) =>
  [...appliedSigns([{ ...applied, ...change }], of ?? null, now)].map(([id, sign]) => [
    id,
    sign.look,
    sign.says,
  ]);
const both = [
  ["twice", "done", `Added ${timeOf(applied!.decidedAt!, now)}`],
  ["tests", "done", `Changed ${timeOf(applied!.decidedAt!, now)}`],
];

describe("the signs of what was applied", () => {
  it("are on the cards of the steps that are new or others", () => {
    expect(signs()).toEqual(both);
  });

  it("go when the step has begun", () => {
    const steps = run!.steps.map((step) =>
      step.stepId === "twice" ? { ...step, startedAt: at(1) } : step,
    );
    expect(signs({}, { ...run!, steps })).toEqual(both.slice(1));
  });

  it("go when the step is not as the proposal made it any more, after an Undo or an edit", () => {
    expect(signs({ asMade: ["tests"] })).toEqual(both.slice(1));
    expect(signs({ asMade: [] })).toEqual([]);
    // The older one stands again where the newer one was undone.
    const newer = { ...applied, proposalId: "newer", decidedAt: at(5), asMade: [] };
    expect(appliedSigns([newer, applied], run!, now).get("twice")?.says).toBe(both[0]?.[2]);
  });

  it("have only the day once it is another one, because a card has little room", () => {
    const next = Date.parse("2027-01-02T12:00:00.000Z");
    const decidedAt = "2026-12-24T12:00:00.000Z";
    const found = appliedSigns([{ ...applied, decidedAt }], run!, next);
    expect([...found.values()].map(({ says }) => says)).toEqual(["Added 24 Dec", "Changed 24 Dec"]);
  });

  it("are not there for what was taken back, or may not have been done", () => {
    for (const state of ["takenBack", "unknown", "dismissed", "replaced"] as const) {
      expect(signs({ state }), state).toEqual([]);
    }
  });

  it("are not guessed for a proposal of an older app", () => {
    const { steps: _steps, asMade: _asMade, ...old } = applied!;
    expect([...appliedSigns([old], run!, now)]).toEqual([]);
  });

  it("stand only on the drawing that was changed", () => {
    expect(signs({ runId: "another run" })).toEqual([]);
    expect(signs({}, null)).toEqual([]);
    expect(signs({ runId: null }, null)).toEqual(both);
    // After the end of a run the press changed the drawing of the next one.
    expect(signs({}, { ...run!, endedAt: at(-1) })).toEqual([]);
    expect(signs({}, { ...run!, endedAt: at(1) })).toEqual(both);
  });

  it("have the time of the newer one, where two changed the same step", () => {
    const newer: DecidedProposal = {
      ...applied!,
      proposalId: "newer",
      decidedAt: at(5),
      steps: [{ stepId: "twice", what: "changed", name: "Write a test" }],
    };
    const found = appliedSigns([newer, applied!], run!, now);
    expect(found.get("twice")?.says).toBe(`Changed ${timeOf(at(5), now)}`);
    expect(found.get("tests")?.says).toBe(both[1]?.[2]);
  });
});

describe("how many steps are others", () => {
  it("is counted by what happened to them, and is nothing for none", () => {
    expect(countWords(applied!.steps!.map(({ what }) => what))).toBe("1 new, 1 changed, 1 removed");
    expect(countWords(["added", "removed", "added"])).toBe("2 new, 1 removed");
    expect(countWords([])).toBeNull();
  });
});
