// The tab "Changes" of the whole workflow: which files a run changed, live, with the lines of each.
import {
  answersFor,
  changedFile,
  filesOf,
  queuePatch,
} from "@combraton/web/examples/changed-files.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import { type Locator, page, userEvent } from "vite-plus/test/browser";

import { following } from "./changedFilesExample";
import { aMoment, liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const tab = workflow.getByRole("tab", { name: /^Changes/ });
const list = workflow.getByRole("list", { name: "Changed files" });
const rows = list.getByRole("listitem");
const row = (name: string) => list.getByRole("button", { name: new RegExp(`^${name}`) });
const names = () =>
  rows.elements().map((one) => one.querySelector("[data-file-name]")?.textContent ?? "");
// A sentence can stand beside another one in the same line.
const words = (text: string | RegExp) => workflow.getByText(text, { exact: false });
const has = (place: Locator, text: string) =>
  expect.poll(() => place.element().textContent).toContain(text);
const changes = { whole: "changes" } as const;

describe("the list", () => {
  it("is a tab of its own, with the number of files beside it", async () => {
    await using _screen = await liveExample("files").show();
    await has(tab, "Changes5");
    await expect.element(tab).toHaveAttribute("aria-selected", "true");
    await expect.element(words("5 files so far")).toBeVisible();
    await expect
      .poll(names)
      .toEqual(["queue.ts", "send.ts", "sent-twice.test.ts", "retry-now.ts", "retry-rules.md"]);
    const first = rows.first();
    await has(first, "src/notify");
    await has(first, "Build the retry queue");
    await has(first, "writing now");
    await has(first, "24 lines added, 9 removed");
    await has(rows.nth(2), "New");
  });

  it("says that nothing changed yet, and after the run that nothing did", async () => {
    const example = liveExample("files-none");
    await using _screen = await example.show(changes);
    await expect.element(words("Nothing changed yet.")).toBeVisible();
    expect(tab.element().textContent).toBe("Changes");
    example.change((run) => ({ ...run, state: "done", endedAt: run.startedAt }));
    await expect.element(words("This run changed no files.")).toBeVisible();
  });

  it("is not there before the first run", async () => {
    await using _screen = await liveExample("draft").show();
    await expect.element(workflow.getByRole("tab", { name: "Plan" })).toBeVisible();
    await expect.element(tab).not.toBeInTheDocument();
  });

  it("says that it looks, and what went wrong with a way to try again", async () => {
    {
      await using _slow = await liveExample("files-slow").show(changes);
      await expect.element(words("Looking at the changed files…")).toBeVisible();
      await expect.element(words("Nothing changed yet.")).not.toBeInTheDocument();
    }
    let works = false;
    const { runFiles } = answersFor([changedFile("a.ts")]);
    const example = liveExample("files-failed", (base) => ({
      runFiles: (input) => (works ? runFiles(input) : base.runFiles(input)),
    }));
    await using _screen = await example.show(changes);
    await expect.element(words("Nobody could look at the files.")).toBeVisible();
    works = true;
    await workflow.getByRole("button", { name: "Try again" }).click();
    await expect.poll(names).toEqual(["a.ts"]);
  });

  it("says where the files are, after a merge and without a folder too", async () => {
    for (const [name, says] of [
      [
        "files",
        /in the run’s own copy of the folder\. Your folder stays as it is until you press Merge/,
      ],
      ["files-merged", /were merged into your folder/],
      ["files-removed", /folder of this run was removed/],
    ] as const) {
      await using _screen = await liveExample(name).show(changes);
      await expect.element(words(says)).toBeVisible();
    }
  });

  it("says what it leaves out", async () => {
    await using _screen = await liveExample("files-many").show(changes);
    await expect.element(words("2,431 files so far")).toBeVisible();
    await expect
      .element(words("Only the first 2,000 of 2,431 files are listed."))
      .toBeInTheDocument();
    await expect.element(words(/Files that git ignores are not listed\./)).toBeInTheDocument();
  });

  it("says that nobody knows the step, and what is a picture", async () => {
    await using _screen = await liveExample("files-hard").show(changes);
    await has(row("unknown.ts"), "Step not known");
    await has(row("parcel.png"), "Picture");
    await has(row("parcels.db"), "Not text");
    await has(row("retry.ts"), "Renamed");
    await has(row("old-send.ts"), "Deleted");
  });
});

describe("the lines of a file", () => {
  it("open under its name, the first place first", async () => {
    await using _screen = await liveExample("files").show(changes);
    await row("queue.ts").click();
    await expect.element(row("queue.ts")).toHaveAttribute("aria-expanded", "true");
    const lines = list.getByRole("group", { name: "Lines of queue.ts" });
    await has(lines, "const first = await rememberMessage(message.id)");
    expect(lines.element().textContent).not.toContain("const tries = 5");
    await list.getByRole("button", { name: "2 more places in this file" }).click();
    await has(lines, "const tries = 5");
    await has(lines, "makeQueue()");
    await row("queue.ts").click();
    await expect.element(lines).not.toBeInTheDocument();
  });

  it.each([
    ["old-parcels.csv", "This file has 48,210 changed lines. That is too many to show here."],
    ["parcel.png", "This is a picture, so there are no lines to show."],
    ["parcel.png", "It had 41 KB and has 38 KB now."],
    ["parcels.db", "This file is too large to look at here."],
    ["retry.ts", "Its name was src/notify/again.ts."],
    ["retry.ts", "Its text is the same as at the start."],
    ["unknown.ts", "Nobody kept what this file was before, so its changed lines are not known."],
    ["old-send.ts", "This file was deleted."],
  ])("of %s say what it is: %s", async (name, says) => {
    await using _screen = await liveExample("files-hard").show(changes);
    await row(name).click();
    await expect.element(words(says)).toBeVisible();
  });

  it("are shown from their beginning when there are too many", async () => {
    await using _screen = await liveExample("files-hard").show(changes);
    await row("old-parcels.csv").click();
    await list.getByRole("button", { name: "Show the first 3 lines" }).click();
    await has(list.getByRole("group", { name: "Lines of old-parcels.csv" }), "2,no,yes");
  });
});

const many = Array.from({ length: 30 }, (_, index) => changedFile(`src/file-${index + 10}.ts`));

describe("while the run works", () => {
  it("asks again only when the server says so", async () => {
    const example = following([changedFile("a.ts")]);
    await using _screen = await example.show(changes);
    await expect.poll(names).toEqual(["a.ts"]);
    const before = example.asked.files;
    // Other news of the run is no news of its files.
    example.change((run) => ({ ...run, now: "Something else." }));
    await aMoment();
    expect(example.asked.files).toBe(before);
    example.tell([changedFile("b.ts"), changedFile("a.ts")]);
    await expect.poll(names).toEqual(["b.ts", "a.ts"]);
    await has(tab, "Changes2");
    expect(example.asked.files).toBe(before + 1);
  });

  it("does not ask while nobody looks at the page", async () => {
    const example = following([changedFile("a.ts")]);
    await using _screen = await example.show(changes);
    await expect.poll(names).toEqual(["a.ts"]);
    const before = example.asked.files;
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    example.tell([changedFile("b.ts")]);
    await aMoment();
    expect(example.asked.files).toBe(before);
    seen.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    await expect.poll(names).toEqual(["b.ts"]);
  });

  it("asks one after the other when an answer takes long, and keeps the list meanwhile", async () => {
    const waiting: (() => void)[] = [];
    let files = [changedFile("a.ts")];
    let isSlow = false;
    const example = liveExample("files", () => ({
      runFiles: async ({ runId }) => {
        if (isSlow) await new Promise<void>((resolve) => waiting.push(resolve));
        return filesOf(runId, files);
      },
    }));
    await using _screen = await example.show(changes);
    await expect.poll(names).toEqual(["a.ts"]);
    isSlow = true;
    for (const filesNews of [1, 2, 3]) example.change((run) => ({ ...run, filesNews }));
    await expect.element(words("Looking at the changed files…")).toBeInTheDocument();
    await aMoment();
    expect(waiting).toHaveLength(1);
    expect(names()).toEqual(["a.ts"]);
    files = [changedFile("b.ts")];
    isSlow = false;
    waiting[0]?.();
    await expect.poll(names).toEqual(["b.ts"]);
  });

  it("leaves the files where they are while one is open", async () => {
    const [a, b] = [changedFile("a.ts"), changedFile("b.ts")];
    const example = following([a, b]);
    await using _screen = await example.show(changes);
    await row("b.ts").click();
    await expect.element(list.getByRole("group", { name: "Lines of b.ts" })).toBeVisible();
    example.tell([changedFile("new.ts"), { ...b, added: 9 }, a]);
    await expect.poll(names).toEqual(["a.ts", "b.ts", "new.ts"]);
    await expect.element(row("b.ts")).toHaveFocus();
    // What the person has open does not go away under their eyes.
    example.tell([changedFile("new.ts"), a]);
    await expect
      .element(words("This file is again as it was at the start of the run."))
      .toBeVisible();
    await workflow.getByRole("button", { name: "Put the newest first" }).click();
    await expect.poll(names).toEqual(["new.ts", "a.ts"]);
  });

  it("asks for lines again only when that file changed", async () => {
    const [a, b] = [changedFile("a.ts"), changedFile("b.ts")];
    const example = following([a, b]);
    await using _screen = await example.show(changes);
    await row("a.ts").click();
    await expect.poll(() => example.asked.lines).toBe(1);
    example.tell([{ ...b, added: 7 }, a]);
    await has(row("b.ts"), "+7");
    await aMoment();
    expect(example.asked.lines).toBe(1);
    example.tell([
      { ...b, added: 7 },
      { ...a, added: 8 },
    ]);
    await expect.poll(() => example.asked.lines).toBe(2);
  });

  it("moves no line that somebody reads", async () => {
    const example = following(many);
    await using _screen = await example.show(changes);
    await row("file-20.ts").click();
    const line = list.getByText(/await queueRetry\(parcel\)/);
    await expect.element(line).toBeVisible();
    const scroller = workflow.getByRole("tabpanel").element();
    line.element().scrollIntoView({ block: "center" });
    await aMoment();
    const top = () => Math.round(line.element().getBoundingClientRect().top);
    const [before, scrolled] = [top(), scroller.scrollTop];
    // A new place above the one that is read, and a file above it goes.
    const above = "@@ -2 +2,3 @@\n-old\n+one\n+two\n+three\n";
    const patch = queuePatch.replace("@@ -16", `${above}@@ -16`);
    example.tell(
      [changedFile("src/new.ts"), ...many.slice(2)].map((file) =>
        file.path === "src/file-20.ts" ? { ...file, added: 30 } : file,
      ),
      patch,
    );
    await expect.element(list.getByText(/three/)).toBeInTheDocument();
    await aMoment();
    expect(scroller.scrollTop).not.toBe(scrolled);
    expect(Math.abs(top() - before)).toBeLessThanOrEqual(1);
  });

  it("keeps what is open when the person looks at another tab", async () => {
    await using _screen = await liveExample("files").show(changes);
    await row("send.ts").click();
    await workflow.getByRole("tab", { name: "Plan" }).click();
    await tab.click();
    await expect.element(row("send.ts")).toHaveAttribute("aria-expanded", "true");
  });

  it("goes from file to file with the arrow keys", async () => {
    await using _screen = await liveExample("files").show(changes);
    await row("queue.ts").click();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(row("send.ts")).toHaveFocus();
    await userEvent.keyboard("{End}{ArrowUp}");
    await expect.element(row("retry-now.ts")).toHaveFocus();
  });
});
