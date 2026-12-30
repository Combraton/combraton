// A change that the agent of the workflow's chat proposed. Only the person's press on "Apply" does it, and
// only once they could read all that it does.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { box, button } from "./askExample";
import { aSecond, goesBy } from "./oneCommand";
import {
  apply,
  click,
  command,
  deciding,
  inChat,
  proposal,
  readFirst,
  shown,
  withCan,
} from "./proposedExample";

// The browser tells of a scroll with its next picture, also while the timers of the page stand still.
const nextPicture = requestAnimationFrame;
const aScrollIsHeard = () =>
  new Promise((resolve) => nextPicture(() => nextPicture(() => resolve(undefined))));

const [place, width] = inChat;

describe("the box of a proposed change", () => {
  it("stands behind the answer, with all that would happen", async () => {
    await using _screen = await deciding("ask-proposal").show(...inChat);
    await shown();
    await expect.element(proposal.getByText(/Nothing has changed yet\./)).toBeVisible();
    const before = page.getByText(/Read it below/).element();
    const follows = before.compareDocumentPosition(proposal.element());
    expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const all = proposal.element().textContent;
    for (const text of [
      "“Notification tests” no longer waits for the review “Review the change”.",
      "“Write a test for two sends” may change files.",
      "npm test -- notify && npm run test:twice",
      "Before it was:npm test -- notify",
      "It has to fail when two messages go out.",
      "This review does not run any more.",
      "Claude Code no longer checks the work.",
      "The run goes on with it.",
    ]) {
      expect(all).toContain(text);
    }
    // What less is looked at comes before the words of the agent, and not once more below.
    expect(all.indexOf("no longer waits")).toBeLessThan(all.indexOf("Claude Code writes:"));
    expect(all.split("no longer waits")).toHaveLength(2);
  });

  it("gives its words the whole width on a phone", async () => {
    await using _screen = await deciding("ask-proposal").show(place, 390);
    await shown();
    const row = proposal.getByRole("listitem").first().element();
    const [sign, words] = [row.children[0]!, row.children[1]!].map((one) =>
      one.getBoundingClientRect(),
    );
    expect(words!.top).toBeGreaterThanOrEqual(sign!.bottom);
    expect(words!.left).toBe(sign!.left);
  });

  it("is applied by the press, with the name of what was shown, and only once", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    click(1);
    click(2);
    await expect.poll(() => live.sent).toHaveLength(1);
    click(1);
    const input = { proposalId: "proposal-1", seen: "what stands here" };
    expect(live.sent).toEqual([{ call: "apply", input }]);
    await expect.element(apply()).toBeDisabled();
  });

  it("is never applied by Enter in the box below", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    await box.click();
    await userEvent.keyboard("{Enter}");
    await box.fill("Yes, do it.");
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}");
    aSecond();
    await expect.element(page.getByText("Yes, do it.")).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("is discarded without reading it", async () => {
    const live = deciding("ask-proposal");
    await using _screen = await live.show(place);
    await button("Discard").click();
    const input = { proposalId: "proposal-1" };
    await expect.poll(() => live.sent).toEqual([{ call: "discard", input }]);
  });

  it("leads to the box for other words, and writes none itself", async () => {
    await using _screen = await deciding("ask-proposal-draft").show(place);
    await button("Say it differently").click();
    await expect.element(box).toHaveFocus();
    await expect.element(box).toHaveValue("");
  });

  it("goes away with the proposal", async () => {
    const live = deciding("ask-proposal");
    await using _screen = await live.show(place);
    await shown();
    live.changeWork(({ proposal: _gone, ...work }) => work);
    await expect.element(proposal).not.toBeInTheDocument();
  });
});

describe("what was not read yet", () => {
  it.each([0, 150, 400])("is not applied by a double click of %i ms", async (between) => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await shown();
    click(1);
    goesBy(between);
    // Some computers take two slow clicks for two first ones.
    click(1);
    click(2);
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("leads there press by press, until all of it was in sight", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(place, width, 620);
    await shown();
    aSecond();
    click();
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
    // Whoever holds Enter down on the button does not press it again and again.
    expect(document.activeElement).not.toBe(apply().element());
    let presses = 1;
    while (live.sent.length === 0 && presses < 8) {
      await aScrollIsHeard();
      aSecond();
      click();
      presses += 1;
    }
    expect(live.sent).toHaveLength(1);
    expect(presses).toBeGreaterThan(2);
  });

  it("is another command that came right before the press", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    live.becomes(withCan({ commands: command("rm -r notes"), seen: "another command" }));
    live.isHeard();
    await expect.element(proposal.getByText("rm -r notes")).toBeVisible();
    click();
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
    aSecond();
    click();
    await expect.poll(() => live.sent).toMatchObject([{ input: { seen: "another command" } }]);
  });

  it("is all of it once anything else is another one, from zero", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    await using _screen = await live.show(...inChat);
    await shown();
    aSecond();
    live.becomes((one) => {
      const before = { ...one.before, name: "Another name" };
      return { ...withCan({ seen: "another order", before })(one), hasMoved: true };
    });
    live.isHeard();
    await expect.element(proposal.getByText(/^The drawing has changed since/)).toBeVisible();
    click();
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });

  it("says that it can be the goal, where the drawing is still the one that the agent saw", async () => {
    const live = deciding("ask-proposal-draft");
    live.becomes((one) => ({
      ...one,
      hasMoved: true,
      can: one.can && { ...one.can, before: one.before },
    }));
    await using _screen = await live.show(...inChat);
    await shown();
    await expect
      .element(proposal.getByText(/^The drawing or its goal has changed since/))
      .toBeVisible();
  });

  it("is also a change without any command", async () => {
    using _time = fakeTimers();
    const live = deciding("ask-proposal");
    live.becomes(withCan({ commands: [], instructions: [], notice: [] }));
    await using _screen = await live.show(...inChat);
    await shown();
    click();
    await expect.element(readFirst).toBeVisible();
    expect(live.sent).toEqual([]);
  });
});
