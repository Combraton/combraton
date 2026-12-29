// Opening a changed file, or the folder of a run, in a program of the person's computer.
import { CallError } from "@combraton/drawing/views";
import type { Editors } from "@combraton/web";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { aMoment, liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const button = (name: string | RegExp) => workflow.getByRole("button", { name });
const menu = workflow.getByRole("menu", { name: "Open files and folders in" });
const choose = button("Choose the editor");
const changes = { whole: "changes" } as const;

/** The programs of this computer, with what was asked of them. */
function programs(change: Partial<Editors> = {}) {
  const asked: unknown[] = [];
  const editors: Editors = {
    ready: [
      { id: "vscode", name: "VS Code" },
      { id: "zed", name: "Zed" },
      { id: "file-manager", name: "Finder" },
    ],
    chosen: "vscode",
    choose: (id) => void asked.push({ choose: id }),
    open: async (file) => void asked.push(file),
    openFolder: async (folder) => void asked.push(folder),
    ...change,
  };
  return { asked, host: { editors } };
}

const show = (name: string, { host }: Pick<ReturnType<typeof programs>, "host">, width?: number) =>
  liveExample(name, undefined, { host }).show(changes, width);

describe("a changed file", () => {
  it("opens at its first changed line, and only by a click", async () => {
    const { asked, host } = programs();
    await using _screen = await show("files", { host });
    await button(/^queue\.ts/).click();
    await expect.element(button(/^Open at line 17/)).toBeVisible();
    await aMoment();
    expect(asked).toEqual([]);
    await button(/^Open at line 17/).click();
    const where = { kind: "run", runId: "files-run-1" };
    expect(asked).toEqual([{ where, path: "src/notify/queue.ts", line: 17 }]);
  });

  it("is only shown by the program for folders, which knows no lines", async () => {
    await using _screen = await show("files", programs({ chosen: "file-manager" }));
    await expect.element(button("Show the folder in Finder")).toBeVisible();
    await button(/^queue\.ts/).click();
    await expect.element(button(/^Show in Finder/)).toBeVisible();
  });

  it("has no button when it is gone, or when the folder is", async () => {
    {
      await using _hard = await show("files-hard", programs());
      await button(/^old-send\.ts/).click();
      await expect.element(workflow.getByText("This file was deleted.")).toBeVisible();
      await expect.element(button(/^Open (at|in)/)).not.toBeInTheDocument();
    }
    await using _screen = await show("files-removed", programs());
    await button(/^send\.ts/).click();
    await expect.element(workflow.getByRole("group", { name: "Lines of send.ts" })).toBeVisible();
    await expect.element(button(/^Open /)).not.toBeInTheDocument();
  });

  it("says why it did not open, and tries again", async () => {
    const refusal = new CallError({
      reason: "wrongInput",
      message: "This file is a link.",
      nextAction: "Open the file that it leads to.",
    });
    let isRefused = true;
    const open = () => (isRefused ? Promise.reject(refusal) : Promise.resolve());
    await using _screen = await show("files", programs({ open }));
    await button(/^queue\.ts/).click();
    await button(/^Open at line 17/).click();
    await expect.element(workflow.getByText("This file is a link.")).toBeVisible();
    isRefused = false;
    await button(/^Open at line 17/).click();
    await expect.element(workflow.getByText("This file is a link.")).not.toBeInTheDocument();
  });
});

describe("the folder", () => {
  it("opens in the chosen program, and another one can be chosen with the keys", async () => {
    const { asked, host } = programs();
    await using _screen = await show("files", { host });
    await button("Open the folder in VS Code").click();
    expect(asked).toEqual([{ where: { kind: "run", runId: "files-run-1" } }]);
    await choose.click();
    const [first, second] = ["VS Code", "Zed"].map((name) =>
      menu.getByRole("menuitemradio", { name }),
    );
    await expect.element(first!).toHaveFocus();
    await expect.element(first!).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(second!).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(asked.at(-1)).toEqual({ choose: "zed" });
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(choose).toHaveFocus();
  });

  it("has a menu that closes by Escape and by a press beside it", async () => {
    await using _screen = await show("files", programs());
    await choose.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(menu).not.toBeInTheDocument();
    await expect.element(workflow).toBeVisible();
    await expect.element(choose).toHaveFocus();
    await choose.click();
    await workflow.getByRole("heading", { name: "The whole workflow" }).click();
    await expect.element(menu).not.toBeInTheDocument();
  });

  it("says what a change there means, in the copy and after a merge", async () => {
    for (const [name, says] of [
      ["files", /becomes part of this run, and the run can undo it/],
      ["files-merged", /opens your own folder/],
    ] as const) {
      await using _screen = await show(name, programs());
      await choose.click();
      await expect.element(workflow.getByText(says)).toBeVisible();
    }
  });

  it("has a menu that stays on the screen in a narrow window", async () => {
    await using _screen = await show("files", programs(), 360);
    await choose.click();
    const [box, around] = [menu.element(), workflow.element()].map((one) =>
      one.getBoundingClientRect(),
    );
    expect(box!.left).toBeGreaterThanOrEqual(around!.left);
    expect(box!.right).toBeLessThanOrEqual(around!.right);
  });

  it("offers no program on another computer, and says why", async () => {
    const host = { editors: null, noEditors: "away" } as const;
    await using _screen = await liveExample("files", undefined, { host }).show(changes);
    await button(/^queue\.ts/).click();
    await expect.element(workflow.getByRole("group", { name: "Lines of queue.ts" })).toBeVisible();
    await expect.element(button(/^Open /)).not.toBeInTheDocument();
    await button("No editor here").click();
    await expect.element(workflow.getByText(/open on another computer/)).toBeVisible();
  });
});
