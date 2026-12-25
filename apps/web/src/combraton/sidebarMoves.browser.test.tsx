import "../index.css";
import { DEFAULT_CLIENT_SETTINGS } from "@combraton-base/contracts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { __setClientSettingsForTests } from "../hooks/useSettings";
import * as example from "./sidebarExample";
import { openSidebar, orderOf, rowOf, type SidebarScreen } from "./sidebarScreen";

const [retry, stamps, speed] = example.placedWork;
if (!retry || !stamps || !speed) throw new Error("The example has lost its work.");

const asks = { state: "needsYou", requests: 1 } as const;
const placeOf = (screen: SidebarScreen) => screen.router?.state.location.href;
const field = (screen: SidebarScreen) => screen.getByRole("combobox", { name: "Search threads" });
const count = (screen: SidebarScreen, name: string) =>
  orderOf(screen).filter((one) => one === name).length;

async function chooseParcelbay(screen: SidebarScreen) {
  await screen.getByRole("combobox", { name: "All projects" }).click();
  await page.getByRole("option", { name: /parcelbay/ }).click();
  await userEvent.keyboard("{Escape}");
  await expect.element(screen.getByRole("combobox", { name: /parcelbay/ })).toBeVisible();
}

describe("a row that begins to wait", () => {
  it("goes to the top and comes back, a chat and a workflow alike, and is never there twice", async () => {
    const calm = [retry, { ...stamps, row: { ...stamps.row, state: "running", requests: 0 } }];
    await using screen = await openSidebar(
      example.chats.slice(1),
      calm as typeof example.placedWork,
    );
    const names = ["Print two stamps on one label", "Shorten the readme"];
    await expect.element(rowOf(screen, "Print two")).toBeVisible();
    expect(orderOf(screen)).not.toContain("Waiting for you");

    await screen.changeWork([retry, stamps]);
    const asking = example.chat("readme", "Shorten the readme", 60 * 24 * 9, {
      hasPendingUserInput: true,
    });
    await screen.changeChats(
      example.chats.slice(1).map((chat) => (chat.id === "readme" ? asking : chat)),
    );
    await expect.poll(() => orderOf(screen).slice(0, 3)).toEqual(["Waiting for you", ...names]);
    for (const name of names) expect(count(screen, name)).toBe(1);

    await screen.changeWork(calm as typeof example.placedWork);
    await screen.changeChats(example.chats.slice(1));
    await expect.poll(() => orderOf(screen)).not.toContain("Waiting for you");
    for (const name of names) expect(count(screen, name)).toBe(1);
  });

  it("keeps the chats of a workflow unfolded in its new place", async () => {
    await using screen = await openSidebar();
    await screen.getByRole("button", { name: /^Chats of Retry/ }).click();
    const agent = screen.getByRole("button", { name: /^Write the change/ });
    await expect.element(agent).toBeVisible();
    await screen.changeWork([{ ...retry, row: { ...retry.row, ...asks } }, stamps, speed]);
    expect(orderOf(screen)[1]).toBe(retry.row.title);
    await expect.element(agent).toBeVisible();
  });

  it.each([["by project", true] as const, ["in the flat list", false] as const])(
    "does not hand a press to the row that slid under the pointer, %s",
    async (_name, sidebarByProjectEnabled) => {
      __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, sidebarByProjectEnabled });
      await using settings = new AsyncDisposableStack();
      settings.defer(() => __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS));
      await using screen = await openSidebar(example.chats.slice(1), [retry, speed]);
      const row = rowOf(screen, "Retry failed");
      await expect.element(row).toBeVisible();
      await screen.changeWork([retry, stamps, speed]);
      const press = new PointerEvent("pointerdown", { bubbles: true, cancelable: true });
      row.element().dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
    },
  );
});

describe("a row that waits", () => {
  it("says how many questions are open, when it is more than one", async () => {
    const three = { ...stamps, row: { ...stamps.row, requests: 3 } };
    await using screen = await openSidebar(
      [],
      [{ ...retry, row: { ...retry.row, ...asks } }, three],
    );
    await expect.element(screen.getByText("Needs you (3)", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("Needs you", { exact: true })).toBeVisible();
  });

  it("opens the drawing of its workflow", async () => {
    await using screen = await openSidebar();
    await rowOf(screen, "Print two").click();
    await expect.poll(() => placeOf(screen)).toBe("/work/local/stamps");
  });

  it("leaves its project its heading and its plus", async () => {
    await using screen = await openSidebar(example.chats.slice(0, 3));
    await expect.element(rowOf(screen, "Which date")).toBeVisible();
    expect(orderOf(screen).at(0)).toBe("Waiting for you");
    await expect
      .element(screen.getByRole("button", { name: /new thread.*fernpost/i }))
      .toBeInTheDocument();
  });

  it("is there whatever project is chosen, a chat and a workflow alike", async () => {
    await using screen = await openSidebar();
    await chooseParcelbay(screen);
    await expect.element(rowOf(screen, "Print two")).toBeVisible();
    await expect.element(rowOf(screen, "Which date")).toBeVisible();
    await expect.element(rowOf(screen, "Round the totals")).not.toBeInTheDocument();
  });
});

describe("a search", () => {
  it("opens a found workflow and a found chat from the keyboard", async () => {
    await using screen = await openSidebar();
    await userEvent.fill(field(screen), "label");
    const work = screen.getByRole("option", { name: /^Print two stamps/ });
    const chat = screen.getByRole("option", { name: /^Why does the label/ });
    await expect.element(work).toHaveAttribute("aria-selected", "true");
    await expect.element(field(screen)).toHaveAttribute("aria-expanded", "true");
    await expect.element(field(screen)).toHaveAttribute("aria-activedescendant", work.element().id);
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(chat).toHaveAttribute("aria-selected", "true");
    await expect.element(work).toHaveAttribute("aria-selected", "false");
    await userEvent.keyboard("{ArrowUp}{Enter}");
    await expect.poll(() => placeOf(screen)).toBe("/work/local/stamps");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect.poll(() => placeOf(screen)).toBe("/local/flaky");
  });

  it("keeps to the chosen project, for workflows as for chats", async () => {
    await using screen = await openSidebar();
    await chooseParcelbay(screen);
    await userEvent.fill(field(screen), "label");
    await expect.element(screen.getByRole("option", { name: /^Why does/ })).toBeVisible();
    await expect.element(screen.getByText(/^Print two/)).not.toBeInTheDocument();
  });

  it("shows the ten workflows that changed last, the newest on top", async () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      example.work(`w${index}`, `Sort shelf ${index}`, 60 * (12 - index)),
    );
    await using screen = await openSidebar([], many);
    await userEvent.fill(field(screen), "sort shelf");
    const found = screen.getByRole("option");
    await expect.element(found.first()).toBeVisible();
    expect(found.first().element().textContent).toMatch(/^Sort shelf 11/);
    expect(found.elements()).toHaveLength(10);
  });
});

describe("text of twice the size", () => {
  it("leaves the time on one side and cuts neither the search nor the projects", async () => {
    document.documentElement.style.fontSize = "200%";
    await using page = new AsyncDisposableStack();
    page.defer(() => void (document.documentElement.style.fontSize = ""));
    await using screen = await openSidebar();
    const sideOf = (title: string, time: string) =>
      rowOf(screen, title).getByText(time, { exact: true }).element().getBoundingClientRect().right;
    await expect.element(rowOf(screen, "Print two")).toBeVisible();
    expect(sideOf("Print two", "12 min")).toBeCloseTo(sideOf("Which date", "25 min"), 0);

    const input = field(screen).element() as HTMLInputElement;
    await userEvent.fill(input, "Search");
    const word = input.scrollWidth;
    await userEvent.clear(input);
    expect(input.clientWidth).toBeGreaterThanOrEqual(word);
    const projects = screen.getByText("All projects", { exact: true }).element();
    expect(projects.scrollWidth).toBeLessThanOrEqual(projects.clientWidth);
    expect(projects.scrollHeight).toBeLessThanOrEqual(projects.clientHeight);
  });
});
