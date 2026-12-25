import type { RunView, StepView } from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";

import type { RunRecord } from "../src/records.ts";
import { runView } from "../src/view.ts";
import {
  answers,
  asks,
  ended,
  failedOnce,
  numbered,
  paused,
  permission,
  proved,
  reviewed,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";

const viewOf = (events: readonly RunEvent[], run: Partial<RunRecord> = {}) =>
  runView(runRecord(run), numbered(events));

interface Case {
  readonly name: string;
  readonly events: readonly RunEvent[];
  readonly state: RunView["state"];
  readonly now: string;
  /** The state and the line of each card, from top to bottom. */
  readonly cards: readonly (readonly [StepView["state"], string])[];
}

const waits = {
  review: ["waiting", "Waits for Codex"],
  tests: ["waiting", "Waits for the review"],
  decide: ["waiting", "Waits for the check"],
} as const;

const cases: readonly Case[] = [
  {
    name: "nothing has happened",
    events: [],
    state: "running",
    now: "The next step starts.",
    cards: [["waiting", "Starts next"], waits.review, waits.tests, waits.decide],
  },
  {
    name: "an agent works",
    events: [started("build")],
    state: "running",
    now: 'Codex is working on "Mend the login". Next, Claude Code reviews it.',
    cards: [["working", "Working"], waits.review, waits.tests, waits.decide],
  },
  {
    name: "an agent asks for a permission",
    events: [started("build"), permission],
    state: "needsYou",
    now: "Codex asks for your permission.",
    cards: [["needsYou", "Codex wants to run a command"], waits.review, waits.tests, waits.decide],
  },
  {
    name: "the permission was answered",
    events: [
      started("build"),
      permission,
      { type: "permissionAnswered", requestId: "request-1", allowed: true },
    ],
    state: "running",
    now: 'Codex is working on "Mend the login". Next, Claude Code reviews it.',
    cards: [["working", "Working"], waits.review, waits.tests, waits.decide],
  },
  {
    name: "a question has begun and is not asked yet",
    events: [started("decide")],
    state: "running",
    now: "Waiting for your answer: Your decision.",
    cards: [["waiting", "Starts next"], waits.review, waits.tests, ["working", "Keep this work?"]],
  },
  {
    name: "an agent asks in words",
    events: [
      started("build"),
      {
        type: "agentAsked",
        requestId: "request-3",
        stepId: "build",
        chatId: "chat-build",
        title: "Which time zone?",
      },
    ],
    state: "needsYou",
    now: "Codex asks you something.",
    cards: [["needsYou", "Which time zone?"], waits.review, waits.tests, waits.decide],
  },
  {
    name: "a review approved",
    events: reviewed,
    state: "running",
    now: "The next step starts.",
    cards: [
      ["done", "build is ready"],
      ["done", "Approved, no command checked it"],
      ["waiting", "Starts next"],
      waits.decide,
    ],
  },
  {
    name: "the review sent the work back",
    events: [
      ...reviewed.slice(0, 3),
      ended("review", { verdict: "sendBack", result: "One case is missing" }),
      sentBack("review", 2),
      started("build", 2),
    ],
    state: "running",
    now: "The review sent it back. Codex works on it again, round 2 of 3.",
    cards: [
      ["working", "Working again"],
      ["failed", "Not approved: One case is missing"],
      waits.tests,
      waits.decide,
    ],
  },
  {
    name: "the check failed and the work went back",
    events: [...failedOnce, sentBack("tests", 2), started("build", 2)],
    state: "running",
    now: '"Login tests" failed. Codex works on it again, round 2 of 3.',
    cards: [
      ["working", "Working again"],
      waits.review,
      ["failed", "1 of 38 tests failed."],
      waits.decide,
    ],
  },
  {
    name: "the check still fails at the limit",
    events: [...failedOnce, paused("loopLimit", "tests")],
    state: "paused",
    now: "This is why.",
    cards: [
      ["done", "build is ready"],
      ["done", "Approved, no command checked it"],
      ["failed", "1 of 38 tests failed."],
      waits.decide,
    ],
  },
  {
    name: "the person stopped a step",
    events: [
      started("build"),
      ended("build", { outcome: "stopped" }),
      paused("youStopped", "build"),
    ],
    state: "paused",
    now: 'You stopped "Mend the login".',
    cards: [["stopped", "You stopped it."], waits.review, waits.tests, waits.decide],
  },
  {
    name: "an agent failed",
    events: [
      started("build"),
      ended("build", { outcome: "failed", why: "noResult", reason: "It gave no result." }),
      paused("noResult", "build"),
    ],
    state: "paused",
    now: "This is why.",
    cards: [["failed", "It gave no result."], waits.review, waits.tests, waits.decide],
  },
  {
    name: "the drawing asks the person",
    events: [...proved, started("decide"), asks],
    state: "needsYou",
    now: "Waiting for your answer: Your decision.",
    cards: [
      ["done", "build is ready"],
      ["done", "Approved: All good"],
      ["done", "38 tests passed."],
      ["needsYou", "Keep this work?"],
    ],
  },
  {
    name: "everything is finished",
    events: [...proved, started("decide"), asks, answers(0), { type: "finished" }],
    state: "done",
    now: 'Finished. "Login tests" passed.',
    cards: [
      ["done", "build is ready"],
      ["done", "Approved: All good"],
      ["done", "38 tests passed."],
      ["done", 'You chose "Keep it".'],
    ],
  },
  {
    name: "the person's answer ended it",
    events: [...proved, started("decide"), asks, answers(1), { type: "ended" }],
    state: "ended",
    now: 'Ended, because you chose "Stop here".',
    cards: [
      ["done", "build is ready"],
      ["done", "Approved: All good"],
      ["done", "38 tests passed."],
      ["done", 'You chose "Stop here".'],
    ],
  },
  {
    name: "the person gave it up",
    events: [started("build"), { type: "ended" }],
    state: "ended",
    now: "You ended this run.",
    cards: [
      ["stopped", "Stopped."],
      ["waiting", "Did not run."],
      ["waiting", "Did not run."],
      ["waiting", "Did not run."],
    ],
  },
];

describe("what the page shows", () => {
  it.each(cases)("when $name", ({ events, state, now, cards }) => {
    const view = viewOf(events);
    expect(view.steps.map((step) => [step.state, step.line])).toEqual(cards);
    expect([view.state, view.now]).toEqual([state, now]);
  });
});

it("puts no full stop after a name that ends its sentence itself", () => {
  const [, , check, question] = workflow.steps;
  if (check?.kind !== "check" || question?.kind !== "question") throw new Error("Other steps.");
  const named = {
    ...workflow,
    steps: [
      { ...question, name: "Keep it?", after: [] },
      { ...check, after: ["decide"] },
    ],
    loops: [],
  };
  const { plan } = runRecord();
  const now = (events: readonly RunEvent[]) =>
    viewOf(events, { plan: { ...plan, workflow: named } }).now;
  expect([now([started("decide")]), now([started("decide"), asks])]).toEqual([
    "Waiting for your answer: Keep it? Next, a command checks it.",
    "Waiting for your answer: Keep it?",
  ]);
});

describe("a last question whose answers all end", () => {
  const decisions = workflow.steps.map((step) =>
    step.kind === "question"
      ? { ...step, answers: step.answers.map(({ say }) => ({ say, then: "end" as const })) }
      : step,
  );
  const { plan } = runRecord();
  const drawn = { plan: { ...plan, workflow: { ...workflow, steps: decisions } } };

  it("is finished by either of them, not given up", () => {
    const events = [...proved, started("decide"), asks, answers(1), { type: "finished" } as const];
    const view = viewOf(events, drawn);
    expect([view.state, view.now]).toEqual(["done", 'Finished. "Login tests" passed.']);
  });
});
