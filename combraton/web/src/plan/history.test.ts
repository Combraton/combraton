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
const drawnBy = { agent: "codex", startedAt: drawnAt, isDrawing: false, chatId: null } as const;
const draft = (change: Partial<WorkView>) =>
  planEvents(
    example("draft", { goal: "Mend the mails", sentBack: 0, lastChange: null, ...change }),
  );

describe("who changed the drawing", () => {
  it("names the one that really drew it, and what was asked", () => {
    expect(draft({ origin: { kind: "agent", agent: "codex" }, drawnBy })).toEqual([
      { at: drawnAt, what: "Codex drew it", more: ["You had asked: “Mend the mails”"] },
    ]);
    expect(draft({ origin: { kind: "person" } })).toEqual([
      { at: null, what: "Drawn by hand", more: [] },
    ]);
    expect(draft({ origin: { kind: "chat", chatId: "c" } })[0]?.what).toBe("Made from your chat");
    expect(
      draft({ origin: { kind: "template", templateId: "t", name: "Fix a bug" } })[0]?.what,
    ).toBe("Made from the template “Fix a bug”");
  });

  it("tells of the first drawing only that the checker sent it back", () => {
    const more = (change: Partial<WorkView>) => draft(change).at(-1)?.more.slice(1);
    expect(more({ sentBack: 1 })).toEqual(["The checker sent it back once."]);
    expect(more({ sentBack: 2 })).toEqual(["The checker sent it back 2 times."]);
    // The number then belongs to a change that came later, or that failed.
    expect(more({ sentBack: 2, lastChange: "Codex reviews too." })).toEqual([]);
  });

  it("gives the time to the last change, and none to what came before it", () => {
    const events = draft({ drawnBy, lastChange: "Codex reviews too." });
    expect(events.map(({ at, what }) => [at, what])).toEqual([
      [drawnAt, "Codex changed it"],
      [null, "Claude Code drew it"],
    ]);
  });

  it("does not give a change by hand the time of an agent", () => {
    const [first] = draft({ drawnBy, changedByHand: true });
    expect(first).toEqual({ at: null, what: "Changed by hand", more: [] });
  });

  it("begins with the newest: the run, and before it the drawing", () => {
    const work = example("two-paths");
    expect(planEvents(work).map(({ what }) => what)).toEqual([
      "The new path began",
      "The run began",
      "Claude Code drew it",
    ]);
  });
});
