// What is left in sight over a draft: every command whole, and what is not saved.
import "../index.css";

import type { RunView, WorkView } from "@combraton/drawing/views";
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
