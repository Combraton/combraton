// A run that stands still, and stopping what works.
import { CallError, type RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

describe("after a check or a review did not pass", () => {
  it("says that going on is without it, and puts another try first", async () => {
    const live = liveExample("failed");
    await using screen = await live.show();
    const goOn = screen.getByRole("button", { name: "Go on without this proof" });
    await expect.element(goOn).not.toHaveClass("bg-primary");
    await expect
      .element(screen.getByRole("button", { name: "Redo with a note" }))
      .toHaveClass("bg-primary");
    await expect
      .element(
        screen.getByText(
          "Your note goes to the agent before this check. Then the check runs again.",
        ),
      )
      .toBeVisible();
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, stepId: "review" } }));
    await expect
      .element(
        screen.getByText(
          "Your note goes to the agent before this review. Then the review runs again.",
        ),
      )
      .toBeVisible();
    await screen.getByRole("button", { name: "Go on without this approval" }).click();
    await aMoment();
    expect(live.sent).toEqual([
      { call: "continueRun", input: { runId: "failed-run-1", redo: false, note: "" } },
    ]);
  });
});

describe("a button that has worked once", () => {
  it("stays off while the pause is the same, and works for the next one", async () => {
    const live = liveExample("prepare-failed");
    await using screen = await live.show();
    const goOn = screen.getByRole("button", { name: "Try again" });
    await goOn.click();
    await expect.element(goOn).toBeDisabled();
    // Another update of the run, sent before the server has gone on.
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause } }));
    await aMoment();
    await expect.element(goOn).toBeDisabled();
    let paused: RunView["pause"] = null;
    live.change((run) => {
      paused = run.pause;
      return { ...run, pause: null };
    });
    await expect.element(goOn).not.toBeInTheDocument();
    live.change((run) => ({ ...run, pause: paused }));
    await expect.element(goOn).toBeEnabled();
  });

  it("closes the note when the next pause comes at once", async () => {
    const live = liveExample("failed");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Redo with a note" }).click();
    await userEvent.keyboard("Save the key first");
    await screen.getByRole("button", { name: "Redo the step" }).click();
    await aMoment();
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, stepId: "review" } }));
    await expect
      .element(screen.getByPlaceholder(/^What should be different this time\?/))
      .not.toBeInTheDocument();
    await expect.element(screen.getByRole("button", { name: "Redo with a note" })).toBeEnabled();
  });

  it("works again for the step that is opened next", async () => {
    const live = liveExample("running");
    await using screen = await live.show({ stepId: "read" });
    const stop = screen.getByRole("complementary").getByRole("button", { name: "Stop" });
    await stop.click();
    await expect.element(stop).toBeDisabled();
    await screen.getByRole("button", { name: /^Look at sending errors\./ }).click();
    await expect.element(stop).toBeEnabled();
  });
});

describe("stopping", () => {
  it("says in the panel why a step did not stop", async () => {
    const live = liveExample("running", () => ({
      stopStep: async () => {
        throw new CallError({
          reason: "failed",
          message: "The agent did not stop.",
          nextAction: "Try again.",
        });
      },
    }));
    await using screen = await live.show({ stepId: "read" });
    const panel = screen.getByRole("complementary");
    await panel.getByRole("button", { name: "Stop" }).click();
    await expect.element(panel.getByText("The agent did not stop.")).toBeVisible();
  });

  it("is offered while a step waits for an answer", async () => {
    const live = liveExample("permission");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Stop", exact: true }).click();
    await aMoment();
    expect(live.sent).toEqual([
      { call: "stopStep", input: { runId: "permission-run-1", stepId: "build" } },
    ]);
  });

  it("is offered for what still works while the run is paused", async () => {
    const live = liveExample("stopped");
    live.change((run) => ({
      ...run,
      steps: run.steps.map((one) =>
        one.stepId === "errors" ? { ...one, state: "working", endedAt: null } : one,
      ),
    }));
    await using screen = await live.show({ stepId: "errors" });
    await expect
      .element(screen.getByRole("complementary").getByRole("button", { name: "Stop" }))
      .toBeVisible();
    await screen.getByRole("button", { name: "Stop what still works" }).click();
    await aMoment();
    expect(live.sent).toEqual([
      { call: "stopStep", input: { runId: "stopped-run-1", stepId: "errors" } },
    ]);
  });
});
