// A run that began from a step of an older one says so wherever a result stands that it did not make,
// and what the server would turn down there, or in an old run, is off with the reason and a way on.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box, chat, said } from "./askExample";
import { liveExample } from "./liveExample";
import { oldLine, saysOld, workflow } from "./runsExample";

const card = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}\\.`) });
const textIn = (element: Element | null) => (element?.textContent ?? "").replace(/\s+/g, " ");
const textOf = (selector: string) => textIn(document.querySelector(selector));

describe("a run from a step", () => {
  it("says over its drawing where it began, and leads to the older run", async () => {
    await using _screen = await liveExample("from-step").show();
    const main = page.getByRole("main");
    await expect.element(main.getByText("Run 5 began from step 5.")).toBeVisible();
    await expect.element(main.getByText("Steps 1 to 4 are taken over from run 4.")).toBeVisible();
    await main.getByRole("button", { name: "Open run 4" }).click();
    await saysOld(4);
    await expect.element(main.getByText(/began from step/)).not.toBeInTheDocument();
  });

  it("does not count a step that the work was sent back to since", async () => {
    const live = liveExample("from-step");
    live.change((run) => ({
      ...run,
      steps: run.steps.map((one) => (one.stepId === "window" ? { ...one, reused: false } : one)),
    }));
    await using _screen = await live.show();
    await expect.element(page.getByText("Steps 1 to 3 are taken over from run 4.")).toBeVisible();
  });

  it("says it on each card, also of an answer", async () => {
    await using _screen = await liveExample("from-step").show();
    await expect.element(card("Plan the retry rules")).toBeVisible();
    for (const step of ["read", "errors", "plan", "window"]) {
      expect(textOf(`[data-step='${step}']`)).toMatch(/Taken over from run 4$/);
    }
    expect(textOf("[data-step='build']")).not.toMatch(/Taken over/);
  });

  it("says it in the panel of the step, and nowhere speaks of a first path", async () => {
    await using _screen = await liveExample("from-step").show({ stepId: "plan" });
    await expect
      .element(page.getByText("Taken over from run 4. It did not run here."))
      .toBeVisible();
    expect(document.body.textContent).not.toMatch(/first path/);
  });
});

describe("its chat", () => {
  const taken = chat.getByRole("region", { name: "Taken over from run 4" });
  const line = said(/You started from step 5, “Build the retry queue”\.$/);
  const rows = () => [...taken.element().querySelectorAll("li")].map(textIn);

  it("begins with the step it was started from, and what each step handed on", async () => {
    await using _screen = await liveExample("from-step").show();
    await expect.element(line).toBeVisible();
    expect(textIn(line.element())).toMatch(/^24 Dec, \d\d:\d\dYou started from step 5/);
    // The state of each one stands on its small button, for those who do not see the dot.
    expect(rows()).toEqual([
      // The letter is the sign of the agent.
      "CRead how sending worksTaken over from run 4 now where messages are sent",
      "XLook at sending errorsTaken over from run 4 now what failed before",
      "CPlan the retry rulesTaken over from run 4 now retry rules",
      "How long to tryTaken over from run 4 now You chose 6 hours.",
    ]);
    await expect
      .element(
        taken.getByText("These steps do not run again. Their time does not count for this run."),
      )
      .toBeVisible();
    // The examples stay below it until somebody asks something.
    await expect.element(said("Ask about all seven steps at once")).toBeVisible();
    await taken.getByRole("button", { name: /^Plan the retry rules/ }).click();
    await expect
      .element(page.getByRole("complementary", { name: "Plan the retry rules" }))
      .toBeVisible();
  });

  it("keeps both, once, after the first words", async () => {
    await using _screen = await asking("from-step").show();
    await box.fill("Will the plan be written again?");
    await userEvent.keyboard("{Enter}");
    await expect.element(said("Ask about all seven steps at once")).not.toBeInTheDocument();
    await expect.element(line).toBeVisible();
    await expect.element(taken).toBeVisible();
    expect(said("The run began.").elements()).toHaveLength(0);
  });

  it("says what can send the work back, and that changed files are part of this run", async () => {
    const live = liveExample("from-step");
    live.change((run) => ({
      ...run,
      begunFrom: { runId: "from-step-run-4", number: 4, stepId: "review" },
      steps: run.steps.map((one) =>
        one.stepId === "build" ? { ...one, state: "done", reused: true, endedAt: null } : one,
      ),
    }));
    await using _screen = await live.show();
    await expect
      .element(
        taken.getByText(
          "These steps do not run again unless “Review the change” or “Notification tests” sends the work back to “Build the retry queue”. Their time does not count for this run, and the files they changed are part of it.",
        ),
      )
      .toBeVisible();
  });

  it("leaves out a step that ran here since, and speaks of the past after the end", async () => {
    const live = liveExample("from-step");
    live.change((run) => ({
      ...run,
      state: "done",
      endedAt: "2026-12-24T11:00:00.000Z",
      steps: run.steps.map((one) => ({
        ...one,
        state: "done",
        reused: one.stepId === "read",
      })),
    }));
    await using _screen = await live.show({ whole: "chat" });
    await expect
      .element(
        taken.getByText("This step did not run again. Its time does not count for this run."),
      )
      .toBeVisible();
    expect(rows()).toHaveLength(1);
  });

  it("is as before in a run from the first step", async () => {
    await using _screen = await asking("ask-new").show();
    await expect.element(said("Ask about all seven steps at once")).toBeVisible();
    expect(chat.getByText(/You started from/).elements()).toHaveLength(0);
  });
});

describe("a new path", () => {
  const step = page.getByRole("complementary", { name: "Plan the retry rules" });
  const redo = page.getByRole("button", { name: "Redo this step" });
  const fromHere = page.getByRole("button", { name: "Start from this step" });

  it("cannot do a step again that is from an older run, and says where that goes", async () => {
    await using _screen = await liveExample("from-step").show({ stepId: "plan" });
    await expect.element(redo).toBeDisabled();
    await expect.element(step.getByText(/^This run took this step over from run 4/)).toBeVisible();
    await expect.element(step.getByRole("button", { name: "Branch from here" })).toBeEnabled();
    await step.getByRole("button", { name: "Open it in run 4" }).click();
    await saysOld(4);
    await expect.element(step).toBeVisible();
  });

  it("cannot leave an old run, where the same button starts a new run", async () => {
    const live = liveExample("runs");
    live.change((run) => ({ ...run, state: "done", endedAt: "2026-12-24T11:00:00.000Z" }));
    await using _screen = await live.show({ runId: "runs-run-3", stepId: "build" });
    await expect.element(redo).not.toBeInTheDocument();
    await expect
      .element(page.getByText("This is an old run, so what goes on from it is a new run."))
      .toBeVisible();
    await fromHere.click();
    await expect.element(page.getByRole("heading", { name: "Start from step 5" })).toBeVisible();
  });

  it("is offered by no key and on no receipt of an old run", async () => {
    const live = liveExample("runs");
    await using screen = await live.show({ runId: "runs-run-3" });
    await expect.element(oldLine).toBeVisible();
    await expect.element(workflow).toBeVisible();
    (document.querySelector("[data-step='build'] button") as HTMLElement).focus();
    await userEvent.keyboard("b");
    await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
    await screen[Symbol.asyncDispose]();
    await using _receipt = await liveExample("runs").show({ page: "receipt", runId: "runs-run-3" });
    await expect.element(page.getByRole("heading", { name: "Receipt", level: 1 })).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Branch from a step" }))
      .not.toBeInTheDocument();
  });
});
