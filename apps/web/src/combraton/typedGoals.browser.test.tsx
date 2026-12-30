// A new goal that is typed and not sent yet: no run that begins meanwhile and no save on its way loses it,
// and it holds back a close of the page only as long as somebody can find it.
import type { WorkView } from "@combraton/drawing/views";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";
import { isHeldBack, places } from "./unsavedPlaces";

const plan = page.getByRole("complementary", { name: "The whole workflow" });
const field = plan.getByRole("textbox", { name: "The goal" });
const change = plan.getByRole("button", { name: "Change the goal" });
const save = plan.getByRole("button", { name: "Save", exact: true });
const asks = page.getByRole("dialog", { name: "Copy with a new goal" });
const newGoal = asks.getByRole("textbox", { name: "The new goal" });
const cancel = asks.getByRole("button", { name: "Cancel" });

const typed = "A long new goal that took a minute";

/** The same work after a run began by the clock or in a second window. */
const withNewRun = (work: WorkView): WorkView => ({
  ...work,
  state: "running",
  runs: work.runs.map((one) => ({ ...one, runId: "run-5", state: "running", endedAt: null })),
});

async function openWindow() {
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("button", { name: /^Copy with a new goal/ }).click();
}

describe("the goal of a copy that is still to be made", () => {
  it("stays in its open window when another run begins", async () => {
    const live = liveExample("result");
    await using _screen = await live.show({ whole: "result" });
    await openWindow();
    await newGoal.fill(typed);
    live.changeWork(withNewRun);
    await expect.element(plan.getByText("Working", { exact: true })).toBeInTheDocument();
    await expect.element(newGoal).toHaveValue(typed);
    await cancel.click();
  });

  it("holds back a close of the page until the person cancels", async () => {
    await using _screen = await liveExample("result").show({ whole: "result" });
    await openWindow();
    await expect.element(newGoal).toBeVisible();
    expect(isHeldBack()).toBe(false);
    await newGoal.fill(typed);
    expect(isHeldBack()).toBe(true);
    expect(places()).toEqual(["The goal in “Copy with a new goal”"]);
    await cancel.click();
    await expect.element(asks).not.toBeInTheDocument();
    expect(isHeldBack()).toBe(false);
    await openWindow();
    await expect.element(newGoal).not.toHaveValue(typed);
    await cancel.click();
  });

  it("is forgotten once the copy is made, and takes no letter while it is", async () => {
    let answer = () => undefined as void;
    const waits = new Promise<void>((resolve) => (answer = resolve));
    const live = liveExample("result", () => ({
      copyWork: async () => {
        await waits;
        return { workId: "copy" };
      },
    }));
    await using _screen = await live.show({ whole: "result" });
    await openWindow();
    await newGoal.fill(typed);
    await asks.getByRole("button", { name: "Make the copy" }).click();
    await expect.element(newGoal).toHaveAttribute("readonly");
    expect(isHeldBack()).toBe(true);
    answer();
    await expect.element(asks).not.toBeInTheDocument();
    expect(isHeldBack()).toBe(false);
  });
});

describe("the goal in the Plan of a copy", () => {
  it("keeps what is typed while a save is on its way", async () => {
    let answer = () => undefined as void;
    const asked: string[] = [];
    const live = liveExample("copy", (base) => ({
      // The page keeps what was typed by this call, and each test begins with nothing typed.
      changeWorkflow: (input) => base.changeWorkflow(input),
      changeCopyGoal: async ({ goal }) => {
        asked.push(goal);
        await new Promise<void>((resolve) => (answer = resolve));
        live.changeWork((work) => ({ ...work, goal, version: work.version + 1 }));
        return {};
      },
    }));
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("First");
    await save.click();
    await expect.poll(() => asked).toEqual(["First"]);
    await field.click();
    await userEvent.keyboard("{End} and more");
    answer();
    await expect.element(save).toBeEnabled();
    await expect.element(field).toHaveValue("First and more");
    // The goal that the server has now is the person's own.
    await expect.element(plan.getByText(/It was changed somewhere else/)).not.toBeInTheDocument();
    expect(isHeldBack()).toBe(true);
    await save.click();
    await expect.poll(() => asked).toEqual(["First", "First and more"]);
    answer();
    await expect.element(field).not.toBeInTheDocument();
    expect(isHeldBack()).toBe(false);
  });

  it("does not hold back a close any more once a run has begun in another window", async () => {
    const live = liveExample("copy", (base) => ({
      changeWorkflow: (input) => base.changeWorkflow(input),
    }));
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill(typed);
    expect(isHeldBack()).toBe(true);
    const runs = works.get("copied")?.runs ?? [];
    live.changeWork((work) => ({ ...work, state: "done", runs }));
    await expect.element(field).not.toBeInTheDocument();
    await expect.poll(isHeldBack).toBe(false);
  });
});
