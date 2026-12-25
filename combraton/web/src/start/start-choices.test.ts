import type { StartFrom } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { afterMaking, type Choice, choosing } from "./start-choices.ts";

const empty: Choice = {
  picked: null,
  drawers: {},
  typed: {},
  safe: {},
  sending: false,
  problem: null,
};
const template = (templateId: string, what: string) =>
  ({ kind: "template", templateId, values: { what } }) as const;
const codex = { kind: "agent", agent: "codex", model: null } as const;
const after = (choice: Choice, ...[from, ...later]: (StartFrom | null)[]): Choice =>
  from === undefined ? choice : after({ ...choice, ...choosing(choice, from, null) }, ...later);

describe("a message box after its work was made", () => {
  it("begins anew, also with the answers for a template that was not used", () => {
    const sent = after(empty, template("one", "Goal A"), template("one", "Goal A!"), codex);
    const now = afterMaking({ ...sent, sending: true }, sent);
    expect(now).toEqual({ ...empty, drawers: { "": codex } });
  });

  it("begins anew also when the person chose the agent while Send was on its way", () => {
    const sent = after(empty, template("one", "Goal A"));
    expect(afterMaking(after(sent, codex), sent)).toMatchObject({ picked: null, typed: {} });
  });

  it("keeps what was typed since Send, and only that can be lost", () => {
    const sent = after(empty, template("one", "Goal A"), template("two", "Goal A"));
    const now = afterMaking(after(sent, template("two", "Goal B")), sent);
    expect(now.picked?.from).toEqual(template("two", "Goal B"));
    expect(now.typed).toEqual({ two: { what: "Goal B" } });
    expect(now.safe).toEqual({ two: { what: "Goal A" } });
  });
});

describe("the agent that draws", () => {
  it("is kept for the new goal of each old draft", () => {
    const claude = { ...codex, agent: "claude" } as const;
    const first = { ...empty, ...choosing(empty, codex, null) };
    expect(choosing(first, claude, "old").drawers).toEqual({ "": codex, old: claude });
  });
});
