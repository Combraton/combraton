// The drawing with a proposed change on it. Nothing of it has happened, so nothing on it can be pressed as
// if it had.
import { asksQuestion } from "@combraton/web/examples/questions.ts";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { button } from "./askExample";
import { aMoment } from "./liveExample";
import { aSecond } from "./oneCommand";
import {
  apply,
  click,
  deciding,
  inChat,
  proposal,
  proposalOf,
  shown,
  withCan,
} from "./proposedExample";

/** The line over the drawing. */
const line = page.getByRole("status").filter({ hasText: /^You see (a proposed change|the part)/ });
const lineSays = () => expect.poll(() => line.elements()[0]?.textContent);
const drawing = page.getByRole("main");
const newCard = drawing.getByRole("button", { name: /^New\. Write a test for two sends/ });
const toDrawing = button("See it on the drawing");
const asItIs = button("Show the drawing as it is");
const phone = [{ whole: "chat" }, 390, 1900] as const;

/** Everything in the drawing that can be pressed. */
const pressable = () =>
  drawing
    .getByRole("button")
    .elements()
    .map((one) => one.getAttribute("aria-label") ?? one.textContent);

describe("the drawing beside the box of a proposal", () => {
  it("shows what the press would do, and says that it is only proposed", async () => {
    await using _screen = await deciding("ask-proposal").show(...inChat);
    await expect.element(newCard).toBeVisible();
    await lineSays().toBe(
      "You see a proposed change. 1 new, 1 changed, 1 removed. The run goes on as it was.",
    );
    const names = pressable().join("\n");
    expect(names).toContain("Changed. Notification tests");
    expect(names).toContain("Removed. Review the change");
    // The run that works can be stopped, and nothing else is offered.
    await expect.element(drawing.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    expect(apply().elements()).toHaveLength(1);
  });

  it("shows only the part that can still be done", async () => {
    await using _screen = await deciding("ask-proposal-part").show(...inChat);
    await lineSays().toBe(
      "You see a proposed change. The part that can still be done: 1 new, 1 changed. The run goes on as it was.",
    );
    expect(pressable().join("\n")).not.toContain("Removed.");
  });

  it("stays as it is when nothing of it can be done", async () => {
    await using _screen = await deciding("ask-proposal-none").show(...inChat);
    await expect.element(proposal.getByText("This cannot be done now.")).toBeVisible();
    expect(line.elements()).toHaveLength(0);
    expect(toDrawing.elements()).toHaveLength(0);
  });

  it("shows the drawing as it is, and the change again", async () => {
    await using _screen = await deciding("ask-proposal").show(...inChat);
    await expect.element(newCard).toBeVisible();
    expect(toDrawing.elements()).toHaveLength(0);
    await asItIs.click();
    await expect.element(line).not.toBeInTheDocument();
    expect(newCard.elements()).toHaveLength(0);
    await toDrawing.click();
    await expect.element(newCard).toBeVisible();
  });

  it("says of a paused run that it stays paused", async () => {
    const live = deciding("ask-proposal");
    live.change((run) => ({ ...run, state: "paused" }));
    await using _screen = await live.show(...inChat);
    await lineSays().toMatch(/The run stays paused as it was\.$/);
  });

  it("says which path it is for where two are at work, and shows only that one", async () => {
    const both = works.get("paths-both-work")!;
    const { runId } = both.runs[1]!;
    const { agent, madeAt, changes, commands, proposalId } = proposalOf("ask-proposal");
    const live = deciding("paths-both-work", {
      showProposal: async () => ({ ...proposalOf("ask-proposal"), runId }),
    });
    live.changeWork((work) => ({
      ...work,
      workflowChatId: "ask-proposal",
      proposal: { proposalId, runId, agent, madeAt, changes, commands },
    }));
    await using _screen = await live.show(...inChat);
    await lineSays().toMatch(/^You see a proposed change to the new path\. 1 new/);
    await expect.element(proposal.getByText("The new path", { exact: true })).toBeVisible();
    await expect.element(newCard).toBeVisible();
    expect(drawing.getByRole("button", { name: /^Build the retry queue/ }).elements()).toHaveLength(
      1,
    );
  });

  it("is the real one again when the proposal is gone", async () => {
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await expect.element(newCard).toBeVisible();
    live.changeWork(({ proposal: _gone, ...work }) => work);
    await expect.element(line).not.toBeInTheDocument();
    expect(newCard.elements()).toHaveLength(0);
  });

  it("leads from a card with a sign to its row in the box", async () => {
    await using _screen = await deciding("ask-proposal").show({ whole: "chat" });
    await newCard.click();
    const row = proposal.element().querySelector('[data-row="twice"]');
    await expect.poll(() => document.activeElement === row).toBe(true);
  });
});

describe("nothing on a proposed drawing", () => {
  it("can be edited or run in a draft", async () => {
    await using _screen = await deciding("ask-proposal-draft").show(...inChat);
    await lineSays().toMatch(/Nothing has changed yet\.$/);
    // What is left are its cards, the zoom, and the way back to the drawing as it is.
    const others = pressable().filter((name) => !/^(New|Changed|Removed)\. /.test(name ?? ""));
    expect(others.join("\n")).not.toMatch(/Run|Add|Remove|Undo|Connect|times/);
    await asItIs.click();
    await expect.element(line).not.toBeInTheDocument();
    await expect.poll(() => pressable().join("\n")).toMatch(/Run/);
  });

  it("answers a question", async () => {
    const live = deciding("ask-proposal");
    const { state, requests, steps } = asksQuestion;
    live.change((run) => ({ ...run, state, requests, steps }));
    await using _screen = await live.show(...inChat);
    await expect.element(newCard).toBeVisible();
    const card = () => drawing.element().querySelector('[data-step="window"]')!;
    expect(card().querySelectorAll("button")).toHaveLength(1);
    await asItIs.click();
    await expect.poll(() => card().querySelectorAll("button").length).toBeGreaterThan(1);
  });
});

describe("a proposed drawing without the box beside it", () => {
  it("has the buttons of the box, and leads to what is still to be read", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...phone);
    await shown();
    await toDrawing.click();
    await expect.element(line).toBeVisible();
    await expect.element(drawing.getByText("Nothing has changed yet")).toBeVisible();
    await expect.element(drawing.getByText("1 command to read")).toBeVisible();
    click();
    // Nothing was sent, and the box is there with the words that say what to do.
    await expect.element(proposal).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("applies what was read in the box", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...phone);
    await shown();
    aSecond();
    await toDrawing.click();
    await expect.element(drawing.getByText("You have read all of it")).toBeVisible();
    click();
    await expect.poll(() => live.sent).toMatchObject([{ call: "apply" }]);
  });

  it("does not apply another change than the one that was read", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...phone);
    await shown();
    aSecond();
    await toDrawing.click();
    await expect.element(drawing.getByText("You have read all of it")).toBeVisible();
    live.becomes(withCan({ seen: "another one" }));
    live.isHeard();
    await expect.element(drawing.getByText("1 command to read")).toBeVisible();
    aSecond();
    click();
    await expect.element(proposal).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("comes only when the person asks for it", async () => {
    await using _screen = await deciding("ask-proposal").show({ whole: "plan" });
    await aMoment();
    expect(line.elements()).toHaveLength(0);
  });
});
