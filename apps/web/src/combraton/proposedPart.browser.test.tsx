// A proposed change that cannot be done as it is, or not any more. The box shows what the press would really do.
import { fails } from "@combraton/web/examples/lane.ts";
import { describe, expect, it } from "vite-plus/test";

import { fakeTimers } from "../../test/render";
import { button } from "./askExample";
import { aSecond } from "./oneCommand";
import {
  apply,
  click,
  command,
  deciding,
  inChat,
  proposal,
  proposalOf,
  readFirst,
  shown,
  withCan,
} from "./proposedExample";

describe("a proposal that cannot be done as it is", () => {
  it("offers the part that can, and says what stays and why", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal-part");
    await using _screen = await live.show(...inChat);
    const isPart = proposal.getByText("Only a part of this can still be done.");
    await expect.element(isPart).toBeVisible();
    const all = proposal.element().textContent;
    expect(all.split("“Review the change” has begun already, so it stays.")).toHaveLength(2);
    expect(all).not.toContain("Removed");
    aSecond();
    await expect.element(button("Apply these two")).toBeEnabled();
    click();
    const seen = "the part that is left";
    await expect.poll(() => live.sent).toMatchObject([{ input: { seen } }]);
  });

  it("has no Apply when no part of it can", async () => {
    await using _screen = await deciding("ask-proposal-none").show(...inChat);
    await expect.element(proposal.getByText("This cannot be done now.")).toBeVisible();
    await expect.element(proposal.getByText(/This run is over/)).toBeVisible();
    await expect.element(button("Discard")).toBeEnabled();
    await expect.element(button("Say it differently")).toBeEnabled();
    expect(apply().elements()).toHaveLength(0);
  });

  it("is read again after a refused press, and shows the part that is left", async () => {
    using _time = fakeTimers();
    const { can, cannot } = proposalOf("ask-proposal-part");
    let presses = 0;
    const live = deciding("ask-proposal", {
      applyProposal: () => {
        presses += 1;
        live.becomes((one) => ({ ...one, can, cannot }));
        return fails(cannot!.message, cannot!.nextAction, "notNow")();
      },
    });
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    const before = live.reads();
    click();
    await expect.element(proposal.getByText("Not applied.")).toBeVisible();
    await expect.poll(live.reads).toBeGreaterThan(before);
    await expect.element(button("Apply these two")).toBeEnabled();
    // The reason stands there once, and the new part has to be read from the beginning.
    const why = proposal.element().querySelector('[role="alert"]')?.textContent;
    expect(why?.split(cannot!.message)).toHaveLength(2);
    click();
    await expect.element(readFirst).toBeVisible();
    expect(presses).toBe(1);
  });

  it("does not say that nothing has changed when nobody knows it", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal", {
      applyProposal: fails("The app does not know whether it arrived.", "Look at the drawing."),
    });
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    click();
    await expect.element(proposal.getByText(/does not know whether it arrived/)).toBeVisible();
    expect(proposal.element().textContent).not.toContain("Nothing has changed yet");
    expect(proposal.element().textContent).not.toContain("Not applied");
  });
});

it("never shows the way back as Apply, when the server had done it and its answer was lost", async () => {
  using _time = fakeTimers();
  const { runId: _runId, proposalId: _id, ...applied } = proposalOf("ask-applied");
  const live = deciding("ask-proposal", {
    applyProposal: () => {
      live.becomes((one) => ({ ...one, ...applied }));
      return fails("The connection was lost.", "Look at the drawing.", "failed")();
    },
  });
  await using _screen = await live.show(...inChat);
  await shown();
  aSecond();
  const before = live.reads();
  click();
  await expect.element(proposal.getByText("The connection was lost.")).toBeVisible();
  await expect.poll(live.reads).toBeGreaterThan(before);
  await expect.element(apply()).not.toBeInTheDocument();
  expect(proposal.element().textContent).not.toContain("Review the change");
});

it("counts the words about steps that work again among those to read", async () => {
  using _time = fakeTimers();
  const live = deciding("ask-proposal");
  live.becomes(withCan({ on: "afterEnd", toRun: ["twice"], canRepeat: ["read"] }));
  await using _screen = await live.show(...inChat);
  await shown();
  for (const id of ["again 0", "goesOn 0", "goesOn 1"]) {
    expect(proposal.element().querySelector(`[data-proposed="${id}"] [data-text]`)).not.toBeNull();
  }
  click();
  await expect.element(readFirst).toBeVisible();
  aSecond();
  click();
  await expect.poll(() => live.sent).toHaveLength(1);
});

it("says of a new question which answer ends the work", async () => {
  const live = deciding("ask-proposal");
  const question = {
    kind: "question",
    id: "sure",
    name: "Decide",
    after: ["build"],
    question: "Send it?",
    answers: [
      { say: "Yes", then: "continue" },
      { say: "No", then: "end" },
    ],
  } as const;
  live.becomes((one) =>
    withCan({ after: { ...one.can!.after, steps: [...one.can!.after.steps, question] } })(one),
  );
  await using _screen = await live.show(...inChat);
  const answers = proposal.getByText("You can answer: “Yes”, “No”. “No” ends the work.");
  await expect.element(answers).toBeVisible();
});

it("is asked for again as soon as a step begins, because the press may do something else then", async () => {
  const live = deciding("ask-proposal");
  await using _screen = await live.show(...inChat);
  await shown();
  const before = live.reads();
  live.becomes((one) => ({ ...one, can: null, cannot: { message: "Too late.", nextAction: "" } }));
  live.change((run) => ({
    ...run,
    steps: run.steps.map((one) => (one.stepId === "plan" ? { ...one, state: "working" } : one)),
  }));
  await expect.element(proposal.getByText(/Too late\./)).toBeVisible();
  expect(live.reads()).toBe(before + 1);
});

it("says first which loop no longer covers a step, and that the schedule pauses", async () => {
  const loop = "“Notification tests” is no longer in a loop that sends the work back.";
  const schedule = "This pauses the schedule: nothing starts by the clock until you switch it on.";
  const live = deciding("ask-proposal");
  live.becomes((one) =>
    withCan({
      notice: [
        { stepId: "tests", about: "loop", text: loop },
        { stepId: "twice", about: "files", text: "“Write a test for two sends” may change files." },
      ],
      changes: [...one.can!.changes, schedule],
    })(one),
  );
  await using _screen = await live.show(...inChat);
  const first = proposal.getByRole("region", { name: "Look at this first" });
  await expect.element(first.getByText(loop)).toBeVisible();
  const words = first.element().textContent;
  expect(words.indexOf(loop)).toBeLessThan(words.indexOf("Only you know whether you asked"));
  await expect.element(proposal.getByText(schedule)).toBeVisible();
});

it("leaves a paused run to the person's own press on Continue", async () => {
  using _time = fakeTimers();
  const pause = {
    stepId: "read",
    why: "youStopped",
    text: "You stopped it.",
    output: null,
    exitCode: null,
    actions: ["continue", "redo", "end"],
  } as const;
  const continued: unknown[] = [];
  const live = deciding("ask-proposal", {
    continueRun: async (input) => {
      continued.push(input);
      return {};
    },
  });
  live.change((run) => ({ ...run, state: "paused", pause }));
  await using _screen = await live.show(...inChat);
  await shown();
  await expect.element(proposal.getByText(/^The run stays paused until you press/)).toBeVisible();
  aSecond();
  click();
  await expect.poll(() => live.sent).toHaveLength(1);
  live.changeWork(({ proposal: _applied, ...work }) => work);
  await button("Decide what to do").click();
  await expect.element(button("Continue")).toBeVisible();
  expect(continued).toEqual([]);
  await button("Continue").click();
  await expect.poll(() => continued).toMatchObject([{ redo: false }]);
});

it("hides a key in the words of others, and shows a command whole", async () => {
  const key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
  const text = `Use ${key} here.`;
  const live = deciding("ask-proposal");
  live.becomes((one) => ({
    ...withCan({
      commands: command(`curl -H ${key}`),
      instructions: [{ stepId: "twice", name: "x", what: "brief", text, before: null }],
    })(one),
    why: `The key is ${key}.`,
    asked: `Take ${key}.`,
  }));
  await using _screen = await live.show(...inChat);
  await expect.element(proposal.getByText(`curl -H ${key}`)).toBeVisible();
  expect(proposal.element().textContent.split(key)).toHaveLength(2);
});
