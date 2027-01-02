// An old run opens with its own drawing, result, files and receipt, and the page always says that it is
// old and how one gets back.
import { CallError } from "@combraton/drawing/views";
import { fiveRuns } from "@combraton/web/examples/older-runs.ts";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";
import { proposal, proposalOf } from "./proposedExample";
import { listed, oldLine, radius, row, saysOld, tab, workflow } from "./runsExample";

const card = (name: RegExp) => page.getByRole("button", { name });
const button = (name: string) => page.getByRole("button", { name, exact: true });

it("opens with its own drawing and result, and the page says that it is old", async () => {
  await using _screen = await liveExample("runs").show(listed);
  await expect.element(card(/^Build the retry queue.*Working/)).toBeVisible();
  await row(3).click();
  await saysOld(3);
  await expect.element(oldLine.getByText(/Its drawing cannot be changed\.$/)).toBeVisible();
  await expect.element(workflow.getByText("Run 3, failed at step 7")).toBeVisible();
  await expect.element(card(/^Notification tests.*Failed/)).toBeVisible();
  await expect
    .element(workflow.getByRole("tab", { name: "Result" }))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(workflow.getByText(/One message can still go out twice/)).toBeVisible();
  await tab.click();
  await expect.element(row(3)).toHaveAttribute("aria-current", "true");
  await oldLine.getByRole("button", { name: "Go to run 5, at work" }).click();
  await expect.element(oldLine).not.toBeInTheDocument();
  await expect.element(card(/^Build the retry queue.*Working/)).toBeVisible();
});

it("is said to be old on its receipt too", async () => {
  await using _screen = await liveExample("runs").show({ page: "receipt", runId: "runs-run-4" });
  await saysOld(4);
  await expect.element(page.getByRole("heading", { name: "Receipt", level: 1 })).toBeVisible();
});

it("has the ways to the run before it and to the one after it", async () => {
  await using _screen = await liveExample("runs").show({ runId: "runs-run-2" });
  await saysOld(2);
  await button("Run 3").click();
  await saysOld(3);
  await button("Run 2").click();
  await button("Run 1").click();
  await saysOld(1);
  await expect.element(button("Run 2")).toBeVisible();
  await expect.element(button("Run 0")).not.toBeInTheDocument();
});

it("shows a stopped step as a square, on its card and in the head, with its word", async () => {
  await using _screen = await liveExample("runs").show({ runId: "runs-run-2" });
  await expect.element(workflow.getByText("1 step stopped")).toBeInTheDocument();
  expect(radius(document.querySelector("[data-step='build'] [data-dot]"))).toBe("2px");
  const inHead = [...document.querySelectorAll("aside [data-dots] > *")].map(radius);
  expect(inHead.filter((one) => one === "2px")).toHaveLength(1);
  await expect.element(card(/^Build the retry queue.*Stopped/)).toBeVisible();
});

it("says in the Result and in the bar that a step failed, and that you ended the run", async () => {
  await using _screen = await liveExample("runs").show({ runId: "runs-run-3", whole: "result" });
  const both = "“Notification tests” failed, and you ended the run.";
  await expect
    .element(workflow.getByText(`${both} What stands here is from before that.`))
    .toBeVisible();
  const bar = page.getByRole("main");
  await expect.element(bar.getByText("Run 3 failed at step 7", { exact: true })).toBeVisible();
  await expect.element(bar.getByText(both, { exact: true })).toBeVisible();
  await expect.element(page.getByText(/You ended this run/)).not.toBeInTheDocument();
});

it("has “Start again” as a plain button, which is the main one only in the newest run", async () => {
  const again = workflow.getByRole("button", { name: "Start again" });
  const colour = () => getComputedStyle(again.element()).backgroundColor;
  const newest = await liveExample("result-failed").show({ whole: "result" });
  await expect.element(again).toBeVisible();
  const main = colour();
  await newest[Symbol.asyncDispose]();
  await using _screen = await liveExample("runs").show({ runId: "runs-run-3", whole: "result" });
  await saysOld(3);
  await expect.element(again).toBeVisible();
  expect(colour()).not.toBe(main);
});

it("starts nothing while the newest run works, and says which one that is", async () => {
  await using _screen = await liveExample("runs").show({ runId: "runs-run-3", whole: "result" });
  await workflow.getByRole("button", { name: "Start again" }).click();
  const box = page.getByRole("dialog", { name: "Start again" });
  await expect
    .element(box.getByText(/^Run 5 is not over yet\. Only one run can work/))
    .toBeVisible();
  expect(box.element().querySelectorAll("[data-way]")).toHaveLength(0);
});

it("says why it cannot be opened, with a way to the newest run", async () => {
  const showRun = async () => {
    throw new CallError({
      reason: "failed",
      message: "This run could not be read.",
      nextAction: "Try again.",
    });
  };
  await using _screen = await liveExample("runs", () => ({ showRun })).show({
    runId: "runs-run-3",
  });
  await expect.element(page.getByText("This run could not be read.")).toBeVisible();
  await expect.element(workflow).not.toBeInTheDocument();
  await button("Go to the newest run").click();
  await expect.element(workflow).toBeVisible();
  await expect.element(oldLine).not.toBeInTheDocument();
});

it("never shows the newest run in its place while it is on its way", async () => {
  const live = liveExample("runs", (base) => ({
    showRun: async (input) => {
      await aMoment();
      return base.showRun(input);
    },
  }));
  await using _screen = await live.show({ runId: "runs-run-3" });
  await expect.element(page.getByText("Looking at this run…")).toBeVisible();
  await expect.element(workflow).not.toBeInTheDocument();
  await expect.element(workflow.getByText("Run 3, failed at step 7")).toBeVisible();
});

it("never has a proposed change on its drawing, which only the newest run gets", async () => {
  const open = proposalOf("ask-proposal");
  const live = liveExample("runs", () => ({ showProposal: async () => open }));
  live.changeWork((work) => ({ ...work, proposal: open }));
  const newStep = page.getByRole("main").getByRole("button", { name: /^New\. Write a test/ });
  await using _screen = await live.show({ runId: "runs-run-3", whole: "chat" });
  await saysOld(3);
  await expect.element(proposal).toBeVisible();
  await expect.element(button("See it on the drawing")).not.toBeInTheDocument();
  await expect.element(newStep).not.toBeInTheDocument();
  await oldLine.getByRole("button", { name: "Go to run 5, at work" }).click();
  await expect.element(newStep).toBeVisible();
});

it("becomes one under the eyes of the person when the next run begins", async () => {
  const [five] = fiveRuns;
  const six = { ...five!, number: 6, paths: [{ ...five!.paths[0]!, runId: "runs-run-6" }] };
  const live = liveExample("runs", (base) => ({
    listRuns: async () => ({ runs: [six, ...fiveRuns] }),
    showRun: async ({ runId }) => {
      const [ran] = (await base.showRun({ runId: "runs-run-4" })).runs;
      return { runs: [{ ...ran!, runId }] };
    },
  }));
  live.change((run) => ({ ...run, state: "done", endedAt: "2026-12-24T11:00:00.000Z" }));
  await using _screen = await live.show({ runId: "runs-run-5", whole: "result" });
  await expect.element(workflow.getByText(/^Run 5, finished/)).toBeVisible();
  await expect.element(oldLine).not.toBeInTheDocument();
  live.change((run) => ({ ...run, runId: "runs-run-6", state: "running", endedAt: null }));
  await saysOld(5);
  await expect.element(oldLine.getByRole("button", { name: "Go to run 6, at work" })).toBeVisible();
});

it("is asked for again after its changes went into the folder", async () => {
  let merged = false;
  const live = liveExample("runs", (base) => ({
    merge: async (input) => {
      merged = true;
      return base.merge(input);
    },
    showRun: async (input) => {
      const { runs } = await base.showRun(input);
      const mergedAt = merged ? "2026-12-24T11:00:00.000Z" : null;
      return { runs: runs.map((run) => ({ ...run, mergedAt })) };
    },
  }));
  await using _screen = await live.show({ runId: "runs-run-4", whole: "result" });
  await workflow.getByRole("button", { name: /^Merge/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Merge/ })
    .click();
  await expect.element(page.getByText("Merged into your folder.", { exact: true })).toBeVisible();
});

it("can be opened on a phone with the keyboard", async () => {
  await using _screen = await liveExample("runs").show(listed, 390, 700);
  await expect.element(row(3)).toBeVisible();
  row(3).element().focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(oldLine).toBeVisible();
  const { left, right } = oldLine.element().getBoundingClientRect();
  expect(right - left).toBe(390);
  await expect.element(oldLine.getByRole("button")).toBeInViewport({ ratio: 1 });
});
