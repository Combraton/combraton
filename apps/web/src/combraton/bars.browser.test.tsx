// The quiet line over a drawing with its Plan, and the bar under it, as a person uses them.
import { rules } from "@combraton/drawing";
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { works } from "@combraton/web/examples/works.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { liveExample, openPlan } from "./liveExample";
import { pressInMenu } from "./stepForm";

// An example whose server keeps what it is sent, so that the drawing on screen changes.
const changing = (name: string) => {
  const { watchWork } = callsOf(name);
  return liveExample(name, () => ({ watchWork }));
};
const button = (name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const changeName = button("Change the name and the summary");

describe("the line over a draft, and the Plan it leads to", () => {
  it("opens the list of rules, as long as it says, and gives the keyboard back", async () => {
    await using _screen = await liveExample("draft").show();
    const words = `${rules.length} rules passed`;
    await button(words).click();
    await expect.element(page.getByRole("heading", { name: words })).toHaveFocus();
    const said = button("Show the rules");
    await said.click();
    const dialog = page.getByRole("dialog", { name: "What the checker proves" });
    await expect.element(dialog).toBeVisible();
    expect(dialog.getByRole("listitem").elements()).toHaveLength(rules.length);
    await expect.element(dialog.getByText(/cannot prove that it is a good plan/)).toBeVisible();
    await expect.element(dialog.getByText(/can miss a step that publishes, deploys/)).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
    await said.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    await expect.element(said).toHaveFocus();
  });

  it("names the broken rule in the list too", async () => {
    await using _screen = await liveExample("cannot-run").show();
    const words = `1 of ${rules.length} rules is broken`;
    await button(words).click();
    await expect.element(page.getByRole("heading", { name: words })).toHaveFocus();
    const toFix = page.getByRole("complementary").getByText(/^Nothing checks the work of/);
    await expect.element(toFix.first()).toBeVisible();
    await button("Show the rules").click();
    const broken = page.getByRole("dialog").getByRole("listitem").filter({ hasText: "Broken:" });
    await expect.element(broken.getByText(/^Nothing checks the work of/)).toBeVisible();
    expect(broken.elements()).toHaveLength(1);
  });

  it("changes the name and the summary, and shows the whole goal", async () => {
    await using _screen = await changing("edit").show();
    await openPlan();
    await changeName.click();
    const summary = page.getByRole("textbox", { name: "Summary" });
    await summary.fill("Claude Code builds it, and Codex reads it.");
    await button("Close").click();
    const plan = page.getByRole("complementary", { name: "The whole workflow" });
    await expect
      .element(plan.getByText("Claude Code builds it, and Codex reads it."))
      .toBeVisible();
    await button("Read the goal").click();
    await expect.element(plan.getByRole("heading", { name: "Goal", exact: true })).toHaveFocus();
    const { goal } = works.get("edit")!;
    await expect.element(plan.getByText(goal, { exact: true })).toBeVisible();
  });

  it("says in the window of the name that it is not saved", async () => {
    await using _screen = await liveExample("edit-failed").show();
    await openPlan();
    await changeName.click();
    const window = page.getByRole("dialog");
    await window.getByRole("textbox", { name: "Name of the drawing" }).fill("Another name");
    await expect.element(window.getByText("Not saved yet.")).toBeVisible();
    await expect.element(window.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("keeps the drawing as a template", async () => {
    const saved: unknown[] = [];
    const example = liveExample("edit", (base) => ({
      saveTemplate: (input) => {
        saved.push(input);
        return base.saveTemplate(input);
      },
    }));
    await using _screen = await example.show();
    await openPlan();
    await button("Save as template").click();
    await button("Make a template of it").click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Retry messages");
    await button("Save template").click();
    await expect.element(page.getByText("Saved “Retry messages”.")).toBeVisible();
    expect(saved).toMatchObject([{ workflow: { name: "Retry messages" }, replaces: null }]);
  });
});

describe("the bar under a drawing", () => {
  it("offers a removed step back, for as long as somebody is on the note", async () => {
    using _time = fakeTimers({ shouldAdvanceTime: true });
    await using _screen = await changing("edit").show({ stepId: "review" });
    const card = button(/^Review the change\./);
    await expect.element(card).toBeVisible();
    await pressInMenu("Remove step");
    const note = page.getByText("Step removed");
    await expect.element(note).toBeVisible();
    await expect.element(card).not.toBeInTheDocument();
    const undo = button("Undo: put the step back");
    await undo.hover();
    vi.advanceTimersByTime(20_000);
    await expect.element(note).toBeVisible();
    await undo.click();
    await expect.element(card).toBeVisible();
    await expect.element(note).not.toBeInTheDocument();
  });

  it("takes the note away by itself", async () => {
    using _time = fakeTimers({ shouldAdvanceTime: true });
    await using _screen = await changing("edit").show({ stepId: "review" });
    await pressInMenu("Remove step");
    const note = page.getByText("Step removed");
    await expect.element(note).toBeVisible();
    vi.advanceTimersByTime(5000);
    await expect.element(note).toBeVisible();
    vi.advanceTimersByTime(1000);
    await expect.element(note).not.toBeInTheDocument();
    // The way back is still there, and the keyboard stays in the bar when it turns itself off.
    await button("Undo").click();
    await expect.element(button(/^Review the change\./)).toBeVisible();
    await expect.element(button("Redo")).toBeEnabled();
  });

  it("speaks of a removed step only when it was just removed", async () => {
    using _time = fakeTimers({ shouldAdvanceTime: true });
    await using _screen = await changing("edit").show({ stepId: "review" });
    const note = page.getByText("Step removed");
    await pressInMenu("Remove step");
    await expect.element(note).toBeVisible();
    await openPlan();
    await changeName.click();
    await page.getByRole("textbox", { name: "Name of the drawing" }).fill("Another name");
    await button("Close").click();
    await expect.element(note).not.toBeInTheDocument();
    // The name goes back, and the step was removed long ago.
    await button("Undo").click();
    await expect.element(page.getByText(/^Undone\./)).toBeVisible();
    expect(note.elements()).toHaveLength(0);
    await button("Undo").click();
    await expect.element(button(/^Review the change\./)).toBeVisible();
  });

  it("takes the note away by itself also after its own Undo", async () => {
    using _time = fakeTimers({ shouldAdvanceTime: true });
    await using screen = await changing("edit").show({ stepId: "review" });
    const note = page.getByText("Step removed");
    await pressInMenu("Remove step");
    await button("Undo: put the step back").click();
    await expect.element(note).not.toBeInTheDocument();
    await screen.getByRole("heading", { level: 1 }).hover();
    await button("Redo").click();
    await expect.element(note).toBeVisible();
    await screen.getByRole("heading", { level: 1 }).hover();
    vi.advanceTimersByTime(7000);
    await expect.element(note).not.toBeInTheDocument();
  });

  it("goes on saying what was proved after the merge", async () => {
    await using _screen = await liveExample("done").show();
    const proof = page.getByText("The notification tests passed.", { exact: true });
    await expect.element(proof).toBeVisible();
    await button("Merge into your folder").click();
    // Its files outside the project are open, so the button of the question counts them.
    const merge = { name: "Merge with 1 thing not proved" };
    await page.getByRole("dialog").getByRole("button", merge).click();
    await expect.element(page.getByText(/merged into your folder/).first()).toBeVisible();
    await expect.element(button("Merge into your folder")).not.toBeInTheDocument();
    await expect.element(proof).toBeVisible();
  });

  it("leads from Answer to what waits, and says the run's own sentence", async () => {
    await using _screen = await liveExample("question").show();
    await expect.element(page.getByText("Waiting for your answer: how long to try.")).toBeVisible();
    await button("Answer 1").click();
    await expect.element(page.getByRole("complementary").getByText("Needs you")).toBeVisible();
  });
});

// Letters twice as large, until the test ends.
function largeLetters() {
  document.documentElement.style.fontSize = "200%";
  return { [Symbol.dispose]: () => void (document.documentElement.style.fontSize = "") };
}

// The buttons of the strip and the bar that something else covers, wherever they are scrolled to.
function covered(): (string | null)[] {
  const main = page.getByRole("main");
  const zoom = main.getByRole("group", { name: "Zoom" }).element();
  const cards = main.getByRole("group", { name: "The drawing" }).element();
  return main
    .getByRole("button")
    .elements()
    .filter((one) => !zoom.contains(one) && !cards.contains(one))
    .filter((one) => {
      one.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const { left, top, width, height } = one.getBoundingClientRect();
      const there = document.elementFromPoint(left + width / 2, top + height / 2);
      // A click goes through a button that is off to what it stands on.
      return !one.contains(there) && !there?.contains(one);
    })
    .map((one) => one.textContent);
}

// The words of the strip and the bar that end behind an edge, where only scrolling sideways helps.
const tooWide = () =>
  [...document.querySelectorAll<HTMLElement>("[data-covers], [data-covers] *")]
    // What a command printed keeps its lines.
    .filter((one) => getComputedStyle(one).overflowX === "auto" && one.tagName !== "PRE")
    .filter((one) => one.scrollWidth > one.clientWidth + 1)
    .map((one) => one.textContent);

const names = ["draft", "edit-broken", "failed", "two-paths", "done"];

// What the line, a notice and the bar leave free of the drawing, as a share of the whole place.
function freeShare(): number {
  const line = button("Read the goal").element();
  const main = line.closest("main")!;
  const place = main.getBoundingClientRect();
  const covers = [...main.querySelectorAll<HTMLElement>("[data-covers]")];
  expect(covers.length).toBeGreaterThan(0);
  const over = line.parentElement!.getBoundingClientRect().bottom - place.top;
  return 1 - covers.reduce((sum, one) => sum + one.offsetHeight, over) / place.height;
}

it.each(["draft", "running", "question", "stopped", "done", "two-paths"])(
  "makes the bar of %s as wide as what it holds",
  async (name) => {
    await using _screen = await liveExample(name).show();
    await expect.element(button("Read the goal")).toBeInTheDocument();
    expect(tooWide()).toEqual([]);
  },
);

describe("with little room", () => {
  it.each(names)("covers no button of %s on a phone with large letters", async (name) => {
    using _letters = largeLetters();
    await using _screen = await liveExample(name).show({}, 360);
    await expect.element(button("Read the goal")).toBeInTheDocument();
    await expect.poll(covered).toEqual([]);
    expect(tooWide()).toEqual([]);
    expect(freeShare()).toBeGreaterThan(0.2);
  });

  it.each([800, 740])(
    "keeps Run whole on a phone %i high with large letters: only what is beside it scrolls",
    async (height) => {
      using _letters = largeLetters();
      await using _screen = await liveExample("draft").show({}, 360, height);
      const run = button("Run").element();
      const scrolls = run.closest(".overflow-auto")!;
      await expect.poll(() => scrolls.scrollHeight - scrolls.clientHeight).toBeLessThan(2);
      expect(scrolls.parentElement!.querySelectorAll(":scope > [data-more]")).toHaveLength(0);
    },
  );

  it.each(names)("leaves room for the drawing of %s in a small window", async (name) => {
    await using _screen = await liveExample(name).show({}, 700, 420);
    await expect.element(button("Read the goal")).toBeInTheDocument();
    await expect.poll(covered).toEqual([]);
    expect(freeShare()).toBeGreaterThan(0.2);
  });
});
