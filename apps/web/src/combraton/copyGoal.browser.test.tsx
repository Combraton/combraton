// "Change the goal" in the Plan of a copy: the goal becomes a field, and only the goal is saved.
import { CallError, type WorkView } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";
import { mender, mending } from "@combraton/web/examples/live-mender.ts";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";
import { pressRun } from "./pressRun";

const goalOf = (name: string) => works.get(name)?.goal ?? "";
const now = goalOf("copy");
const old = goalOf("copied");
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const change = plan.getByRole("button", { name: "Change the goal" });
const field = plan.getByRole("textbox", { name: "The goal" });
const save = plan.getByRole("button", { name: "Save", exact: true });
const cancel = plan.getByRole("button", { name: "Cancel" });
const undo = page.getByRole("button", { name: "Undo" });
const runButton = page.getByRole("button", { name: "Run", exact: true });
const waits = "Your new goal is not saved yet. Save it in the Plan, or cancel it.";

/** What the server makes of another goal: the next number, and one more sentence. */
const withGoal =
  (goal: string) =>
  (work: WorkView): WorkView => ({
    ...work,
    goal,
    version: work.version + 1,
    lastChange: "You changed the goal.",
  });

/** The copy with a server that saves a goal. It refuses the first one with `refuses`. */
function aCopy({ refuses, ...calls }: { refuses?: CallError } & Partial<Calls> = {}) {
  const asked: { readonly seen: number; readonly goal: string }[] = [];
  const started: unknown[] = [];
  const live = liveExample("copy", (base) => ({
    ...calls,
    startRun: async ({ seen }) => {
      started.push(seen);
      return { runId: "run:copy" };
    },
    // The page keeps what was typed by this call, and each test begins with nothing typed.
    changeWorkflow: (input) => base.changeWorkflow(input),
    changeCopyGoal: async ({ seen, goal }) => {
      asked.push({ seen, goal });
      if (refuses && asked.length === 1) throw refuses;
      live.changeWork(withGoal(goal.trim()));
      return {};
    },
  }));
  return { live, asked, started };
}

/** An agent has proposed a change of the copy, and nobody has applied it. */
async function withProposal() {
  let now = works.get("copy");
  const change = (next: Partial<WorkView>) =>
    copy.live.changeWork((work) => (now = { ...work, ...next }));
  const calls = mending(
    () => {
      if (now === undefined) throw new Error("There is no copy.");
      return now;
    },
    change,
    change,
  );
  const applied: unknown[] = [];
  const applyProposal: Calls["applyProposal"] = async (input) => {
    applied.push(input);
    return {};
  };
  const copy = aCopy({ ...calls, applyProposal });
  mender.isReady = () => Promise.resolve();
  await calls.askWorkflow?.({ workId: "copy", words: "Mend it.", by: null });
  return { ...copy, applied };
}

describe("the goal of a copy", () => {
  it("becomes a field with the goal of now, and is saved with the number of the drawing", async () => {
    const { live, asked } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue(now);
    await expect
      .element(plan.getByText("The steps stay as they are drawn. No agent draws anew."))
      .toBeVisible();
    await field.fill("Refunds are late on Mondays.");
    await save.click();
    await expect.element(plan.getByText("Refunds are late on Mondays.")).toBeVisible();
    await expect.element(field).not.toBeInTheDocument();
    await expect.element(change).toHaveFocus();
    expect(asked).toEqual([{ seen: 1, goal: "Refunds are late on Mondays." }]);
    await expect.element(plan.getByText("You changed the goal", { exact: true })).toBeVisible();
  });

  it("is no change of the drawing from elsewhere, and nothing to undo", async () => {
    const { live } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Refunds are late on Mondays.");
    await save.click();
    await expect.element(field).not.toBeInTheDocument();
    await aMoment();
    await expect.element(page.getByText(/elsewhere/)).not.toBeInTheDocument();
    await expect.element(undo).toBeDisabled();
  });

  it("stays with Cancel, and nothing is sent, also not for the same goal", async () => {
    const { live, asked } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Something else");
    await cancel.click();
    await expect.element(plan.getByText(now)).toBeVisible();
    await change.click();
    await expect.element(field).toHaveValue(now);
    await field.fill("  ");
    await expect.element(save).toBeDisabled();
    await field.fill(`${now} `);
    await save.click();
    await expect.element(field).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it("keeps what was typed when the server says no, and after a look elsewhere", async () => {
    const refuses = new CallError({
      reason: "notNow",
      message: "This drawing has changed since you looked at it.",
      nextAction: "Look at it again, then change the goal once more.",
    });
    const { live, asked } = aCopy({ refuses });
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Refunds are late on Mondays.");
    await save.click();
    await expect.element(plan.getByText(refuses.message)).toBeVisible();
    await expect.element(field).toHaveValue("Refunds are late on Mondays.");
    await page.getByRole("tab", { name: "Chat", exact: true }).click();
    await expect.element(field).not.toBeInTheDocument();
    await page.getByRole("tab", { name: "Plan", exact: true }).click();
    await expect.element(field).toHaveValue("Refunds are late on Mondays.");
    await save.click();
    await expect.element(field).not.toBeInTheDocument();
    expect(asked).toHaveLength(2);
  });

  it("says when another window has changed it while the field is open", async () => {
    const { live, asked } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Mine");
    live.changeWork(withGoal("Theirs"));
    await expect
      .element(plan.getByText("It was changed somewhere else to “Theirs”."))
      .toBeVisible();
    await expect.element(field).toHaveValue("Mine");
    await save.click();
    await expect.element(field).not.toBeInTheDocument();
    expect(asked).toEqual([{ seen: 2, goal: "Mine" }]);
  });

  it("takes the marks of the old goal away when it is the old one again", async () => {
    const { live } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await expect.element(page.getByText("Written for the old goal").first()).toBeVisible();
    await change.click();
    await field.fill(old);
    await save.click();
    await expect.element(plan.getByRole("heading", { name: "Goal", exact: true })).toBeVisible();
    await expect.element(page.getByText("Written for the old goal")).not.toBeInTheDocument();
  });

  it("can be changed only before the run, and never while an agent draws", async () => {
    const { live } = aCopy();
    const [run] = works.get("copied")?.runs ?? [];
    if (run === undefined) throw new Error("The example has no run.");
    await using _screen = await live.show({ whole: "plan" });
    await expect.element(change).toBeVisible();
    live.changeWork((work) => ({ ...work, state: "drawing" }));
    await expect.element(change).not.toBeInTheDocument();
    live.changeWork((work) => ({ ...work, state: "done", runs: [run] }));
    await expect
      .element(plan.getByText("You can change the goal only before the run."))
      .toBeInTheDocument();
    await expect.element(change).not.toBeInTheDocument();
  });
});

describe("a new goal of a copy that is not saved", () => {
  it("holds Run back until it is saved, and the run has the new goal", async () => {
    const { live, started } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await expect.element(runButton).toBeEnabled();
    await field.fill("Refunds are late on Mondays.");
    await expect.element(page.getByText(`Run is off. ${waits}`)).toBeVisible();
    await expect.element(runButton).toBeDisabled();
    (runButton.element() as HTMLButtonElement).click();
    await aMoment();
    expect(started).toEqual([]);
    await save.click();
    await expect.element(plan.getByText("Refunds are late on Mondays.")).toBeVisible();
    await pressRun();
    await expect.poll(() => started).toEqual([2]);
  });

  it("lets Run start with the old goal after Cancel, and when it is the old one again", async () => {
    const { live, started } = aCopy();
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Something else");
    await expect.element(runButton).toBeDisabled();
    await field.fill(`${now} `);
    await expect.element(runButton).toBeEnabled();
    await field.fill("Something else");
    await expect.element(runButton).toBeDisabled();
    await cancel.click();
    await pressRun();
    await expect.poll(() => started).toEqual([1]);
  });

  it("still holds Run back after a look at other work, and the bar leads to it", async () => {
    const { live, started } = aCopy();
    {
      await using _screen = await live.show({ whole: "plan" });
      await change.click();
      await field.fill("Something else");
    }
    await using _screen = await live.show({ stepId: "plan" });
    await expect.element(runButton).toBeDisabled();
    await expect.element(page.getByText(`Run is off. ${waits}`)).toBeVisible();
    await page.getByRole("button", { name: "Go to the goal" }).click();
    await expect.element(field).toHaveValue("Something else");
    await cancel.click();
    await expect.element(runButton).toBeEnabled();
    expect(started).toEqual([]);
  });

  it("holds back Apply of a proposal", async () => {
    const { live, applied } = await withProposal();
    await using _screen = await live.show({ whole: "plan" });
    const proposal = page.getByRole("region", { name: "A proposed change" });
    const apply = proposal.getByRole("button", { name: "Apply", exact: true });
    await expect.element(apply).toBeEnabled();
    await change.click();
    await field.fill("Something else");
    await expect.element(proposal.getByText(waits)).toBeVisible();
    await expect.element(apply).toBeDisabled();
    await cancel.click();
    await expect.element(apply).toBeEnabled();
    expect(applied).toEqual([]);
  });

  it("holds back nothing in work that another window has started", async () => {
    const { live } = aCopy();
    const [run] = works.get("copied")?.runs ?? [];
    if (run === undefined) throw new Error("The example has no run.");
    await using _screen = await live.show({ whole: "plan" });
    await change.click();
    await field.fill("Something else");
    await expect.element(page.getByText(`Run is off. ${waits}`)).toBeVisible();
    live.changeWork((work) => ({ ...work, state: "done", runs: [run] }));
    await expect.element(field).not.toBeInTheDocument();
    await expect.element(page.getByText(waits)).not.toBeInTheDocument();
    live.changeWork((work) => ({ ...work, state: "draft", runs: [] }));
    await cancel.click();
  });
});
