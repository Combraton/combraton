// The receipt as plain text, and a new path from one of its steps, in a real browser.
import type { CallInput } from "@combraton/drawing/views";
import { expect, it } from "vite-plus/test";

import { liveExample } from "./liveExample";
import { places } from "./unsavedPlaces";

// All the words in a part of the page.
const textOf = (part: { readonly element: () => Element }) => part.element().textContent;

const receipt = { page: "receipt" } as const;

it("shows the same plain text that it copies, and goes back to the page", async () => {
  const live = liveExample("done");
  await using screen = await live.show(receipt);
  await screen.getByRole("button", { name: "Show as plain text" }).click();
  const plain = screen.getByLabelText("The receipt as plain text");
  await expect.poll(() => textOf(plain)).toContain("\n\nNot proved\n- ");
  expect(textOf(plain)).toContain("- A command proves only what it looks at. (This is true for");
  expect(textOf(plain)).toContain("\n\nResult\nCodex said this in “Build the retry queue”:\n");
  await screen.getByRole("button", { name: "Copy text" }).click();
  await expect.element(screen.getByText("Copied.")).toBeVisible();
  expect(live.sent).toEqual([{ call: "copyText", input: plain.element().textContent }]);
  await screen.getByRole("button", { name: "Show as page" }).click();
  await expect.element(screen.getByRole("heading", { name: "Not proved" })).toBeVisible();
});

it("keeps the question and the receipt when another window starts the new path", async () => {
  const live = liveExample("done");
  await using screen = await live.show(receipt);
  await screen.getByRole("button", { name: "Branch from a step" }).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from a step" });
  const note = dialog.getByRole("textbox", { name: "What should be different?" });
  await note.fill("No new table.");
  live.changeWork((work) => ({
    ...work,
    runs: work.runs.flatMap((run) => [run, { ...run, runId: "done-run-2", path: "second" }]),
  }));
  await expect
    .element(dialog.getByRole("alert"))
    .toHaveTextContent("This work has its new path already. Your note was not sent.");
  await expect.element(note).toHaveValue("No new table.");
  await expect.element(note).toHaveAttribute("readonly");
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await expect.element(screen.getByRole("button", { name: "Compare the two paths" })).toHaveFocus();
  await expect
    .element(screen.getByRole("button", { name: "First path" }))
    .toHaveAttribute("aria-pressed", "true");
});

it("holds the page back while words of a closed question are not sent", async () => {
  const live = liveExample("done");
  await using screen = await live.show(receipt);
  const type = async (button: string, field: string) => {
    await screen.getByRole("button", { name: button }).click();
    const dialog = screen.getByRole("dialog");
    await dialog.getByRole("textbox", { name: field }).fill("Mine");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
  };
  expect(places()).toEqual([]);
  await type("Branch from a step", "What should be different?");
  await type("Open a pull request", "Title");
  await type("Keep as a branch", "Name of the branch");
  expect(places().toSorted()).toEqual([
    "Your words in “Branch from a step”",
    "Your words in “Keep as a branch”",
    "Your words in “Open a pull request”",
  ]);
});

it("starts a new path from the step that was picked, and says what stays and what runs again", async () => {
  const asked: CallInput<"branchFrom">[] = [];
  const live = liveExample("done", () => ({
    branchFrom: async (input) => {
      asked.push(input);
      return { runId: "done-run-2" };
    },
  }));
  await using screen = await live.show(receipt);
  await screen.getByRole("button", { name: "Branch from a step" }).click();
  const dialog = screen.getByRole("dialog", { name: "Branch from a step" });
  const step = dialog.getByRole("combobox", { name: "Go back to the end of" });
  const kept = dialog.getByRole("region", { name: "Kept as is" });
  const again = dialog.getByRole("region", { name: "Runs again" });
  await expect.element(step).toHaveValue("window");
  await expect.poll(() => textOf(kept)).toMatch(/How long to try You chose 6 hours\./);
  await expect.poll(() => textOf(again)).not.toMatch(/How long to try/);
  await step.selectOptions("plan");
  await expect.poll(() => textOf(again)).toMatch(/How long to try You are asked again\./);
  await step.selectOptions("build");
  await expect.poll(() => textOf(kept)).toMatch(/Build the retry queue/);
  await expect.element(dialog.getByText(/The last time these steps cost: \$0\.21\./)).toBeVisible();
  await dialog.getByRole("textbox", { name: "What should be different?" }).fill(" No new table. ");
  expect(asked).toEqual([]);
  await dialog.getByRole("button", { name: "Start the new path" }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  const note = "No new table.";
  expect(asked).toEqual([{ runId: "done-run-1", stepId: "build", kind: "branch", note, by: null }]);
  // The new path comes a moment after the answer. Then both stand on the drawing, and it is said.
  live.changeWork((work) => ({
    ...work,
    runs: work.runs.flatMap((run) => [run, { ...run, runId: "done-run-2", path: "second" }]),
  }));
  await expect
    .element(screen.getByText("New path started. The first path is kept.", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Both", exact: true }))
    .toHaveAttribute("aria-pressed", "true");
});
