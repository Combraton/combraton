// The changed files say and offer nothing that is not true any more: a file that left the list, one
// outside of the project, a project that is gone, a name with a sign that nobody sees.
import type { RunPlace } from "@combraton/drawing/views";
import { ConnectedContext, type Editors } from "@combraton/web";
import { changedFile, filesOf } from "@combraton/web/examples/changed-files.ts";
import { type ReactNode, useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { following } from "./changedFilesExample";
import { aMoment, liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const list = workflow.getByRole("list", { name: "Changed files" });
const row = (name: string) => list.getByRole("button", { name: new RegExp(`^${name}`) });
const names = () =>
  [...document.querySelectorAll("[data-file-name]")].map((one) => one.textContent ?? "");
const opens = page.getByRole("button", { name: /^Open (at|in)/ });
const changes = { whole: "changes" } as const;
const [a, b, c] = [changedFile("a.ts"), changedFile("b.ts"), changedFile("c.ts")];
const editors: Editors = {
  ready: [{ id: "vscode", name: "VS Code" }],
  chosen: "vscode",
  choose: () => undefined,
  open: () => Promise.resolve(),
  openFolder: () => Promise.resolve(),
};

/** A merged run with these files, whose project is there or not. */
const merged = (files: Parameters<typeof filesOf>[1], place: RunPlace) =>
  liveExample(
    "files-merged",
    () => ({
      runFiles: ({ runId }) => Promise.resolve(filesOf(runId, files, { place })),
    }),
    { host: { editors } },
  );

it("says of a changed file without a line that it changed, and never nothing", async () => {
  const example = following([a]);
  await using _screen = await example.show(changes);
  await expect.poll(names).toEqual(["a.ts"]);
  example.tell([a], "diff --git a/a.ts b/a.ts\n");
  await row("a.ts").click();
  await expect
    .element(list.getByText("This file changed, but its lines cannot be shown here."))
    .toBeVisible();
});

describe("an open file that left the list", () => {
  it("is not written now, and has no numbers and no sentence about new files", async () => {
    const example = following([a, { ...b, isBeingWritten: true, added: 5 }, c]);
    await using _screen = await example.show(changes);
    await row("b.ts").click();
    await expect.element(row("b.ts").getByText("writing now")).toBeVisible();
    example.tell([a, c]);
    await expect.element(list.getByText(/again as it was/)).toBeVisible();
    await expect.element(row("b.ts").getByText("writing now")).not.toBeInTheDocument();
    await expect.element(row("b.ts").getByText(/\+5/)).not.toBeInTheDocument();
    await expect.element(workflow.getByText(/so that nothing moved/)).not.toBeInTheDocument();
    example.tell([c, a]);
    await expect.element(workflow.getByText(/^Files that changed again/)).toBeVisible();
    await expect.element(workflow.getByText(/^New files/)).not.toBeInTheDocument();
  });

  it("does not open when it was a new one, because nobody knows what has its name", async () => {
    const example = following([a, { ...b, how: "added" }]);
    await using _screen = await example.show(changes);
    await row("b.ts").click();
    await expect.element(opens).toBeVisible();
    example.tell([a]);
    await expect.element(list.getByText(/again as it was/)).toBeVisible();
    await expect.element(opens).not.toBeInTheDocument();
  });
});

describe("a merged run", () => {
  it("opens no file outside of the project, and says so", async () => {
    const place = { kind: "project", folder: "/code/shop" } as const;
    const example = merged([changedFile("../beside.ts"), a], place);
    await using _screen = await example.show(changes);
    await row("beside.ts").click();
    await expect.element(list.getByText(/It is outside of your project folder/)).toBeVisible();
    await expect.element(opens).not.toBeInTheDocument();
    await row("a.ts").click();
    await expect.element(opens).toBeVisible();
  });

  it("opens the files of a step only while the project is there", async () => {
    const at = { stepId: "build", tab: "changes" } as const;
    {
      const here = merged([a], { kind: "project", folder: "/code/shop" });
      await using _screen = await here.show(at);
      await expect.element(opens.first()).toBeVisible();
    }
    await using _screen = await merged([a], { kind: "project", folder: null }).show(at);
    await expect.element(page.getByText(/, changed$/).first()).toBeVisible();
    await expect.element(opens).not.toBeInTheDocument();
  });
});

it("shows signs that turn a name round, also in its tooltip", async () => {
  const path = "src/a-very-long-folder-name-for-the-tooltip/report\u202Etxt.sh";
  await using _screen = await following([changedFile(path)]).show(changes);
  await row("report").hover();
  const tip = page.getByText("tooltip/report<U+202E>txt.sh", { exact: false });
  await expect.element(tip).toBeVisible();
  expect(document.body.textContent).not.toContain("\u202E");
});

it("asks once more when a question fails after the connection is back", async () => {
  let connect: (is: boolean) => void = () => undefined;
  function Connection({ children }: { readonly children: ReactNode }) {
    const [is, set] = useState(true);
    connect = set;
    return <ConnectedContext value={is}>{children}</ConnectedContext>;
  }
  const failing: (() => void)[] = [];
  const fail = () => failing.shift()?.();
  let isLost = false;
  const ask = vi.fn((runId: string) =>
    isLost
      ? new Promise<never>((_done, no) => failing.push(() => no(new Error("connection lost"))))
      : Promise.resolve(filesOf(runId, [b])),
  );
  const example = liveExample("files", () => ({ runFiles: ({ runId }) => ask(runId) }), {
    around: (shown) => <Connection>{shown}</Connection>,
  });
  await using _screen = await example.show(changes);
  await expect.poll(names).toEqual(["b.ts"]);
  isLost = true;
  example.change((run) => ({ ...run, filesNews: 1 }));
  await expect.poll(() => failing).toHaveLength(1);
  connect(false);
  await aMoment();
  connect(true);
  await aMoment();
  const before = ask.mock.calls.length;
  fail();
  await expect.poll(() => failing).toHaveLength(1);
  // Now nothing was lost meanwhile, so it stays with the problem and does not ask in turns.
  fail();
  await expect.element(workflow.getByRole("alert")).toBeVisible();
  await aMoment();
  expect(ask).toHaveBeenCalledTimes(before + 1);
});
