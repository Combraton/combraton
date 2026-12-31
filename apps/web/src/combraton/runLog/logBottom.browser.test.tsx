// The log of all steps opens at its end, also when its chats and what stands there come a moment later.
import "../../index.css";

import type { Receipt } from "@combraton/drawing/views";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { act, fakeTimers, type Screen } from "../../../test/render";
import { aMoment } from "../liveExample";
import { runs, says, second } from "./fixtures/logExamples";
import { after, logPage, type Slow, stateOf } from "./fixtures/logPage";
import { holdEnd } from "./useOpensAtEnd";

const steps = { page: "steps" } as const;
const log = (screen: Screen) => screen.getByRole("region", { name: "Log" });
const listOf = (screen: Screen) =>
  log(screen).element().querySelector<HTMLElement>(".overflow-x-hidden")!;
const belowSight = (screen: Screen) => {
  const { scrollHeight, scrollTop, clientHeight } = listOf(screen);
  return Math.round(scrollHeight - scrollTop - clientHeight);
};
/** The highest hole between the lines in sight. The list hides its lines until it has scrolled at first. */
function emptyRoom(screen: Screen): number {
  const { top, bottom } = listOf(screen).getBoundingClientRect();
  const all = '[data-timeline-row-id], [aria-label="Done"]';
  const drawn = [...listOf(screen).querySelectorAll(all)]
    .filter((one) => one.checkVisibility({ opacityProperty: true }))
    .map((one) => one.getBoundingClientRect())
    .filter((one) => one.bottom > top && one.top < bottom)
    .toSorted((a, b) => a.top - b.top);
  return Math.max(...drawn.map((one, at) => one.top - (drawn[at - 1]?.bottom ?? top)));
}

/** Long enough for all chats to come. */
async function allChats() {
  for (let times = 0; times < 4; times += 1) await aMoment();
}

/** So many milliseconds after it was asked for, or when the test says so. */
type Late = number | Promise<void>;

/** Six checks that passed, in a receipt that comes late. */
const lateReceipt = (late: Late) => {
  const { receipt } = callsOf("done");
  return async (input: { readonly runId: string }): Promise<Receipt> => {
    const whole = await receipt(input);
    await (typeof late === "number" ? after(late) : late);
    const [first] = whole.proved;
    const proved = Array.from({ length: 6 }, (_, at) => ({ ...first!, name: `Check ${at + 1}` }));
    return { ...whole, proved };
  };
};

const check = { type: "check", stepId: "tests", round: 1, exitCode: 0, milliseconds: 10 } as const;

/** A finished run of 14 agents with a check after each, whose chats come one after the other. */
function longRun({ late, slow, said }: { late: Late; slow: Slow; said: number }) {
  const parts = Array.from({ length: 14 }, (_, at) => ({ id: `done-chat-${at}`, at: at * 10 }));
  const saysOf = (id: string, at: number) =>
    Array.from({ length: said }, (_, more) => says(id, at + 1 + more, `Part ${more}`));
  const chats = Object.fromEntries(
    parts.map(({ id, at }) => [id, stateOf([...saysOf(id, at), runs(id, at + 5, "npm run lint")])]),
  );
  const lines = parts.map(({ at }, index) => ({
    number: index + 1,
    at: second(at + 8),
    event: { ...check, command: `test -s ${index}`, output: "", missing: 0, cutOff: false },
  }));
  const chatOf = ({ id, at }: (typeof parts)[number]) => ({
    stepId: "build",
    chatId: id,
    from: second(at),
    to: second(at + 7),
  });
  const runLog = async () => ({ lines, chats: parts.map(chatOf) });
  return logPage("done", { chats, calls: { receipt: lateReceipt(late), runLog }, slow });
}

describe("the log of a finished run", () => {
  it.each([
    { late: 150, slow: 5, said: 2 },
    { late: 0, slow: 20, said: 1 },
    { late: 150, slow: 40, said: 1 },
  ])("opens at its end, with a chat each $slow ms and the box after $late ms", async (run) => {
    await using screen = await longRun(run).show(steps);
    await expect.element(log(screen).getByText(/^Proved: Check 6\./)).toBeInTheDocument();
    await allChats();
    expect(belowSight(screen)).toBeLessThan(2);
    expect(emptyRoom(screen)).toBeLessThan(60);
    expect(screen.getByRole("button", { name: "Scroll to end" }).elements()).toHaveLength(0);
  });

  it("leaves the person where they went while more comes", async () => {
    const receipt = Promise.withResolvers<void>();
    await using screen = await longRun({ late: receipt.promise, slow: 5, said: 1 }).show(steps);
    await expect.poll(() => listOf(screen).scrollTop).toBeGreaterThan(200);
    await allChats();
    // The list itself has no name, and a name made of its lines is another one with the next line.
    await userEvent.wheel(log(screen), { delta: { y: -5000 } });
    await expect.poll(() => belowSight(screen)).toBeGreaterThan(100);
    receipt.resolve();
    await expect.element(log(screen).getByText(/^Proved: Check 6\./)).toBeInTheDocument();
    await aMoment();
    expect(belowSight(screen)).toBeGreaterThan(100);
  });

  /** A log whose chats come when the test says so, and what brings the next one. */
  function chatsByHand() {
    const chats: (() => void)[] = [];
    const slow = (give: () => void) => void chats.push(give);
    const next = () => act(() => chats.pop()?.());
    return { page: longRun({ late: 0, slow, said: 2 }), next };
  }

  /** Enough chats for a high list that stands at its end. A press ends the hold of the first seconds. */
  async function standsAtEnd(screen: Screen, next: () => Promise<void>, isHeld: boolean) {
    for (let times = 0; times < 7; times += 1) await next();
    await expect.poll(() => listOf(screen).scrollTop).toBeGreaterThan(200);
    await aMoment();
    if (!isHeld) listOf(screen).dispatchEvent(new PointerEvent("pointerdown"));
    expect(belowSight(screen)).toBeLessThan(2);
  }

  // As a screen reader or the search of the browser scrolls, without a wheel, a key or a press. The next
  // line comes straight behind it, before or after the page is told of the scroll.
  it.each([
    { isHeld: true, isTold: true },
    { isHeld: true, isTold: false },
    { isHeld: false, isTold: true },
    { isHeld: false, isTold: false },
  ])("leaves whoever only scrolls there from the first time on %o", async ({ isHeld, isTold }) => {
    const { page, next } = chatsByHand();
    await using screen = await page.show(steps);
    await standsAtEnd(screen, next, isHeld);
    const box = listOf(screen);
    const told = new Promise((done) => box.addEventListener("scroll", done, { once: true }));
    box.scrollTop = 0;
    if (isTold) await told;
    for (let times = 0; times < 4; times += 1) {
      const before = box.scrollHeight;
      await next();
      await expect.poll(() => box.scrollHeight).toBeGreaterThan(before);
      await aMoment();
      expect(belowSight(screen)).toBeGreaterThan(100);
    }
  });

  it("follows its end without the hold, and again for whoever comes back to it", async () => {
    const { page, next } = chatsByHand();
    await using screen = await page.show(steps);
    await standsAtEnd(screen, next, false);
    const isFollowed = async () => {
      const before = listOf(screen).scrollHeight;
      await next();
      await expect.poll(() => listOf(screen).scrollHeight).toBeGreaterThan(before);
      await aMoment();
      expect(belowSight(screen)).toBeLessThan(2);
    };
    for (let times = 0; times < 3; times += 1) await isFollowed();
    listOf(screen).scrollTop = 0;
    await aMoment();
    await next();
    await screen.getByRole("button", { name: "Scroll to end" }).click();
    // The button itself stops a few pixels above the end.
    await expect.poll(() => belowSight(screen)).toBeLessThan(10);
    for (let times = 0; times < 2; times += 1) await isFollowed();
  });
});

describe("the end of a box that grows", () => {
  function growingBox() {
    const box = document.createElement("div");
    const lines = document.createElement("div");
    box.style.cssText = "height: 100px; overflow: auto";
    box.append(lines);
    document.body.append(box);
    let height = 0;
    const grow = () => {
      height += 200;
      lines.style.height = `${height}px`;
    };
    grow();
    const below = () => Math.round(box.scrollHeight - box.scrollTop - box.clientHeight);
    return { box, grow, below, [Symbol.dispose]: () => box.remove() };
  }

  it("is held for ten seconds and no longer, however often it grows", async () => {
    using growing = growingBox();
    const { box, grow, below } = growing;
    {
      using _time = fakeTimers();
      const onLeave = vi.fn<() => void>();
      holdEnd(box, { scrollTo: () => undefined }, onLeave);
      for (let second = 1; second < 10; second += 1) {
        vi.advanceTimersByTime(1000);
        grow();
        await expect.poll(below).toBe(0);
      }
      expect(onLeave).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(onLeave).toHaveBeenCalledOnce();
    }
    grow();
    await aMoment();
    expect(below()).toBe(200);
  });

  it("is not left for what the list itself wants, and is left for the first scroll up", async () => {
    using growing = growingBox();
    const { box, below } = growing;
    const own = vi.fn<() => void>(() => {
      box.scrollTop = 0;
    });
    const scroller = { scrollTo: own };
    const onLeave = vi.fn<() => void>();
    holdEnd(box, scroller, onLeave);
    await expect.poll(below).toBe(0);
    scroller.scrollTo();
    await aMoment();
    expect(below()).toBe(0);
    expect(onLeave).not.toHaveBeenCalled();
    box.scrollTop = 50;
    await expect.poll(() => onLeave.mock.calls).toHaveLength(1);
    expect(box.scrollTop).toBe(50);
    // From here on the list goes where it wants again.
    expect(scroller.scrollTo).toBe(own);
  });
});
