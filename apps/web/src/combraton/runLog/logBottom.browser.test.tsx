// The log of all steps opens at its end, also when its chats and what stands there come a moment later.
import "../../index.css";

import type { Receipt } from "@combraton/drawing/views";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { Screen } from "../../../test/render";
import { aMoment } from "../liveExample";
import { runs, says, second } from "./fixtures/logExamples";
import { after, logPage, stateOf } from "./fixtures/logPage";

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

/** Six checks that passed, in a receipt that comes so many milliseconds after it was asked for. */
const lateReceipt = (late: number) => {
  const { receipt } = callsOf("done");
  return async (input: { readonly runId: string }): Promise<Receipt> => {
    const whole = await receipt(input);
    await after(late);
    const [first] = whole.proved;
    const proved = Array.from({ length: 6 }, (_, at) => ({ ...first!, name: `Check ${at + 1}` }));
    return { ...whole, proved };
  };
};

const check = { type: "check", stepId: "tests", round: 1, exitCode: 0, milliseconds: 10 } as const;

/** A finished run of 14 agents with a check after each, whose chats come one after the other. */
function longRun({ late, slow, said }: { late: number; slow: number; said: number }) {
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
    await using screen = await longRun({ late: 1500, slow: 40, said: 1 }).show(steps);
    await expect.poll(() => listOf(screen).scrollTop).toBeGreaterThan(200);
    await userEvent.wheel(listOf(screen), { delta: { y: -5000 } });
    await expect.element(log(screen).getByText(/^Proved: Check 6\./)).toBeInTheDocument();
    await aMoment();
    expect(listOf(screen).scrollTop).toBeLessThan(100);
  });

  it("lets go a while after the last line came, also of somebody without a wheel or a key", async () => {
    await using screen = await longRun({ late: 0, slow: 5, said: 1 }).show(steps);
    const goUp = () => {
      const { scrollTop } = listOf(screen);
      listOf(screen).scrollTo({ top: 0 });
      return scrollTop;
    };
    await expect.poll(goUp).toBeGreaterThan(200);
    await expect.poll(goUp, { timeout: 10_000 }).toBe(0);
  });
});
