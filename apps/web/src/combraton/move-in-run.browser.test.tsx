// Moving the cards while a run works and after it. Nothing else of the drawing can be changed then.
import type { RunView } from "@combraton/drawing/views";
import { CallsContext, HostContext, plainDrawing } from "@combraton/web";
import { fakeHost } from "@combraton/web/examples/fake-host.tsx";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { type PlainChat, PlainChatScreen } from "@combraton/web/plain-chat";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render";
import {
  card,
  ground,
  inSight,
  keptSteps,
  middleOf,
  opener,
  pointerOn,
  showAgain,
  showDrawing,
  showMoved,
} from "./drawnExample";
import { aMoment, liveExample } from "./liveExample";

const isOpen = () => document.querySelector("aside") !== null;
const button = (name: string | RegExp) => page.getByRole("button", { name });
const kept = () => JSON.parse(localStorage.getItem("combraton.moved-cards") ?? "[]");
const boxOf = (stepId: string) => card(stepId).getBoundingClientRect();
const hides = (one: string, other: string) => {
  const [a, b] = [boxOf(one), boxOf(other)];
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
};

async function dragTo(stepId: string, x: number, y: number) {
  await userEvent.dragAndDrop(opener(stepId), ground(), { targetPosition: { x, y } });
}

// Takes hold of a card and brings its corner to a point of the screen, without letting go.
async function holdAt(stepId: string, x: number, y: number) {
  const { left, top } = boxOf(stepId);
  const send = pointerOn(opener(stepId));
  await send("pointerdown", left + 20, top + 20);
  await send("pointermove", left + 40, top + 40);
  await send("pointermove", x + 20, y + 20);
  return { letGo: () => send("pointerup", x + 20, y + 20) };
}

const away = (stepId: string, x: number, y: number) =>
  Math.hypot(boxOf(stepId).left - x, boxOf(stepId).top - y);

// The question of the examples comes in while the run works.
function questionOf() {
  const found: RunView[] = [];
  liveExample("question").change((run) => {
    found.push(run);
    return run;
  });
  const [asking] = found;
  if (!asking) throw new Error("There is no run that asks.");
  return ({ runId, workId }: RunView): RunView => ({ ...asking, runId, workId });
}

describe("a card of a run", () => {
  it.each(["running", "stopped", "done"])("can be moved in %s, and stays there", async (name) => {
    {
      await using _screen = await showDrawing(name);
      // Beside the column of cards, where no other one stands.
      await dragTo("tests", 1010, 480);
      await expect.poll(() => Math.abs(middleOf("tests").x - 1010)).toBeLessThan(2);
      expect(Math.abs(middleOf("tests").y - 480)).toBeLessThan(2);
      expect(isOpen()).toBe(false);
      expect(keptSteps()).toEqual(["tests"]);
    }
    await using screen = await showAgain(name);
    await expect.poll(() => boxOf("tests").left - boxOf("review").left).toBeGreaterThan(200);
    expect(document.querySelectorAll("[data-port]")).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Remove the arrow/ }).elements()).toEqual([]);
    expect(screen.getByRole("toolbar", { name: "Add to the drawing" }).query()).toBeNull();
  });

  it("is moved with Alt and the arrow keys, which is said, and kept", async () => {
    await using screen = await showDrawing("running");
    opener("plan").focus();
    const before = boxOf("plan");
    await userEvent.keyboard("{Alt>}{ArrowRight}{ArrowRight}{/Alt}");
    const step = (24 * before.width) / 264;
    await expect.poll(() => boxOf("plan").left - before.left).toBeCloseTo(2 * step, 0);
    const said =
      "“Plan the retry rules” moved right. It is 2 steps right from its place in the rows.";
    await expect.element(screen.getByText(said)).toBeInTheDocument();
    expect(kept()[0].cards.plan).toEqual({ x: 48, y: 0, inRun: true });
    expect(document.activeElement).toBe(opener("plan"));
  });

  it("goes over the others with the keys, and lies beside them when Alt is let go", async () => {
    await using _screen = await showDrawing("running");
    opener("plan").focus();
    const [top, build] = [boxOf("plan").top, boxOf("build").top];
    await userEvent.keyboard("{Alt>}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect.poll(() => boxOf("plan").top - top).toBeGreaterThan(60);
    expect(hides("plan", "window")).toBe(true);
    await userEvent.keyboard("{/Alt}");
    await expect.poll(() => hides("plan", "window") || hides("plan", "build")).toBe(false);
    expect(boxOf("build").top).toBeCloseTo(build, 0);
  });

  it("opens when the press only slips by 3 px", async () => {
    await using _screen = await showDrawing("running");
    const { x, y } = middleOf("read");
    await userEvent.dragAndDrop(ground(), ground(), {
      sourcePosition: { x, y },
      targetPosition: { x: x + 3, y },
    });
    await expect.poll(isOpen).toBe(true);
    expect(keptSteps()).toEqual([]);
  });
});

describe("a card that is held in a run", () => {
  it("stays in the hand over another card, lies on top, and beside it when it is let go", async () => {
    await using _screen = await showDrawing("running");
    const target = boxOf("plan");
    const [x, y] = [target.left + 30, target.top + 10];
    const hand = await holdAt("tests", x, y);
    await expect.poll(() => away("tests", x, y)).toBeLessThan(2);
    expect(hides("tests", "plan")).toBe(true);
    const layer = (stepId: string) => Number(getComputedStyle(card(stepId)).zIndex) || 0;
    expect(layer("tests")).toBeGreaterThan(2);
    await hand.letGo();
    await expect.poll(() => hides("tests", "plan")).toBe(false);
    expect(boxOf("plan").left).toBeCloseTo(target.left, 0);
  });

  it("does not move when a question makes another card higher, also over that card", async () => {
    const asks = questionOf();
    localStorage.clear();
    const live = liveExample("running");
    await using _screen = await live.show();
    await expect.poll(() => card("window")).not.toBeNull();
    const target = boxOf("window");
    const [x, y] = [target.left + 40, target.top + 10];
    const hand = await holdAt("tests", x, y);
    await expect.poll(() => away("tests", x, y)).toBeLessThan(2);
    live.change(asks);
    await expect.poll(() => boxOf("window").height).toBeGreaterThan(target.height + 40);
    await aMoment();
    expect(away("tests", x, y)).toBeLessThan(2);
    await hand.letGo();
    await expect.poll(() => hides("tests", "window")).toBe(false);
  });

  it("lies where it was let go beside a card that asks", async () => {
    await using _screen = await showDrawing("question");
    const asks = boxOf("window");
    const [x, y] = [asks.right + 30, asks.bottom - 60];
    const hand = await holdAt("tests", x, y);
    await hand.letGo();
    await aMoment();
    expect(away("tests", x, y)).toBeLessThan(2);
  });
});

describe("what stands inside a card", () => {
  it("keeps the press: a note is marked, an answer is pressed, and the card stays", async () => {
    localStorage.clear();
    const live = liveExample("question");
    await using screen = await live.show();
    await screen.getByRole("button", { name: "Send it back with a note" }).click();
    const field = screen.getByRole("textbox");
    await field.fill("Ask the shop first, and then the owner.");
    const before = boxOf("window");
    const note = field.element() as HTMLTextAreaElement;
    await userEvent.dragAndDrop(note, note, {
      sourcePosition: { x: 6, y: 14 },
      targetPosition: { x: 150, y: 14 },
    });
    expect(note.selectionEnd - note.selectionStart).toBeGreaterThan(3);
    expect(boxOf("window").left).toBeCloseTo(before.left, 0);
    await screen.getByRole("button", { name: "Cancel" }).click();
    const answer = card("window").querySelector<HTMLElement>("[data-request] button")!;
    await userEvent.dragAndDrop(answer, ground(), { targetPosition: { x: 900, y: 300 } });
    await aMoment();
    expect(keptSteps()).toEqual([]);
    await screen.getByRole("button", { name: "6 hours" }).click();
    await expect.poll(() => live.sent.map(({ call }) => call)).toEqual(["answer"]);
  });
});

describe("Tidy in a run", () => {
  it.each(["running", "done"])("puts all back in %s, says so, and can be undone", async (name) => {
    await using _screen = await showMoved(name, { tests: { x: 300, y: 0 } });
    const right = () => Math.round(boxOf("tests").left - boxOf("review").left);
    expect(right()).toBeGreaterThan(200);
    await button("Tidy").click();
    await expect.poll(right).toBe(0);
    await expect.element(page.getByText("Cards are back in their rows")).toBeVisible();
    await button(/^Undo: put the cards/).click();
    await expect.poll(right).toBeGreaterThan(200);
    expect(keptSteps()).toEqual(["tests"]);
  });
});

describe("the new path", () => {
  it("has places of its own, and never changes those of the first", async () => {
    const first = { build: { x: 400, y: 0 } };
    await using _screen = await showMoved("two-paths", first);
    await button(/^New path$/).click();
    await expect.poll(() => card("tests")).not.toBeNull();
    const usual = boxOf("tests").left;
    await dragTo("tests", 1010, 480);
    await expect.poll(() => boxOf("tests").left).not.toBe(usual);
    expect(kept().map(({ workId }: { workId: string }) => workId)).toEqual([
      "two-paths",
      "two-paths second",
    ]);
    expect(kept()[0].cards).toEqual(first);
    await button("Tidy").click();
    await expect.element(button(/^Undo: put the cards/)).toBeVisible();
    // What was said about the other path is over.
    await button(/^First path$/).click();
    await expect.element(button(/^Undo: put the cards/)).not.toBeInTheDocument();
    expect(kept()[0].cards).toEqual(first);
    await expect.poll(() => boxOf("build").left - boxOf("review").left).toBeGreaterThan(200);
  });
});

it("after a drag the drawing stays, and the bar leads to a question out of sight", async () => {
  const asks = questionOf();
  localStorage.clear();
  const live = liveExample("running");
  await using _screen = await live.show({}, 1152, 420);
  await expect.poll(() => card("read")).not.toBeNull();
  await dragTo("read", 300, 200);
  ground().scrollTo({ top: 0 });
  await expect.poll(inSight).not.toContain("window");
  live.change(asks);
  await expect.element(button("Answer 1")).toBeVisible();
  await aMoment();
  expect(inSight()).not.toContain("window");
  await button("Waiting for your answer: how long to try.").click();
  await expect.poll(inSight).toContain("window");
});

const chat: PlainChat = {
  chatId: "chat-1",
  projectId: "fernpost",
  title: "Show when each message was last tried",
  agent: "codex",
  state: "done",
  createdAt: "2026-12-24T10:00:00.000Z",
  turn: { startedAt: "2026-12-24T10:00:00.000Z", endedAt: "2026-12-24T10:00:38.000Z" },
  files: 2,
  answered: true,
  inProject: true,
  ownFolder: false,
  begun: null,
  lastWorkId: null,
  ranAt: null,
  askedAt: null,
};

describe("where no card can be moved", () => {
  // Tries it with the hand and with the keys. The view may move, the cards among each other not.
  async function staysPut(stepId: string) {
    const usual = card(stepId).style.cssText;
    expect(usual).not.toBe("");
    await dragTo(stepId, 1010, 480);
    opener(stepId).focus();
    await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await aMoment();
    expect(card(stepId).style.cssText).toBe(usual);
    expect(kept()).toEqual([]);
    expect(button("Tidy").query()).toBeNull();
  }

  it("is the view of both paths", async () => {
    await using _screen = await showDrawing("two-paths");
    await expect.poll(() => card("second:tests")).not.toBeNull();
    await staysPut("second:tests");
  });

  it("is the drawing of a normal chat", async () => {
    localStorage.clear();
    await page.viewport(1440, 900);
    await using _screen = await render(
      <HostContext value={fakeHost(() => undefined)}>
        <CallsContext value={callsOf("edit")}>
          <div className="flex h-[900px] w-[1152px] flex-col">
            <PlainChatScreen chat={chat} place={plainDrawing} onPlace={() => {}} problem={null} />
          </div>
        </CallsContext>
      </HostContext>,
    );
    await staysPut("chat");
  });
});
