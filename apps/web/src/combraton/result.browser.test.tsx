// The tab "Result": what came out of a run, who says so, and what nobody checked beside the merge.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { asking, box } from "./askExample";
import { aMoment, liveExample } from "./liveExample";

const workflow = page.getByRole("complementary", { name: "The whole workflow" });
const tab = (name: string | RegExp) => workflow.getByRole("tab", { name });
const answer = workflow.getByRole("region", { name: "What the agent said" });
const foot = workflow.getByRole("region", { name: "After the run" });
const open = foot.getByRole("list", { name: "Not checked" });
const points = open.getByRole("listitem");
const button = (name: string | RegExp) => workflow.getByRole("button", { name });
const text = (of: { element: () => Element }) => of.element().textContent ?? "";
// What a person opened is kept for each server, so this one is a server that no other test used.
const fresh = (name: string) =>
  liveExample(name, ({ runResult }) => ({ runResult: (input) => runResult(input) }));
const over = { state: "done", endedAt: "2026-12-24T10:31:00.000Z" } as const;

describe("a run that is over", () => {
  it("opens on its result, with the agent, the step and the time of the answer", async () => {
    await using _screen = await liveExample("result").show();
    await expect.element(tab("Result")).toHaveAttribute("aria-selected", "true");
    expect(text(workflow.getByRole("tab").first())).toBe("Result");
    await expect.element(answer).toBeVisible();
    // The mark of an agent can be a letter of its own.
    expect(text(answer)).toMatch(/Codex said this in \S?Build the retry queue \d\d:\d\d/);
    await expect.element(answer.getByRole("table")).toBeVisible();
    await answer.getByRole("button", { name: "Build the retry queue" }).click();
    const step = page.getByRole("complementary", { name: "Build the retry queue" });
    await expect.element(step).toBeVisible();
  });

  it("has no result before its end, and shows one then", async () => {
    const live = liveExample("running");
    await using _screen = await live.show();
    await expect.element(tab("Chat")).toHaveAttribute("aria-selected", "true");
    expect(tab("Result").elements()).toHaveLength(0);
    live.change((run) => ({ ...run, ...over }));
    await expect.element(tab("Result")).toHaveAttribute("aria-selected", "true");
    // As on the board: the chat stands behind the result then.
    const names = workflow
      .getByRole("tab")
      .elements()
      .map((one) => one.textContent);
    const files = expect.stringMatching(/^Changes/);
    expect(names).toEqual(["Result", "Chat", files, "Plan", "Runs1, 1 run"]);
  });

  it("does not take the place of a tab that somebody reads", async () => {
    const live = liveExample("running");
    await using _screen = await live.show();
    await workflow.getByRole("textbox", { name: "To the whole workflow" }).click();
    live.change((run) => ({ ...run, ...over }));
    await expect.element(tab("Result")).toBeVisible();
    await aMoment();
    await expect.element(tab("Chat")).toHaveAttribute("aria-selected", "true");
  });
});

describe("a run without the last words of an agent", () => {
  it("says only that none are kept, and leads to the chat of the last one", async () => {
    await using _screen = await liveExample("result-no-answer").show();
    await expect.element(workflow.getByText(/^No last answer of an agent is kept/)).toBeVisible();
    expect(answer.elements()).toHaveLength(0);
    await button("“Review the change” has its chat.").click();
    const step = page.getByRole("complementary", { name: "Review the change" });
    await expect.element(step).toBeVisible();
  });
});

describe("what nobody checked", () => {
  it("stands with its source beside the merge, in sight without scrolling", async () => {
    await using _screen = await liveExample("result").show();
    await expect.element(foot.getByText("3 things were not checked")).toBeVisible();
    expect(points.elements().map((one) => one.textContent)).toEqual([
      "“I did not try what happens with 10,000 messages” Codex wrote this in “Build the retry queue”.",
      "“I could not see the settings of the message provider” Claude Code wrote this in “Review the change”.",
      "2 files outside the project. Codex told us about them. The app only looked whether they are there.",
    ]);
    const merge = foot.getByRole("button", { name: "Merge into your folder" });
    await expect.element(points.last()).toBeInViewport({ ratio: 1 });
    await expect.element(merge).toBeInViewport({ ratio: 1 });
  });

  it("shows the first lines of many, how many more there are, and all on a click", async () => {
    await using _screen = await fresh("result-many-open").show();
    await expect.element(foot.getByText("9 things were not checked")).toBeVisible();
    await expect.element(foot.getByText("And 6 more.")).toBeVisible();
    expect(points.elements()).toHaveLength(3);
    await foot.getByRole("button", { name: "Read them" }).click();
    expect(points.elements()).toHaveLength(9);
    const merge = foot.getByRole("button", { name: "Merge into your folder" });
    await expect.element(merge).toBeInViewport({ ratio: 1 });
  });

  it("never says that all was checked, also of an old run", async () => {
    await using _screen = await liveExample("result-old").show();
    await expect.element(foot.getByText(/That does not mean that everything was/)).toBeVisible();
    // Such a run has its answer: the last words of a step were kept from the first version on.
    await expect.element(answer.getByText(/^Added a retry queue, a table and 6/)).toBeVisible();
  });

  it("scrolls by itself on a phone, with the merge in sight", async () => {
    const live = fresh("result-many-open");
    await using _screen = await live.show({ whole: "result" }, 390, 640);
    await foot.getByRole("button", { name: "Read them" }).click();
    expect(points.elements()).toHaveLength(9);
    expect(foot.element().getBoundingClientRect().height).toBeLessThanOrEqual(320);
    expect(open.element().scrollHeight).toBeGreaterThan(open.element().clientHeight);
    const merge = foot.getByRole("button", { name: "Merge into your folder" });
    await expect.element(merge).toBeInViewport({ ratio: 1 });
  });

  it("stands there before the merge can be pressed", async () => {
    const live = liveExample("result", () => ({ runResult: () => new Promise(() => undefined) }));
    await using _screen = await live.show();
    await expect.element(workflow.getByText("Reading what came out…")).toBeVisible();
    await expect.element(workflow.getByText("3 files changed")).not.toBeInTheDocument();
    expect(foot.elements()).toHaveLength(0);
  });
});

it("leads to the chat, where the question is begun and not sent", async () => {
  const live = asking("result");
  await using _screen = await live.show();
  await foot.getByRole("button", { name: "Ask about it" }).click();
  await expect.element(tab("Chat")).toHaveAttribute("aria-selected", "true");
  await expect.element(box).toHaveValue("About the result: ");
  await expect.element(box).toHaveFocus();
  await userEvent.keyboard("why 6 hours?");
  await expect.element(box).toHaveValue("About the result: why 6 hours?");
  expect(live.asked).toEqual([]);
});

describe("the merge", () => {
  it("asks once more, and then says where the files are", async () => {
    await using _screen = await liveExample("result").show();
    await foot.getByRole("button", { name: "Merge into your folder" }).click();
    const question = page.getByRole("dialog", { name: "Merge this into your folder?" });
    await expect.element(question).toBeVisible();
    // The foot behind it lists the same: two lines of the server, and the files outside.
    const listed = question.getByRole("list", { name: "Not proved" }).getByRole("listitem");
    await expect.poll(() => listed.elements()).toHaveLength(3);
    const lines = (of: typeof points) => of.elements().map(({ textContent }) => textContent);
    expect(lines(listed)).toEqual(lines(points));
    await question.getByRole("button", { name: "Merge with 3 things not proved" }).click();
    const merged = foot.getByRole("region", { name: "Merged" });
    await expect.element(merged).toHaveFocus();
    await expect.element(button("Merge into your folder")).not.toBeInTheDocument();
  });

  it("is not offered for a run that was given up, and the result says so first", async () => {
    await using _screen = await liveExample("result-ended").show();
    await expect
      .element(workflow.getByText(/^You ended this run\. It did not get to its end/))
      .toBeVisible();
    expect(text(answer)).toMatch(/Claude Code said this in \S?Plan the retry rules/);
    await expect.element(foot.getByRole("button", { name: "See the receipt" })).toBeVisible();
    expect(button("Merge into your folder").elements()).toHaveLength(0);
    await expect.element(workflow.getByText("1 file changed in the project")).toBeVisible();
  });
});

describe("the bar under the drawing", () => {
  const bar = page.getByRole("main");
  const lead = bar.getByRole("button", { name: "See the result" });

  it("offers no merge, and no way to a result that stands beside it", async () => {
    await using _screen = await liveExample("result").show();
    await expect.element(bar.getByRole("button", { name: "See the receipt" })).toBeVisible();
    expect(bar.getByRole("button", { name: "Merge into your folder" }).elements()).toHaveLength(0);
    expect(lead.elements()).toHaveLength(0);
  });

  it("leads to the result where a step, or nothing, stands beside it", async () => {
    for (const [place, width] of [
      [{ stepId: "build" }, 1152],
      [{}, 640],
    ] as const) {
      await using _screen = await liveExample("result").show(place, width);
      await expect.element(bar.getByText("Finished. Not in your folder yet.")).toBeVisible();
      await lead.click();
      await expect.element(tab("Result")).toHaveAttribute("aria-selected", "true");
      await expect
        .element(foot.getByRole("button", { name: "Merge into your folder" }))
        .toBeInViewport({ ratio: 1 });
    }
  });
});

describe("the files", () => {
  it("open by the name that the server gave, in the run or outside", async () => {
    const opened: unknown[] = [];
    const editors = {
      ready: [{ id: "vscode", name: "VS Code" }],
      chosen: "vscode",
      choose: () => undefined,
      open: (file: unknown) => Promise.resolve(void opened.push(file)),
      openFolder: () => Promise.resolve(),
    };
    const live = liveExample("result", undefined, { host: { editors } });
    await using _screen = await live.show();
    const runId = "result-run-1";
    await button("Open in VS Code: src/notify/send.ts").click();
    await button("Open in VS Code: ~/Desktop/retries/cause.md").click();
    const line = null;
    expect(opened).toEqual([
      { where: { kind: "run", runId }, path: "src/notify/send.ts", line },
      { where: { kind: "told", runId }, path: "~/Desktop/retries/cause.md", line },
    ]);
  });

  it("have no button where nothing can open", async () => {
    await using _screen = await liveExample("result", undefined, {
      host: { editors: null },
    }).show();
    await expect.element(workflow.getByText("3 files changed in the project")).toBeVisible();
    expect(button(/^Open/).elements()).toHaveLength(0);
  });

  it("are not all there is where none changed: the answer can be copied", async () => {
    const live = liveExample("result-no-files");
    await using _screen = await live.show();
    await expect.element(workflow.getByText(/so there is nothing to merge\. What/)).toBeVisible();
    expect(button("Merge into your folder").elements()).toHaveLength(0);
    await foot.getByRole("button", { name: "Copy the answer" }).click();
    await expect.element(foot.getByText("Copied.")).toBeVisible();
    expect(live.sent.at(-1)?.input).toContain("# A message that fails");
  });

  it("lead to the tab with all of them when there are many", async () => {
    await using _screen = await liveExample("result-long").show();
    await button("And 4 more files").click();
    await expect.element(tab(/^Changes/)).toHaveAttribute("aria-selected", "true");
  });
});

describe("a long answer", () => {
  it("is folded, and the links over it lead to each part", async () => {
    await using _screen = await fresh("result-long").show();
    const ways = workflow.getByRole("navigation", { name: "Parts of the result" });
    await expect.element(ways.getByRole("button", { name: "17 files" })).toBeVisible();
    const show = button(/^Show the whole answer, about \d+ lines$/);
    await expect.element(show).toHaveAttribute("aria-expanded", "false");
    await ways.getByRole("button", { name: "Table" }).click();
    await expect.element(button("Show less")).toBeVisible();
    const table = answer.getByRole("table");
    await expect.element(table).toHaveFocus();
    await expect.element(table).toBeInViewport();
    await ways.getByRole("button", { name: "3 not checked" }).click();
    await expect.element(foot.getByRole("region", { name: "Not checked" })).toHaveFocus();
  });

  it("stays open when the person comes back to it", async () => {
    await using _screen = await fresh("result-long").show();
    await button(/^Show the whole answer/).click();
    await tab("Plan").click();
    await tab("Result").click();
    await expect.element(button("Show less")).toBeVisible();
  });

  it("is not folded when it is short", async () => {
    await using _screen = await liveExample("result-plain").show();
    await expect.element(answer).toBeVisible();
    expect(button(/^Show the whole answer/).elements()).toHaveLength(0);
  });
});

it("says why the result did not come, and asks again", async () => {
  let isLost = true;
  const live = liveExample("result", (base) => ({
    runResult: (input) => (isLost ? Promise.reject(new Error("no")) : base.runResult(input)),
  }));
  await using _screen = await live.show();
  await expect.element(workflow.getByRole("alert")).toBeVisible();
  expect(foot.elements()).toHaveLength(0);
  await expect.element(button("“Review the change” has its chat.")).toBeVisible();
  isLost = false;
  await button("Try again").click();
  await expect.element(answer).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(answer).toBeVisible();
});
