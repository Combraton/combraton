// The panel of a step beside the drawing, with the strip over it and the bar below it.
import { callsOf } from "@combraton/web/examples/fake-server.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

// An example whose server keeps what it is sent, so that the drawing on screen changes.
const changing = (name: string) => {
  const { watchWork } = callsOf(name);
  return liveExample(name, () => ({ watchWork }));
};

/** Whether nothing cuts the middle and the ends of an element off, or lies over them. */
const isInSight = (element: Element) => {
  const { left, right, top, bottom, width } = element.getBoundingClientRect();
  if (width === 0) return false;
  return [left + 4, (left + right) / 2, right - 4].every((x) => {
    const seen = document.elementFromPoint(x, (top + bottom) / 2);
    // A button that is off lets the pointer through to what it stands on.
    return seen !== null && (element.contains(seen) || seen.contains(element));
  });
};
const inSight = (name: string) =>
  page.getByRole("button", { name, exact: true }).elements().filter(isInSight).length;
// The page keeps what was changed in a drawing, so each test puts it back.
const undo = () => page.getByRole("button", { name: "Undo", exact: true }).click();
const card = (name: RegExp) => page.getByRole("button", { name });

describe("with the editor of a step open", () => {
  it.each([1184, 928, 860])("Run is in sight, and Undo once, at %i px", async (width) => {
    await using screen = await liveExample("edit").show({ stepId: "build" }, width);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await expect.poll(() => inSight("Run")).toBe(1);
    expect([inSight("Undo"), inSight("Redo")]).toEqual([1, 1]);
    expect(
      page.getByRole("complementary").getByRole("button", { name: "Undo" }).elements(),
    ).toEqual([]);
  });

  it.each([859, 700, 360])(
    "Undo is in the panel that lies over the bar, at %i px",
    async (width) => {
      await using screen = await liveExample("edit").show({ stepId: "build" }, width);
      const undo = screen.getByRole("button", { name: "Undo", exact: true });
      await expect
        .element(screen.getByRole("complementary").getByRole("button", { name: "Undo" }))
        .toBeVisible();
      expect(undo.elements()).toHaveLength(1);
    },
  );

  it("the keys of the drawing do nothing in a field, and Delete removes the card that has the keyboard", async () => {
    await using screen = await changing("edit").show({ stepId: "review" });
    const panel = screen.getByRole("complementary");
    const name = panel.getByRole("textbox", { name: "Name", exact: true });
    await name.click();
    await userEvent.keyboard("{Delete}{Backspace}");
    await aMoment();
    expect(card(/^Review the chang\./).elements()).toHaveLength(1);
    (card(/^Review the chang\./).element() as HTMLElement).focus();
    await userEvent.keyboard("{Delete}");
    await expect.element(card(/^Review the chang\./)).not.toBeInTheDocument();
    await expect.element(panel).not.toBeInTheDocument();
    expect(
      page
        .getByText(/removed/i)
        .elements()
        .filter(isInSight),
    ).toHaveLength(1);
    await undo();
    await undo();
    await expect.element(card(/^Review the change\./)).toBeVisible();
  });

  it("Escape on a card closes the panel", async () => {
    await using screen = await liveExample("edit").show({ stepId: "review" });
    (card(/^Review the change\./).element() as HTMLElement).focus();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByRole("complementary")).not.toBeInTheDocument();
  });

  it("one message says that the step is gone, also from the panel", async () => {
    await using _screen = await changing("edit").show({ stepId: "review" }, 1184);
    await page.getByRole("button", { name: "Remove step" }).click();
    await expect.element(page.getByText("Step removed", { exact: true })).toBeVisible();
    expect(
      page
        .getByText(/removed/i)
        .elements()
        .filter(isInSight),
    ).toHaveLength(1);
    expect(inSight("Undo: put the step back")).toBe(1);
    await undo();
  });
});

it.each(["permission", "agent-failed", "done"])(
  "no button of the strip and the bar of %s lies under the panel at 928 px",
  async (name) => {
    await using screen = await liveExample(name).show({ stepId: "build" }, 928);
    await expect.element(screen.getByRole("complementary")).toBeVisible();
    await aMoment();
    const panel = screen.getByRole("complementary").element();
    const buttons = document.querySelectorAll("main [data-covers] button");
    expect(buttons.length).toBeGreaterThan(0);
    const edge = panel.getBoundingClientRect().left;
    for (const one of buttons) expect(one.getBoundingClientRect().right).toBeLessThan(edge);
  },
);

it("no card shows through the buttons beside the strip, in dark either", async () => {
  await using _screen = await liveExample("edit").show({ stepId: "build" }, 1184, 800);
  const { classList } = document.documentElement;
  classList.add("dark");
  try {
    const row = page.getByRole("button", { name: "Name and summary" }).element().parentElement!;
    // A colour that lets something through is written with its share, such as "0 0 0 / 0.3".
    expect(getComputedStyle(row).backgroundColor).not.toMatch(/\/|rgba|transparent/);
  } finally {
    classList.remove("dark");
  }
});
