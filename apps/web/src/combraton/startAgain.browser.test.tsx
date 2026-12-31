// "Start again" at the foot of the Result: the ways to another run or a copy, and what each one does.
import type { StartPlaces, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const foot = page.getByRole("region", { name: "After the run" });
const button = foot.getByRole("button", { name: "Start again" });
const box = page.getByRole("dialog", { name: "Start again" });
const way = (name: string | RegExp) => box.getByRole("button", { name });
const names = () =>
  [...box.element().querySelectorAll("[data-way] strong")].map((one) => one.textContent);

async function opened(name: string, change: (work: WorkView) => WorkView = (work) => work) {
  const live = liveExample(name);
  live.changeWork(change);
  const screen = await live.show({ whole: "result" });
  await button.click();
  await expect.element(box).toBeVisible();
  return screen;
}

/** The buttons of the foot that have the look of "Start again". */
function alikeNow(): readonly (string | null)[] {
  const colour = (one: Element) => getComputedStyle(one).backgroundColor;
  const all = [...foot.element().querySelectorAll("button")];
  return all
    .filter((one) => colour(one) === colour(button.element()))
    .map((one) => one.textContent);
}

describe("after a run that ended before its last step", () => {
  it("is the one main button, beside the merge", async () => {
    await using _screen = await liveExample("result-failed").show({ whole: "result" });
    await expect.element(foot.getByText("Merge into your folder")).toBeVisible();
    expect(alikeNow()).toEqual(["Start again"]);
  });

  it("is the one main button, beside an answer to copy", async () => {
    const live = liveExample("result-no-files");
    live.change((run) => ({ ...run, state: "ended" }));
    await using _screen = await live.show({ whole: "result" });
    await expect.element(foot.getByText("Copy the answer")).toBeVisible();
    expect(alikeNow()).toEqual(["Start again"]);
  });
});

describe("after a good end", () => {
  it("shows all three ways with what each one does, and recommends none", async () => {
    await using _screen = await opened("result");
    expect(names()).toEqual(["Run it again", "Start from a step", "Copy with a new goal"]);
    const says = [
      "The same drawing and goal, from the first step. Nothing is taken over.",
      "A new run. The steps before it keep their results and do not run again.",
      "A new draft with the same steps. You read it first. No result is taken over.",
      "This run stays in the list of runs, with its result and its receipt.",
    ];
    for (const words of says) await expect.element(box.getByText(words)).toBeInViewport();
    await expect.element(box.getByText("It failed there")).not.toBeInTheDocument();
  });

  it("stands beside the merge, which stays the main thing to do", async () => {
    await using _screen = await liveExample("result").show({ whole: "result" });
    await expect.element(button).toBeVisible();
    const colour = (name: string) =>
      getComputedStyle(foot.getByRole("button", { name }).element()).backgroundColor;
    expect(colour("Start again")).not.toBe(colour("Merge into your folder"));
  });

  it("closes with Escape and with its cross, and gives the keyboard back", async () => {
    await using _screen = await opened("result");
    await userEvent.keyboard("{Escape}");
    await expect.element(box).not.toBeInTheDocument();
    await expect.element(button).toHaveFocus();
    await button.click();
    await box.getByRole("button", { name: "Close" }).click();
    await expect.element(box).not.toBeInTheDocument();
    // Escape closed the box and not the page behind it.
    await expect.element(foot).toBeVisible();
  });

  it("does not say that the drawing is the same when it is not", async () => {
    await using _screen = await opened("result", (work) => ({
      ...work,
      workflow: work.workflow && {
        ...work.workflow,
        steps: work.workflow.steps.map((step) =>
          step.kind === "check" ? { ...step, command: "npm test -- notify refunds" } : step,
        ),
      },
    }));
    const now = /^The drawing and the goal as they are now, from the first step\./;
    await expect.element(box.getByText(now)).toBeVisible();
    await expect.element(box.getByText(/the steps of the drawing as it is now/)).toBeVisible();
    await expect.element(box.getByText(/The same drawing/)).not.toBeInTheDocument();
  });

  it("does not say that the goal is the same when it is not", async () => {
    await using _screen = await opened("result", (work) => ({
      ...work,
      runs: work.runs.map((run) => ({ ...run, goal: "Another goal." })),
    }));
    await expect.element(box.getByText(/The drawing and the goal as they are now/)).toBeVisible();
  });

  it("says that the step of a chat is taken over each time", async () => {
    await using _screen = await opened("result", (work) => ({
      ...work,
      startedFromChat: { chatId: "a-chat", stepId: "read" },
    }));
    const words = /Only your chat, “Read how sending works”, is taken over\./;
    await expect.element(box.getByText(words)).toBeVisible();
    await expect.element(box.getByText(/Nothing is taken over/)).not.toBeInTheDocument();
  });

  it("speaks of your answers only where the drawing has some", async () => {
    await using _screen = await opened("result", (work) => ({ ...work, values: { where: "x" } }));
    await expect.element(box.getByText(/the same steps and your answers/)).toBeVisible();
  });
});

describe("after a run that failed", () => {
  it("offers the step that failed first, with what it takes over", async () => {
    await using _screen = await opened("result-failed");
    await expect.element(way(/^Start from step 7, “Notification tests”/)).toBeVisible();
    expect(names()).toEqual([
      "Start from step 7, “Notification tests”",
      "Run it again",
      "Copy with a new goal",
    ]);
    const first = way(/^Start from step 7/);
    const text = first.element().textContent;
    expect(text).toMatch(/It failed there/);
    expect(text).toMatch(/Taken over The results of steps 1 to 6/);
    expect(text).toMatch(/Not taken The failed check/);
    expect(text).toMatch(/If it fails again, it goes back to “Build the retry queue”\./);
  });

  const withoutAWayBack = (command: string) => (work: WorkView) => ({
    ...work,
    workflow: work.workflow && {
      ...work.workflow,
      loops: [],
      steps: work.workflow.steps.map((step) =>
        step.kind === "check" ? { ...step, command } : step,
      ),
    },
  });

  it("says that the same check may fail again where nothing leads back", async () => {
    const change = withoutAWayBack("npm test -- notify");
    await using _screen = await opened("result-failed", change);
    const same = "The files and the command are the same as then, so it may fail again.";
    await expect.element(box.getByText(same)).toBeVisible();
    await expect.element(box.getByText(/goes back/)).not.toBeInTheDocument();
  });

  it("does not say so of another command", async () => {
    const change = withoutAWayBack("npm test -- notify refunds");
    await using _screen = await opened("result-failed", change);
    await expect.element(box.getByText("The failed check")).toBeVisible();
    await expect.element(box.getByText(/fail again/)).not.toBeInTheDocument();
  });

  it("offers any step when none can be recommended", async () => {
    await using _screen = await opened("result-ended");
    expect(names()).toEqual(["Run it again", "Start from a step", "Copy with a new goal"]);
  });
});

describe("what cannot be done", () => {
  const none: StartPlaces = {
    number: 2,
    version: 1,
    goal: "",
    recommended: null,
    places: ["read", "tests"].map((stepId) => ({
      stepId,
      canStart: false,
      why: "The files from right before this step were not saved, so nobody can start from there.",
      nextAction: "Choose an earlier step, or press “Run it again”.",
    })),
  };

  it("says why no step of an old run can be the start, and still offers the rest", async () => {
    const live = liveExample("result-old", () => ({ startPlaces: async () => none }));
    await using _screen = await live.show({ whole: "result" });
    await button.click();
    const from = way(/^Start from a step/);
    await expect.element(from).toBeDisabled();
    const why = /No step of this run can be the start\. “Notification tests”: .* were not saved/;
    await expect.element(from.getByText(why)).toBeVisible();
    await expect.element(way(/^Run it again/)).toBeVisible();
  });

  it("says that only one run can work while the other path is open", async () => {
    const live = liveExample("result");
    live.changeWork((work) => ({
      ...work,
      runs: work.runs.flatMap((run) => [
        run,
        { ...run, runId: "other", path: "second", state: "running", endedAt: null },
      ]),
    }));
    await using _screen = await live.show({ whole: "result", runId: "result-run-1" });
    await button.click();
    await expect.element(box.getByText(/Only one run can work at a time/)).toBeVisible();
    expect(names()).toEqual([]);
  });

  it("is not there before the end of a run", async () => {
    await using _screen = await liveExample("running").show();
    await expect.element(page.getByRole("tab", { name: "Plan", exact: true })).toBeVisible();
    await expect.element(button).not.toBeInTheDocument();
  });
});

describe("on a phone", () => {
  it("shows every way whole or lets it be scrolled to", async () => {
    const live = liveExample("result-failed");
    await using _screen = await live.show({ whole: "result" }, 390, 640);
    await button.click();
    await expect.element(box).toBeVisible();
    const { left, right, top, bottom } = box.element().getBoundingClientRect();
    expect([left >= 0, right <= innerWidth, top >= 0, bottom <= innerHeight]).toEqual(
      Array(4).fill(true),
    );
    way(/^Copy with a new goal/)
      .element()
      .scrollIntoView();
    await expect.element(way(/^Copy with a new goal/)).toBeInViewport({ ratio: 1 });
  });
});
