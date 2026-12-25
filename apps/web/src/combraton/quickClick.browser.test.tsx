// When something begins to wait, rows of the sidebar jump. A click that was on its way then must not
// land on the wrong row, but one that the person aimed after the jump must count at once.
import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import * as example from "./sidebarExample";
import { openSidebar, rowOf, type SidebarScreen } from "./sidebarScreen";

const [retry, stamps, speed] = example.placedWork;
if (!retry || !stamps || !speed) throw new Error("The example has lost its work.");

const old = [1, 2, 3, 4, 5, 6].map((nth) =>
  example.chat(`old-${nth}`, `Old chat ${nth}`, 60 * 24 * (20 + nth)),
);
const asks = example.chats.slice(0, 1);
const calmChats = [...example.chats.slice(1), ...old];

// All at once, so that the jump is still fresh however slow the computer is.
function click(target: Element) {
  for (const type of ["pointerdown", "pointerup", "click"]) {
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, detail: 1 }),
    );
  }
}

const earlier = (screen: SidebarScreen) => screen.getByRole("button", { name: /^Earlier/ });

// A chat and a workflow begin to wait, and every row of the list gets another place.
const jump = async (screen: SidebarScreen) => {
  await expect.element(rowOf(screen, "Why does")).toBeVisible();
  await screen.changeChats([...asks, ...calmChats]);
  await screen.changeWork([retry, stamps, speed]);
};

const rows = [
  ["a waiting workflow", "Print two", "/work/local/stamps"],
  ["a waiting chat", "Which date", "/local/asks"],
  ["a workflow that was pushed down", "Retry failed", "/work/local/retry"],
  ["a chat that was pushed down", "Why does", "/local/flaky"],
] as const;

describe("a quick click after the rows have jumped", () => {
  it.each(rows)("opens %s when the person pressed something else since", async (_, name, place) => {
    await using screen = await openSidebar(calmChats, [retry, speed]);
    await jump(screen);
    click(document.body);
    click(rowOf(screen, name).element());
    await expect.poll(() => screen.placeNow()).toBe(place);
  });

  it.each(rows)("does not open %s when it was on its way before", async (_, name) => {
    await using screen = await openSidebar(calmChats, [retry, speed]);
    await jump(screen);
    click(rowOf(screen, name).element());
    expect(screen.placeNow()).toBe("/");
  });

  it('unfolds "Earlier", and opens a row under it', async () => {
    await using screen = await openSidebar(calmChats, [retry, speed]);
    await jump(screen);
    click(document.body);
    click(earlier(screen).element());
    const row = rowOf(screen, "Old chat 6");
    await expect.element(row).toBeVisible();
    click(row.element());
    await expect.poll(() => screen.placeNow()).toBe("/local/old-6");
  });

  it("opens a found workflow", async () => {
    await using screen = await openSidebar(calmChats, [retry, speed]);
    await userEvent.fill(screen.getByRole("combobox", { name: "Search threads" }), "label");
    await expect.element(screen.getByRole("option", { name: /^Why does/ })).toBeVisible();
    await screen.changeWork([retry, stamps, speed]);
    click(document.body);
    click(screen.getByRole("option", { name: /^Print two/ }).element());
    await expect.poll(() => screen.placeNow()).toBe("/work/local/stamps");
  });
});
