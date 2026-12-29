// "Save as template" beside two paths keeps the drawing that is on the screen.
import type { Workflow } from "@combraton/drawing";
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const button = (name: string) => page.getByRole("button", { name, exact: true });
const dialog = () => page.getByRole("dialog", { name: "Save as template" });

// Shows one of the paths, saves the drawing as a template, and answers which steps were saved.
async function saved(example: string, shown: string) {
  const kept: Workflow[] = [];
  const live = liveExample(example, (base) => ({
    saveTemplate: (input) => {
      kept.push(input.workflow);
      return base.saveTemplate(input);
    },
  }));
  await using _screen = await live.show();
  await button(shown).click();
  // With a run, the changed files stand there first.
  await page.getByRole("tab", { name: "Plan", exact: true }).click();
  await button("Save as template").click();
  const says = dialog().element().textContent;
  await button("Make a template of it").click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Retry messages");
  await button("Save template").click();
  await expect.poll(() => kept.length).toBe(1);
  return { says, steps: kept[0]!.steps.map(({ name }) => name) };
}

describe("a template of a work whose paths have different drawings", () => {
  it.each(["New path", "Both"])("is that of the new path on %s, and says so", async (shown) => {
    const { says, steps } = await saved("paths-other-drawing", shown);
    expect(steps).toContain("Style check");
    expect(says).toContain("This is the drawing of the new path. The first path has another one.");
  });

  it("is that of the first path on First path, and says so", async () => {
    const { says, steps } = await saved("paths-other-drawing", "First path");
    expect(steps).not.toContain("Style check");
    expect(says).toContain("This is the drawing of the first path. The new path has another one.");
  });
});

it("a template says nothing of paths when both have the same drawing", async () => {
  const { says } = await saved("two-paths", "New path");
  expect(says).not.toMatch(/drawing of the/);
});
