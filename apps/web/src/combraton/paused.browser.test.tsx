// A run that stands still, and stopping what works.
import { CallError, type RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { aMoment, liveExample } from "./liveExample";

describe("after a check or a review did not pass", () => {
  it("says what each way on does, and puts sending it back first", async () => {
    const live = liveExample("failed");
    await using screen = await live.show({ stepId: "tests" });
    const goOn = screen.getByRole("button", { name: "Go on without this proof" });
    await expect.element(goOn).not.toHaveClass("bg-primary");
    const send = screen.getByRole("button", { name: "Send it back with this note" });
    await expect.element(send).toHaveClass("bg-primary");
    await expect
      .element(
        screen.getByText("Your note goes to “Build the retry queue”. Then this check runs again."),
      )
      .toBeVisible();
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, stepId: "review" } }));
    // The question is at the other step now, and only there.
    await expect.element(goOn).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Decide what to do" }).click();
    await expect
      .element(
        screen.getByText("Your note goes to “Build the retry queue”. Then this review runs again."),
      )
      .toBeVisible();
    await screen.getByRole("button", { name: "Go on without this approval" }).click();
    await aMoment();
    expect(live.sent).toEqual([
      { call: "continueRun", input: { runId: "failed-run-1", redo: false, note: "" } },
    ]);
  });

  it("sends a note only with words in it, and runs it again without one", async () => {
    const live = liveExample("failed");
    await using screen = await live.show({ stepId: "tests" });
    const send = screen.getByRole("button", { name: "Send it back with this note" });
    await expect.element(send).toBeDisabled();
    await screen.getByRole("textbox", { name: "A note for the new try" }).fill("  ");
    await expect.element(send).toBeDisabled();
    await screen.getByRole("button", { name: "Run the check again" }).click();
    await aMoment();
    expect(live.sent).toEqual([
      { call: "continueRun", input: { runId: "failed-run-1", redo: true, note: "" } },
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

  it("begins without a note when the next pause comes at once", async () => {
    const live = liveExample("failed");
    await using screen = await live.show({ stepId: "tests" });
    const note = screen.getByRole("textbox", { name: "A note for the new try" });
    await note.fill("Save the key first");
    await screen.getByRole("button", { name: "Send it back with this note" }).click();
    await aMoment();
    const again = screen.getByRole("button", { name: "Run the check again" });
    await expect.element(again).toBeDisabled();
    const text = "It failed once more.";
    live.change((run) => ({ ...run, pause: run.pause && { ...run.pause, text } }));
    await expect.element(again).toBeEnabled();
    await expect.element(note).toHaveValue("");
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
