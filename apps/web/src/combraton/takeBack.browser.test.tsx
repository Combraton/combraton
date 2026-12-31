// What became of the proposals of a work, in its chat, and "Take it back". That is a new change, so it is
// read before the press, as every other one.
import type { Proposal } from "@combraton/drawing/views";
import { decided } from "@combraton/web/examples/proposals.ts";
import { fails } from "@combraton/web/examples/lane.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { button, said } from "./askExample";
import { aSecond, goesBy } from "./oneCommand";
import { click, command, deciding, inChat, withCan } from "./proposedExample";

const back = button("Take it back");
const way = page.getByRole("region", { name: "Take it back" });
const inWay = way.getByRole("button", { name: /^Take/ });
const readFirst = way.getByText("Read all of it first. Then press Take it back again.");
const listOf = (name: string) => decided.find(({ work }) => work.workId === name)!.proposals;

/** Opens what "Take it back" would do. */
async function opened() {
  await back.click();
  await expect.element(inWay).toBeVisible();
}

describe("an applied proposal", () => {
  it("stands in the chat, and shows what taking it back would do before anything happens", async () => {
    const live = deciding("ask-applied");
    await using _screen = await live.show(...inChat);
    await expect.element(said("You applied it: 1 new, 1 changed, 1 removed.")).toBeVisible();
    await expect.element(said("You discarded what Claude Code proposed.")).toBeVisible();
    await opened();
    const all = way.element().textContent;
    expect(all).toContain("What Take it back would do. Nothing has changed yet.");
    expect(all).toContain("Before it was:npm test -- notify && npm run test:twice");
    // What stands there can be the person's own, and no agent asked for it.
    expect(all).not.toContain("Claude Code writes:");
    expect(live.sent).toEqual([]);
    await button("Leave it as it is").click();
    await expect.element(way).not.toBeInTheDocument();
  });

  it("has signs on its cards until the steps begin, and the Plan says who asked for it", async () => {
    const live = deciding("ask-applied");
    await using _screen = await live.show(...inChat);
    // The day of the example is over, and then a card says only the day.
    await expect.element(button(/^Added 24 Dec\. Write a test for two sends/)).toBeVisible();
    const changed = button(/^Changed 24 Dec\. Notification tests/);
    await expect.element(changed).toBeVisible();
    await button("Show in Plan").click();
    const history = page.getByRole("heading", { name: "Who changed the drawing" });
    await expect.element(history).toHaveFocus();
    const you = "You asked in the chat, Claude Code proposed, you applied";
    await expect.element(page.getByText(you)).toBeVisible();
    await expect.element(page.getByText("New: Write a test for two sends")).toBeVisible();
    live.change((run) => ({
      ...run,
      steps: run.steps.map((step) =>
        step.stepId === "twice" ? { ...step, state: "working", startedAt: run.startedAt } : step,
      ),
    }));
    await expect.element(button(/^Write a test for two sends/)).toBeVisible();
    await expect.element(changed).toBeVisible();
  });

  it("of an older app is told as before, with what it changed", async () => {
    const { steps: _steps, ...old } = listOf("ask-applied")[0]!;
    const live = deciding("ask-applied", { listProposals: async () => ({ proposals: [old] }) });
    await using _screen = await live.show(...inChat);
    await expect.element(said("You applied what Claude Code proposed.")).toBeVisible();
    await expect.element(said("What it changed")).toBeVisible();
    await expect.element(button("Show in Plan")).not.toBeInTheDocument();
  });

  it("is taken back by the press, with the name of what was shown, and only once", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-applied");
    await using _screen = await live.show(...inChat);
    await opened();
    aSecond();
    click(1, inWay);
    click(2, inWay);
    const input = { proposalId: "proposal-1", seen: "the way back" };
    await expect.poll(() => live.sent).toEqual([{ call: "takeBack", input }]);
    await expect.element(inWay).toBeDisabled();
  });

  it.each([0, 150, 400])("is not taken back by a double click of %i ms", async (between) => {
    using _time = fakeTimers();
    const live = deciding("ask-applied");
    await using _screen = await live.show(...inChat);
    await opened();
    click(1, inWay);
    goesBy(between);
    click(1, inWay);
    click(2, inWay);
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("is not taken back with a command that came right before the press", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-applied");
    await using _screen = await live.show(...inChat);
    await opened();
    aSecond();
    live.becomes(withCan({ commands: command("rm -r notes"), seen: "another way back" }));
    live.isHeard();
    await expect.element(way.getByText("rm -r notes")).toBeVisible();
    click(1, inWay);
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("stays after a refused press, and says why", async () => {
    using _time = fakeTimers();
    const takeBackProposal = fails("This run is over.", "Look at what stands there now.", "notNow");
    await using _screen = await deciding("ask-applied", { takeBackProposal }).show(...inChat);
    await opened();
    aSecond();
    click(1, inWay);
    await expect.element(way.getByText("Not taken back.")).toBeVisible();
    await expect.element(way.getByText("This run is over.")).toBeVisible();
  });

  it("has no button for it when it cannot be taken back", async () => {
    const live = deciding("ask-applied");
    const cannot = { message: "This run is over.", nextAction: "Change the drawing by hand." };
    live.becomes((one) => ({ ...one, can: null, cannot }));
    await using _screen = await live.show(...inChat);
    await back.click();
    await expect.element(way.getByText("This cannot be taken back.")).toBeVisible();
    expect(inWay.elements()).toHaveLength(0);
    // Nor an empty line where the button would be.
    const parts = [...way.element().children].map((part) => part.textContent);
    expect(parts).not.toContain("");
  });

  it("can be taken back when the chat was deleted", async () => {
    const live = deciding("ask-applied");
    live.changeWork(({ workflowChatId: _deleted, ...work }) => work);
    await using _screen = await live.show(...inChat);
    await expect.element(back).toBeVisible();
  });
});

describe("a proposal of which nobody knows whether it was done", () => {
  const nobody = said("Nobody knows whether this was done. Look at the log.");

  it("is never applied or taken back, and is gone once it was discarded", async () => {
    let list: readonly Proposal[] = listOf("ask-unknown");
    const sent: unknown[] = [];
    const live = deciding("ask-unknown", {
      listProposals: async () => ({ proposals: list }),
      dismissProposal: async (input) => {
        sent.push(input);
        const decided = {
          state: "dismissed",
          decidedAt: list[0]!.madeAt,
          mayBeDone: true,
        } as const;
        list = list.map((one) => ({ ...one, ...decided }));
        return {};
      },
    });
    await using _screen = await live.show(...inChat);
    await expect.element(nobody).toBeVisible();
    expect(button(/^(Apply|Take)/).elements()).toHaveLength(0);
    await button("Discard").click();
    const still =
      "You discarded what Claude Code proposed. Nobody knows whether it was done before that. Look at the log.";
    await expect.element(said(still)).toBeVisible();
    await expect.element(said("What it may have changed")).toBeVisible();
    expect(sent).toEqual([{ proposalId: "proposal-1" }]);
  });

  it("was applied all the same, when only its taking back is in doubt", async () => {
    const proposals = listOf("ask-unknown").map((one) => ({ ...one, decidedAt: one.madeAt }));
    const listProposals = async () => ({ proposals });
    await using _screen = await deciding("ask-unknown", { listProposals }).show(...inChat);
    await expect.element(said("You applied what Claude Code proposed.")).toBeVisible();
    const back = said("Nobody knows whether this was taken back. Look at the log.");
    await expect.element(back).toBeVisible();
    expect(button(/^(Discard|Take)/).elements()).toHaveLength(0);
  });
});

describe("a proposal that was taken back", () => {
  it("has the line of the Apply as it was, and one of its own that names what stayed", async () => {
    await using _screen = await deciding("ask-part-back").show(...inChat);
    const lines = page.getByText(/^You (applied|took back)/);
    await expect.element(lines.first()).toBeVisible();
    expect(lines.elements().map(({ textContent }) => textContent)).toEqual([
      "You applied it: 1 new, 1 changed, 1 removed.",
      "You took back a part of it. “Write a test for two sends” has begun already, so it stays as it is.",
    ]);
    expect(back.elements()).toHaveLength(0);
    await button("Show in Plan").click();
    const part = page.getByText("You took back a part of what Claude Code had proposed");
    await expect.element(part).toBeVisible();
    const you = "You asked in the chat, Claude Code proposed, you applied";
    await expect.element(page.getByText(you)).toBeVisible();
  });
});

it("says so when it could not read what became of them", async () => {
  const listProposals = fails("The app did not answer.", "Try again.");
  await using _screen = await deciding("ask-applied", { listProposals }).show(...inChat);
  await expect.element(said(/changes proposed here was not read/)).toBeVisible();
});
