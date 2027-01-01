// The chat about the whole workflow stays at its end while an answer comes, however large its pieces are,
// and stays where the person reads once they scroll up.
import type { WorkView } from "@combraton/drawing/views";
import type { AskLine } from "@combraton/web";
import { askChat } from "@combraton/web/examples/ask.ts";
import { changeAskChat } from "@combraton/web/examples/fake-workflow-chat.tsx";
import { flushSync } from "react-dom";
import { describe, expect, it } from "vite-plus/test";

import { box, chat, person, said } from "./askExample";
import { aMoment, liveExample } from "./liveExample";
import { aScrollIsHeard, deciding, proposal, proposalOf, shown } from "./proposedExample";

const asked = person("asked", "What happens now?");
const answer = (paragraphs: number): AskLine => ({
  key: "answer",
  at: "2026-12-24T10:12:05.000Z",
  who: "agent",
  agent: "claude",
  text: Array.from({ length: paragraphs }, (_, at) => `Paragraph ${at + 1}.`).join("\n\n"),
  answers: "asked",
  lookedAt: [],
});

const says = (name: string, paragraphs: number) =>
  changeAskChat(name, askChat([asked, answer(paragraphs)]));

/**
 * The chat goes to its new end after `first`, and `then` comes before the browser has told of that
 * scroll: it does so only with its next picture, and all of this happens before that.
 */
function bothAtOnce(first: () => void, then: () => void) {
  flushSync(first);
  window.dispatchEvent(new Event("resize"));
  flushSync(then);
}

const fromEnd = () => {
  const { scrollHeight, scrollTop, clientHeight } = chat.element();
  return Math.round(scrollHeight - scrollTop - clientHeight);
};

const inLowWindow = [{ whole: "chat" }, 1152, 620] as const;

it("follows an answer of which two large pieces come at once", async () => {
  await using _screen = await liveExample("ask-answers").show(...inLowWindow);
  says("ask-answers", 20);
  await expect.element(said("Paragraph 20.")).toBeInViewport();
  bothAtOnce(
    () => says("ask-answers", 30),
    () => says("ask-answers", 60),
  );
  await expect.element(said("Paragraph 60.")).toBeInTheDocument();
  await aMoment();
  expect(fromEnd()).toBe(0);
  await expect.element(said("Paragraph 60.")).toBeInViewport();
});

// The browser tells whole heights, but the end is at a part of a pixel then. These stand over one pixel away.
it.each([
  { zoom: "1.1", fontSize: "15.1px", heights: [1505.6, 1506.8, 1507.6] },
  { zoom: "0.9", fontSize: "16.7px", heights: [1501.6, 1503.6, 1504.8] },
])("goes on at the end of a text that got shorter, at zoom $zoom", async ({ heights, ...look }) => {
  await using _screen = await liveExample("ask-answers").show(...inLowWindow);
  says("ask-answers", 20);
  await expect.element(said("Paragraph 20.")).toBeInViewport();
  const scroller = chat.element();
  const lines = scroller.querySelector<HTMLElement>(":scope > div > :last-child")!;
  const isHigh = (height: number) => (lines.style.minHeight = `${height}px`);
  const { style } = document.documentElement;
  try {
    // More text comes in the same picture, and the browser moves the place by part of a pixel for it.
    Object.assign(style, look);
    for (const height of heights) {
      isHigh(2000);
      await aMoment();
      isHigh(height);
      // Whoever asks now lets the browser go up with the end, before the chat looks.
      void scroller.scrollTop;
      await aScrollIsHeard();
      isHigh(3000);
      await aScrollIsHeard();
      expect(fromEnd()).toBeLessThan(3);
    }
  } finally {
    Object.assign(style, { zoom: "", fontSize: "" });
  }
});

it("shows a proposed change from its start when it comes behind a large piece", async () => {
  // The box stands there first without its words, which the page has to ask for.
  const showProposal = async () => {
    await aMoment();
    return proposalOf("ask-proposal");
  };
  const live = deciding("ask-proposal", { showProposal });
  const { proposal: proposed } = await new Promise<WorkView>((resolve) =>
    live.changeWork((work) => {
      resolve(work);
      const { proposal: _later, ...before } = work;
      return before;
    }),
  );
  await using _screen = await live.show(...inLowWindow);
  await expect.element(box).toBeVisible();
  says("ask-proposal", 20);
  await aMoment();
  bothAtOnce(
    () => live.changeWork((work) => ({ ...work, ...(proposed && { proposal: proposed }) })),
    () => says("ask-proposal", 30),
  );
  await shown();
  const top = () =>
    Math.round(
      proposal.element().getBoundingClientRect().top - chat.element().getBoundingClientRect().top,
    );
  await aMoment();
  expect(top()).toBe(12);
  // The rest of the answer stands above the box, and does not push it away.
  says("ask-proposal", 40);
  await aMoment();
  expect(top()).toBe(12);
});

describe("whoever scrolls up while the answer goes on", () => {
  // A little at a time, as a slow finger does.
  const up = () => {
    chat.element().scrollTop -= 20;
  };

  it.each([
    ["before the browser tells it", () => Promise.resolve()],
    ["after the browser told it", aMoment],
  ])("stays there when more comes %s", async (_when, wait) => {
    await using _screen = await liveExample("ask-answers").show(...inLowWindow);
    says("ask-answers", 40);
    await expect.element(said("Paragraph 40.")).toBeInViewport();
    await aMoment();
    up();
    const { scrollTop } = chat.element();
    await wait();
    says("ask-answers", 41);
    await aMoment();
    says("ask-answers", 60);
    await aMoment();
    expect(chat.element().scrollTop).toBe(scrollTop);
  });

  // The smallest step of a slow finger is a pixel of the screen, and zoomed that is less than one of the page.
  it.each([1, 1.25])("stays there too when they go up slowly, at zoom %d", async (zoom) => {
    await using _screen = await liveExample("ask-answers").show(...inLowWindow);
    document.documentElement.style.zoom = `${zoom}`;
    try {
      says("ask-answers", 40);
      await expect.element(said("Paragraph 40.")).toBeInViewport();
      await aMoment();
      const end = chat.element().scrollTop;
      for (let steps = 0; steps < 10; steps += 1) {
        chat.element().scrollTop -= 1 / zoom;
        await aScrollIsHeard();
      }
      says("ask-answers", 60);
      await aMoment();
      expect(chat.element().scrollTop).toBeCloseTo(end - 10 / zoom, 1);
    } finally {
      document.documentElement.style.zoom = "";
    }
  });

  it("follows again from the end on", async () => {
    await using _screen = await liveExample("ask-answers").show(...inLowWindow);
    says("ask-answers", 40);
    await expect.element(said("Paragraph 40.")).toBeInViewport();
    chat.element().scrollTop -= 300;
    await aMoment();
    says("ask-answers", 50);
    await aMoment();
    expect(fromEnd()).toBeGreaterThan(300);
    // Near is enough: the last line is in sight there.
    chat.element().scrollTop = chat.element().scrollHeight - chat.element().clientHeight - 30;
    await aMoment();
    says("ask-answers", 60);
    await aMoment();
    expect(fromEnd()).toBe(0);
  });
});
