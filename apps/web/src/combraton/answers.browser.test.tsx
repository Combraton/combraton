// Answering with the number keys: nothing is allowed that the person has not turned to.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const second = {
  kind: "permission",
  requestId: "push",
  stepId: "build",
  chatId: "chat-build",
  title: "Codex wants to push your work.",
  detail: "git push --force origin main",
} as const;

const allowedFirst = {
  call: "answer",
  input: { runId: "permission-run-1", requestId: "request-2", answer: { kind: "allow" } },
};

// Two commands wait, and the server takes away the one that was answered.
function twoCommands() {
  const live = liveExample("permission", (base) => ({
    answer: async (input) => {
      await base.answer(input);
      setTimeout(() => {
        live.change((run) => ({
          ...run,
          requests: run.requests.filter((one) => one.requestId !== input.requestId),
        }));
      }, 50);
      return {};
    },
  }));
  live.change((run) => ({ ...run, requests: [...run.requests, second] }));
  return live;
}

const holder = () => document.activeElement?.getAttribute("data-request");
const listed = () =>
  [...document.querySelectorAll("aside [data-request]")].map((one) =>
    one.getAttribute("data-request"),
  );

describe("the keys 1 to 9 in the list of what needs you", () => {
  it("allow only one command for a key that is held down", async () => {
    const live = twoCommands();
    await using _screen = await live.show({ page: "needsYou" });
    await expect.poll(holder).toBe("request-2");
    await userEvent.keyboard("{1>6}{/1}");
    await aMoment();
    expect(live.sent).toEqual([allowedFirst]);
  });

  it("give the keyboard to the list after an answer, not to the next request", async () => {
    const live = twoCommands();
    await using _screen = await live.show({ page: "needsYou" });
    await expect.poll(holder).toBe("request-2");
    await userEvent.keyboard("1");
    await aMoment();
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([allowedFirst]);
    expect(document.activeElement?.getAttribute("data-answers")).toBe("list");
  });

  it("answer what they answered before, when a new request arrives", async () => {
    const live = liveExample("permission");
    await using _screen = await live.show({ page: "needsYou" });
    await expect.poll(holder).toBe("request-2");
    await expect.poll(() => listed().length).toBeGreaterThan(2);
    const before = listed();
    live.change((run) => ({ ...run, requests: [second, ...run.requests] }));
    await expect.poll(listed).toEqual([...before, "push"]);
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([allowedFirst]);
  });
});

describe("the keys 1 to 9 on a card", () => {
  it("answer only the request that has the keyboard, when the card has two", async () => {
    const live = twoCommands();
    await using screen = await live.show();
    const card = screen.getByRole("button", { name: /^Build the retry queue\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([]);
    const refuse = screen.getByRole("button", { name: "Don't allow" }).nth(1);
    (refuse.element() as HTMLElement).focus();
    await userEvent.keyboard("1");
    await aMoment();
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([
      { call: "answer", input: { ...allowedFirst.input, requestId: "push" } },
    ]);
  });
});

describe("a card with one request", () => {
  it("does not lend its keys to another request that took the place of the first", async () => {
    const live = liveExample("question");
    await using screen = await live.show();
    const card = screen.getByRole("button", { name: /^How long to try\./ });
    await expect.element(card).toBeVisible();
    (card.element() as HTMLElement).focus();
    live.change((run) => ({
      ...run,
      requests: run.requests.map((one) => ({ ...one, requestId: "another" })),
    }));
    await aMoment();
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([]);
  });
});

describe("a note that is being written", () => {
  it("is not lost to Escape or to a number key", async () => {
    const live = liveExample("question");
    await using screen = await live.show({ page: "needsYou" });
    const list = screen.getByRole("complementary");
    await list.getByRole("button", { name: "Send it back with a note" }).first().click();
    const note = list.getByRole("textbox", { name: "What should be different?" });
    await userEvent.keyboard("Ask the shop first");
    await userEvent.keyboard("{Escape}");
    await aMoment();
    await expect.element(note).toHaveValue("Ask the shop first");
    await userEvent.keyboard("{Tab}2");
    await aMoment();
    expect(live.sent).toEqual([]);
  });
});
