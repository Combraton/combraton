// What a person cannot do to a drawing by mistake, and what never gets out of sight.
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import {
  arrow,
  arrows,
  card,
  ground,
  inSight,
  keptSteps,
  middleOf,
  opener,
  showDrawing,
  showMoved,
  steps,
} from "./drawnExample";
import { aMoment } from "./liveExample";

const choosing = /Choose the step after/;

describe("an arrow that was begun with C", () => {
  it("ends when an agent draws again, and changes nothing then", async () => {
    await using screen = await showDrawing();
    opener("read").focus();
    await userEvent.keyboard("c");
    await expect.element(screen.getByText(choosing)).toBeVisible();
    const before = arrows();
    screen.changeWork((work) => ({ ...work, state: "drawing" }));
    await expect.element(screen.getByText(choosing)).not.toBeInTheDocument();
    await userEvent.click(opener("build"));
    screen.changeWork((work) => ({ ...work, state: "draft" }));
    await aMoment();
    expect(arrows()).toEqual(before);
    expect(screen.getByText(choosing).query()).toBeNull();
  });

  it("ends when its step is removed", async () => {
    await using screen = await showDrawing();
    opener("review").focus();
    await userEvent.keyboard("c{Delete}");
    await expect.poll(steps).not.toContain("review");
    await expect.element(screen.getByText(choosing)).not.toBeInTheDocument();
    await userEvent.click(opener("tests"));
    await screen.getByRole("button", { name: "Undo", exact: true }).first().click();
    await expect.poll(steps).toContain("review");
    expect(arrows()).toContain("review tests");
  });

  it("ends with a click on the empty ground, and not when the ground is moved", async () => {
    await using screen = await showDrawing();
    opener("read").focus();
    await userEvent.keyboard("c");
    await userEvent.dragAndDrop(ground(), ground(), {
      sourcePosition: { x: 60, y: 300 },
      targetPosition: { x: 120, y: 360 },
    });
    await expect.element(screen.getByText(choosing)).toBeVisible();
    await userEvent.click(ground(), { position: { x: 60, y: 300 } });
    await expect.element(screen.getByText(choosing)).not.toBeInTheDocument();
  });

  it("names the steps that can be chosen for a screen reader", async () => {
    await using screen = await showDrawing();
    opener("read").focus();
    await userEvent.keyboard("c");
    await expect.element(screen.getByText(/It can go to “/)).toBeInTheDocument();
  });
});

it("an arrow is not removed by Enter that is held down", async () => {
  await using screen = await showDrawing();
  arrow("review tests").focus();
  await userEvent.keyboard("{Enter>5/}");
  await expect.element(screen.getByRole("button", { name: /Remove the arrow/ })).toBeVisible();
  expect(arrows()).toContain("review tests");
});

describe("a card that was moved very far", () => {
  it("does not leave the drawing empty when it opens, and Fit shows every card", async () => {
    await using screen = await showMoved("edit", { tests: { x: 1e12, y: 0 } }, 800);
    await expect.poll(inSight).toContain("plan");
    await screen.getByRole("button", { name: "Fit" }).click();
    await expect.poll(inSight).toEqual(steps());
  });

  it("is on a ground whose cards all have handles, or none", async () => {
    await using screen = await showDrawing();
    const seen: number[] = [];
    for (let count = 0; count < 8; count += 1) {
      await screen.getByRole("button", { name: "Zoom out" }).click();
      seen.push(document.querySelectorAll("[data-port]").length);
    }
    expect(seen[0]).toBe(7);
    expect(seen.at(-1)).toBe(0);
    expect(seen.filter((handles) => handles !== 0 && handles !== 7)).toEqual([]);
  });

  it("has no handles that hide a small card", async () => {
    await using _screen = await showMoved("edit", { tests: { x: 9000, y: 0 } });
    const handles = () => document.querySelectorAll("[data-port]").length;
    expect(handles()).toBe(7);
    opener("plan").focus();
    await userEvent.keyboard("f");
    await expect.poll(handles).toBe(0);
  });
});

it("Undo after Tidy leaves a card where it was put since", async () => {
  await using screen = await showMoved("edit", { tests: { x: 200, y: 0 } });
  await screen.getByRole("button", { name: "Tidy" }).click();
  await expect.poll(keptSteps).toEqual([]);
  await userEvent.dragAndDrop(opener("plan"), ground(), { targetPosition: { x: 200, y: 300 } });
  await expect.poll(keptSteps).toEqual(["plan"]);
  const at = middleOf("plan");
  await screen.getByRole("button", { name: /^Undo: put the cards/ }).click();
  await expect.poll(() => keptSteps().toSorted()).toEqual(["plan", "tests"]);
  expect(Math.abs(middleOf("plan").x - at.x)).toBeLessThan(2);
});

describe("in a run", () => {
  it("a moved card makes room for the one that asks, which lies on top", async () => {
    // As it was put in the draft: over the place where the question is answered now.
    await using _screen = await showMoved("question", { build: { x: 20, y: -60 } });
    const [asks, moved] = [card("window"), card("build")];
    const [one, other] = [asks.getBoundingClientRect(), moved.getBoundingClientRect()];
    expect(one.bottom <= other.top || one.right <= other.left || other.right <= one.left).toBe(
      true,
    );
    const layer = (element: HTMLElement) => Number(getComputedStyle(element).zIndex);
    expect(layer(asks)).toBeGreaterThan(layer(moved));
  });
});
