// Adding, connecting and removing steps right on the drawing, as a person does it.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  arrow,
  arrows,
  card,
  ground,
  middleOf,
  opener,
  port,
  showDrawing,
  steps,
} from "./drawnExample";
import { aMoment } from "./liveExample";

describe("the buttons that add to a drawing", () => {
  it("add an agent after the last step, with the keyboard in its name", async () => {
    await using screen = await showDrawing();
    await screen.getByRole("button", { name: "Add an agent" }).click();
    await expect.element(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    expect(arrows()).toContain("tests agent");
    await userEvent.keyboard("notes");
    await expect.element(screen.getByRole("textbox", { name: "Name" })).toHaveValue("notes");
    await expect.poll(() => card("agent").textContent).toContain("notes");
  });

  it("say when every agent has a review loop already", async () => {
    await using screen = await showDrawing();
    await screen.getByRole("button", { name: "Add a review loop" }).click();
    await expect
      .element(screen.getByText("Every agent already has a review loop."))
      .toBeInTheDocument();
    expect(steps()).toHaveLength(7);
  });

  it("let an agent be dragged onto a card, or to an empty place where it waits for nothing", async () => {
    await using screen = await showDrawing();
    const add = screen.getByRole("button", { name: "Add an agent" }).element();
    await userEvent.dragAndDrop(add, opener("plan"));
    await expect.poll(arrows).toContain("plan agent");
    await screen.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect.poll(steps).toHaveLength(7);
    const { left, top } = ground().getBoundingClientRect();
    expect(document.elementFromPoint(left + 60, top + 400)?.closest("[data-step]")).toBeNull();
    await userEvent.dragAndDrop(add, ground(), { targetPosition: { x: 60, y: 400 } });
    await expect.poll(steps).toHaveLength(8);
    expect(arrows().filter((edge) => edge?.includes("agent"))).toEqual([]);
    expect(Math.abs(middleOf("agent").y - 400)).toBeLessThanOrEqual(3);
  });

  it("have keys that work on a card, and not in a field", async () => {
    await using screen = await showDrawing();
    opener("build").focus();
    await userEvent.keyboard("k");
    await expect.element(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    // The review of the work comes first, and then the check.
    expect(arrows()).toContain("review check");
    await userEvent.keyboard("alk");
    await aMoment();
    expect(steps()).toHaveLength(8);
  });
});

describe("an arrow", () => {
  it("is drawn from the handle of a card to another card", async () => {
    await using screen = await showDrawing();
    await userEvent.dragAndDrop(port("read"), opener("build"));
    await expect.poll(arrows).toContain("read build");
    await expect.element(screen.getByText(/now waits for “Read how sending works”/)).toBeVisible();
    expect(document.querySelector("aside")).toBeNull();
  });

  it("is refused where it would go in a circle", async () => {
    await using screen = await showDrawing();
    await userEvent.dragAndDrop(port("build"), opener("plan"));
    await expect.element(screen.getByText(/That would go in a circle/)).toBeVisible();
    expect(arrows()).not.toContain("build plan");
  });

  it("that ends on the empty ground brings an agent that waits", async () => {
    await using _screen = await showDrawing();
    await userEvent.dragAndDrop(port("plan"), ground(), { targetPosition: { x: 200, y: 420 } });
    await expect.poll(arrows).toContain("plan agent");
  });

  it("can be drawn with the keys, and given up with Escape", async () => {
    await using screen = await showDrawing();
    opener("read").focus();
    await userEvent.keyboard("c");
    await expect.element(screen.getByText(/Choose the step after/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.element(screen.getByText(/Choose the step after/)).not.toBeInTheDocument();
    await userEvent.keyboard("c{ArrowDown}{ArrowDown}{Enter}");
    await expect.poll(arrows).toContain("read window");
    expect(document.querySelector("aside")).toBeNull();
  });

  it("is taken away with a click on it, or with the keys", async () => {
    await using screen = await showDrawing();
    const line = arrow("window build").querySelector("path")!;
    expect(Number.parseFloat(getComputedStyle(line).strokeWidth)).toBeGreaterThanOrEqual(24);
    const [from, to] = [middleOf("window"), middleOf("build")];
    const besideTheLine = { x: from.x + 6, y: (from.y + to.y) / 2 };
    await userEvent.click(ground(), { position: besideTheLine });
    await screen.getByRole("button", { name: /Remove the arrow/ }).click();
    await expect.poll(arrows).not.toContain("window build");
    arrow("review tests").focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("button", { name: /Remove the arrow/ })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(arrow("review tests"));
    await userEvent.keyboard("{Enter}{Enter}");
    await expect.poll(arrows).not.toContain("review tests");
  });
});

describe("a step", () => {
  it("is removed with Delete, and comes back with Undo", async () => {
    await using screen = await showDrawing();
    opener("review").focus();
    await userEvent.keyboard("{Delete}");
    await expect.poll(steps).not.toContain("review");
    const said = screen.getByRole("status").filter({ hasText: "Step removed" });
    await expect.element(said).toBeVisible();
    await said.getByRole("button", { name: "Undo: put the step back" }).click();
    await expect.poll(steps).toContain("review");
  });

  it("that is the last one stays", async () => {
    await using screen = await showDrawing("edit-one");
    document.querySelector<HTMLElement>("[data-step] button")!.focus();
    await userEvent.keyboard("{Backspace}");
    await expect.element(screen.getByText("A drawing needs at least one step.")).toBeVisible();
    expect(steps()).toHaveLength(1);
  });
});

it("has all of it on a phone too", async () => {
  await using screen = await showDrawing("edit", 360);
  for (const name of ["Add an agent", "Add a review loop", "Add a check"]) {
    await expect.element(screen.getByRole("button", { name })).toBeVisible();
  }
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1440);
});
