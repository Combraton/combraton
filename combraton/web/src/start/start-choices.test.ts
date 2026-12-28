import type { StartFrom } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import {
  afterMaking,
  type Choice,
  choosing,
  openTemplate,
  ownAnswers,
  withOnly,
} from "./start-choices.ts";

const empty: Choice = {
  picked: null,
  drawers: {},
  typed: {},
  safe: {},
  sending: false,
  problem: null,
  seenIn: null,
  cameFrom: null,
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

describe("the goal of the message box in a template", () => {
  it("is not the person's own answer until they change it", () => {
    const opened = after(empty, template("one", "Goal A"));
    expect(ownAnswers(opened, "one")).toEqual({});
    const changed = after(opened, template("one", "Goal B"));
    expect(ownAnswers(changed, "one")).toEqual({ what: "Goal B" });
  });

  it("is their own when they type it again after the box had another one", () => {
    const later = after(empty, template("one", "Goal A"), codex, template("one", "Goal B"));
    expect(ownAnswers(after(later, template("one", "Goal A")), "one")).toEqual({ what: "Goal A" });
  });

  it("is the goal of the draft that the new work replaces, not of the one before", () => {
    const first = { ...empty, ...choosing(empty, template("one", "Goal of draft 1"), "first") };
    const next = { ...first, ...choosing(first, template("one", "Goal of draft 2"), "second") };
    expect(ownAnswers(next, "one")).toEqual({});
    expect(openTemplate(next, "second")).toEqual(template("one", "Goal of draft 2"));
    expect(openTemplate(next, "third")).toBeNull();
  });
});

describe("a template that is no longer there", () => {
  const both = after(empty, template("one", "Goal A"), template("two", "Goal A"));

  it("goes with its answers, and the agent draws again", () => {
    expect(withOnly(both, ["one"])).toEqual({ picked: null, typed: { one: { what: "Goal A" } } });
    expect(withOnly(both, ["two"])).toMatchObject({ picked: both.picked });
  });

  it("changes nothing while all are there", () => {
    expect(withOnly(both, ["one", "two", "three"])).toEqual({});
  });
});

describe("the agent that draws", () => {
  it("is kept for the new goal of each old draft", () => {
    const claude = { ...codex, agent: "claude" } as const;
    const first = { ...empty, ...choosing(empty, codex, null) };
    expect(choosing(first, claude, "old").drawers).toEqual({ "": codex, old: claude });
  });
});
