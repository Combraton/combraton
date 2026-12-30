// "Run it again": the question before another run. It says what the new run knows and what it does not,
// and nothing starts before Run is pressed.
import { CallError, type RunAgain, type WorkView } from "@combraton/drawing/views";
import { toldAgain } from "@combraton/web/examples/more-runs.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { again, aQuestion, question, run } from "./againExample";
import { aMoment, liveExample } from "./liveExample";
import { untilRead } from "./pressRun";

const button = (name: string | RegExp) => question.getByRole("button", { name });
const says = (words: string | RegExp) => expect.element(question.getByText(words)).toBeVisible();
const saysNot = (words: string | RegExp) =>
  expect.element(question.getByText(words)).not.toBeInTheDocument();
const foot = page.getByRole("region", { name: "After the run" });

describe("the way there and back", () => {
  it("leads from the Result to the question, and starts nothing", async () => {
    const { began, live } = aQuestion();
    await using _screen = await live.show({ whole: "result" });
    await foot.getByRole("button", { name: "Start again" }).click();
    await page.getByRole("button", { name: /^Run it again/ }).click();
    await expect.element(question.getByRole("heading", { name: "Run it again" })).toHaveFocus();
    await expect.element(page.getByText("This is how run 5 will begin.")).toBeVisible();
    await expect.element(page.getByText("Run 5, not started")).toBeVisible();
    await expect.element(page.getByText("5 agents, 1 check, stops 1 time for you")).toBeVisible();
    // The last run finished. Nothing of it stands on the cards of the new one.
    const build = page.getByRole("button", {
      name: /^Build the retry queue\. Codex\. Not started/,
    });
    await expect.element(build).toBeVisible();
    expect(page.getByRole("button", { name: /Finished|passed|Answered/ }).elements()).toEqual([]);
    expect(began).toHaveLength(0);
  });

  it("has the ring of the keyboard on its title only for a person who came with the keyboard", async () => {
    const title = question.getByRole("heading", { name: "Run it again" });
    const hasRing = () => title.element().matches(":focus-visible");
    const wayThere = page.getByRole("button", { name: /^Run it again/ });
    await using _screen = await aQuestion().live.show({ whole: "result" });
    await foot.getByRole("button", { name: "Start again" }).click();
    await wayThere.click();
    await expect.element(title).toHaveFocus();
    expect(hasRing()).toBe(false);
    await button("Cancel").click();
    await foot.getByRole("button", { name: "Start again" }).click();
    await expect.element(wayThere).toBeVisible();
    wayThere.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(title).toHaveFocus();
    expect(hasRing()).toBe(true);
  });

  it.each([
    ["Escape", () => userEvent.keyboard("{Escape}")],
    ["Cancel", () => button("Cancel").click()],
    ["the line over it", () => button("Back to the result").click()],
  ] as const)("goes back to the Result with %s", async (_which, back) => {
    const { began, live } = aQuestion();
    await using _screen = await live.show(again);
    await expect.element(run).toBeEnabled();
    await back();
    await expect.element(foot.getByRole("button", { name: "Start again" })).toHaveFocus();
    expect(began).toHaveLength(0);
  });

  it("shows what a step will be told, and comes back to the question", async () => {
    await using _screen = await aQuestion().live.show(again);
    await page.getByRole("button", { name: /^Build the retry queue/ }).click();
    const step = page.getByRole("complementary", { name: "Build the retry queue" });
    await expect
      .element(step.getByText(/Build the retry queue to the approved plan/))
      .toBeVisible();
    await step.getByRole("button", { name: "Back to “Run it again”" }).click();
    await expect.element(question).toBeVisible();
    await page.getByRole("button", { name: /^Build the retry queue/ }).click();
    await expect.element(step).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(question).toBeVisible();
  });

  it("lies over the drawing on a phone, with a way to it and back", async () => {
    await using _screen = await aQuestion().live.show(again, 390, 700);
    await expect.element(run).toBeInViewport({ ratio: 1 });
    await button("Show the drawing").click();
    await expect.element(question).not.toBeInTheDocument();
    await expect.element(page.getByText("This is how run 5 will begin.")).toBeVisible();
    await page.getByRole("button", { name: "Back to the question" }).click();
    await expect.element(question).toBeVisible();
  });
});

const own = (work: WorkView, change: Partial<WorkView["runs"][number]>): WorkView => ({
  ...work,
  runs: work.runs.map((one) => ({ ...one, ...change })),
});

describe("what it says", () => {
  it("tells what happens, and the goal", async () => {
    await using _screen = await aQuestion().live.show(again);
    await says("All 7 steps run, from the first one");
    await says("It works in its own new copy of your folder");
    await says("Run 4 and its result stay in the list");
    await says(/^When a pickup message fails, try again later/);
    await saysNot(/another goal/);
  });

  it("tells the step of a chat from those that run", async () => {
    const { live } = aQuestion();
    live.changeWork((work) => ({
      ...work,
      startedFromChat: { chatId: "a-chat", stepId: "read" },
    }));
    await using _screen = await live.show(again);
    await says("6 of 7 steps run. “Read how sending works” is your chat, and is taken over");
    await saysNot(/All 7 steps/);
  });

  it("says when the goal is another one", async () => {
    const { live } = aQuestion();
    live.changeWork((work) => own(work, { goal: "An older goal." }));
    await using _screen = await live.show(again);
    await says("Run 4 had another goal.");
  });

  it("speaks of the last run, also to somebody who comes from an older one", async () => {
    const { live } = aQuestion();
    live.changeWork((work) => ({
      ...work,
      runs: [
        ...work.runs.map((one) => ({ ...one, runId: "older", goal: "An older goal." })),
        ...work.runs,
      ],
    }));
    await using _screen = await live.show({ ...again, runId: "older" });
    await says("Run 4 and its result stay in the list");
    await saysNot(/another goal/);
  });

  type Changes = RunAgain["last"]["paths"][number]["changes"];
  it.each<readonly [Changes, string, string]>([
    [
      "notInYourFolder",
      "Run 4 is not in your folder yet.",
      "The new run does not know its changes. You can still merge run 4 later.",
    ],
    ["inYourFolder", "Run 4 is in your folder.", "The new run begins with its changes."],
    [
      "removed",
      "You removed the folder of run 4.",
      "Its changes were not merged, and the new run does not know them.",
    ],
    [
      "unknown",
      "Nobody can tell now whether run 4 has changes that are not in your folder.",
      "The new run knows only what is in your folder.",
    ],
  ])("says of a last run that is %s: %s", async (changes, title, rest) => {
    const { live } = aQuestion({ changes });
    await using _screen = await live.show(again);
    await says(title);
    await says(rest);
  });

  it("says nothing of a last run that changed no file", async () => {
    await using _screen = await aQuestion({ changes: "nothingChanged" }).live.show(again);
    await says("Run 4 and its result stay in the list");
    await saysNot(/in your folder/);
  });

  it("names the files that the last run left outside", async () => {
    const outside = ["~/Desktop/retries/cause.md", "~/Desktop/retries/old.csv"].map(
      (path) =>
        ({
          path,
          what: "",
          stepId: "build",
          name: "Build the retry queue",
          state: "there",
          opens: null,
          kind: "file",
          size: 12,
          changedAt: null,
          changedSinceStart: true,
        }) as const,
    );
    await using _screen = await aQuestion({ told: { outside } }).live.show(again);
    await says("Run 4 left 2 files outside your project.");
    await says("~/Desktop/retries/cause.md");
    await says("~/Desktop/retries/old.csv");
  });

  it("does not hide that nobody could look outside", async () => {
    await using _screen = await aQuestion({ told: { outside: null } }).live.show(again);
    await says("Nobody can tell now whether run 4 left files outside your project.");
  });

  it("says what is different in the drawing since the last run", async () => {
    const what = "Claude Code now does “Build the retry queue”.";
    const { live } = aQuestion({ told: { drawingChanged: [{ runId: "result-run-1", what }] } });
    await using _screen = await live.show(again);
    await says("The drawing is not the same as in run 4.");
    await says(what);
  });
});

describe("Run", () => {
  it("starts one run, also with two presses, and then shows it", async () => {
    const { began, live, start } = aQuestion({ waits: true });
    await using _screen = await live.show(again);
    await untilRead();
    await run.dblClick();
    await expect.element(button("Starting…")).toBeVisible();
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await aMoment();
    expect(began).toEqual([{ workId: "result", seen: 1, number: 5, goal: expect.any(String) }]);
    // The news of the new run can come before the answer. It is no other run.
    live.changeWork((work) => own(work, { runId: "run-5", state: "running", endedAt: null }));
    await saysNot(/has begun/);
    start();
    await expect.element(question).not.toBeInTheDocument();
    const workflow = page.getByRole("complementary", { name: "The whole workflow" });
    await expect.element(workflow.getByText("Working", { exact: true })).toBeVisible();
  });

  it("is off until the server has said what the run would be", async () => {
    const live = liveExample("result", () => ({ toRunAgain: () => new Promise(() => undefined) }));
    await using _screen = await live.show(again);
    await says("Looking at the last run…");
    await expect.element(run).toBeDisabled();
  });

  it("is off while the answer is about an older drawing than the page shows", async () => {
    const { live } = aQuestion();
    await using _screen = await live.show(again);
    await expect.element(run).toBeEnabled();
    live.changeWork((work) => ({ ...work, version: 2 }));
    await expect.element(run).toBeDisabled();
  });

  it("shows why the server refuses, and starts nothing", async () => {
    const problem = new CallError({
      reason: "notNow",
      message: "This drawing has changed since you looked at it.",
      nextAction: "Look at it again, then press “Run it again”.",
    });
    const { live } = aQuestion({ refuses: problem });
    await using _screen = await live.show(again);
    await untilRead();
    await run.click();
    await says(problem.message);
    await expect.element(run).toBeEnabled();
  });

  it("asks how to prepare a folder where nobody was asked, and then starts", async () => {
    const problem = new CallError({
      reason: "setupNeeded",
      message: "Not known.",
      nextAction: "Say it.",
    });
    const { began, live } = aQuestion({ refuses: problem });
    await using _screen = await live.show(again);
    await untilRead();
    await run.click();
    await page.getByRole("button", { name: "Save and run" }).click();
    await expect.poll(() => began.length).toBe(2);
    expect(began[1]).toEqual(began[0]);
  });

  it("gives way when another run begins meanwhile, and leads to that one", async () => {
    const { began, live } = aQuestion();
    await using _screen = await live.show(again);
    await expect.element(run).toBeEnabled();
    live.changeWork((work) => own(work, { runId: "other", state: "running", endedAt: null }));
    await says("Another run has begun.");
    await says(/Only one run can work at a time/);
    await expect.element(run).not.toBeInTheDocument();
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    await button("Go to that run").click();
    await expect.element(question).not.toBeInTheDocument();
    expect(began).toHaveLength(0);
  });

  it("says why no run can begin at all", async () => {
    const refusal = new CallError({
      reason: "notNow",
      message: "This work is in the archive.",
      nextAction: "Unarchive it first.",
    });
    const live = liveExample("result", () => ({ toRunAgain: () => Promise.reject(refusal) }));
    await using _screen = await live.show(again);
    await says("This work is in the archive.");
    await expect.element(run).toBeDisabled();
    expect(await toldAgain()({ workId: "result" })).toMatchObject({ number: 5 });
  });
});
