// The plus on the arrow below the open card: it adds a step there, and lies on nothing.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { arrows, card, opener, showDrawing, steps } from "./drawnExample";
import { nameField, pressInMenu } from "./stepForm";

const plus = () => page.getByRole("button", { name: /^Add a step after / });
const entry = (name: string) => page.getByRole("menuitem", { name, exact: true });
const boxOf = (element: Element) => element.getBoundingClientRect();

const touches = (one: DOMRect, other: DOMRect) =>
  one.left < other.right &&
  one.right > other.left &&
  one.top < other.bottom &&
  one.bottom > other.top;

/** What the plus and the words beside it lie on, by name. */
function coveredBy(stepId: string) {
  const own = card(stepId).querySelector("[data-add-here] > button")!;
  const beside = [...document.querySelectorAll<HTMLElement>("[aria-hidden] > span.rounded-full")];
  if (beside.length === 0) return ["no words were found"];
  const cards = steps().map((id) => ({ name: id, box: boxOf(card(id ?? "")) }));
  const words = beside.map((one) => ({ name: one.textContent, box: boxOf(one) }));
  const underPlus = [...cards, ...words].filter(({ box }) => touches(boxOf(own), box));
  const underWords = cards.filter(({ box }) => words.some((one) => touches(one.box, box)));
  return [...underPlus, ...underWords].map(({ name }) => name);
}

const open = async (stepId: string) => {
  opener(stepId).click();
  await expect.element(plus()).toBeVisible();
};

describe("the plus below the open card", () => {
  it("is only there, and puts the new step right after that card", async () => {
    await using _screen = await showDrawing();
    await expect.element(plus()).not.toBeInTheDocument();
    await open("build");
    expect(plus().elements()).toHaveLength(1);
    await plus().click();
    await entry("A command").click();
    await expect.element(nameField()).toHaveFocus();
    expect(arrows()).toEqual(expect.arrayContaining(["build check", "check review"]));
    expect(arrows()).not.toContain("build review");
  });

  it("is used with the keyboard alone, and Escape leaves the panel open", async () => {
    await using _screen = await showDrawing();
    await open("tests");
    (plus().element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(entry("A review")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await expect.element(plus()).toHaveFocus();
    await expect.element(page.getByRole("complementary")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect.element(entry("A review")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{Enter}");
    // The last card has no arrow below it, and gets a next one all the same.
    await expect.poll(arrows).toContain("tests question");
  });

  it("opens its menu beside the card, on no other card", async () => {
    await using _screen = await showDrawing();
    await open("build");
    await plus().click();
    const menu = boxOf(entry("A review").element().closest("[role='menu']")!);
    const under = steps().filter((id) => touches(menu, boxOf(card(id ?? ""))));
    expect(under).toEqual([]);
  });

  it.each(["edit", "edit-long", "edit-broken"])(
    "lies on no card and no words: %s",
    async (name) => {
      await using _screen = await showDrawing(name);
      for (const id of steps()) {
        await open(id!);
        await expect.poll(() => card(id!).querySelector("[data-add-here]")).not.toBeNull();
        expect(coveredBy(id!)).toEqual([]);
      }
    },
  );

  it("lies on nothing with letters twice as large", async () => {
    document.documentElement.style.setProperty("font-size", "200%", "important");
    try {
      await using _screen = await showDrawing();
      for (const id of ["read", "build", "tests"]) {
        opener(id).click();
        await expect.poll(() => card(id).querySelector("[data-add-here]")).not.toBeNull();
        expect(coveredBy(id)).toEqual([]);
      }
    } finally {
      document.documentElement.style.removeProperty("font-size");
    }
  });
});

describe("a step from the small menu", () => {
  it("goes to the same place where the panel lies over the drawing", async () => {
    await using _screen = await showDrawing("edit", 800);
    opener("build").click();
    await expect.element(page.getByRole("complementary")).toBeVisible();
    await pressInMenu("A question to you");
    await expect.element(nameField()).toHaveFocus();
    expect(arrows()).toEqual(expect.arrayContaining(["build question", "question review"]));
  });
});
