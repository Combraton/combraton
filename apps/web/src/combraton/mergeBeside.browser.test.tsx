// Wherever a path can be merged, what nobody checked stands beside the button, in a real browser.
import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { liveExample } from "./liveExample";

const inSight = (element: Element) => {
  const { top, bottom } = element.getBoundingClientRect();
  return top >= 0 && bottom <= innerHeight;
};
const many = Array.from({ length: 8 }, (_, at) => `“Check ${at + 1}” did not run.`);

describe("what nobody checked", () => {
  it.each([
    ["receipt", { page: "receipt" }, "Merge into your folder", "done"],
    ["comparison", { page: "compare" }, "Take the new path", "two-paths"],
  ] as const)(
    "is in sight beside the button on the %s, without scrolling",
    async (_, at, name, of) => {
      await page.viewport(1440, 900);
      const live = liveExample(of, ({ runResult }) => ({
        runResult: async (input) => ({ ...(await runResult(input)), files: [], open: many }),
      }));
      await using screen = await live.show(at);
      const merge = screen.getByRole("button", { name });
      await expect.element(merge).toBeVisible();
      const list = screen.getByRole("list", { name: "Not checked" }).first();
      const told = () => list.element().textContent;
      await expect.poll(told).toContain("“Check 1” did not run.");
      expect(inSight(merge.element())).toBe(true);
      expect(inSight(list.element())).toBe(true);
      // The rest is one click away, and the button is still there.
      await expect.element(screen.getByText("And 6 more.").first()).toBeVisible();
      await screen.getByRole("button", { name: "Read them" }).first().click();
      await expect.poll(told).toContain("“Check 8” did not run.");
      expect(inSight(merge.element())).toBe(true);
    },
  );

  it("says at the top of the receipt that the changes are not in the folder yet", async () => {
    const live = liveExample("done");
    await using screen = await live.show({ page: "receipt" });
    const said = screen.getByText(/Not in your folder yet\./);
    await expect.element(said).toBeVisible();
    live.change((run) => ({ ...run, mergedAt: "2026-07-01T10:00:00.000Z" }));
    await expect.element(said).not.toBeInTheDocument();
  });

  it("says on the comparison of which path it is", async () => {
    await page.viewport(1440, 900);
    await using screen = await liveExample("two-paths").show({ page: "compare" });
    for (const path of ["the new path", "the first path"]) {
      await expect
        .element(screen.getByRole("heading", { name: `Not checked on ${path}` }))
        .toBeVisible();
    }
  });

  it("is the same in the table of the comparison as beside its buttons", async () => {
    let answer = () => {};
    const isAsked = new Promise<void>((resolve) => (answer = resolve));
    const live = liveExample("two-paths", ({ runResult }) => ({
      runResult: async (input) => {
        await isAsked;
        return runResult(input);
      },
    }));
    const note = "I did not try a parcel without a phone number";
    live.change((run) => ({
      ...run,
      steps: run.steps.map((step) =>
        step.stepId === "build" ? { ...step, notChecked: [note] } : step,
      ),
    }));
    await using screen = await live.show({ page: "compare" });
    const row = screen.getByRole("row").filter({ hasText: "Not proved" });
    const told = () => row.element().textContent;
    await expect.poll(told).toContain("Reading the rest…");
    expect(told()).toContain(`“${note}”`);
    answer();
    await expect.poll(told).toContain("2 files outside the project.");
    expect(told()).not.toContain("Reading the rest…");
    expect(told()).toContain("Codex wrote this in “Build the retry queue”.");
    const list = screen.getByRole("list", { name: "Not checked" }).last();
    await expect.poll(() => list.element().textContent).toContain(`“${note}”`);
    expect(list.element().textContent).toContain("2 files outside the project.");
  });

  it("is known before anything can be pressed, and is asked again when it did not come", async () => {
    let isLost = true;
    const live = liveExample("done", ({ runResult }) => ({
      runResult: (input) => (isLost ? Promise.reject(new Error("no")) : runResult(input)),
    }));
    await using screen = await live.show({ page: "receipt" });
    const merge = screen.getByRole("button", { name: "Merge into your folder" });
    await expect.element(screen.getByRole("button", { name: "Keep as a branch" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "Try again" }).last()).toBeVisible();
    await expect.element(merge).not.toBeInTheDocument();
    // No result lists the changed files now, so they stand under what was done.
    const done = screen.getByRole("region", { name: "Done", exact: true });
    await expect.poll(() => done.element().textContent).toMatch(/\d files changed/);
    isLost = false;
    await screen.getByRole("button", { name: "Try again" }).last().click();
    await expect.element(merge).toBeVisible();
    await expect.poll(() => done.element().textContent).not.toMatch(/files changed/);
  });
});
