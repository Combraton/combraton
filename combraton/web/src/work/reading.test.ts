import type { RunView, StepState, StepView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { plainChatWork } from "./plain-chat.ts";
import {
  chatToShow,
  openRequests,
  plainDrawing,
  shownRun,
  stepsOfNow,
  withEdits,
} from "./reading.ts";

const example = (name: string): WorkView => {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return work;
};

// The run with these changes to the steps that are named.
const withSteps = (
  run: RunView,
  changes: Readonly<Record<string, Partial<StepView>>>,
): RunView => ({
  ...run,
  steps: run.steps.map((step) => ({ ...step, ...changes[step.stepId] })),
});

describe("shownRun", () => {
  it("is the newest run unless the page asks for another", () => {
    const work = example("two-paths");
    expect(shownRun(work, null)?.path).toBe("second");
    expect(shownRun(work, "two-paths-run-1")?.path).toBe("first");
    expect(shownRun(example("draft"), null)).toBeNull();
  });
});

describe("withEdits", () => {
  const work = works.get("running");
  if (!work) throw new Error("There is no run.");
  const edited = { workflow: work.workflow, values: { command: "typed and not saved" } };

  it("shows in a draft what the person changes, before it is saved", () => {
    expect(withEdits(work, null, edited).values).toBe(edited.values);
  });

  it("never shows it in a run, which works with what was saved", () => {
    expect(withEdits(work, shownRun(work, null), edited)).toBe(work);
  });
});

describe("openRequests", () => {
  it("counts questions and permissions", () => {
    expect(openRequests(example("question"))).toBe(1);
    expect(openRequests(example("permission"))).toBe(1);
    expect(openRequests(example("agent-question"))).toBe(1);
    expect(openRequests(example("running"))).toBe(0);
  });
});

describe("stepsOfNow", () => {
  const idsOf = (run: RunView) => {
    const { asks, works, ended } = stepsOfNow(run);
    return [asks, works, ended].map((steps) => steps.map(({ stepId }) => stepId));
  };

  it("says who asks, in the order in which they asked, and who works beside them", () => {
    const run = shownRun(example("permission"), null);
    const [request] = run?.requests ?? [];
    if (!run || !request) throw new Error("Nothing is asked.");
    const asking = withSteps(run, {
      read: { state: "needsYou" },
      build: { state: "needsYou" },
      tests: { state: "working" },
    });
    const requests = [request, { ...request, requestId: "later", stepId: "read" }];
    const [asks, works, ended] = idsOf({ ...asking, requests });
    expect(asks).toEqual([request.stepId, "read"]);
    expect(works).toEqual(["tests"]);
    expect(ended).toContain("plan");
  });
});

describe("chatToShow", () => {
  it("is the chat of the chosen step", () => {
    const place = { ...plainDrawing, stepId: "read" };
    expect(chatToShow(example("done"), place)).toBe("done-chat-read");
  });

  const doneWith = (changes: Parameters<typeof withSteps>[1]): WorkView => {
    const { runs, ...work } = example("done");
    return { ...work, runs: runs.map((run) => withSteps(run, changes)) };
  };

  it("is the chat that finished last when no step is chosen and none works", () => {
    expect(chatToShow(example("done"), plainDrawing)).toBe("done-chat-review");
    const work = doneWith({ build: { endedAt: "2027-01-01T12:00:00.000Z" } });
    expect(chatToShow(work, plainDrawing)).toBe("done-chat-build");
  });

  it("is the chat of the agent that asks, before one that works or finished", () => {
    const work = doneWith({ plan: { state: "needsYou" }, build: { state: "working" } });
    expect(chatToShow(work, plainDrawing)).toBe("done-chat-plan");
  });

  it("is the chat of the agent that works, before one that finished", () => {
    const work = doneWith({ plan: { state: "working" } });
    expect(chatToShow(work, plainDrawing)).toBe("done-chat-plan");
  });

  it("is the chat of the first path when only that one asks, unless a path is chosen", () => {
    const { runs, ...work } = example("two-paths");
    const [first, second] = runs;
    if (!first || !second) throw new Error("There are no two paths.");
    const asking = withSteps(first, { build: { state: "needsYou", chatId: "asks" } });
    const both = { ...work, runs: [asking, second] };
    expect(chatToShow(both, plainDrawing)).toBe("asks");
    expect(chatToShow(both, { ...plainDrawing, runId: second.runId })).not.toBe("asks");
  });

  it("is the chat the work came from, or nothing, before an agent has started", () => {
    const draft = example("draft");
    const startedFromChat = { chatId: "chat-1", stepId: null };
    expect(chatToShow(draft, plainDrawing)).toBeNull();
    expect(chatToShow({ ...draft, startedFromChat }, plainDrawing)).toBe("chat-1");
  });
});

describe("plainChatWork", () => {
  const atRest = {
    answered: true,
    inProject: true,
    ownFolder: false,
    turn: null,
    files: null,
    begun: null,
    lastWorkId: null,
    ranAt: null,
    askedAt: null,
  };

  it("is one card that leads back to the chat and is never proved", () => {
    const work = plainChatWork({
      chatId: "chat-1",
      projectId: "shop",
      title: "Fix the footer",
      agent: "codex",
      state: "done",
      createdAt: "2026-12-24T10:00:00.000Z",
      ...atRest,
    });
    expect(work.workflow?.steps).toHaveLength(1);
    expect(work.runs[0]?.steps[0]).toMatchObject({ chatId: "chat-1", proved: false });
    expect(chatToShow(work, plainDrawing)).toBe("chat-1");
  });

  it.each([
    ["Finished, not checked", {}],
    // Before the last answer: what ran then says nothing about it.
    ["Finished, not checked", { ranAt: "2026-12-24T09:00:00.000Z" }],
    ["Finished", { ranAt: "2026-12-24T11:00:00.000Z" }],
    ["Finished", { begun: { workId: "goes on", isDraft: false } }],
  ])("says %s only as far as the app knows it: %o", (says, more) => {
    const work = plainChatWork({
      chatId: "chat-1",
      projectId: "shop",
      title: "Fix the footer",
      agent: "codex",
      state: "done",
      createdAt: "2026-12-24T08:00:00.000Z",
      ...atRest,
      turn: { startedAt: "2026-12-24T10:00:00.000Z", endedAt: "2026-12-24T10:00:38.000Z" },
      ...more,
    });
    expect(work.runs[0]?.steps[0]?.line).toBe(says);
  });

  it("is not finished when its agent failed or was stopped", () => {
    const state = (of: StepState) =>
      plainChatWork({
        chatId: "chat-1",
        projectId: "shop",
        title: "Fix the footer",
        agent: "unknown",
        state: of,
        createdAt: "2026-12-24T10:00:00.000Z",
        ...atRest,
      }).state;
    expect([state("failed"), state("stopped"), state("done")]).toEqual([
      "paused",
      "paused",
      "done",
    ]);
  });
});
