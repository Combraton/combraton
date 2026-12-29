// Following a run into its steps, and repairing it, with the mouse and the keyboard.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

describe("a failed step", () => {
  it("leads from what went wrong to the lines of the chat that failed", async () => {
    const live = liveExample("agent-failed");
    await using screen = await live.show({ stepId: "build" });
    const panel = screen.getByRole("complementary");
    await panel.getByRole("button", { name: "Go to it" }).click();
    await expect
      .element(panel.getByRole("button", { name: "Problems" }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(panel.getByText("I will add a queue with one row per parcel and event."))
      .not.toBeInTheDocument();
    await expect.element(panel.getByText(/The app shows its own chat here/)).toBeVisible();
    await expect.poll(() => document.activeElement?.textContent).toContain("npm test -- notify");
  });

  it("shows of a failed check the line that failed at once, and the rest when asked", async () => {
    await using screen = await liveExample("check-failed").show({ stepId: "tests" });
    const printed = screen.getByRole("region", { name: "What it prints" });
    const failing = printed.getByText(/^✗ test\/notify\/restart/);
    await expect.element(screen.getByText("The last 8 of 58 lines")).toBeVisible();
    await expect.element(failing).toHaveAttribute("data-failing");
    const box = printed.element().getBoundingClientRect();
    const line = failing.element().getBoundingClientRect();
    expect(line.top >= box.top && line.bottom <= box.bottom).toBe(true);
    await screen.getByRole("button", { name: "Show all" }).click();
    await expect.element(screen.getByText("58 lines", { exact: true })).toBeVisible();
    await expect.element(printed).toHaveFocus();
    await expect.element(printed.getByText("> vitest run notify")).toBeInTheDocument();
    // The line is further down now, and there is a way back to it as long as it is out of sight.
    const back = screen.getByRole("button", { name: "Go to the failing line" });
    await back.click();
    await expect.element(failing).toHaveFocus();
    await expect.element(back).not.toBeInTheDocument();
    printed.element().scrollTop = 0;
    await expect.element(back).toBeVisible();
  });

  it("leads to a failing line that is further up than the last lines", async () => {
    const more = Array.from({ length: 300 }, (_, at) => `line ${at}`);
    const live = liveExample("failed", (base) => ({
      stepDetails: async (input) => ({
        ...(await base.stepDetails(input)),
        command: {
          command: "make",
          exitCode: 2,
          output: ["× the first one", ...more].join("\n"),
          lastLines: { text: more.slice(-200).join("\n"), isCut: true },
        },
      }),
    }));
    await using screen = await live.show({ stepId: "tests" });
    await expect.element(screen.getByText("line 299")).toBeInTheDocument();
    await screen.getByRole("button", { name: "Go to the failing line" }).click();
    await expect.poll(() => document.activeElement?.textContent).toBe("× the first one");
  });
});

describe("the report to copy for debugging", () => {
  it("is read, and can be changed, before anything is copied", async () => {
    const live = liveExample("agent-failed");
    await using screen = await live.show({ stepId: "build" });
    await screen.getByRole("button", { name: "Copy for debugging" }).click();
    const report = screen.getByRole("textbox", { name: "Read it before you share it" });
    await expect.element(report).toHaveFocus();
    expect((report.element() as HTMLTextAreaElement).value).toContain(
      "Step: Build the retry queue",
    );
    expect(live.sent).toEqual([]);
    await userEvent.fill(report, "only this");
    await screen.getByRole("button", { name: "Copy", exact: true }).click();
    await expect.poll(() => live.sent).toEqual([{ call: "copyText", input: "only this" }]);
    await expect.element(screen.getByRole("button", { name: "Copied" })).toBeVisible();
    await userEvent.fill(report, "something else");
    await expect.element(screen.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
    (report.element() as HTMLTextAreaElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(report).not.toBeInTheDocument();
    // Escape closed the report only, not the panel behind it.
    await expect.element(screen.getByRole("complementary")).toBeVisible();
  });

  it("closes alone at Escape also with the keyboard on a button", async () => {
    const live = liveExample("agent-failed");
    await using screen = await live.show({ stepId: "build" });
    await screen.getByRole("button", { name: "Copy for debugging" }).click();
    const dialog = screen.getByRole("dialog");
    (dialog.getByRole("button", { name: "Close" }).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(screen.getByRole("complementary")).toBeVisible();
  });
});

describe("another try of a step", () => {
  it("says before the click that the files go back, and sends the note", async () => {
    const live = liveExample("stopped");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Decide what to do" }).click();
    await screen.getByRole("button", { name: "Redo with a note" }).click();
    await expect
      .element(screen.getByRole("textbox", { name: "A note for the new try" }))
      .toHaveAccessibleDescription(
        "The files go back to how they were before this step. What you changed in the run's folder since then goes too.",
      );
    await userEvent.keyboard("Save the key first");
    await screen.getByRole("button", { name: "Redo the step" }).click();
    await expect
      .poll(() => live.sent)
      .toEqual([
        {
          call: "continueRun",
          input: { runId: "stopped-run-1", redo: true, note: "Save the key first" },
        },
      ]);
  });
});

describe("a command that makes a new copy ready and fails", () => {
  it("is changed from the keyboard, and then the run goes on", async () => {
    const live = liveExample("prepare-failed");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Change the command" }).click();
    const command = screen.getByRole("textbox", { name: "Command that makes a new copy ready" });
    await expect.element(command).toHaveFocus();
    await userEvent.fill(command, "npm ci");
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => live.sent)
      .toEqual([
        { call: "continueRun", input: { runId: "prepare-failed-run-1", redo: false, note: "" } },
      ]);
    await expect.element(command).not.toBeInTheDocument();
  });
});

describe("all steps on one line of time", () => {
  it("opens a step from the keyboard, and stays on the page when it is closed", async () => {
    const live = liveExample("failed");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "All steps" }).click();
    await screen.getByRole("button", { name: "Times" }).click();
    const row = screen.getByRole("button", {
      name: /^Plan the retry rules\. Claude Code\. Finished\./,
    });
    (row.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const panel = screen.getByRole("complementary");
    await expect.element(panel.getByText("Plan the retry rules")).toBeVisible();
    (panel.getByRole("button").first().element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect.element(screen.getByRole("heading", { name: "All steps" })).toBeVisible();
    await expect.element(row).toHaveFocus();
  });
});

it("has one button to copy a report on every tab of a step", async () => {
  await using screen = await liveExample("done").show({ stepId: "build" });
  const panel = screen.getByRole("complementary");
  const copy = panel.getByRole("button", { name: "Copy for debugging" });
  for (const tab of [/^Chat/, /^Changes/, /^Given/]) {
    await panel.getByRole("button", { name: tab }).click();
    await expect
      .element(panel.getByRole("button", { name: tab }))
      .toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => copy.elements()).toHaveLength(1);
  }
});

it("has one button to copy a report about a check", async () => {
  await using screen = await liveExample("done").show({ stepId: "tests" });
  const copy = screen
    .getByRole("complementary")
    .getByRole("button", { name: "Copy for debugging" });
  await expect.poll(() => copy.elements()).toHaveLength(1);
});
