// "Start from a step": the person presses a card, reads what the new run takes over, and then Run.
import { CallError, type StartPlaces, type WorkView } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { box } from "./askExample";
import { aMoment, liveExample } from "./liveExample";
import { untilRead } from "./pressRun";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const question = page.getByRole("complementary", { name: /^Start from step/ });
const run = question.getByRole("button", { name: "Run", exact: true });
const card = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\.`) });
const says = (words: string | RegExp) => expect.element(question.getByText(words)).toBeVisible();
const saysNot = (words: string | RegExp) =>
  expect.element(question.getByText(words)).not.toBeInTheDocument();
const choosing = page.getByRole("heading", { name: "Choose the step to start from" });
const again = workflow.getByRole("button", { name: "Start again" });
const runId = "result-run-1";

/** The example with every start that reached the server. With `waits` it answers after `start`. */
function aStart({
  name = "result",
  places,
  waits = false,
  refuses,
}: {
  readonly name?: string;
  readonly places?: (told: StartPlaces) => StartPlaces;
  readonly waits?: boolean;
  readonly refuses?: CallError;
} = {}) {
  const began: object[] = [];
  let start = () => undefined as void;
  const mayStart = waits ? new Promise<void>((resolve) => (start = resolve)) : Promise.resolve();
  const live = liveExample(name, (base): Partial<Calls> => ({
    // The example is the fourth run of its work.
    listRuns: async (input) => {
      const { runs } = await base.listRuns(input);
      return { runs: runs.length === 1 ? runs.map((one) => ({ ...one, number: 4 })) : runs };
    },
    startPlaces: async (input) => {
      const told = await base.startPlaces(input);
      return places ? places(told) : told;
    },
    startFromStep: async (input) => {
      began.push(input);
      if (refuses) throw refuses;
      await mayStart;
      return { runId: "run-5" };
    },
  }));
  return { began, live, start: () => start() };
}

const next = (work: WorkView): WorkView => ({
  ...work,
  runs: work.runs.map((one) => ({ ...one, runId: "run-5", state: "running", endedAt: null })),
});

describe("choosing the step", () => {
  it("has the chat of the workflow beside it", async () => {
    const { live } = aStart();
    await using _screen = await live.show({ whole: "result" });
    await again.click();
    await page.getByRole("button", { name: /^Start from a step/ }).click();
    await workflow.getByRole("tab", { name: "Chat" }).click();
    await expect.element(box).toBeVisible();
    await expect.element(choosing).toBeVisible();
  });

  it("leads from the Result to the drawing, and from a card to the question", async () => {
    const { began, live } = aStart();
    await using _screen = await live.show({ whole: "result" });
    await again.click();
    await page.getByRole("button", { name: /^Start from a step/ }).click();
    await expect.element(choosing).toHaveFocus();
    await expect
      .element(page.getByText("Press a card. The steps before it are taken over."))
      .toBeVisible();
    // The result stays beside it, and the cards tell of the old run.
    await expect
      .element(workflow.getByRole("tab", { name: "Result" }))
      .toHaveAttribute("aria-selected", "true");
    await expect
      .element(page.getByRole("button", { name: /^Notification tests.*passed/ }))
      .toBeVisible();
    await card("Review the change").click();
    await expect
      .element(question.getByRole("heading", { name: "Start from step 6" }))
      .toBeVisible();
    await says("“Review the change”, nothing has started yet");
    await expect.element(page.getByText("Run 5, not started")).toBeVisible();
    await expect.element(page.getByText("From step 6", { exact: true })).toBeVisible();
    expect(began).toHaveLength(0);
  });

  it("stays while another tab of the old run is looked at", async () => {
    await using _screen = await aStart().live.show({ page: "from", runId });
    await workflow.getByRole("tab", { name: "Plan", exact: true }).click();
    await expect
      .element(workflow.getByRole("tab", { name: "Plan", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(choosing).toBeVisible();
  });

  it.each([
    ["Escape", () => userEvent.keyboard("{Escape}")],
    ["its button", () => page.getByRole("button", { name: "Back to the result" }).click()],
  ] as const)("goes back to the Result with %s", async (_which, back) => {
    await using _screen = await aStart().live.show({ page: "from", runId });
    await expect.element(choosing).toHaveFocus();
    await back();
    await expect.element(choosing).not.toBeInTheDocument();
    await expect.element(again).toHaveFocus();
  });

  it("says why a step cannot be the start, and lets the person choose another one", async () => {
    const places = (told: StartPlaces): StartPlaces => ({
      ...told,
      places: told.places.map((one) =>
        one.stepId === "plan"
          ? {
              stepId: "plan",
              canStart: false,
              why: "The files from right before this step were not saved, so nobody can start from there.",
              nextAction: "Choose an earlier step, or press “Run it again”.",
            }
          : one,
      ),
    });
    await using _screen = await aStart({ places }).live.show({ page: "from", runId });
    await card("Plan the retry rules").click();
    await expect
      .element(page.getByRole("heading", { name: "“Plan the retry rules” cannot be the start." }))
      .toBeVisible();
    await expect.element(page.getByText(/were not saved.*Choose an earlier step/)).toBeVisible();
    await expect.element(question).not.toBeInTheDocument();
    await card("Build the retry queue").click();
    await expect.element(question).toBeVisible();
  });

  it("says why no run can start here at all", async () => {
    const live = liveExample("result", () => ({
      startPlaces: () =>
        Promise.reject(
          new CallError({
            reason: "notNow",
            message: "This run is in your folder already, so another one could never go there.",
            nextAction: "Press “Run it again”.",
          }),
        ),
    }));
    await using _screen = await live.show({ page: "from", runId });
    await expect
      .element(page.getByText(/in your folder already.*Press “Run it again”\.$/))
      .toBeVisible();
  });

  it("works on a phone: the drawing, a card, the question, and back", async () => {
    await using _screen = await aStart().live.show({ page: "from", runId }, 390, 700);
    await expect.element(choosing).toBeVisible();
    await expect.element(workflow).not.toBeInTheDocument();
    await card("Build the retry queue").click();
    await expect.element(run).toBeInViewport({ ratio: 1 });
    await question.getByRole("button", { name: "Show the drawing" }).click();
    await expect.element(question).not.toBeInTheDocument();
    await card("Review the change").click();
    await expect
      .element(question.getByRole("heading", { name: "Start from step 6" }))
      .toBeVisible();
  });
});

describe("the question", () => {
  const atTests = { page: "from", runId, stepId: "tests" } as const;

  it("comes at once from the step that failed", async () => {
    await using _screen = await aStart({ name: "result-failed" }).live.show({ whole: "result" });
    await again.click();
    await page.getByRole("button", { name: /^Start from step 7/ }).click();
    await says("“Notification tests” runs");
    await says(/^6 steps are taken over from run 4, and do not run again unless/);
    await says("Only one of the two can go into your folder.");
    await says(/^When a pickup message fails, try again later/);
  });

  it("shows on each card whether it is taken over or not started", async () => {
    await using _screen = await aStart().live.show({ page: "from", runId, stepId: "review" });
    const labels = () =>
      [...document.querySelectorAll("[data-step] button")].map(
        (one) => one.getAttribute("aria-label") ?? "",
      );
    await expect
      .poll(() => labels().filter((label) => label.includes("Taken over from run 4")))
      .toHaveLength(5);
    await expect
      .element(page.getByRole("button", { name: /^Review the change.*Not started/ }))
      .toBeVisible();
    expect(labels().filter((label) => /Finished|passed|Answered/.test(label))).toEqual([]);
  });

  it("has only the commands that can run, and asks to read no other one", async () => {
    const { began, live } = aStart();
    const early = {
      id: "early",
      name: "Early check",
      kind: "check",
      after: ["read"],
      command: "npm run early",
    } as const;
    live.changeWork((work) => ({
      ...work,
      workflow: work.workflow && {
        ...work.workflow,
        steps: [...work.workflow.steps, early],
      },
    }));
    await using _screen = await live.show(atTests);
    await says("npm test -- notify");
    await saysNot("npm run early");
    await untilRead();
    await run.click();
    await expect.poll(() => began).toHaveLength(1);
  });

  it("goes to another step from its button, and from a card", async () => {
    await using _screen = await aStart().live.show(atTests);
    await question.getByRole("button", { name: "Choose another step" }).click();
    await expect.element(choosing).toBeVisible();
    await card("Build the retry queue").click();
    await expect
      .element(question.getByRole("heading", { name: "Start from step 5" }))
      .toBeVisible();
    await card("Review the change").click();
    await expect
      .element(question.getByRole("heading", { name: "Start from step 6" }))
      .toBeVisible();
  });

  it("starts one run, also with two presses, and then shows it", async () => {
    const { began, live, start } = aStart({ waits: true });
    await using _screen = await live.show(atTests);
    await untilRead();
    await run.dblClick();
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await aMoment();
    expect(began).toEqual([{ runId, stepId: "tests", seen: 1, number: 5 }]);
    // The news of the new run can come before the answer. It is no other run.
    live.changeWork(next);
    await aMoment();
    await saysNot(/has begun/);
    start();
    await expect.element(question).not.toBeInTheDocument();
    await expect.element(workflow.getByText("Working", { exact: true })).toBeVisible();
  });

  it("shows why the server refuses, and forgets that with another step", async () => {
    const refuses = new CallError({
      reason: "notNow",
      message: "This drawing has changed since you looked at it.",
      nextAction: "Look at it again.",
    });
    await using _screen = await aStart({ refuses }).live.show(atTests);
    await untilRead();
    await run.click();
    await says(refuses.message);
    await card("Review the change").click();
    await saysNot(refuses.message);
  });

  it("gives way when another run begins meanwhile", async () => {
    const { began, live } = aStart();
    await using _screen = await live.show(atTests);
    await expect.element(run).toBeEnabled();
    live.changeWork(next);
    await says("Another run has begun.");
    await expect.element(run).not.toBeInTheDocument();
    expect(began).toHaveLength(0);
  });

  it("goes on from an old run too, and does not take its own start for another run", async () => {
    const { began, live, start } = aStart({ name: "runs", waits: true });
    live.change((one) => ({ ...one, state: "done", endedAt: "2026-12-24T11:00:00.000Z" }));
    await using _screen = await live.show({ page: "from", runId: "runs-run-3", stepId: "tests" });
    await expect
      .element(page.getByText("You are looking at an old run: run 3.", { exact: true }))
      .toBeVisible();
    await says("Run 3 and its result stay in the list");
    await untilRead();
    await run.click();
    expect(began).toEqual([{ runId: "runs-run-3", stepId: "tests", seen: 1, number: 6 }]);
    live.changeWork(next);
    await aMoment();
    await saysNot(/has begun/);
    start();
    await expect.element(question).not.toBeInTheDocument();
  });
});
