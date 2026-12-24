// The open question before a merge, while it is long or while things change under it.
import type { MergeResult } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { aMoment } from "./liveExample";
import {
  comparing,
  held,
  now,
  patch,
  refusal,
  second,
  takeSecond,
  theMerge,
  watched,
} from "./twoPathsExample";

describe("a long question", () => {
  it("opens at its title, and only the list between title and buttons scrolls", async () => {
    const files = Array.from({ length: 80 }, (_, index) => ({
      path: `src/file-${index}.ts`,
      how: "added" as const,
      patch,
    }));
    const notProved = Array.from({ length: 20 }, (_, index) => `"Check ${index}" did not run.`);
    const live = watched("two-paths", { toMerge: async () => ({ ...now, files, notProved }) });
    live.change((run) => ({ ...run, state: "ended" }));
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    const title = dialog.getByRole("heading", { name: "Take the second path?" });
    const merge = dialog.getByRole("button", { name: /^Merge with 20 things/ });
    const last = dialog.getByRole("button", { name: "New src/file-79.ts" });
    await expect.element(title).toHaveFocus();
    await expect.element(title).toBeInViewport();
    await expect.element(dialog.getByText(/did not finish/)).toBeInViewport();
    await expect.element(merge).toBeInViewport();
    await expect.element(last).not.toBeInViewport();
    last.element().scrollIntoView();
    await expect.element(last).toBeInViewport();
    await expect.element(title).toBeInViewport();
    await expect.element(merge).toBeInViewport();
  });
});

describe("a short question with a long difference", () => {
  it("keeps the buttons in sight when the difference is opened", async () => {
    const lines = Array.from({ length: 400 }, (_, index) => `+line ${index}\n`).join("");
    const long = `--- a\n+++ b\n@@ -0,0 +1,400 @@\n${lines}`;
    const files = [{ path: "src/long.ts", how: "added" as const, patch: long }];
    const live = watched("two-paths", { toMerge: async () => ({ ...now, files }) });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: "New src/long.ts" }).click();
    await expect.element(dialog.getByText(/line 399/)).toBeInTheDocument();
    await expect.element(dialog.getByRole("button", { name: theMerge })).toBeInViewport();
    await expect.element(dialog.getByRole("button", { name: "Cancel" })).toBeInViewport();
  });
});

describe("while the question is open", () => {
  it("stays off when the run went back to what it was", async () => {
    const live = watched("two-paths");
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    const merge = dialog.getByRole("button", { name: theMerge });
    await expect.element(merge).toBeEnabled();
    second(live, "running");
    await expect.element(merge).toBeDisabled();
    second(live, "done");
    await aMoment();
    await expect.element(merge).toBeDisabled();
    await dialog.getByRole("button", { name: "Look again" }).click();
    await expect.element(merge).toBeEnabled();
  });

  it("drops an old refusal when the person looks again", async () => {
    const live = watched("two-paths", { merge: () => Promise.reject(refusal) });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    const said = dialog.getByText("There is a repository of its own in vendor.");
    await expect.element(said).toBeVisible();
    second(live, "running");
    await dialog.getByRole("button", { name: "Look again" }).click();
    await expect.element(said).not.toBeInTheDocument();
  });

  it("stays, with its answer, when the comparison cannot be read anew", async () => {
    const slow = held<MergeResult>({ result: "clash", files: ["src/parcels/update.ts"] });
    const { way, calls } = comparing();
    const live = watched("two-paths", { merge: slow.answer }, calls);
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    way.isLost = true;
    second(live, "running");
    await expect.element(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expect.element(screen.getByRole("table").first()).toBeInTheDocument();
    slow.end();
    await expect
      .element(dialog.getByText("Nothing was merged, and nothing in your folder was touched."))
      .toBeVisible();
  });

  it("says that it compares until the new comparison is there", async () => {
    const { way, calls } = comparing();
    const live = watched("two-paths", {}, calls);
    await using screen = await live.show({ page: "compare" });
    const sentence = screen.getByText(/differ in 5 of 6 files/);
    await expect.element(sentence).toBeVisible();
    const slow = held(undefined as void);
    way.held = slow.answer();
    live.change((run) => ({ ...run, endedAt: "2026-12-24T12:00:00.000Z" }));
    await expect.element(screen.getByText("Comparing the two paths.")).toBeVisible();
    await expect.element(sentence).not.toBeInTheDocument();
    slow.end();
    await expect.element(sentence).toBeVisible();
  });
});
