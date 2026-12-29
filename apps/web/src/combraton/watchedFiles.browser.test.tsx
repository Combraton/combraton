// A long list of changed files under somebody who only watches it, who scrolled in it, or who opens one.
import { changedFile, filesOf } from "@combraton/web/examples/changed-files.ts";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { following } from "./changedFilesExample";
import { aMoment, liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const list = workflow.getByRole("list", { name: "Changed files" });
const row = (name: string) => list.getByRole("button", { name: new RegExp(`^${name}`) });
const names = () =>
  [...document.querySelectorAll("[data-file-name]")].map((one) => one.textContent ?? "");
const box = () => workflow.getByRole("tabpanel").element();
const topOf = (name: string) => Math.round(row(name).element().getBoundingClientRect().top);
const changes = { whole: "changes" } as const;
const many = Array.from({ length: 40 }, (_, at) => changedFile(`src/file-${at + 10}.ts`));
const [first, second] = [changedFile("first.ts"), changedFile("second.ts")];
const besideList = () => userEvent.hover(page.getByRole("tab", { name: "Plan", exact: true }));
const patchWith = (count: number) =>
  `@@ -1 +1,${count + 1} @@\n first\n${Array.from({ length: count }, (_, at) => `+line ${at}\n`).join("")}`;

describe("somebody who only watches", () => {
  it("has the newest file on top, and nothing scrolls", async () => {
    const example = following(many);
    await using _screen = await example.show(changes);
    await expect.poll(names).toHaveLength(40);
    await besideList();
    const added = ["three.ts", "two.ts", "one.ts"].map((name) => changedFile(name));
    for (const from of [2, 1, 0]) {
      example.tell([...added.slice(from), ...many]);
      await expect.poll(() => names()[0]).toBe(added[from]?.path);
      await aMoment();
      expect(box().scrollTop).toBe(0);
    }
  });

  it("has it also after an answer that took long", async () => {
    let answer = () => {};
    let files = many;
    const example = liveExample("files", () => ({
      runFiles: async ({ runId }) => {
        if (files !== many) await new Promise<void>((done) => (answer = done));
        return filesOf(runId, files);
      },
    }));
    await using _screen = await example.show(changes);
    await expect.poll(names).toHaveLength(40);
    await besideList();
    const before = topOf("file-10.ts");
    files = [first, ...many];
    example.change((run) => ({ ...run, filesNews: 1 }));
    await expect.element(workflow.getByText("Looking at the changed files…")).toBeVisible();
    // The line had its room before.
    expect(topOf("file-10.ts")).toBe(before);
    answer();
    await expect.poll(() => names()[0]).toBe("first.ts");
    expect(box().scrollTop).toBe(0);
  });

  it("is still one after the page has scrolled by itself", async () => {
    let [files, folder] = [many, "/code/fernpost" as string | null];
    const example = liveExample("files", () => ({
      runFiles: ({ runId }) =>
        Promise.resolve(filesOf(runId, files, { place: { kind: "project", folder } })),
    }));
    const tell = (filesNews: number) => example.change((run) => ({ ...run, filesNews }));
    await using _screen = await example.show(changes);
    await expect.poll(names).toHaveLength(40);
    await row("file-12.ts").hover();
    const before = topOf("file-12.ts");
    // What stands above the list gets another height, and the pointer is in the list.
    folder = null;
    tell(1);
    await expect
      .element(workflow.getByRole("button", { name: /^Open the folder/ }))
      .not.toBeInTheDocument();
    await aMoment();
    expect(topOf("file-12.ts")).toBe(before);
    await besideList();
    files = [first, ...many];
    tell(2);
    await expect.poll(() => names()[0]).toBe("first.ts");
    expect(box().scrollTop).toBe(0);
  });
});

describe("somebody whose pointer rests on the list", () => {
  it.each([1152, 360])(
    "sees at %i px that new files came last, and nothing moves",
    async (width) => {
      const example = following(many);
      await using _screen = await example.show(changes, width);
      await expect.poll(names).toHaveLength(40);
      await row("file-12.ts").hover();
      const before = topOf("file-12.ts");
      example.tell([first, ...many]);
      await expect.poll(() => names().at(-1)).toBe("first.ts");
      const button = workflow.getByRole("button", { name: "Put them first" });
      await expect
        .element(workflow.getByText("New files came last.", { exact: true }))
        .toBeInViewport();
      await expect.element(button).toBeInViewport({ ratio: 1 });
      expect([topOf("file-12.ts"), box().scrollTop]).toEqual([before, 0]);
      await button.click();
      await expect.poll(() => names()[0]).toBe("first.ts");
      await expect.element(button).not.toBeInTheDocument();
      expect(box().scrollTop).toBe(0);
    },
  );
});

describe("somebody who scrolled", () => {
  it("keeps the place, with new files last, until they are at the top again", async () => {
    const example = following(many);
    await using _screen = await example.show(changes);
    await expect.poll(names).toHaveLength(40);
    await besideList();
    box().scrollTop = 200;
    await aMoment();
    const before = topOf("file-20.ts");
    example.tell([first, ...many]);
    await expect.poll(() => names().at(-1)).toBe("first.ts");
    await aMoment();
    expect(topOf("file-20.ts")).toBe(before);
    box().scrollTop = 0;
    await aMoment();
    example.tell([second, first, ...many]);
    await expect.poll(() => names().slice(0, 2)).toEqual(["second.ts", "first.ts"]);
  });
});

describe("somebody who opens a long file", () => {
  it("stays at its name, also when its lines are known and take long to draw", async () => {
    const example = following(many);
    await using _screen = await example.show(changes);
    await expect.poll(names).toHaveLength(40);
    example.tell(many, patchWith(4500));
    const name = "file-13.ts";
    await row(name).click();
    await expect.element(list.getByRole("group")).toBeInTheDocument();
    await row(name).click();
    await aMoment();
    const before = topOf(name);
    await row(name).click();
    await expect.element(list.getByRole("group")).toBeInTheDocument();
    await aMoment();
    expect(topOf(name)).toBe(before);
  });
});
