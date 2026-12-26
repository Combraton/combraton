// What is left in sight over a draft: every command whole, and what is not saved.
import "../index.css";

import { CallError, type RunView, type WorkView } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

// What an example shows first.
function workOf(workId: string): WorkView {
  const seen: WorkView[] = [];
  callsOf(workId).watchWork(
    { workId },
    (update) => (update.type === "whole" ? seen.push(update.work) : undefined),
    () => undefined,
  );
  const [work] = seen;
  if (!work) throw new Error(`There is no example "${workId}".`);
  return work;
}

// Whether the card of a step shows its command line to the end.
const onItsCard = (stepId: string) => {
  const line = document.querySelector(`[data-command-line="${stepId}"]`);
  return line !== null && line.scrollHeight <= line.clientHeight + 1;
};
const overTheDrawing = () =>
  [...document.querySelectorAll("li code")].map((one) => one.textContent);

// The steps whose command can be read whole nowhere.
const hidden = (workId: string) =>
  (workOf(workId).workflow?.steps ?? []).flatMap((step) =>
    step.kind !== "check" || onItsCard(step.id) || overTheDrawing().includes(step.command)
      ? []
      : [step.id],
  );

describe("the commands of a drawing that has not run", () => {
  // The page beside the sidebar, on windows of 1440, 1160 and 1024.
  it.each([1152, 872, 736])("can all be read whole, on a page %i wide", async (width) => {
    for (const name of ["edit-three", "edit-four"]) {
      const example = liveExample(name);
      await using _screen = await example.show({}, width);
      await expect.element(page.getByRole("group", { name: "The drawing" })).toBeVisible();
      await expect.poll(() => hidden(name)).toEqual([]);
    }
  });

  it("can be read whole with the panel open, which makes the cards narrow", async () => {
    for (const name of ["edit-three", "edit-four"]) {
      const example = liveExample(name);
      await using _screen = await example.show({ stepId: "build" });
      await expect.element(page.getByRole("button", { name: "Close" })).toBeVisible();
      await expect.poll(() => hidden(name)).toEqual([]);
    }
  });

  it("are not shown a second time when their card has room for them", async () => {
    const example = liveExample("edit-three");
    await using _screen = await example.show();
    await expect.poll(() => onItsCard("all")).toBe(true);
    await expect.poll(() => overTheDrawing()).not.toContain("npm test");
  });
});

// An example whose server keeps what it is sent. `tells` gets each update on its way to the page.
const changing = (
  name: string,
  tells: (pass: () => void) => void = (pass) => pass(),
  more: Partial<Calls> = {},
) =>
  liveExample(name, () => ({
    watchWork: (input, onUpdate, onProblem) =>
      callsOf(name).watchWork(input, (update) => tells(() => onUpdate(update)), onProblem),
    ...more,
  }));

describe("Run", () => {
  it("sends only the number of the drawing that is on the screen", async () => {
    let held: (() => void)[] | null = null;
    const example = changing("edit-three", (pass) => (held ? held.push(pass) : pass()));
    await using screen = await example.show({ stepId: "build" });
    const run = screen.getByRole("button", { name: "Run", exact: true });
    await expect.element(run).toBeEnabled();
    // The answer to the save is here, the news of the drawing that it made is still on its way.
    held = [];
    await userEvent.type(screen.getByRole("textbox", { name: "Name", exact: true }), "x");
    await expect.element(screen.getByText("Run is off. Saving…")).toBeVisible();
    await expect.element(run).toBeDisabled();
    const late: (() => void)[] = held;
    held = null;
    for (const pass of late) pass();
    await expect.element(run).toBeEnabled();
  });

  it("sends after the setup question what the first press named", async () => {
    const named: number[] = [];
    const example = changing("edit-one", undefined, {
      startRun: async ({ seen }) => {
        named.push(seen);
        if (named.length > 1) return { runId: "run" };
        throw new CallError({
          reason: "setupNeeded",
          message: "This project has never run a drawing.",
          nextAction: "Say how to prepare a folder.",
        });
      },
    });
    await using screen = await example.show();
    await screen.getByRole("button", { name: "Run", exact: true }).click();
    await expect.element(screen.getByRole("button", { name: "Save and run" })).toBeVisible();
    // Another window changes the drawing while the question is open.
    const other = workOf("edit-one");
    if (!other.workflow) throw new Error("There is no drawing.");
    await callsOf("edit-one").changeWorkflow({
      workId: "edit-one",
      basedOn: other.version,
      workflow: { ...other.workflow, name: "Changed meanwhile" },
      values: other.values,
    });
    await screen.getByRole("button", { name: "Save and run" }).click();
    await expect.poll(() => named).toEqual([other.version, other.version]);
  });
});

describe("a draft that another window runs", () => {
  it("keeps what is not saved in sight, and only then asks before leaving", async () => {
    let now: WorkView | null = null;
    let tell: ((work: WorkView) => void) | null = null;
    const example = liveExample("edit-failed", (base) => ({
      watchWork: (input, onUpdate, onProblem) =>
        base.watchWork(
          input,
          (update) => {
            if (input.workId === "edit-failed" && update.type === "whole") {
              now = update.work;
              tell = (work) => onUpdate({ type: "whole", work });
            }
            onUpdate(update);
          },
          onProblem,
        ),
    }));
    await using screen = await example.show({ stepId: "build" });
    await userEvent.type(screen.getByRole("textbox", { name: "Name", exact: true }), "x");
    await expect.element(screen.getByText("Not saved yet.").first()).toBeVisible();

    const [run]: readonly RunView[] = workOf("running").runs;
    const work = now as WorkView | null;
    if (!run || !work) throw new Error("There is no run to start.");
    (tell as ((work: WorkView) => void) | null)?.({ ...work, state: "running", runs: [run] });

    await expect.element(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });
});
