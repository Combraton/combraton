// "Copy with a new goal": the goal is asked first, then the copy opens as a draft. Its steps say that
// they were written for the old goal, each until it was read or changed.
import { CallError, type WorkView } from "@combraton/drawing/views";
import { pickupGoal } from "@combraton/web/examples/pickup.ts";
import { done } from "@combraton/web/examples/story.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box } from "./askExample";
import { aMoment, liveExample } from "./liveExample";
import { aReading } from "./pressRun";

const mark = "Written for the old goal";
const wayName = /^Copy with a new goal/;
const dialog = page.getByRole("dialog", { name: "Copy with a new goal" });
const field = dialog.getByRole("textbox", { name: "The new goal" });
const make = dialog.getByRole("button", { name: "Make the copy" });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const panel = (name: string) => page.getByRole("complementary", { name });

/** The steps whose card says that it was written for the old goal. */
const marked = () =>
  [...document.querySelectorAll<HTMLElement>("[data-step]")]
    .filter((one) => one.textContent.includes(mark))
    .map((one) => one.dataset["step"]);
const all = ["read", "errors", "plan", "build", "review"];

function aCopy({ refuses, waits }: { refuses?: CallError; waits?: Promise<void> } = {}) {
  const asked: object[] = [];
  const opened: unknown[] = [];
  const live = liveExample(
    "result",
    () => ({
      copyWork: async (input) => {
        asked.push(input);
        if (refuses && asked.length === 1) throw refuses;
        await waits;
        return { workId: "copy" };
      },
    }),
    { host: { openWork: (workId, place) => void opened.push([workId, place]) } },
  );
  return { live, asked, opened };
}

/** The copy. `change` makes the work that it was copied from another one than in the example. */
const copyOf = (change: (old: WorkView) => WorkView = (old) => old) =>
  liveExample("copy", (base) => ({
    // The page keeps what was typed by this call, and each test begins with nothing typed.
    changeWorkflow: (input) => base.changeWorkflow(input),
    watchWork: (input, onUpdate, onProblem) =>
      base.watchWork(
        input,
        (update) =>
          onUpdate(
            input.workId === "copied" && update.type === "whole"
              ? { ...update, work: change(update.work) }
              : update,
          ),
        onProblem,
      ),
  }));

/** The same work with these words for the agent of its first step. */
const told =
  (brief: string) =>
  (work: WorkView): WorkView => ({
    ...work,
    workflow: work.workflow && {
      ...work.workflow,
      steps: work.workflow.steps.map((step) => (step.id === "read" ? { ...step, brief } : step)),
    },
  });

async function openDialog() {
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("button", { name: wayName }).click();
  await expect.element(dialog).toBeVisible();
}

describe("the question for the new goal", () => {
  it("begins with the goal of now, and makes one copy, also with two presses", async () => {
    const { live, asked, opened } = aCopy();
    await using _screen = await live.show({ whole: "result" });
    await openDialog();
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue(expect.stringContaining("When a pickup message fails"));
    await expect.element(dialog.getByText(/You read it first\./)).toBeVisible();
    await field.fill("Find out why refunds are late.");
    await make.dblClick();
    await expect.poll(() => opened).toEqual([["copy", { whole: "plan" }]]);
    const goal = "Find out why refunds are late.";
    expect(asked).toEqual([{ workId: "result", seen: 1, goal }]);
    await expect.element(dialog).not.toBeInTheDocument();
  });

  it("asks for nothing without a goal, and keeps what was typed when it is closed", async () => {
    const { live, asked } = aCopy();
    await using _screen = await live.show({ whole: "result" });
    await openDialog();
    await field.fill("  ");
    await expect.element(make).toBeDisabled();
    await field.fill("Another goal");
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await openDialog();
    await expect.element(field).toHaveValue("Another goal");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(asked).toEqual([]);
  });

  it("says why it was refused, and can be pressed again", async () => {
    const refuses = new CallError({
      reason: "notNow",
      message: "This drawing has changed since you looked at it.",
      nextAction: "Look at it again, then make the copy once more.",
    });
    const { live, asked, opened } = aCopy({ refuses });
    await using _screen = await live.show({ whole: "result" });
    await openDialog();
    await make.click();
    await expect
      .element(dialog.getByRole("alert"))
      .toHaveTextContent(`${refuses.message} ${refuses.nextAction}`);
    expect(opened).toEqual([]);
    await make.click();
    await expect.poll(() => opened).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });

  it("does not close while the copy is being made", async () => {
    let answer = () => undefined as void;
    const { live, opened } = aCopy({ waits: new Promise((resolve) => (answer = resolve)) });
    await using _screen = await live.show({ whole: "result" });
    await openDialog();
    await make.click();
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(dialog).toBeVisible();
    answer();
    await expect.poll(() => opened).toHaveLength(1);
  });

  it("begins empty for work of a chat, whose goal is all that was said there", async () => {
    const { live } = aCopy();
    live.changeWork((work) => ({ ...work, origin: { kind: "chat", chatId: "chat-1" } }));
    await using _screen = await live.show({ whole: "result" });
    await openDialog();
    await expect.element(field).toHaveValue("");
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });
});

describe("the copy", () => {
  it("shows both goals, the answers, where it comes from, and marks each step of an agent", async () => {
    const opened: unknown[] = [];
    const host = { openWork: (...to: unknown[]) => void opened.push(to) };
    await using _screen = await liveExample("copy", undefined, { host }).show({ whole: "plan" });
    await expect.element(plan.getByRole("heading", { name: "The new goal" })).toBeVisible();
    await expect.element(plan.getByText(/^The old goal was: “When a pickup message/)).toBeVisible();
    await expect.element(plan.getByText("The steps were written for the old goal")).toBeVisible();
    await expect.element(plan.getByText("Taken over from the old work")).toBeVisible();
    await expect.poll(marked).toEqual(all);
    const from = "Copied from “Retry failed pickup messages”";
    await expect.element(plan.getByText(from)).toBeInTheDocument();
    await expect.element(plan.getByText(/Drawn by hand/)).not.toBeInTheDocument();
    await plan.getByRole("button", { name: "Go there" }).click();
    expect(opened).toEqual([["copied", undefined]]);
  });

  it("leads from one step to the next, and a card loses its line once the step was read", async () => {
    await using _screen = await copyOf().show({ whole: "plan" });
    await plan.getByRole("button", { name: "Read them one by one" }).click();
    const first = panel("Read how sending works");
    // The words as the agent gets them, with the answer in them.
    await expect.element(first.getByText(/Read only src\/notify\.$/)).toBeVisible();
    await expect.element(first.getByText("where messages are sent").first()).toBeVisible();
    await expect.element(first.getByText("You have read it")).toBeVisible();
    expect(marked()).toEqual(all.slice(1));
    await first.getByRole("button", { name: "Next step" }).click();
    const second = panel("Look at sending errors");
    await expect.element(second.getByText("You have read it")).toBeVisible();
    await expect.poll(marked).toEqual(all.slice(2));
    await page.getByRole("button", { name: "Back to the whole workflow" }).click();
    await expect.element(plan.getByText("3 steps are still to be read")).toBeVisible();
  });

  it("leads to the chat, with words that the person sends or not", async () => {
    const live = asking("copy");
    await using _screen = await live.show({ whole: "plan" });
    await expect
      .element(plan.getByText("Read them, or ask the chat to change them."))
      .toBeVisible();
    await plan.getByRole("button", { name: "Ask the chat to change them" }).click();
    await expect.element(box).toHaveFocus();
    await expect
      .element(box)
      .toHaveValue(
        "This work is a copy with a new goal, and its steps were written for the old one. Change what does not fit the new goal.",
      );
    expect(live.asked).toEqual([]);
    await box.fill("");
  });

  it("takes the line from a step that an applied change of the chat wrote anew", async () => {
    const live = copyOf();
    await using _screen = await live.show({ whole: "plan" });
    await expect.poll(marked).toEqual(all);
    const lastChanged = { at: "2026-12-28T10:00:00.000Z", proposalId: "proposal-1" };
    live.changeWork((work) => ({
      ...told("Look at refunds.")(work),
      version: work.version + 1,
      lastChanged,
    }));
    await expect.poll(marked).toEqual(all.slice(1));
  });

  it("does not count a step as read before its last line was in sight", async () => {
    const long = told(Array.from({ length: 80 }, (_, line) => `Line ${line + 1}.`).join("\n"));
    const live = copyOf(long);
    live.changeWork(long);
    await using _screen = await live.show({ stepId: "read" });
    const step = panel("Read how sending works");
    await expect.element(step.getByText(mark)).toBeVisible();
    await aReading();
    expect(marked()).toEqual(all);
    // What it hands on stands under the last line.
    step.getByText("What it hands on").first().element().scrollIntoView({ block: "center" });
    await aReading();
    // The lines between were never in sight.
    expect(marked()).toEqual(all);
    await expect.element(step.getByText("You have read it")).not.toBeInTheDocument();
  });

  it("shows no key that stood in the old goal", async () => {
    const goal = `Use sk-ant-api03-${"a1B2".repeat(20)} and mend the mails.`;
    await using _screen = await copyOf((old) => ({ ...old, goal })).show({ whole: "plan" });
    await expect.element(plan.getByText(/^The old goal was: .* and mend the mails/)).toBeVisible();
    expect(plan.element().textContent).not.toContain("a1B2a1B2");
  });

  it("takes the line from a step that was changed", async () => {
    const live = copyOf();
    await using _screen = await live.show({ stepId: "read" });
    const step = panel("Read how sending works");
    await step.getByRole("button", { name: "Change it" }).click();
    const words = step.getByRole("textbox", { name: "What it is told" });
    await expect.element(words).toHaveFocus();
    await userEvent.keyboard("Look at refunds. ");
    await expect.poll(marked).toEqual(all.slice(1));
    await expect.element(words).toHaveFocus();
  });

  it("marks nothing where the goal is the same", async () => {
    const live = copyOf();
    await using _screen = await live.show({ whole: "plan" });
    await expect.poll(marked).toEqual(all);
    live.changeWork((work) => ({ ...work, goal: pickupGoal }));
    await expect.poll(marked).toEqual([]);
    await expect.element(plan.getByText(/The old goal was/)).not.toBeInTheDocument();
    await expect.element(plan.getByRole("heading", { name: "Goal", exact: true })).toBeVisible();
  });

  it("says that the old work is not known when it cannot be shown, and marks nothing", async () => {
    const gone = new CallError({
      reason: "notFound",
      message: "It is gone.",
      nextAction: "Go on.",
    });
    const live = liveExample("copy", (base) => ({
      watchWork: (input, onUpdate, onProblem) => {
        if (input.workId === "copy") return base.watchWork(input, onUpdate, onProblem);
        onProblem(gone);
        return () => undefined;
      },
    }));
    await using _screen = await live.show({ whole: "plan" });
    const says = "Copied from other work that cannot be shown now";
    await expect.element(plan.getByText(says)).toBeInTheDocument();
    await expect.element(plan.getByRole("button", { name: "Go there" })).not.toBeInTheDocument();
    expect(marked()).toEqual([]);
  });

  it("marks nothing any more once it has run", async () => {
    const live = copyOf();
    await using _screen = await live.show();
    await expect.poll(marked).toEqual(all);
    live.changeWork((work) => ({ ...work, state: "done", runs: [done] }));
    await expect.poll(marked).toEqual([]);
  });
});
