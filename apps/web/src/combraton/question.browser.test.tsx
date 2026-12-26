// A question of an agent and one of the drawing, answered in the places that show it.
import { fails } from "@combraton/web/examples/lane.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";
import { logPage } from "./runLog/fixtures/logPage";
import { places } from "./unsavedPlaces";

const answered = (answer: object, from = "agent-offers", requestId = "request-4") => ({
  call: "answer",
  input: { runId: `${from}-run-1`, requestId, answer },
});
const aside = () => page.getByRole("complementary");
const buttons = (root: Element | null) =>
  [...(root?.querySelectorAll("button") ?? [])].map((one) => one.textContent);
const request = (place: string) => document.querySelector(`${place} [data-request]`);
const ready = ["16 hourssuggested", "224 hours", "31 hour"];

const outline = (one: Element) => getComputedStyle(one).outlineStyle;

// It says which request the number keys answer.
describe("the outline of the request that has the keyboard", () => {
  it.each([
    [
      "the list of what waits",
      "aside",
      () => liveExample("agent-offers").show({ page: "needsYou" }),
    ],
    ["the log", "[aria-label='Needs you']", () => logPage("agent-offers").show({ page: "steps" })],
  ] as const)("goes around its whole frame in %s", async (_where, place, show) => {
    await using _screen = await show();
    await expect.poll(() => request(place)).toBeTruthy();
    const box = request(place) as HTMLElement;
    const frame = box.parentElement!;
    box.focus();
    expect([outline(frame), outline(box)]).toEqual(["solid", "none"]);
    expect(box.getAttribute("role")).toBe("group");
    expect(box.getAttribute("aria-label")).toBe("How long should a failed message keep retrying?");
    box.blur();
    expect(outline(frame)).toBe("none");
  });

  it("stays with the buttons where there is no frame", async () => {
    await using _screen = await liveExample("agent-offers").show({ stepId: "plan" });
    await expect.poll(() => request("aside")).toBeTruthy();
    const box = request("aside") as HTMLElement;
    box.focus();
    expect(outline(box)).toBe("solid");
  });
});

describe("a question of an agent", () => {
  it("is answered on its card, by a click", async () => {
    const live = liveExample("agent-offers");
    await using screen = await live.show();
    await expect.poll(() => buttons(request("[data-step=plan]"))).toEqual(ready);
    await screen.getByRole("button", { name: "24 hours" }).click();
    expect(live.sent).toEqual([answered({ kind: "choose", index: 1 })]);
  });

  it("is answered in the panel of its step, by its number", async () => {
    const live = liveExample("agent-offers");
    await using _screen = await live.show({ stepId: "plan" });
    await expect
      .poll(() => buttons(request("aside")))
      .toEqual([...ready, "Say something else", "Later"]);
    (aside().getByRole("button", { name: "24 hours" }).element() as HTMLElement).focus();
    await userEvent.keyboard("3");
    await aMoment();
    expect(live.sent).toEqual([answered({ kind: "choose", index: 2 })]);
  });

  it("cannot be put off in the list of what waits", async () => {
    const live = liveExample("agent-offers");
    await using _screen = await live.show({ page: "needsYou" });
    await expect.poll(() => buttons(request("aside"))).toEqual([...ready, "Say something else"]);
    await expect.element(aside().getByText("If you wait").first()).toBeVisible();
    await expect.element(aside().getByText("grep -c timeout logs/december.log")).toBeVisible();
  });

  it("says what the agent says about each answer, but not on the narrow card", async () => {
    const live = liveExample("agent-explains");
    await using _screen = await live.show({ stepId: "plan" });
    await expect.element(aside().getByText(/^Covers a whole day/)).toBeVisible();
    expect(request("[data-step=plan]")?.textContent).not.toContain("Covers a whole day");
  });

  it("leads from its card to what the agent says about the answers, where it says something", async () => {
    await using screen = await liveExample("agent-explains").show();
    await screen.getByRole("button", { name: "What do these mean?" }).click();
    await expect.element(aside().getByText(/^Covers a whole day/)).toBeVisible();
    // The panel has them in full, and nothing that leads there.
    expect(buttons(request("aside"))).toEqual([...ready, "Say something else", "Later"]);
  });

  it("shows the number of each answer, also of those that no key picks", async () => {
    const live = liveExample("agent-offers");
    await using _screen = await live.show({ stepId: "plan" });
    const answers = Array.from({ length: 11 }, (_, index) => ({ say: `${index + 1} days` }));
    live.change((run) => ({
      ...run,
      requests: run.requests.map((one) =>
        one.kind === "agentQuestion" ? { ...one, answers } : one,
      ),
    }));
    await expect.poll(() => buttons(request("aside"))).toContain("1111 days");
    const [ninth, tenth] = [9, 10].map((number) =>
      request("aside")?.querySelector(`[data-answer="${number}"]`),
    );
    expect(ninth?.getAttribute("aria-keyshortcuts")).toBe("9");
    expect([tenth?.textContent, tenth?.hasAttribute("aria-keyshortcuts")]).toEqual([
      "1010 days",
      false,
    ]);
  });
});

describe("an answer in own words", () => {
  it("is typed without its digits answering, kept while it is typed, and sent", async () => {
    const live = liveExample("agent-offers");
    await using screen = await live.show({ stepId: "plan" });
    const other = aside().getByRole("button", { name: "Say something else" });
    await other.click();
    await expect.element(other).toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("12 hours");
    await userEvent.keyboard("{Escape}");
    await aMoment();
    expect(live.sent).toEqual([]);
    await screen.getByRole("button", { name: /^Needs you/ }).click();
    const field = aside().getByRole("textbox", { name: "Your own answer" });
    await expect.element(field).toHaveValue("12 hours");
    await field.click();
    await userEvent.keyboard("{Enter}");
    await aMoment();
    expect(live.sent).toEqual([answered({ kind: "say", text: "12 hours" })]);
  });

  it("goes to a question of the drawing too, but not where no step comes after it", async () => {
    const live = liveExample("question");
    await using _screen = await live.show({ stepId: "window" });
    await aside().getByRole("button", { name: "Say something else" }).click();
    const goesOn = "The work goes on with your words. To end it, use “Stop here”.";
    await expect.element(aside().getByText(goesOn)).toBeVisible();
    await expect
      .element(aside().getByRole("textbox", { name: "Your own answer" }))
      .toHaveAccessibleDescription(goesOn);
    await userEvent.keyboard("Until noon{Enter}");
    await aMoment();
    const said = answered({ kind: "say", text: "Until noon" }, "question", "request-1");
    expect(live.sent).toEqual([said]);
    live.change((run) => ({
      ...run,
      requests: run.requests.map((one) => ({ ...one, requestId: "last", canSay: false })),
    }));
    await expect.element(aside().getByText("Say something else")).not.toBeInTheDocument();
  });
});

describe("a question that is put off", () => {
  it("is one line that no number answers, still counts, and comes back", async () => {
    const live = liveExample("agent-offers");
    await using screen = await live.show({ stepId: "plan" });
    const counted = screen.getByRole("button", { name: /^Needs you/ });
    await expect.poll(() => counted.element().textContent).toMatch(/\d$/);
    const before = counted.element().textContent;
    await aside().getByRole("button", { name: "Later" }).click();
    await expect
      .element(aside().getByText(/^Waiting for your answer: How long should/))
      .toBeVisible();
    await userEvent.keyboard("1");
    await aMoment();
    expect(live.sent).toEqual([]);
    expect(counted.element().textContent).toBe(before);
    expect(buttons(request("[data-step=plan]"))).toEqual(ready);
    await userEvent.keyboard("{Enter}");
    await expect.element(aside().getByRole("button", { name: "Later" })).toBeVisible();
    expect(document.activeElement?.getAttribute("data-request")).toBe("request-4");
  });
});

describe("an own answer that is not sent", () => {
  const place = ["Your answer to “How long should a failed message keep retrying?”"];

  it("holds the page back, also while the question is put off, until it is sent", async () => {
    const live = liveExample("agent-offers");
    await using _screen = await live.show({ stepId: "plan" });
    await aside().getByRole("button", { name: "Say something else" }).click();
    expect(places()).toEqual([]);
    await userEvent.keyboard("12 hours");
    await expect.poll(places).toEqual(place);
    await aside().getByRole("button", { name: "Later" }).click();
    await aMoment();
    expect(places()).toEqual(place);
    await userEvent.keyboard("{Enter}");
    await aside().getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(places).toEqual([]);
    expect(live.sent).toEqual([answered({ kind: "say", text: "12 hours" })]);
  });

  it("holds the page back also where nothing shows the question, until nobody asks it", async () => {
    const live = liveExample("agent-offers");
    {
      await using _screen = await live.show({ stepId: "plan" });
      await aside().getByRole("button", { name: "Say something else" }).click();
      await userEvent.keyboard("12 hours");
      await expect.poll(places).toEqual(place);
    }
    await aMoment();
    expect(places()).toEqual(place);
    live.change((run) => ({ ...run, now: "Something else changed." }));
    await aMoment();
    expect(places()).toEqual(place);
    live.change((run) => ({ ...run, requests: [] }));
    await expect.poll(places).toEqual([]);
  });

  it("holds nothing back once nobody asks any more", async () => {
    const live = liveExample("agent-offers");
    await using _screen = await live.show({ stepId: "plan" });
    await aside().getByRole("button", { name: "Say something else" }).click();
    await userEvent.keyboard("12 hours");
    await expect.poll(places).toEqual(place);
    live.change((run) => ({ ...run, requests: [] }));
    await expect.poll(places).toEqual([]);
  });
});

it("says in plain words that somebody else was faster", async () => {
  const message = "This was answered already, or nobody asks it any more.";
  const live = liveExample("agent-offers", () => ({
    answer: fails(message, "Look again: the page shows what is open now.", "notNow"),
  }));
  await using _screen = await live.show({ stepId: "plan" });
  await aside().getByRole("button", { name: "1 hour" }).click();
  await expect.element(aside().getByText(message)).toBeVisible();
});
