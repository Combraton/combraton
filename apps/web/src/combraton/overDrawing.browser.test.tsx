// A panel that lies over its drawing, on a narrow page: where the keyboard is, which keys act, what a
// press on the dimmed drawing does, and what counts as seen in it.
import { flushSync } from "react-dom";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { ends, isClear } from "./clearSight";
import { aMoment, liveExample, sheet } from "./liveExample";

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const card = page.getByRole("button", { name: /^Build the retry queue\. / });
const step = page.getByRole("complementary", { name: "Build the retry queue" });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const cards = () => document.querySelectorAll("[data-step]").length;
const cardWidth = () => document.querySelector("[data-step]")!.getBoundingClientRect().width;

async function narrowTo(width: number) {
  document.querySelector<HTMLElement>("div[style*='width']")!.style.width = `${width}px`;
  await aMoment();
}

describe("the keyboard", () => {
  it.each([800, 390])("goes into the step that Enter opens, at %i wide", async (width) => {
    await using _screen = await liveExample("running").show({}, width);
    await expect.element(card).toBeInTheDocument();
    (card.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .element(step.getByRole("heading", { name: "Build the retry queue", level: 2 }))
      .toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(step).not.toBeInTheDocument();
    await expect.element(card).toHaveFocus();
  });

  it("goes to the first answer that is missing, where the Plan has one", async () => {
    await using _screen = await liveExample("edit-blanks").show({ whole: "plan" }, 800);
    await expect.element(plan).toBeVisible();
    await expect.poll(() => document.activeElement?.matches("input, textarea")).toBe(true);
  });

  it.each([
    ["the whole workflow", "running", () => plan.getByRole("tab", { name: "Plan" })],
    ["the one step", "one-step", () => button("Back to the whole workflow")],
  ] as const)("is not lost when %s goes with the room for it", async (_which, name, inPanel) => {
    await using _screen = await liveExample(name).show();
    await expect.element(inPanel()).toBeVisible();
    (inPanel().element() as HTMLElement).focus();
    await narrowTo(800);
    await expect.element(page.getByRole("complementary")).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.closest("main")).not.toBeNull();
  });
});

describe("the keys of the drawing", () => {
  it("rest while the Plan lies over it, and act again after that", async () => {
    await using _screen = await liveExample("edit").show({ whole: "plan" }, 700);
    await expect.element(plan).toBeVisible();
    await aMoment();
    const [before, size] = [cards(), cardWidth()];
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard("alk+");
    await aMoment();
    expect(cards()).toBe(before);
    expect(cardWidth()).toBe(size);
    await button("Show the drawing").click();
    await userEvent.keyboard("k");
    await expect.poll(cards).toBe(before + 1);
  });
});

describe("a press on the dimmed drawing", () => {
  const pressVeil = () => {
    const veil = document.querySelector("[data-veil]")!.getBoundingClientRect();
    (document.elementFromPoint(veil.left + 20, veil.top + 200) as HTMLElement).click();
    return aMoment();
  };

  it("closes a step, but not one with words in it that were not sent", async () => {
    await using _screen = await liveExample("done").show({ stepId: "build" }, 800);
    await button("Redo this step").click();
    const note = page.getByRole("textbox", { name: "What should be different this time?" });
    await note.fill("use the short form");
    await pressVeil();
    await expect.element(note).toHaveValue("use the short form");
    await note.fill("");
    await pressVeil();
    expect(sheet.elements()).toHaveLength(0);
  });
});

describe("a command in the Plan", () => {
  it("is not read where the edge of the Plan cuts it off, also inside the window", async () => {
    await using _screen = await liveExample("edit-commands").show({ whole: "plan" }, 700, 640);
    const under = page.getByRole("region", { name: "This drawing" });
    const toRead = under.getByRole("button", { name: /^\d+ commands? to read$/ });
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    const place = document.querySelector<HTMLElement>("aside [role='tabpanel']")!;
    // Opened and moved in one go, before anything looks: its last line lies under the line below.
    flushSync(() =>
      document.querySelector<HTMLElement>("aside [data-part='commands'] li button")!.click(),
    );
    const command = document.querySelector<HTMLElement>("aside [data-command] code")!;
    const edge = place.getBoundingClientRect().bottom;
    place.scrollBy(0, ends(command)[1].bottom - edge - 10);
    const last = ends(command)[1];
    expect(last.bottom).toBeGreaterThan(edge + 5);
    expect(last.bottom).toBeLessThan(window.innerHeight);
    await aMoment();
    await aMoment();
    await expect.element(toRead).toHaveTextContent("2 commands to read");
    place.scrollBy(0, 60);
    await expect.poll(() => isClear(ends(command)[1], command)).toBe(true);
    await expect.element(toRead).toHaveTextContent("1 command to read");
  });
});
