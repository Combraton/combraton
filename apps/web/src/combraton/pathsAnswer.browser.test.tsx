// Both paths wait for the person: an answer goes to the path that they turned to, and to no other.
import type { RunView } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample, rememberPanel } from "./liveExample";

type Request = RunView["requests"][number];

const command: Request = {
  kind: "permission",
  requestId: "first-command",
  stepId: "build",
  chatId: "chat-build",
  title: "Codex wants to run a command.",
  detail: "npm run db:reset",
};
const first = "paths-both-work-run-1";
const second = "paths-both-work-run-2";

// The first path asks to run a command, and the new one asks the same of its own, unless told.
function bothWait(ofSecond: readonly Request[] = [{ ...command, requestId: "second-command" }]) {
  const live = liveExample("paths-both-work");
  live.change((run) => ({ ...run, requests: run.path === "first" ? [command] : [...ofSecond] }));
  return live;
}

const allowed = (runId: string, requestId: string) => [
  { call: "answer", input: { runId, requestId, answer: { kind: "allow" } } },
];
const region = (name: string) => page.getByRole("region", { name, exact: true });
const answer = (name: string) => region(name).getByRole("button", { name: /^Answer/ });
const header = () => page.getByRole("button", { name: /^Needs you/ });
const holder = () => document.activeElement?.getAttribute("data-request");
const rows = () =>
  [...document.querySelectorAll("aside li")]
    .map(({ textContent }) => textContent)
    .filter((words) => words.includes(command.detail));

describe("the button of a path that waits", () => {
  it.each([
    ["New path", second, "second-command"],
    ["First path", first, "first-command"],
  ])("gives the keyboard to the request of the %s, which stands first", async (name, run, id) => {
    using _panel = rememberPanel("hidden");
    const live = bothWait();
    await using _screen = await live.show();
    await answer(name).click();
    await expect.poll(holder).toBe(id);
    expect(rows()[0]).toContain(name);
    expect(rows()).toHaveLength(2);
    await userEvent.keyboard("1");
    await expect.poll(() => live.sent).toEqual(allowed(run, id));
  });

  it("turns the open list to the other path when its button is pressed", async () => {
    using _panel = rememberPanel("hidden");
    const live = bothWait();
    await using _screen = await live.show();
    await answer("First path").click();
    await expect.poll(holder).toBe("first-command");
    (answer("New path").element() as HTMLElement).click();
    await expect.poll(holder).toBe("second-command");
    expect(rows()[0]).toContain("New path");
    await userEvent.keyboard("1");
    await expect.poll(() => live.sent).toEqual(allowed(second, "second-command"));
  });

  it("answers nothing when the request has gone, and not the other path instead", async () => {
    const live = bothWait([]);
    await using _screen = await live.show({ page: "needsYou", runId: second, paths: "both" });
    await expect.poll(rows).toHaveLength(1);
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([]);
    expect(document.activeElement?.getAttribute("data-answers")).toBe("list");
  });
});

describe("the other ways to what waits", () => {
  it("begin with the new path from the header of both, and with the path shown alone", async () => {
    using _panel = rememberPanel("hidden");
    const live = bothWait();
    await using _screen = await live.show();
    await header().click();
    await expect.poll(holder).toBe("second-command");
    await header().click();
    await page.getByRole("button", { name: "First path", exact: true }).click();
    await header().click();
    await expect.poll(holder).toBe("first-command");
    await userEvent.keyboard("1");
    await expect.poll(() => live.sent).toEqual(allowed(first, "first-command"));
  });

  it("begin with the new path from a notice, which names none", async () => {
    const live = bothWait();
    await using _screen = await live.show({ page: "needsYou" });
    await expect.poll(holder).toBe("second-command");
    // One that comes later stands last, also when it is of this path.
    live.change((run) =>
      run.path === "first"
        ? run
        : { ...run, requests: [{ ...command, requestId: "later" }, ...run.requests] },
    );
    await expect.poll(() => rows().length).toBe(3);
    expect(holder()).toBe("second-command");
    const own = [...document.querySelectorAll("aside [data-request]")].map((one) =>
      one.getAttribute("data-request"),
    );
    expect(own.indexOf("later")).toBeGreaterThan(own.indexOf("first-command"));
  });

  it("answer for their own path from a card and from its panel", async () => {
    using _panel = rememberPanel("hidden");
    const live = bothWait();
    await using _screen = await live.show();
    const card = page.getByRole("button", { name: /^New path\. Build the retry queue\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("1");
    await expect.poll(() => live.sent).toEqual(allowed(second, "second-command"));
    // On its name: the command, which can be selected, stands over the middle of the card.
    const other = page.getByRole("button", { name: /^First path\. Build the retry queue\./ });
    await other.click({ position: { x: 60, y: 12 } });
    await page.getByRole("complementary").getByRole("button", { name: "Don't allow" }).click();
    await expect
      .poll(() => live.sent.at(-1))
      .toEqual({
        call: "answer",
        input: { runId: first, requestId: "first-command", answer: { kind: "refuse" } },
      });
  });
});

describe("a row of what waits", () => {
  it("says to a screen reader too which path asks", async () => {
    await using _screen = await bothWait().show({ page: "needsYou" });
    const panel = page.getByRole("complementary");
    for (const name of ["First path", "New path"]) {
      await expect
        .element(page.getByRole("group", { name: `${name}. Codex wants to run a command.` }))
        .toBeVisible();
      await expect
        .element(panel.getByRole("button", { name: `${name}. Build the retry queue` }).first())
        .toBeVisible();
    }
  });

  it("names no path where there is only one", async () => {
    await using _screen = await liveExample("permission").show({ page: "needsYou" });
    await expect.poll(holder).toBe("request-2");
    expect(rows().join(" ")).not.toMatch(/First path|New path/);
  });

  it("keeps a long answer whole on a phone", async () => {
    await using _screen = await liveExample("paths-question").show({ page: "needsYou" }, 360);
    const long = page.getByRole("complementary").getByRole("button", { name: /only what was/ });
    await expect.element(long.first()).toBeVisible();
    const { left, right } = long.first().element().getBoundingClientRect();
    const list = document.querySelector("[data-answers='list']")!.getBoundingClientRect();
    expect(left).toBeGreaterThanOrEqual(list.left);
    expect(right).toBeLessThanOrEqual(list.right - 12);
  });
});
