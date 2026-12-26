import "../index.css";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { useUiStateStore } from "../uiStateStore";
import * as example from "./sidebarExample";
import { chooseParcelbay, openSidebar, orderOf, rowOf, type SidebarScreen } from "./sidebarScreen";

const question = "Which date format do the invoices use?";
const stamps = "Print two stamps on one label";
const chosen = () => useUiStateStore.getState().sidebarProjectScopeKeys;

// The rows under a heading, down to the next one.
const under = (screen: SidebarScreen, heading: string) => {
  const names = orderOf(screen);
  const rows = names.slice(names.indexOf(heading) + 1);
  const next = rows.findIndex((name) => /^(fernpost|parcelbay|Settled\d*)$/.test(name ?? ""));
  return names.includes(heading) ? rows.slice(0, next < 0 ? undefined : next) : null;
};

// Parcelbay is chosen. The chat and the workflow that wait are of fernpost.
async function openWithChoice() {
  const screen = await openSidebar();
  await chooseParcelbay(screen);
  return { screen, before: chosen(), [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

const answered = example.chats.map((chat) =>
  chat.id === "asks" ? { ...chat, hasPendingUserInput: false } : chat,
);
const calmWork = example.placedWork.map((one) =>
  one.row.workId === "stamps"
    ? { ...one, row: { ...one.row, state: "running" as const, requests: 0 } }
    : one,
);

describe("a chosen project", () => {
  it.each(["a click", "Enter"])("stays when %s opens a chat that waits elsewhere", async (how) => {
    await using opened = await openWithChoice();
    const { screen, before } = opened;
    expect(before).toHaveLength(1);
    const row = rowOf(screen, "Which date");
    if (how === "a click") await row.click();
    else {
      (row.element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
    }
    await expect.poll(() => screen.placeNow()).toBe("/local/asks");
    expect(chosen()).toEqual(before);
    expect(orderOf(screen)).not.toContain("fernpost");
  });

  it("stays when the open chat is answered, and shows that chat alone under its project", async () => {
    await using opened = await openWithChoice();
    const { screen, before } = opened;
    await rowOf(screen, "Which date").click();
    await expect.poll(() => screen.placeNow()).toBe("/local/asks");
    await screen.changeChats(answered);
    await expect.poll(() => under(screen, "fernpost")).toEqual([question]);
    expect(chosen()).toEqual(before);

    await rowOf(screen, "Shorten the readme").click();
    await expect.poll(() => screen.placeNow()).toBe("/local/readme");
    await expect.poll(() => orderOf(screen)).not.toContain("fernpost");
    expect(orderOf(screen)).not.toContain(question);
    expect(chosen()).toEqual(before);
  });

  it("stays for a workflow too, which is then alone under its project", async () => {
    await using opened = await openWithChoice();
    const { screen, before } = opened;
    await rowOf(screen, "Print two").click();
    await expect.poll(() => screen.placeNow()).toBe("/work/local/stamps");
    await screen.changeWork(calmWork);
    await expect.poll(() => under(screen, "fernpost")).toEqual([stamps]);
    expect(chosen()).toEqual(before);
  });

  it("gives way, as before, to an opened chat elsewhere that does not wait", async () => {
    await using opened = await openWithChoice();
    const { screen } = opened;
    await screen.goTo("/local/invoice");
    await expect.element(rowOf(screen, "Round the totals")).toBeVisible();
    expect(chosen()).toEqual([]);
  });
});
