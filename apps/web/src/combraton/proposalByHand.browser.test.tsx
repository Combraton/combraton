// A proposal in less usual hands: two boxes at once, the keyboard alone, and names with quotes in them.
import type { Proposal } from "@combraton/drawing/views";
import { pressFor } from "@combraton/web/examples/proposals.ts";
import { describe, expect, it } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { button, said } from "./askExample";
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

const back = page.getByRole("region", { name: "Take it back" });
const inBack = back.getByRole("button", { name: /^Take/ });
const backFirst = back.getByText("Read all of it first. Then press Take it back again.");

describe("two boxes that touch the same step", () => {
  // The same short words in both, so that only the place tells which of them was read.
  const short = {
    before: proposalOf("ask-proposal").before,
    after: proposalOf("ask-proposal").before,
    commands: command("rm -r notes"),
    changes: ["“Notification tests” runs another command."],
    instructions: [],
    notice: [],
  };

  it.each([
    { name: "Apply", read: back, other: proposal, on: apply(), refused: readFirst },
    { name: "Take it back", read: proposal, other: back, on: inBack, refused: backFirst },
  ])("count for $name only what was read in its own box", async ({ read, other, on, refused }) => {
    using _time = fakeTimers();
    const applied = withCan(short)(proposalOf("ask-applied"));
    const open = {
      ...withCan({ ...short, seen: "the open one" })(proposalOf("ask-proposal")),
      proposalId: "proposal-2",
      runId: applied.runId,
    };
    const live = deciding("ask-applied", {
      showProposal: async ({ proposalId }) => (proposalId === "proposal-2" ? open : applied),
    });
    const { proposalId, runId, agent, madeAt, changes, commands } = open;
    const inWork = { proposalId, runId, agent, madeAt, changes, commands };
    live.changeWork((work) => ({ ...work, proposal: inWork }));
    // High enough for one command, and too low for both.
    const height = 620;
    await using _screen = await live.show({ whole: "chat" }, 1152, height);
    await shown();
    await button("Take it back").click();
    await expect.element(inBack).toBeVisible();

    const commandIn = (box: Locator) => box.getByText("rm -r notes").element();
    const isInSight = (box: Locator) => {
      const { top, bottom } = commandIn(box).getBoundingClientRect();
      return top >= 0 && bottom <= height;
    };
    const toMiddle = (one: Element) => one.scrollIntoView({ block: "center", behavior: "instant" });
    // Reads one box for a second, then goes to the button of the other one and presses it at once.
    toMiddle(commandIn(read));
    expect([isInSight(read), isInSight(other)]).toEqual([true, false]);
    aSecond();
    toMiddle(on.element());
    click(1, on);
    await expect.element(refused).toBeVisible();
    expect(live.sent).toEqual([]);
  });
});

describe("the keyboard alone", () => {
  // Goes there as a person does, and never puts the focus there itself.
  async function tabTo(on: Locator) {
    await expect.element(on).toBeVisible();
    for (let tabs = 0; tabs < 80 && document.activeElement !== on.element(); tabs += 1) {
      await userEvent.keyboard("{Tab}");
    }
    await expect.element(on).toHaveFocus();
  }

  /** Presses Enter on it, and reads what it leads to, until the server has got `count` presses. */
  async function readsAndPresses(on: Locator, sent: readonly unknown[], count: number) {
    for (let presses = 0; presses < 10 && sent.length < count; presses += 1) {
      await tabTo(on);
      await userEvent.keyboard("{Enter}");
      aSecond();
    }
    expect(sent).toHaveLength(count);
  }

  it("reads a proposal, applies it and takes it back", async () => {
    using _time = fakeTimers();
    let proposals: readonly Proposal[] = [];
    const live = deciding("ask-proposal", {
      listProposals: async () => ({ proposals }),
      applyProposal: async (input) => {
        live.sent.push({ call: "apply", input });
        const { runId } = proposalOf("ask-proposal");
        const applied = { ...proposalOf("ask-applied"), runId };
        proposals = [applied];
        live.becomes(() => applied);
        live.changeWork(({ proposal: _applied, version, ...work }) => ({
          ...work,
          version: version + 1,
        }));
        return {};
      },
    });
    await using _screen = await live.show({ whole: "chat" });
    await shown();
    await tabTo(apply());
    await userEvent.keyboard("{Enter}");
    await expect.element(readFirst).toBeVisible();
    // It leads to the first text that is still to be read, and the next Tab goes on from there.
    expect(document.activeElement?.closest("[data-proposed]")).not.toBeNull();
    await readsAndPresses(apply(), live.sent, 1);

    await expect.element(said("You applied it: 1 new, 1 changed, 1 removed.")).toBeVisible();
    await tabTo(button("Take it back"));
    await userEvent.keyboard("{Enter}");
    await readsAndPresses(inBack, live.sent, 2);
    expect(live.sent).toEqual([
      { call: "apply", input: { proposalId: "proposal-1", seen: "what stands here" } },
      { call: "takeBack", input: { proposalId: "proposal-1", seen: "the way back" } },
    ]);
  });
});

describe("a step with quotes and an apostrophe in its name", () => {
  const name = "Don't say “sent” twice, it’s ‘done’";
  // The name of a card goes on after that with what the step does.
  const card = (begins: string) => page.getByRole("button", { name: begins, exact: false });

  it("is read, applied and named word for word", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    const { before, after } = proposalOf("ask-proposal");
    const steps = after.steps.map((one) => (one.id === "twice" ? { ...one, name } : one));
    const can = pressFor(before, { ...after, steps }, { on: "run", canRepeat: ["twice"] });
    live.becomes(withCan(can));
    await using _screen = await live.show(...inChat);
    await expect.element(proposal.getByRole("heading", { name, exact: true })).toBeVisible();
    // In a sentence of ours the curly ones inside are straight, so that it is clear where the name ends.
    const again =
      '“Don\'t say "sent" twice, it’s ‘done’” has begun already. A new loop can make it work again.';
    await expect.element(proposal.getByText(again)).toBeVisible();
    await expect.element(card(`New. ${name}`)).toBeVisible();
    aSecond();
    click();
    await expect.poll(() => live.sent).toHaveLength(1);
  });

  it("has its sign on the card, and its line in the Plan", async () => {
    const one = proposalOf("ask-applied");
    const steps = one.steps?.map((step) => (step.stepId === "twice" ? { ...step, name } : step));
    const proposals = [{ ...one, ...(steps && { steps }) }];
    const live = deciding("ask-applied", { listProposals: async () => ({ proposals }) });
    live.change((run) => ({
      ...run,
      workflow: {
        ...run.workflow,
        steps: run.workflow.steps.map((step) => (step.id === "twice" ? { ...step, name } : step)),
      },
    }));
    await using _screen = await live.show(...inChat);
    await expect.element(card(`Added 24 Dec. ${name}`)).toBeVisible();
    await button("Show in Plan").click();
    await expect.element(page.getByText(`New: ${name}`)).toBeVisible();
  });
});
