import { checkWorkflow, type Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";

import { addWith } from "../edit/canvas-edits.ts";
import { anotherWay, drawingOfChat, whyNotGrow } from "./grow-chat.ts";
import { chatStepId, type PlainChat } from "./plain-chat.ts";

const chat: PlainChat = {
  chatId: "chat-1",
  projectId: "shop",
  title: "Show when each message was last tried",
  agent: "codex",
  state: "done",
  createdAt: "2026-12-24T10:00:00.000Z",
  turn: { startedAt: "2026-12-24T10:00:00.000Z", endedAt: "2026-12-24T10:00:38.000Z" },
  files: 2,
  answered: true,
  inProject: true,
  ownFolder: false,
  begun: null,
  lastWorkId: null,
  ranAt: null,
  askedAt: null,
};

const mustFix = (workflow: Workflow) =>
  checkWorkflow(workflow, "person")
    .problems.filter(({ level }) => level === "mustFix")
    .map(({ stepId, rule }) => [stepId, rule]);

describe("the drawing that a chat grows into", () => {
  it("has the chat as its first step, with the agent of the chat", () => {
    const { name, steps } = drawingOfChat(chat);
    expect(name).toBe(chat.title);
    expect(steps).toMatchObject([{ id: chatStepId, name: chat.title, agent: "codex", after: [] }]);
  });

  it("can run with a review loop, and with a command once it is written", () => {
    const review = addWith(drawingOfChat(chat), "review", null, ["claude", "codex"]);
    if ("refused" in review) throw new Error(review.refused);
    expect(mustFix(review.workflow)).toEqual([]);
    expect(review.workflow.loops).toEqual([{ from: review.stepId, backTo: chatStepId, max: 2 }]);
    expect(review.workflow.steps[1]).toMatchObject({ kind: "review", agent: "claude" });
    const check = addWith(drawingOfChat(chat), "check", chatStepId, []);
    if ("refused" in check) throw new Error(check.refused);
    expect(new Set(mustFix(check.workflow).map(([stepId]) => stepId))).toEqual(
      new Set([check.stepId]),
    );
  });

  it("takes no title for a question of a template", () => {
    const { workflow, stepId } = anotherWay({ ...chat, title: "Fill {{name}} in" }, "No.", []);
    expect(workflow.name).toBe("Another way: Fill { {name} } in");
    expect(workflow.steps[0]?.name).toBe("Fill { {name} } in");
    expect(stepId).not.toBe(chatStepId);
    expect(mustFix(workflow)).toEqual([]);
  });
});

describe("another way from a chat", () => {
  it("is one more agent like the one of the chat, with the note, and a review of what it does", () => {
    const agents = ["claude", "codex"] as const;
    const { workflow, stepId } = anotherWay(chat, "Leave the {{old}} column out. ", agents);
    const step = workflow.steps.find(({ id }) => id === stepId);
    expect(step).toMatchObject({ kind: "agent", agent: "codex", after: [chatStepId] });
    expect(step && "brief" in step ? step.brief : "").toBe(`Leave the { {old} } column out.

An earlier way is in the files already: the changes that the chat before this step made and nobody committed. You may replace them wherever the note above asks for something else.`);
    // The chat and its review have the chat's name in every list.
    expect(workflow.name).toBe(`Another way: ${chat.title}`);
    expect(workflow.steps[0]?.name).toBe(chat.title);
    // Every change in a drawing is followed by a check or a review, else it cannot run.
    expect(workflow.steps[2]).toMatchObject({ kind: "review", agent: "claude", after: [stepId] });
    expect(workflow.loops).toEqual([{ from: "review", backTo: stepId, max: 2 }]);
    expect(mustFix(workflow)).toEqual([]);
  });
});

describe("why a chat cannot grow", () => {
  const why = (more: Partial<PlainChat>) => whyNotGrow({ ...chat, ...more });

  it("is nothing for a chat at rest that has an answer", () => {
    expect(why({})).toBeNull();
  });

  it.each<[string, Partial<PlainChat>, string]>([
    ["its agent works", { state: "working" }, "You can add steps when it has finished."],
    ["it waits", { state: "needsYou" }, "You can add steps when it has your answer and is done."],
    [
      "it failed",
      { state: "failed" },
      "Write to it in the chat. You can add steps when it is done.",
    ],
    [
      "it has no answer",
      { answered: false },
      "You can add steps when the agent has answered here.",
    ],
    [
      "it is in no project",
      { inProject: false },
      "It belongs to no project, so add steps to a chat in one.",
    ],
    ["no drawing knows its agent", { agent: "unknown" }, "No drawing can use this agent yet."],
    [
      "it has its own folder",
      { ownFolder: true },
      "Its files are in a folder of their own, so bring them into the project and add steps to a chat there.",
    ],
  ])("is said when %s", (_what, more, says) => {
    expect(why(more)).toBe(says);
  });
});
