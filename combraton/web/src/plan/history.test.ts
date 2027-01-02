import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { planEvents } from "./history.ts";

function example(name: string, change: Partial<WorkView> = {}): WorkView {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return { ...work, ...change };
}
const drawnAt = "2026-12-24T10:00:00.000Z";
const claude = { agent: "claude", startedAt: drawnAt, isDrawing: false, chatId: null } as const;
const codex = { ...claude, agent: "codex" } as const;
// What Claude Code drew, and nothing else has happened to it.
const draft = (change: Partial<WorkView> = {}) =>
  planEvents(
    example("draft", {
      goal: "Mend the mails",
      sentBack: 0,
      lastChange: null,
      drawnBy: claude,
      ...change,
    }),
  );
const asked = "You had asked: “Mend the mails”";
const first = (at: string | null) => ({ at, what: "Claude Code drew it", more: [asked] });
const sentence = "Codex now also reviews the change.";

describe("the first drawing", () => {
  it("names the one that really drew it, and what was asked", () => {
    expect(draft()).toEqual([first(drawnAt)]);
    const byHand = { at: null, what: "Drawn by hand", more: [] };
    expect(draft({ origin: { kind: "person" }, drawnBy: null })).toEqual([byHand]);
    const origins = [
      [{ kind: "chat", chatId: "c" }, "Made from your chat"],
      [{ kind: "person", copyOf: "w" }, "Copied from other work"],
      [
        { kind: "template", templateId: "t", name: "Fix a bug" },
        "Made from the template “Fix a bug”",
      ],
    ] as const;
    for (const [origin, what] of origins) {
      expect(draft({ origin, drawnBy: null })[0]?.what).toBe(what);
    }
  });

  it("is not told as drawn while an agent is at it", () => {
    const drawnBy = { ...claude, isDrawing: true };
    expect(draft({ state: "drawing", workflow: null, drawnBy })).toEqual([
      { at: drawnAt, what: "Claude Code is drawing it", more: [asked] },
    ]);
  });

  it("is not told as drawn when nobody could, or when the person stopped it", () => {
    const text = "You stopped Claude Code before the drawing was there. Let it draw again.";
    const problems = [{ rule: 0, level: "mustFix", stepId: null, text }] as const;
    expect(draft({ state: "couldNotDraw", workflow: null, problems })).toEqual([
      {
        at: drawnAt,
        what: "Claude Code began to draw it, and no drawing came",
        // Why is said once, where the drawing would be.
        more: [asked],
      },
    ]);
  });

  it("has the times that the checker sent it back only while nothing came after it", () => {
    const more = (change: Partial<WorkView>) => draft(change).at(-1)?.more.slice(1);
    expect(more({ sentBack: 1 })).toEqual(["The checker sent it back once."]);
    expect(more({ sentBack: 2 })).toEqual(["The checker sent it back 2 times."]);
    // The number then belongs to a change that came later, or that failed.
    expect(more({ sentBack: 2, lastChange: sentence })).toEqual([]);
    expect(more({ sentBack: 2, drawnBy: { ...codex, isDrawing: true } })).toEqual([]);
  });
});

describe("a change by an agent", () => {
  it("has its name and its time, and what came before it has none", () => {
    expect(draft({ drawnBy: codex, lastChange: sentence })).toEqual([
      { at: drawnAt, what: "Codex changed it", more: [sentence] },
      first(null),
    ]);
  });

  it("has the time at which it was made, where the server kept it, and so has an edit before it", () => {
    const made = "2026-12-24T10:05:00.000Z";
    const edited = "2026-12-24T09:00:00.000Z";
    const by = { changedByHand: true, changedByHandAt: edited };
    expect(
      draft({ drawnBy: codex, lastChange: sentence, lastChanged: { at: made }, ...by }),
    ).toEqual([
      { at: made, what: "Codex changed it", more: [sentence] },
      { at: edited, what: "Changed by hand", more: [] },
      first(null),
    ]);
  });

  it("is told as going on, with the time at which it began", () => {
    const drawnBy = { ...codex, isDrawing: true };
    expect(draft({ drawnBy })).toEqual([
      { at: drawnAt, what: "Codex is changing it", more: [] },
      first(null),
    ]);
    // Who made the change before that is not known any more.
    expect(draft({ drawnBy, lastChange: "Nothing proves the result any more." })[1]).toEqual({
      at: null,
      what: "Changed",
      more: ["Nothing proves the result any more."],
    });
  });

  it("that came to nothing is told as asked for, also while an agent is at it again", () => {
    const lastChange = "The drawing is as it was. You stopped Codex before the drawing was there.";
    const drawnBy = { ...codex, isDrawing: true };
    for (const changedByHand of [false, true]) {
      expect(draft({ drawnBy, lastChange, changedByHand })).toEqual([
        { at: drawnAt, what: "Codex is changing it", more: [] },
        // The time is that of the agent at work now, and the one before it can be another one.
        { at: null, what: "A change was asked for", more: [lastChange] },
        first(null),
      ]);
    }
  });

  it.each([
    "The drawing is as it was. You stopped Codex before the drawing was there. Let it draw again.",
    "The drawing is as it was. Codex tried 3 times, but its drawing does not work.",
    "Codex left the drawing as it was.",
  ])("is not told as made where the drawing stayed: %s", (lastChange) => {
    for (const changedByHand of [false, true]) {
      const [event] = draft({ drawnBy: codex, lastChange, changedByHand });
      expect(event).toEqual({
        at: drawnAt,
        what: "Codex was asked to change it",
        more: [lastChange],
      });
    }
  });
});

describe("a change by hand", () => {
  it("is told as one where no agent and no run could have made it", () => {
    const events = draft({
      origin: { kind: "person" },
      drawnBy: null,
      changedByHand: true,
      lastChange: sentence,
    });
    expect(events[0]).toEqual({ at: null, what: "Changed by hand", more: [sentence] });
  });

  it("is not given what an agent did after it, nor the time of that agent", () => {
    const [event] = draft({ drawnBy: codex, changedByHand: true, lastChange: sentence });
    expect(event).toEqual({
      at: null,
      what: "Changed",
      more: [sentence, "Some of it was changed by hand."],
    });
  });

  it("can be an answer, where the drawing asks for one", () => {
    const { workflow } = example("edit-blanks");
    const [event] = draft({ workflow, changedByHand: true });
    expect(event).toEqual({ at: null, what: "Answered or changed by hand", more: [] });
    const [other] = draft({ workflow, changedByHand: true, lastChange: sentence });
    expect(other?.more).toEqual([sentence, "Some of it was answered or changed by hand."]);
    expect(draft({ changedByHand: true })[0]?.what).toBe("Changed by hand");
  });
});

describe("another goal for a copy", () => {
  const copy = (change: Partial<WorkView>) =>
    draft({ origin: { kind: "person", copyOf: "w" }, drawnBy: null, ...change });
  const at = "2026-12-28T10:00:00.000Z";
  const goal = { at, what: "You changed the goal", more: [] };
  const from = { at: null, what: "Copied from other work", more: [] };
  const lastChange = "You changed the goal.";

  it("is a line of its own, with its time", () => {
    expect(copy({ lastChange, lastChanged: { at } })).toEqual([goal, from]);
  });

  it("stands over an edit from before, which keeps its own time", () => {
    const changedByHandAt = "2026-12-28T09:00:00.000Z";
    const edit = { changedByHand: true, changedByHandAt };
    expect(copy({ ...edit, lastChange, lastChanged: { at } })).toEqual([
      goal,
      { at: changedByHandAt, what: "Changed by hand", more: [] },
      from,
    ]);
  });

  it("is one line where the goal is an answer in the drawing", () => {
    const answer = { changedByHand: true, changedByHandAt: at };
    expect(copy({ ...answer, lastChange, lastChanged: { at } })).toEqual([goal, from]);
  });
});

describe("the drawing of a run", () => {
  it("begins with the newest: the run, and before it the drawing", () => {
    expect(planEvents(example("two-paths")).map(({ what }) => what)).toEqual([
      "The new path began",
      "The run began",
      "Claude Code drew it",
    ]);
  });

  it("does not say that the agent that drew made a change, which a step can have proposed", () => {
    const { runs } = example("running");
    const events = draft({ runs, state: "running", lastChange: sentence });
    expect(events.map(({ at, what }) => [at === null, what])).toEqual([
      [false, "The run began"],
      [true, "Changed"],
      [true, "Claude Code drew it"],
    ]);
  });
});
