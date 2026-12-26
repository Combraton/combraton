import { describe, expect, it } from "vite-plus/test";

import { reader } from "../test/fixtures.ts";
import {
  checkWorkflow,
  doneFirst,
  isChatCard,
  keepChatCard,
  restoreChatCard,
  withChatInFront,
  withoutChatCard,
} from "./index.ts";
import { builtInTemplates } from "./templates.ts";
import type { Workflow } from "./workflow.ts";

const [first] = builtInTemplates;
const build = first!.workflow;
const namesOf = ({ steps }: Workflow) => steps.map(({ name }) => name);

describe("the card of the chat that a work began in", () => {
  it.each(builtInTemplates)("stands in front of $templateId and breaks no rule", ({ workflow }) => {
    const { steps, ...rest } = withChatInFront(workflow, "gemini");
    const [card, ...others] = steps;
    expect(card).toMatchObject({
      kind: "agent",
      id: "your_chat",
      name: "Your chat",
      agent: "gemini",
      files: "reads",
      gives: "what was said",
      after: [],
    });
    expect(others).toEqual(
      workflow.steps.map((step) =>
        step.after.length > 0 ? step : { ...step, after: ["your_chat"] },
      ),
    );
    expect(checkWorkflow({ ...rest, steps }, "agent").problems).toEqual([]);
  });

  it("does not count as a step, so the largest drawing has room for it", () => {
    const steps = Array.from({ length: 12 }, (_, at) =>
      reader(`r${at}`, at === 0 ? [] : [`r${at - 1}`]),
    );
    const largest = withChatInFront({ ...build, blanks: [], loops: [], steps }, "claude");
    expect(largest.steps).toHaveLength(13);
    expect(checkWorkflow(largest, "agent").problems).toEqual([]);
    const more = { ...largest, steps: [...largest.steps, reader("r12", ["r11"])] };
    expect(checkWorkflow(more, "person").problems).toMatchObject([
      { rule: 12, stepId: "r12", text: "There are 13 steps. At most 12 fit." },
    ]);
  });

  it("has a name, an id and an agent that fit into any drawing", () => {
    const taken = { ...reader("your_chat"), name: "your chat", agent: "codex" as const };
    const [card] = withChatInFront({ ...build, steps: [taken], loops: [] }, null).steps;
    expect(card).toMatchObject({ id: "your_chat_2", name: "Your chat 2", agent: "codex" });
  });
});

describe("a card of the chat that stands in the middle", () => {
  const [card] = withChatInFront(build, "claude").steps;
  const moved = (after: string[]) => ({
    ...build,
    steps: [reader("one"), { ...card!, after: ["one"] }, reader("two", after)],
  });
  const afterOf = ({ steps }: Workflow) => steps.map(({ after }) => after);

  it("is done first, and the steps after it still wait for those before it", () => {
    expect(afterOf(doneFirst(moved(["your_chat"]), "your_chat"))).toEqual([
      [],
      [],
      ["one", "your_chat"],
    ]);
  });

  it("leaves no gap in a template, and no arrow twice", () => {
    expect(afterOf(withoutChatCard(moved(["one", "your_chat"])))).toEqual([[], ["one"]]);
  });

  it("is left out of a template with every other step like it", () => {
    const twice = withChatInFront(withChatInFront(build, "claude"), "codex");
    expect(twice.steps).toHaveLength(build.steps.length + 2);
    expect(withoutChatCard(twice)).toEqual(build);
  });
});

describe("a drawing that the person changed", () => {
  it("keeps the card what it is, with a new name and place", () => {
    const before = withChatInFront(build, "claude");
    const [card, ...own] = before.steps;
    const other = { ...reader("your_chat"), name: "What we said", files: "changes" as const };
    const [restored] = restoreChatCard(before, { ...before, steps: [other, ...own] }).steps;
    expect(restored).toEqual({ ...card, name: "What we said" });
    expect(restoreChatCard(before, build)).toBe(build);
  });
});

describe("a drawing that an agent changed", () => {
  const before = withChatInFront(build, "claude");
  const [card, ...own] = before.steps;

  it("gets the card back when the agent left it out", () => {
    const steps = own.map((step) => (step.id === "build" ? { ...step, after: [] } : step));
    expect(keepChatCard(before, { ...before, steps })).toEqual(before);
  });

  it("keeps what the person made of the card", () => {
    const steps = [{ ...card!, name: "What we said" }, ...own];
    expect(namesOf(keepChatCard({ ...before, steps }, build))[0]).toBe("What we said");
  });

  it("may move and rename the card, but it stays the chat", () => {
    const other = { ...reader("your_chat", ["build"]), name: "Read the chat" };
    const [changed] = keepChatCard(before, { ...before, steps: [other, ...own] }).steps;
    expect(changed).toEqual({ ...card, name: "Read the chat", after: ["build"] });
  });

  it("has no card when there was none before", () => {
    const changed = keepChatCard(build, build);
    expect(changed).toEqual(build);
    expect(changed.steps.some(isChatCard)).toBe(false);
  });
});
