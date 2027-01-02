// The list "What changed" beside a drawing: what happened on the way, and where its lines lead.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample, rememberPanel } from "./liveExample";

// Beside the whole workflow the drawing has no room for the list.
const hiddenPanel = () => rememberPanel("hidden");

const list = page.getByRole("region", { name: "What changed" });
const panel = page.getByRole("complementary");
const isChosen = (name: RegExp) =>
  expect.element(panel.getByRole("button", { name, pressed: true }));

const heads = () =>
  [...document.querySelectorAll("section[aria-label='What changed'] li b")].map(
    (head) => head.textContent,
  );

describe("the list of a run whose work went back", () => {
  it("tells who sent it back and what failed, with the newest on top", async () => {
    using _panel = hiddenPanel();
    await using _ = await liveExample("sent-back").show();
    await expect
      .poll(heads)
      .toEqual([
        "38 tests passed",
        "Approved",
        "Added a retry queue, a table and 6 tests",
        "1 of 38 tests failed",
        "Sent the work back",
        "You chose 6 hours",
        "One key per parcel and event stops a second send",
        "214 messages failed in December",
        "Found three places that send messages",
      ]);
  });

  it("still tells the last results while the log cannot be read", async () => {
    using _panel = hiddenPanel();
    const runLog = () => Promise.reject(new Error("no log"));
    await using _ = await liveExample("sent-back", () => ({ runLog })).show();
    await expect.element(list).toBeVisible();
    await aMoment();
    expect(heads()).toHaveLength(7);
    expect(heads()[0]).toBe("38 tests passed");
  });

  it("asks for the log again when a step ends", async () => {
    using _panel = hiddenPanel();
    const asked: string[] = [];
    const runLog = async ({ runId }: { readonly runId: string }) => {
      asked.push(runId);
      return callsOf("sent-back").runLog({ runId });
    };
    const live = liveExample("sent-back", () => ({ runLog }));
    await using _ = await live.show();
    await expect.poll(heads).toHaveLength(9);
    const before = asked.length;
    live.change((run) => ({
      ...run,
      steps: run.steps.map((one) =>
        one.stepId === "tests" ? { ...one, endedAt: "2026-12-24T10:58:00.000Z" } : one,
      ),
    }));
    await expect.poll(() => asked.length).toBeGreaterThan(before);
  });
});

it("does not begin anew with fewer lines each time a panel closes", async () => {
  using _panel = hiddenPanel();
  let asked = 0;
  const runLog = ({ runId }: { readonly runId: string }) => {
    asked += 1;
    // Strict pages ask twice at the start. Every later answer is slow.
    return asked > 2 ? new Promise<never>(() => undefined) : callsOf("sent-back").runLog({ runId });
  };
  await using _ = await liveExample("sent-back", () => ({ runLog })).show();
  await expect.poll(heads).toHaveLength(9);
  await list.getByRole("button", { name: /^Sent the work back/ }).click();
  await expect.element(panel).toBeVisible();
  await expect.element(list).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.element(list).toBeVisible();
  expect(heads()).toHaveLength(9);
});

describe("a line of the list", () => {
  it("opens the changes of a step that changed files, and the keyboard finds its card", async () => {
    using _panel = hiddenPanel();
    await using screen = await liveExample("sent-back").show();
    await list.getByRole("button", { name: /^Added a retry queue/ }).click();
    await isChosen(/^Changes/).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(panel).not.toBeInTheDocument();
    await expect
      .element(screen.getByRole("button", { name: /^Build the retry queue\. / }))
      .toHaveFocus();
  });

  it("opens the chat of any other step", async () => {
    using _panel = hiddenPanel();
    await using _ = await liveExample("sent-back").show();
    await list.getByRole("button", { name: /^Sent the work back/ }).click();
    await isChosen(/^Chat/).toBeVisible();
    await expect.element(panel.getByRole("heading", { name: "Review the change" })).toBeVisible();
  });

  it("opens the chat of a step that may change files and changed none", async () => {
    using _panel = hiddenPanel();
    const live = liveExample("sent-back");
    live.change((run) => ({
      ...run,
      steps: run.steps.map(({ changedFiles: _files, ...one }) => one),
    }));
    await using _ = await live.show();
    await list.getByRole("button", { name: /^Added a retry queue/ }).click();
    await isChosen(/^Chat/).toBeVisible();
  });
});
