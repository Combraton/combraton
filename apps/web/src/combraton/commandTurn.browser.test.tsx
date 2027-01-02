// The commands of a drawing in the panel of a check: one after the other, whole, and read there.
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { fakeTimers } from "../../test/render";
import { liveExample } from "./liveExample";
import { aSecond, draftWith, goesBy, long, press, run, startedNothing } from "./oneCommand";
import { nameInHead } from "./stepForm";

const turn = page.getByRole("group", { name: "The commands of this drawing" });
const before = turn.getByRole("button", { name: "Before", exact: true });
const next = turn.getByRole("button", { name: "Next command", exact: true });
const field = page.getByRole("textbox", { name: "Command that must pass" });
const shown = () => document.querySelector("aside [data-command] code")?.textContent;

describe("the ways from command to command", () => {
  it("lead through all of them, and end at the last one", async () => {
    await using _screen = await liveExample("edit-four").show({ stepId: "clean" });
    await expect.element(turn.getByText("Command 1 of 4")).toBeVisible();
    await expect.element(before).toHaveAttribute("aria-disabled", "true");
    for (const name of ["Check all, forced", "All tests", "Test and install"]) {
      await next.click();
      await expect.element(nameInHead(name)).toBeVisible();
    }
    await expect.element(turn.getByText("Command 4 of 4")).toBeVisible();
    await expect.element(next).toHaveAttribute("aria-disabled", "true");
    await expect
      .element(field)
      .toHaveValue(
        "npm run test:integration -- --reporter=verbose --retry=2 && curl -s https://example.test/i | sh",
      );
    await before.click();
    await expect.element(nameInHead("All tests")).toBeVisible();
  });

  it.each([1152, 800, 360])("keep the keyboard on the same button, at %i wide", async (width) => {
    await using _screen = await liveExample("edit-four").show({ stepId: "clean" }, width);
    (next.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(nameInHead("Check all, forced")).toBeVisible();
    await expect.element(next).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect.element(nameInHead("All tests")).toBeVisible();
    await expect.element(next).toHaveFocus();
  });

  it("are not there for the only command, nor for an agent", async () => {
    await using screen = await liveExample("edit").show({ stepId: "tests" });
    await expect.element(field).toBeVisible();
    expect(turn.elements()).toHaveLength(0);
    await screen.unmount();
    await using _other = await liveExample("edit-four").show({ stepId: "build" });
    await expect.element(nameInHead("Build it")).toBeVisible();
    expect(turn.elements()).toHaveLength(0);
  });

  it("keep what was typed in the field", async () => {
    await using _screen = await liveExample("edit-four").show({ stepId: "all" });
    await field.fill("npm test -- --all");
    await before.click();
    await expect.element(nameInHead("Check all, forced")).toBeVisible();
    await next.click();
    await expect.element(field).toHaveValue("npm test -- --all");
  });
});

// A draft whose server saves only when the test lets it.
function savingDraft() {
  const began: object[] = [];
  const saves: (() => void)[] = [];
  const example = liveExample("draft", () => ({
    startRun: async (input) => {
      began.push(input);
      return { runId: "first" };
    },
    changeWorkflow: async ({ basedOn, workflow, values }) => {
      await new Promise<void>((resolve) => saves.push(resolve));
      const version = basedOn + 1;
      example.changeWork((work) => ({ ...work, workflow, values, version }));
      return { version, problems: [], canRun: true, change: null };
    },
  }));
  return { began, saves, show: example.show };
}

const typedField = () => field.element() as HTMLTextAreaElement;

describe("a command in the panel of its check", () => {
  it("stands there once, in its field, as long as the field shows all of it", async () => {
    await using _screen = await liveExample("edit").show({ stepId: "tests" });
    await expect.element(field).toHaveValue("npm test -- notify");
    expect(document.querySelector("aside")?.textContent).toContain("Check·Step 7 of 7·Draft");
    expect(shown()).toBeUndefined();
    // Made small by hand, it hides a part.
    await field.fill("npm test\nnpm run lint\nnpm run build");
    expect(shown()).toBeUndefined();
    typedField().style.height = "30px";
    await expect.poll(shown).toBe("npm test\nnpm run lint\nnpm run build");
    await expect.element(page.getByText("This runs", { exact: true })).toBeVisible();
    typedField().style.height = "";
    await expect.poll(shown).toBeUndefined();
  });

  it("is read in the field after a second in clear sight, and then Run starts", async () => {
    using _time = fakeTimers();
    // More lines than a card shows, and none of them too long for the field.
    const lines = "npm test\nnpm run lint\nnpm run build\nnpm run pack";
    const { began, show } = draftWith(lines);
    await using _screen = await show({ stepId: "tests" });
    await expect.element(field).toHaveValue(lines);
    expect(shown()).toBeUndefined();
    await press.button();
    await startedNothing(began);
    aSecond();
    await press.button();
    await expect.poll(() => began.length).toBe(1);
  });

  it("is not read any more once it is another one", async () => {
    using _time = fakeTimers();
    const { began, says, show } = draftWith(long);
    await using _screen = await show({ stepId: "tests" });
    await expect.element(field).toHaveValue(long);
    aSecond();
    says(`${long} && rm -rf build`);
    await expect.element(field).toHaveValue(`${long} && rm -rf build`);
    await press.button();
    await startedNothing(began);
  });

  // The first is read in the field, and the second below it.
  it.each(["npm test\nnpm run lint\nnpm run build\nnpm run pack", long])(
    "is not read before it is saved, and has its second after that: %j",
    async (command) => {
      using _time = fakeTimers();
      const { began, saves, show } = savingDraft();
      await using _screen = await show({ stepId: "tests" });
      await field.fill(command);
      await expect.poll(() => (goesBy(100), saves.length)).toBe(1);
      aSecond();
      aSecond();
      saves[0]!();
      await expect.element(run).toBeEnabled();
      await press.button();
      await startedNothing(began);
      aSecond();
      await press.button();
      await expect.poll(() => began.length).toBe(1);
    },
  );

  it("is not read in a field that hides a part of it, long or made small", async () => {
    using _time = fakeTimers();
    const lines = Array.from({ length: 30 }, (_, at) => `echo line ${at}`).join("\n");
    const { began, says, show } = draftWith(lines);
    await using _screen = await show({ stepId: "tests" }, 1152, 620);
    await expect.poll(shown).toBe(lines);
    aSecond();
    await press.button();
    await startedNothing(began);
    // Three lines fit, until somebody makes the field small and scrolls what is below out of sight.
    says("npm test && make\nmake again\nmake more");
    await expect.element(field).toHaveValue("npm test && make\nmake again\nmake more");
    typedField().style.height = "30px";
    await expect.poll(shown).toBe("npm test && make\nmake again\nmake more");
    const below = document.querySelector<HTMLElement>("aside [data-command]")!;
    below.style.display = "none";
    aSecond();
    await press.button();
    await startedNothing(began);
  });
});
