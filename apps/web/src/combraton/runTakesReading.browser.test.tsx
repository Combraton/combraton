// A command counts as read only once the same text stood in clear sight for a second, in one go. So a
// double click on Run starts nothing, and neither does a press right after a command has changed.
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { ends, isClear } from "./clearSight";
import { liveExample, rememberPanel } from "./liveExample";

const run = page.getByRole("button", { name: "Run", exact: true });
const plan = page.getByRole("complementary", { name: "The whole workflow" });
const toRead = page.getByRole("button", { name: /to read$/ });
const asked = page.getByText("Read this command first. Then press Run again.").last();
const inPlan = () => document.querySelector<HTMLElement>("aside [data-command] code");
const isInSight = () => {
  const text = inPlan();
  return text !== null && ends(text).every((one) => isClear(one, text));
};
const goesBy = (time: number) => void vi.advanceTimersByTime(time);
// The page looks a tenth of a second after a change, and then counts.
const aSecond = () => goesBy(1200);

// Longer than a card can show, so that it can only be read in the Plan.
const long = `npm test && echo ${"and so on ".repeat(20)}the end`;

// The page takes only a newer drawing than the one that it has seen in an earlier test.
let version = 1;

/** A draft with one command, and every start that reached the server. A single card is all in sight. */
function draftWith(command: string, name = "draft") {
  const began: object[] = [];
  const example = liveExample(name, () => ({
    startRun: async (input) => {
      began.push(input);
      return { runId: "first" };
    },
  }));
  const says = (text: string) => {
    version += 1;
    example.changeWork((work) => ({
      ...work,
      version,
      workflow: work.workflow && {
        ...work.workflow,
        steps: work.workflow.steps.map((step) =>
          step.kind === "check" ? { ...step, command: text } : step,
        ),
      },
    }));
  };
  says(command);
  return { began, says, show: example.show };
}

const press = {
  button: () => run.click(),
  key: () => userEvent.keyboard("{ControlOrMeta>}{Enter}{/ControlOrMeta}"),
};

describe("two presses on Run, one right after the other", () => {
  it.each([
    ["button", 0],
    ["button", 150],
    ["button", 400],
    ["key", 0],
    ["key", 150],
    ["key", 400],
  ] as const)("start nothing: the %s, %i ms apart", async (by, gap) => {
    using _time = fakeTimers();
    using _panel = rememberPanel("hidden");
    const { began, show } = draftWith(long);
    await using _screen = await show();
    await expect.element(run).toBeEnabled();
    await press[by]();
    await expect.poll(isInSight).toBe(true);
    goesBy(gap);
    await press[by]();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    // Once there was time to read it, one more press is enough.
    aSecond();
    expect(began).toHaveLength(0);
    await press[by]();
    await expect.poll(() => began.length).toBe(1);
  });
});

describe("a command", () => {
  it("is to be read anew when it changes right before the press", async () => {
    using _time = fakeTimers();
    const { began, says, show } = draftWith(long);
    await using _screen = await show();
    await press.button();
    await expect.poll(isInSight).toBe(true);
    aSecond();
    const other = long.replace("npm test", "rm -rf reports");
    says(other);
    await expect.poll(() => inPlan()?.textContent).toBe(other);
    goesBy(30);
    await press.button();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("that its card shows whole needs its second too, and nothing names it meanwhile", async () => {
    using _time = fakeTimers();
    using _panel = rememberPanel("hidden");
    const { began, show } = draftWith("npm test", "edit-one");
    await using _screen = await show();
    await expect.element(run).toBeEnabled();
    const onCard = () => document.querySelector<HTMLElement>("[data-command-line]")!;
    await expect.poll(() => ends(onCard()).every((one) => isClear(one, onCard()))).toBe(true);
    goesBy(300);
    await expect.element(run).toHaveAttribute("data-starts", "false");
    expect(toRead.elements()).toHaveLength(0);
    await press.button();
    await expect.element(plan).toBeVisible();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("starts with the first press where its card has shown it whole for a second", async () => {
    using _time = fakeTimers();
    using _panel = rememberPanel("hidden");
    const { began, show } = draftWith("npm test", "edit-one");
    await using _screen = await show();
    await expect.element(run).toHaveAttribute("data-starts", "false");
    // The drawing finds its place while the time goes by, step after step.
    const starts = () => {
      goesBy(100);
      return run.element().getAttribute("data-starts");
    };
    await expect.poll(starts).toBe("true");
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("is not read while the page is hidden", async () => {
    using _time = fakeTimers();
    const { began, show } = draftWith(long);
    await using _screen = await show();
    await press.button();
    await expect.poll(isInSight).toBe(true);
    goesBy(300);
    {
      using _hidden = hiddenPage();
      aSecond();
    }
    goesBy(300);
    await press.button();
    await expect.element(asked).toBeVisible();
    expect(began).toHaveLength(0);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });
});

// The page as it is while the person looks at another tab.
function hiddenPage() {
  const tell = () => document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  tell();
  return {
    [Symbol.dispose]: () => {
      Reflect.deleteProperty(document, "hidden");
      tell();
    },
  };
}
