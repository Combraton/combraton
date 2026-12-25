// The log of all steps on the page of a workflow, with the app's own lines.
import "../../index.css";

import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import type { Screen } from "../../../test/render";
import { says } from "./fixtures/logExamples";
import { logPage, stateOf } from "./fixtures/logPage";

const steps = { page: "steps" } as const;
const log = (screen: Screen) => screen.getByRole("region", { name: "Log" });
const words = (screen: Screen) => log(screen).element().textContent;

// The list begins at its end, and draws only what is in sight.
async function seesAbove(screen: Screen, text: RegExp) {
  const list = log(screen).element().querySelector<HTMLElement>(".overflow-x-hidden");
  await expect
    .poll(() => {
      list?.scrollTo({ top: 0 });
      return words(screen);
    })
    .toMatch(text);
}

describe("the log of all steps", () => {
  it("tells in the order of time what the agents, the checks and the person did", async () => {
    await using screen = await logPage("done").show(steps);
    await seesAbove(screen, /Three places.*One key per parcel.*in Postgres.*6 hours/s);
    expect(words(screen)).not.toContain("Read how messages are sent.");
  });

  it("shows how a command ended", async () => {
    await using screen = await logPage("done").show(steps);
    await userEvent.fill(screen.getByRole("searchbox", { name: "Search all steps" }), "queue");
    await expect.element(log(screen).getByText("exit 1")).toBeVisible();
  });

  it("begins with everything closed, and says beside an edit what it changed", async () => {
    await using screen = await logPage("done").show(steps);
    await expect.element(log(screen).getByText("exit 0").first()).toBeVisible();
    await expect.element(log(screen).getByText("src/notify/worker.ts +14 −3")).toBeVisible();
    expect(log(screen).element().querySelectorAll('[aria-expanded="true"]')).toHaveLength(0);
  });

  it("opens the chat of a step from its name", async () => {
    await using screen = await logPage("done").show(steps);
    await userEvent.fill(screen.getByRole("searchbox", { name: "Search all steps" }), "Approved");
    await log(screen)
      .getByRole("button", { name: /Second look|Review/ })
      .first()
      .click();
    await expect.element(screen.getByRole("complementary")).toBeVisible();
  });
});

describe("the choice of lines", () => {
  it("shows the problems of every step and nothing else", async () => {
    await using screen = await logPage("done").show(steps);
    await screen.getByRole("button", { name: "Problems" }).click();
    await expect.element(log(screen).getByText("npm test -- queue")).toBeVisible();
    await expect.poll(() => words(screen)).not.toContain("Three places");
  });

  it("says that nothing was found only about what was looked at", async () => {
    await using screen = await logPage("done").show(steps);
    await userEvent.fill(screen.getByRole("searchbox", { name: "Search all steps" }), "zebra");
    const nothing = 'Nothing found for "zebra". The text of edits was not searched.';
    await expect.element(screen.getByText(nothing)).toBeVisible();
  });
});

describe("a chat that is not there", () => {
  it("is named at its place", async () => {
    const chats = { "done-chat-plan": stateOf([], { status: "deleted" }) };
    await using screen = await logPage("done", { chats }).show(steps);
    await seesAbove(screen, /The chat of "Plan the retry rules" was deleted/);
  });
});

it("stays quick with 12 steps of 200 lines", async () => {
  const many = Array.from({ length: 200 }, (_, at) =>
    says("done-chat-build", 130 + at, `Line ${at}`),
  );
  await using screen = await logPage("done", { chats: { "done-chat-build": stateOf(many) } }).show(
    steps,
  );
  await expect.element(log(screen).getByText("Line 199")).toBeVisible();
  // Only what is in sight is drawn.
  expect(log(screen).element().querySelectorAll("time").length).toBeLessThan(120);
});

it("still has the bars of time", async () => {
  await using screen = await logPage("done").show(steps);
  await screen.getByRole("button", { name: "Times" }).click();
  await expect.element(screen.getByRole("heading", { name: "All steps" })).toBeVisible();
});
