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
