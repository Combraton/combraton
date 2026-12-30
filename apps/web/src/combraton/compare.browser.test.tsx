// Two paths beside each other, taking one, and the notes on the receipt.
import { type Calls, outcomeUnknown } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { aMoment } from "./liveExample";
import { held, merged, mergedWords, now, takeSecond, theMerge, watched } from "./twoPathsExample";

describe("the question before a merge", () => {
  it("shows what a merge would do now, file by file, and merges that and nothing else", async () => {
    const live = watched("two-paths");
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    const open = dialog.getByRole("list", { name: "Not proved" });
    await expect
      .poll(() => open.element().textContent)
      .toContain("“Lint” did not run. The app saw this in the run.");
    expect(open.element().textContent).toContain("2 files outside the project.");
    await expect.element(dialog.getByRole("button", { name: "New a<U+202E>b.ts" })).toBeVisible();
    await dialog.getByRole("button", { name: "Removed src/old.ts" }).click();
    await expect.element(dialog.getByText(/\+new line/)).toBeVisible();
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect.element(screen.getByRole("region", { name: "Merged" })).toHaveFocus();
    expect(live.sends).toEqual([{ runId: "two-paths-run-2", seen: "seen-now" }]);
  });

  it("merges nothing once the path has gone on, until the person looked again", async () => {
    const live = watched("two-paths");
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    const merge = dialog.getByRole("button", { name: theMerge });
    await expect.element(merge).toBeEnabled();
    const before = live.looks.length;
    live.change((run) => (run.path === "second" ? { ...run, state: "running" } : run));
    await expect.element(dialog.getByText("This has changed since you opened it.")).toBeVisible();
    await expect.element(merge).toBeDisabled();
    // The list on screen is the one that was read before: nothing moved by itself.
    expect(live.looks).toHaveLength(before);
    await dialog.getByRole("button", { name: "Look again" }).click();
    // It still works, so there is nothing to take yet.
    await expect.element(dialog.getByText(/This path is still working/)).toBeVisible();
    await expect.element(merge).toBeDisabled();
    expect(live.looks.length).toBeGreaterThan(before);
    expect(live.sends).toEqual([]);
  });

  it("says so when the server has another state than the one that was seen", async () => {
    const live = watched("two-paths", { merge: async () => ({ result: "notSeen" }) });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect.element(dialog.getByText("This has changed since you opened it.")).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: theMerge })).toBeDisabled();
    await dialog.getByRole("button", { name: "Look again" }).click();
    await expect.element(dialog.getByRole("button", { name: theMerge })).toBeEnabled();
  });

  it("says first that a path did not finish", async () => {
    const live = watched("two-paths");
    live.change((run) => ({ ...run, state: "ended" }));
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await expect
      .element(dialog.getByText("This path did not finish: it was ended before its last step."))
      .toBeVisible();
  });

  it("cannot be closed while the files are written", async () => {
    const slow = held(merged);
    const live = watched("two-paths", { merge: slow.answer });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect.element(dialog.getByText("Merging into your folder.")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    await dialog.getByRole("button", { name: "Cancel" }).click({ force: true });
    await dialog.getByRole("button", { name: theMerge }).click({ force: true });
    await aMoment();
    await expect.element(dialog.getByText("Merging into your folder.")).toBeVisible();
    slow.end();
    await expect.element(screen.getByText(mergedWords)).toBeVisible();
    expect(live.sends).toHaveLength(1);
  });

  it("says when no answer came, reads again, and hands over to the note", async () => {
    const live = watched("two-paths", { merge: () => Promise.reject(outcomeUnknown()) });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await expect.element(dialog.getByRole("button", { name: theMerge })).toBeEnabled();
    const before = live.looks.length;
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect
      .element(
        dialog.getByText("No answer came. Look at the receipt to see whether it was merged."),
      )
      .toBeVisible();
    await expect.element(dialog.getByRole("button", { name: theMerge })).toBeEnabled();
    expect(live.looks.length).toBeGreaterThan(before);
    live.change((run) => (run.path === "second" ? { ...run, mergedAt: "2026-12-24" } : run));
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
    await expect.element(screen.getByRole("region", { name: "Merged" })).toHaveFocus();
  });

  it("lists the files that clash and says that nothing was touched", async () => {
    const live = watched("two-paths", {
      merge: async () => ({ result: "clash", files: ["src/parcels/update.ts"] }),
    });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect
      .element(dialog.getByText("Nothing was merged, and nothing in your folder was touched."))
      .toBeVisible();
    await expect.element(dialog.getByText("src/parcels/update.ts")).toBeVisible();
    await expect.element(dialog.getByRole("button", { name: "Close" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("after a merge", () => {
  it("keeps the note when the comparison cannot be read anew", async () => {
    let lost = false;
    const live = watched("two-paths", {
      receipt: async ({ runId }) => {
        if (lost) throw new Error("gone");
        return {
          runId,
          asked: "a",
          done: [],
          proved: [],
          notProved: [],
          decisions: [],
          files: [],
          cost: null,
          costMissingFor: [],
          milliseconds: 0,
          mergedAt: null,
        };
      },
    });
    await using screen = await live.show({ page: "compare" });
    const dialog = await takeSecond(screen);
    await dialog.getByRole("button", { name: theMerge }).click();
    await expect.element(screen.getByText(mergedWords)).toBeVisible();
    lost = true;
    live.change((run) => (run.path === "second" ? { ...run, mergedAt: "2026-12-24" } : run));
    await expect.element(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect.element(screen.getByText(mergedWords)).toBeVisible();
  });

  it("offers no second merge on the receipt before the run says it was merged", async () => {
    const live = watched("receipt-no-notes");
    await using screen = await live.show({ page: "receipt" });
    const open = screen.getByRole("button", { name: "Merge into your folder" });
    await open.click();
    await screen.getByRole("dialog").getByRole("button", { name: theMerge }).click();
    await expect.element(screen.getByText("This work was merged into your folder.")).toBeVisible();
    await expect.element(open).not.toBeInTheDocument();
  });
});

describe("signs that hide", () => {
  const hides = "a\u202Eb";
  const shown = /a<U\+202E>b/;
  const answers = (base: Calls): Partial<Calls> => ({
    receipt: async (input) => ({ ...(await base.receipt(input)), notProved: [hides] }),
    compare: async (input) => {
      const read = await base.compare(input);
      const [one, two] = read.paths;
      return { ...read, paths: [{ ...one, approach: hides }, two] };
    },
  });
  const change = (live: ReturnType<typeof watched>) =>
    live.change((run) => ({
      ...run,
      now: hides,
      steps: run.steps.map((step) => ({ ...step, line: hides })),
    }));

  it("are written out on the comparison and in its question", async () => {
    const live = watched(
      "two-paths",
      { toMerge: async () => ({ ...now, notProved: [hides] }) },
      answers,
    );
    change(live);
    await using screen = await live.show({ page: "compare" });
    await expect.element(screen.getByRole("table").first().getByText(shown).first()).toBeVisible();
    expect(screen.container.textContent).not.toContain("\u202E");
    const dialog = await takeSecond(screen);
    await expect
      .element(dialog.getByRole("list", { name: "Not proved" }).getByText(shown))
      .toBeVisible();
    expect(screen.container.textContent).not.toContain("\u202E");
  });

  it("are written out on the receipt", async () => {
    const live = watched("two-paths", {}, answers);
    change(live);
    await using screen = await live.show({ page: "receipt" });
    await expect.element(screen.getByText(shown).first()).toBeVisible();
    await expect.element(screen.getByRole("heading", { name: "Not proved" })).toBeVisible();
    expect(screen.container.textContent).not.toContain("\u202E");
  });
});

describe("with the keyboard", () => {
  it("opens a file and shows both differences beside each other", async () => {
    const live = watched("two-paths");
    await using screen = await live.show({ page: "compare" });
    // The first one that differs is open by itself.
    const file = screen.getByRole("button", { name: "Changed src/notify/send.ts" });
    await expect.element(file).toHaveAttribute("aria-expanded", "true");
    const open = () => screen.container.querySelectorAll('li > [aria-expanded="true"]').length;
    expect(open()).toBe(1);
    (file.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(file).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByText(/\+await enqueue\(message\);/)).toBeVisible();
    await expect.element(screen.getByText(/\+await outbox\.add\(parcel, body\);/)).toBeVisible();
  });

  it("sends one decision at a time, and keeps the focus on the note", async () => {
    const slow = held({});
    const live = watched("receipt-15-notes", { decideMemory: slow.answer });
    await using screen = await live.show({ page: "receipt" });
    const keep = screen.getByRole("button", { name: "Keep", exact: true }).first();
    (keep.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const dropAll = screen.getByRole("button", { name: "Drop all" });
    await expect.element(dropAll).toHaveAttribute("aria-disabled", "true");
    await dropAll.click({ force: true });
    await aMoment();
    expect(live.sends).toHaveLength(1);
    slow.end();
    await expect.element(keep).toHaveAttribute("aria-pressed", "true");
    await dropAll.click();
    await expect.element(screen.getByRole("button", { name: "Drop all" })).not.toBeInTheDocument();
    await expect.element(keep).toHaveAttribute("aria-pressed", "true");
    expect(live.sends[1]).toMatchObject({ keep: false, memoryIds: expect.any(Array) });
    expect((live.sends[1] as { memoryIds: string[] }).memoryIds).toHaveLength(14);
  });
});
